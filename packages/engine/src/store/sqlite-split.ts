import type { LiveSqliteCapabilities, PhysicalCapabilities } from "./sqlite-capabilities.js";
import {
  createSqliteTransactionContext,
  assertSynchronousTransactionResult,
} from "./transaction.js";
import type { SQLiteTransactionContext } from "./transaction.js";
import { OperationLeaseOwner } from "./operation-lease.js";
import {
  disableMaintainedClosures,
  reconcileMaintainedClosures,
  reclaimMaintainedClosures,
  maintainClosureMutation,
  rebuildMaintainedClosures,
  initializeMaintainedClosures,
  buildMaintainedClosure,
  readMaintainedClosures,
  type MaintainedClosureBuildBudget,
  type MaintainedClosureCapability,
} from "./maintained-closure.js";
import type { MaintainedClosureGraph } from "../planning/maintained-closure.js";
import { createEvaluationTermCodec } from "./identity-codec.js";
import {
  initializeCompact,
  compactLayout,
  batchCompactFacts,
  replaceCompactStaticFacts,
  readIdentityCodec,
  replaceIdentityCodec,
  clearCompactFacts,
  type IdentityCodecState,
} from "./compact-operations.js";
import type { IdentityAllocationMode, IdentityCodecSnapshot } from "./identity-codec.js";
import type { Fact, FactPattern } from "../types.js";
import type { BatchMutationResult, BatchResult } from "./types.js";
import { selectSqliteConnection } from "./adapter.js";
import type { SQLiteAdapter } from "./adapter.js";
import type { ConnectionSelection } from "./connection.js";
import { readSqliteCapabilities } from "./sqlite-capabilities.js";
import type { StoreCapabilities } from "../planning/contracts.js";
import type { SplitProgram } from "./sqlite-program.js";

/** Predicate tables for evaluation, with global fact IDs and a read-only facts listing view. */
export class SqliteSplitFactStore<Adapter extends SQLiteAdapter = SQLiteAdapter> {
  private closureSuspended = false;
  private reclamationRequested = false;
  private readonly operationLeases = new OperationLeaseOwner();

  acquireOperationLease = (): import("./operation-lease.js").OperationLease => {
    const lease = this.operationLeases.acquire();
    return {
      ready: lease.ready,
      release: () => {
        lease.release();
        if (this.reclamationRequested) this.reclaimMaintainedClosures();
      },
    };
  };
  /** @internal Returns connection identity only for matching backend construction. */
  getBackendAdapter(): SQLiteAdapter {
    return this.adapter;
  }
  private transactionDepth = 0;
  private compactState: IdentityCodecState;
  private compactCapabilities: LiveSqliteCapabilities | undefined;
  private capabilities: PhysicalCapabilities | undefined;
  private layoutKey: string | undefined;
  private readonly platformLimits: StoreCapabilities["limits"];

  private readonly adapter: Adapter;

  /**
   * Initializes storage on one bound connection; all fact and registry writes must use this store.
   * @param adapter Default adapter; its connection lifetime remains with its owner.
   * @param selection Optional caller-owned connection. Caller-owned transactions are unsupported.
   */
  constructor(adapter: Adapter, selection?: ConnectionSelection<Adapter>) {
    this.adapter = adapter = selectSqliteConnection(adapter, selection);
    this.platformLimits =
      adapter.sqliteCapabilities?.limits ??
      readSqliteCapabilities(adapter, { kind: "split-table", tables: [] }).limits;
    adapter.transaction(() => {
      this.run(initializeCompact("split-table", this.platformLimits.maxCompoundTerms));
      this.run(initializeMaintainedClosures());
    });
    this.compactState = { snapshot: this.run(readIdentityCodec()) };
    this.getCapabilities();
    adapter.maintenance?.("ready");
  }

  withBulkLoad<T>(fn: () => T): T {
    return this.adapter.withBulkLoad ? this.adapter.withBulkLoad(fn) : fn();
  }

