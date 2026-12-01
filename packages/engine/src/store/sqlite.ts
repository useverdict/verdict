import {
  createSqliteTransactionContext,
  assertSynchronousTransactionResult,
} from "./transaction.js";
import type { SQLiteTransactionContext } from "./transaction.js";
import { OperationLeaseOwner } from "./operation-lease.js";
import {
  disableMaintainedClosures,
  reclaimMaintainedClosures,
  maintainClosureMutation,
  rebuildMaintainedClosures,
  initializeMaintainedClosures,
  buildMaintainedClosure,
  readMaintainedClosures,
  type MaintainedClosureBuildBudget,
  type MaintainedClosureCapability,
} from "./maintained-closure.js";
import type { MaintainedClosureGraph } from "../planning/goal-ir/maintained-closure.js";
import { createEvaluationTermCodec } from "./identity-codec.js";
import type { SplitProgram } from "./sqlite-program.js";
import {
  clearCompactFacts,
  initializeCompact,
  compactLayout,
  batchCompactFacts,
  replaceCompactStaticFacts,
  readIdentityCodec,
  replaceIdentityCodec,
  type IdentityCodecState,
} from "./compact-operations.js";
import type { IdentityAllocationMode, IdentityCodecSnapshot } from "./identity-codec.js";
import type { Fact, FactPattern } from "../types.js";
import type { BatchResult, BatchMutationResult } from "./types.js";
import { selectSqliteConnection } from "./adapter.js";
import type { SQLiteAdapter } from "./adapter.js";
import type { ConnectionSelection } from "./connection.js";
import { readSqliteCapabilities } from "./sqlite-capabilities.js";
import type { StoreCapabilities } from "../planning/experiments/contracts.js";

export class SqliteFactStore<Adapter extends SQLiteAdapter = SQLiteAdapter> {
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
  private compactCapabilities: StoreCapabilities | undefined;
  private layoutKey: string | undefined;
  private capabilities: Omit<StoreCapabilities, "identityCodec"> | undefined;
  private readonly adapter: Adapter;

  /**
   * Initializes storage on one bound connection; all fact and registry writes must use this store.
   * @param adapter Default adapter; its connection lifetime remains with its owner.
   * @param selection Optional caller-owned connection. Caller-owned transactions are unsupported.
   */
  constructor(adapter: Adapter, selection?: ConnectionSelection<Adapter>) {
    this.adapter = adapter = selectSqliteConnection(adapter, selection);
    adapter.transaction(() => {
      this.run(initializeCompact("single-table", 500));
      this.run(initializeMaintainedClosures());
    });
    this.compactState = { snapshot: this.run(readIdentityCodec()) };
    this.getCapabilities();
    adapter.maintenance?.("ready");
  }

  withBulkLoad<T>(fn: () => T): T {
    return this.adapter.withBulkLoad ? this.adapter.withBulkLoad(fn) : fn();
  }

  /** Returns a stable compiler snapshot; fact mutations do not change the unified schema. */
  getCapabilities(): StoreCapabilities {
    if (this.compactCapabilities) return this.compactCapabilities;
    const layout = this.run(compactLayout("single-table"));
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

  /** Return the immutable persisted registry retained by this store. */
  getIdentityCodecSnapshot(): IdentityCodecSnapshot {
    return this.compactState.snapshot;
  }

  replaceIdentityCodecWithinTransaction(snapshot: IdentityCodecSnapshot): void {
    this.run(disableMaintainedClosures(this.getCapabilities()));
    this.run(replaceIdentityCodec(snapshot));
    this.compactState.snapshot = createEvaluationTermCodec(snapshot).snapshot;
    this.refreshCompactCapabilities();
  }

  clearWithinTransaction(): void {
    this.mutate(clearCompactFacts("single-table"));
    this.refreshCompactCapabilities();
  }

  /**
   * Atomically replaces the protected static set, which ordinary fact mutations cannot change.
   * @param facts New static tuples. Colliding runtime tuples become static without a second copy.
   * @returns Completion after commit; failures restore database and retained store state.
   */
  replaceStaticFacts(facts: readonly Fact[]): void {
    this.transaction(() => {
      this.replaceStaticFactsWithinTransaction(facts);
    });
  }

  /** Requires an active store-owned transaction; the host coordinates static replacement with readers. */
  replaceStaticFactsWithinTransaction(
    facts: readonly Fact[],
    mode: IdentityAllocationMode = "allocate",
  ): void {
    this.mutate(
      replaceCompactStaticFacts(
        facts,
        "single-table",
        this.getCapabilities().limits,
        mode,
        this.compactState,
      ),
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

  /** The delta is available only after the fact transaction commits successfully. */
  batchWithDelta(inserts: Fact[], deletes: FactPattern[]): BatchMutationResult {
    let result!: BatchMutationResult;
    this.transaction(() => {
      result = this.batchWithinTransaction(inserts, deletes);
    });
    return result;
  }

  /** Apply a batch inside a store transaction owned by the caller. */
  batchWithinTransaction(
    inserts: Fact[],
    deletes: FactPattern[],
    mode: IdentityAllocationMode = "allocate",
  ): BatchMutationResult {
    const result = this.mutate(
      batchCompactFacts(
        inserts,
        deletes,
        "single-table",
        this.getCapabilities().limits,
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