  getCapabilities(): LiveSqliteCapabilities {
    if (this.compactCapabilities) return this.compactCapabilities;
    const layout = this.run(compactLayout("split-table", this.capabilities?.layout));
    const key = JSON.stringify(layout);
    if (!this.capabilities || this.layoutKey !== key) {
      this.capabilities = readSqliteCapabilities(this.adapter, layout);
      this.layoutKey = key;
    }
    const physical = this.capabilities;
    const identityCodec = this.getIdentityCodecSnapshot();
    const maintainedClosures = this.run(readMaintainedClosures({ identityCodec }));
    return (this.compactCapabilities = Object.freeze({
      ...physical,
      identityCodec,
      maintainedClosures,
      key: JSON.stringify([physical.key, identityCodec, maintainedClosures]),
    }));
  }

  /** Clear runtime and static facts inside the caller's snapshot-restoration transaction. */
  clearWithinTransaction(): void {
    this.mutate(clearCompactFacts("split-table"));
    this.refreshCompactCapabilities();
  }

  getIdentityCodecSnapshot(): IdentityCodecSnapshot {
    return this.compactState.snapshot;
  }

  replaceIdentityCodecWithinTransaction(snapshot: IdentityCodecSnapshot): void {
    this.run(disableMaintainedClosures(this.getCapabilities()));
    this.run(replaceIdentityCodec(snapshot));
    this.compactState.snapshot = createEvaluationTermCodec(snapshot).snapshot;
    this.refreshCompactCapabilities();
  }

  /**
   * Atomically replaces the protected static set, which ordinary fact mutations cannot change.
   * @param facts New static tuples. Colliding runtime tuples become static without a second copy.
   * @param persist Optional synchronous host persistence callback in the same transaction.
   * @returns Completion after commit; failures restore database and retained store state.
   */
  replaceStaticFacts(facts: readonly Fact[], persist?: () => void): void {
    this.transaction(() => {
      this.replaceStaticFactsWithinTransaction(facts);
      persist?.();
    });
  }

  /**
   * Replaces protected static facts inside an active store-owned transaction.
   * The host serializes replacement with any publication of a matching evaluator.
   * @param facts New protected set; omitted static tuples are removed, including promoted tuples.
   * @param mode Identity allocation program for restoration and ordinary replacement.
   */
  replaceStaticFactsWithinTransaction(
    facts: readonly Fact[],
    mode: IdentityAllocationMode = "allocate",
  ): void {
    this.mutate(
      replaceCompactStaticFacts(facts, "split-table", this.platformLimits, mode, this.compactState),
    );
    this.refreshCompactCapabilities();
  }

  insert(fact: Fact): void {
    this.batchWithDelta([fact], []);
  }

  delete(fact: Fact): void {
    this.batchWithDelta([], [fact]);
  }

  batch(inserts: Fact[], deletes: FactPattern[]): BatchResult {
    const { inserted, deleted } = this.batchWithDelta(inserts, deletes);
    return { inserted, deleted };
  }

  batchWithDelta(inserts: Fact[], deletes: FactPattern[]): BatchMutationResult {
    let result!: BatchMutationResult;
    this.transaction(() => {
      result = this.batchWithinTransaction(inserts, deletes);
    });
    return result;
  }

  /** The caller owns a store transaction containing the fact and registry changes. */
  batchWithinTransaction(
    inserts: Fact[],
    deletes: FactPattern[],
    mode: IdentityAllocationMode = "allocate",
  ): BatchMutationResult {
    const result = this.mutate(
      batchCompactFacts(
        inserts,
        deletes,
        "split-table",
        this.platformLimits,
        mode,
        this.compactState,
      ),
      { inserts, deletes },
    );
    this.refreshCompactCapabilities();
    return result;
  }

  /** Own the SQL transaction so cached registry and layout changes roll back with storage.
   * Stores must use this boundary for caller-owned mutations. All writes to the
   * compact registry and fact schema must go through this store instance.
   */
  transaction<R>(
    fn: (
      context: SQLiteTransactionContext<Adapter>,
    ) => R & (R extends PromiseLike<unknown> ? never : unknown),
  ): R {
    let result!: R;
    const snapshot = this.compactState.snapshot;
    const capabilities = this.compactCapabilities;
    const physical = this.capabilities;
    const layoutKey = this.layoutKey;
    try {
      this.adapter.transaction(() => {
        this.transactionDepth++;
        try {
          const bound = createSqliteTransactionContext(this.adapter);
          try {
            result = fn(bound.context as SQLiteTransactionContext<Adapter>);
            assertSynchronousTransactionResult(result);
          } finally {
            bound.release();
          }
        } finally {
          this.transactionDepth--;
        }
      });
    } catch (error) {
      this.compactState.snapshot = snapshot;
      this.compactCapabilities = capabilities;
      this.capabilities = physical;
      this.layoutKey = layoutKey;
      throw error;
    }
    return result;
  }

  reclaimMaintainedClosures(): number {
    const release = this.operationLeases.beginReclamation();
    if (!release) {
      this.reclamationRequested = true;
      return 0;
    }
    this.reclamationRequested = false;
    try {
      let dropped = 0;
      this.transaction(() => {
        dropped = this.run(reclaimMaintainedClosures(this.getCapabilities()));
        this.refreshCompactCapabilities();
      });
      return dropped;
    } finally {
      release();
    }
  }

  buildMaintainedClosure(
    graph: MaintainedClosureGraph,
    budget?: MaintainedClosureBuildBudget,
  ): MaintainedClosureCapability {
    let result!: MaintainedClosureCapability;
    this.transaction(() => {
      result = this.buildMaintainedClosureWithinTransaction(graph, budget);
    });
    return result;
  }

  buildMaintainedClosureWithinTransaction(
    graph: MaintainedClosureGraph,
    budget?: MaintainedClosureBuildBudget,
  ): MaintainedClosureCapability {
    const result = this.run(buildMaintainedClosure(graph, this.getCapabilities(), budget));
    this.refreshCompactCapabilities();
    return result;
  }

  reconcileMaintainedClosuresWithinTransaction(
    graphs: readonly MaintainedClosureGraph[],
    budget?: MaintainedClosureBuildBudget,
  ): void {
    if (!this.transactionDepth) throw Error("Reconciliation requires an owning store transaction");
    this.run(reconcileMaintainedClosures(graphs, this.getCapabilities(), budget));
    this.refreshCompactCapabilities();
  }

  getMaintainedClosureEntries(): readonly MaintainedClosureCapability[] {
    return this.run(readMaintainedClosures(this.getCapabilities(), true));
  }

  /** The caller owns the outer store transaction and supplies complete restored inputs. */
  restoreWithinTransaction(fn: () => void): void {
    if (!this.transactionDepth || this.closureSuspended)
      throw Error("Restoration requires an owning store transaction");
    const entries = this.getMaintainedClosureEntries();
    this.run(disableMaintainedClosures(this.getCapabilities()));
    this.refreshCompactCapabilities();
    this.closureSuspended = true;
    try {
      fn();
      this.run(rebuildMaintainedClosures(entries, this.getCapabilities()));
      this.refreshCompactCapabilities();
    } finally {
      this.closureSuspended = false;
    }
  }

  private mutate<T>(
    program: SplitProgram<T>,
    candidates?: { inserts: readonly Fact[]; deletes: readonly FactPattern[] },
  ): T {
    return this.run(
      this.closureSuspended
        ? program
        : maintainClosureMutation(this.getCapabilities(), program, this.compactState, candidates),
    );
  }

  private refreshCompactCapabilities(): void {
    const previous = this.compactCapabilities;
    this.compactCapabilities = undefined;
    const next = this.getCapabilities();
    if (previous?.key === next.key) this.compactCapabilities = previous;
  }

  private run<T>(program: SplitProgram<T>): T {
    let step = program.next();
    while (!step.done) {
      const operation = step.value;
      let rows: Record<string, unknown>[] = [];
      let affected = 0;
      if (operation.kind === "ddl") {
        this.adapter.execMulti(operation.sql);
      } else if (operation.kind === "exec") {
        affected = this.adapter.exec(operation.sql, ...(operation.params ?? []));
      } else {
        rows = this.adapter.query(operation.sql, ...(operation.params ?? []));
        affected = rows.length;
      }
      if (operation.tableChange) {
        const { table, kind } = operation.tableChange;
        this.adapter.recordTableChange?.({
          table,
          ...(kind === "schema"
            ? { schemaChanged: true }
            : { [kind === "insert" ? "inserted" : "deleted"]: affected }),
        });
      }
      step = program.next(rows);
    }
    return step.value;
  }
}
