import { createSqliteTransactionContext } from "./transaction.js";
import type { SQLiteTransactionContextAsync } from "./transaction.js";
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
import { selectSqliteConnectionAsync } from "./adapter-async.js";
import type { SqlAdapterAsync } from "./adapter-async.js";
import type { ConnectionSelection } from "./connection.js";
import { readSqliteCapabilitiesAsync } from "./sqlite-capabilities.js";
import type { StoreCapabilities } from "../planning/contracts.js";
import type { SplitProgram } from "./sqlite-program.js";

/** Async driver execution of the same split-storage operations used by synchronous runtimes. */
export class SqliteSplitFactStoreAsync<Adapter extends SqlAdapterAsync = SqlAdapterAsync> {
  private closureSuspended = false;
  private reclamationRequested = false;
  private readonly operationLeases = new OperationLeaseOwner();

  acquireOperationLease = (): import("./operation-lease.js").OperationLease => {
    const lease = this.operationLeases.acquire();
    return {
      ready: lease.ready,
      release: async () => {
        lease.release();
        if (this.reclamationRequested) await this.reclaimMaintainedClosures();
      },
    };
  };
  /** @internal Returns connection identity only for matching backend construction. */
  getBackendAdapter(): SqlAdapterAsync {
    return this.adapter;
  }
  private transactionDepth = 0;
  private compactState!: IdentityCodecState;
  private compactCapabilities: StoreCapabilities | undefined;
  private capabilities: Omit<StoreCapabilities, "identityCodec"> | undefined;
  private layoutKey: string | undefined;
  private constructor(
    private adapter: Adapter,
    private readonly platformLimits: StoreCapabilities["limits"],
  ) {}

  /**
   * Initializes one bound async connection without taking ownership of its lifetime.
   * @param adapter Default adapter owned by the composition root.
   * @param selection Optional caller-owned connection; tx inputs are unsupported.
   * @returns An initialized store whose transactions coordinate SQL and retained state.
   */
  static async create<Adapter extends SqlAdapterAsync>(
    adapter: Adapter,
    selection?: ConnectionSelection<Adapter>,
  ): Promise<SqliteSplitFactStoreAsync<Adapter>> {
    adapter = await selectSqliteConnectionAsync(adapter, selection);
    const limits =
      adapter.sqliteCapabilities?.limits ??
      (await readSqliteCapabilitiesAsync(adapter, { kind: "split-table", tables: [] })).limits;
    const store = new SqliteSplitFactStoreAsync(adapter, limits);

    await adapter.transaction(async () => {
      await store.run(initializeCompact("split-table", limits.maxCompoundTerms));
      await store.run(initializeMaintainedClosures());
    });
    store.compactState = { snapshot: await store.run(readIdentityCodec()) };
    await store.getCapabilities();
    await adapter.maintenance?.("ready");
    return store;
  }

  async withBulkLoad<T>(fn: () => Promise<T>): Promise<T> {
    return this.adapter.withBulkLoad ? this.adapter.withBulkLoad(fn) : fn();
  }

  async getCapabilities(): Promise<StoreCapabilities> {
    return this.compactCapabilities ?? this.readCompactCapabilities();
  }

  async clearWithinTransaction(): Promise<void> {
    await this.mutate(clearCompactFacts("split-table"));
    await this.refreshCompactCapabilities();
  }

  async getIdentityCodecSnapshot(): Promise<IdentityCodecSnapshot> {
    return this.compactState.snapshot;
  }

  async replaceIdentityCodecWithinTransaction(snapshot: IdentityCodecSnapshot): Promise<void> {
    await this.run(disableMaintainedClosures(await this.getCapabilities()));
    await this.run(replaceIdentityCodec(snapshot));
    this.compactState.snapshot = createEvaluationTermCodec(snapshot).snapshot;
    await this.refreshCompactCapabilities();
  }

  /**
   * Atomically replaces the protected static set, which ordinary fact mutations cannot change.
   * @param facts New static tuples. Colliding runtime tuples become static without a second copy.
   * @returns Completion after commit; failures restore database and retained store state.
   */
  async replaceStaticFacts(facts: readonly Fact[]): Promise<void> {
    await this.transaction(async () => {
      await this.replaceStaticFactsWithinTransaction(facts);
    });
  }

  /**
   * Replaces protected tuples inside an active store-owned transaction.
   * @param facts New protected set; omitted static tuples are removed, including promoted tuples.
   * @param mode Identity allocation program for restoration and ordinary replacement.
   * @returns Completion after mutation and retained-capability refresh, before the owning commit.
   */
  async replaceStaticFactsWithinTransaction(
    facts: readonly Fact[],
    mode: IdentityAllocationMode = "allocate",
  ): Promise<void> {
    await this.mutate(
      replaceCompactStaticFacts(facts, "split-table", this.platformLimits, mode, this.compactState),
    );
    await this.refreshCompactCapabilities();
  }

  async insert(fact: Fact): Promise<void> {
    await this.batchWithDelta([fact], []);
  }

  async delete(fact: Fact): Promise<void> {
    await this.batchWithDelta([], [fact]);
  }

  async batch(inserts: Fact[], deletes: FactPattern[]): Promise<BatchResult> {
    const { inserted, deleted } = await this.batchWithDelta(inserts, deletes);
    return { inserted, deleted };
  }

  async batchWithDelta(inserts: Fact[], deletes: FactPattern[]): Promise<BatchMutationResult> {
    let result!: BatchMutationResult;
    await this.transaction(async () => {
      result = await this.batchWithinTransaction(inserts, deletes);
    });
    return result;
  }

  async batchWithinTransaction(
    inserts: Fact[],
    deletes: FactPattern[],
    mode: IdentityAllocationMode = "allocate",
  ): Promise<BatchMutationResult> {
    const result = await this.mutate(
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
    await this.refreshCompactCapabilities();
    return result;
  }

  /** Own the SQL transaction so cached registry and layout changes roll back with storage.
   * Stores must use this boundary for caller-owned mutations. All writes to the
   * compact registry and fact schema must go through this store instance.
   */
  async transaction<R>(
    fn: (context: SQLiteTransactionContextAsync<Adapter>) => Promise<R>,
  ): Promise<R> {
    let result!: R;
    let restore: (() => void) | undefined;
    try {
      await this.adapter.transaction(async () => {
        const snapshot = this.compactState.snapshot;
        const capabilities = this.compactCapabilities;
        const physical = this.capabilities;
        const layoutKey = this.layoutKey;
        restore = () => {
          this.compactState.snapshot = snapshot;
          this.compactCapabilities = capabilities;
          this.capabilities = physical;
          this.layoutKey = layoutKey;
        };
        this.transactionDepth++;
        try {
          const bound = createSqliteTransactionContext(this.adapter);
          try {
            result = await fn(bound.context as SQLiteTransactionContextAsync<Adapter>);
          } finally {
            bound.release();
          }
        } finally {
          this.transactionDepth--;
        }
      });
    } catch (error) {
      restore?.();
      throw error;
    }
    return result;
  }

  async reclaimMaintainedClosures(): Promise<number> {
    const release = this.operationLeases.beginReclamation();
    if (!release) {
      this.reclamationRequested = true;
      return 0;
    }
    this.reclamationRequested = false;
    try {
      let dropped = 0;
      await this.transaction(async () => {
        dropped = await this.run(reclaimMaintainedClosures(await this.getCapabilities()));
        await this.refreshCompactCapabilities();
      });
      return dropped;
    } finally {
      release();
    }
  }

  async buildMaintainedClosure(
    graph: MaintainedClosureGraph,
    budget?: MaintainedClosureBuildBudget,
  ): Promise<MaintainedClosureCapability> {
    let result!: MaintainedClosureCapability;
    await this.transaction(async () => {
      result = await this.buildMaintainedClosureWithinTransaction(graph, budget);
    });
    return result;
  }

  async buildMaintainedClosureWithinTransaction(
    graph: MaintainedClosureGraph,
    budget?: MaintainedClosureBuildBudget,
  ): Promise<MaintainedClosureCapability> {
    const result = await this.run(
      buildMaintainedClosure(graph, await this.getCapabilities(), budget),
    );
    await this.refreshCompactCapabilities();
    return result;
  }

  async reconcileMaintainedClosuresWithinTransaction(
    graphs: readonly MaintainedClosureGraph[],
    budget?: MaintainedClosureBuildBudget,
  ): Promise<void> {
    if (!this.transactionDepth) throw Error("Reconciliation requires an owning store transaction");
    await this.run(reconcileMaintainedClosures(graphs, await this.getCapabilities(), budget));
    await this.refreshCompactCapabilities();
  }

  async getMaintainedClosureEntries(): Promise<readonly MaintainedClosureCapability[]> {
    return await this.run(readMaintainedClosures(await this.getCapabilities(), true));
  }

  /** The caller owns the outer store transaction and supplies complete restored inputs. */
  async restoreWithinTransaction(fn: () => Promise<void>): Promise<void> {
    if (!this.transactionDepth || this.closureSuspended)
      throw Error("Restoration requires an owning store transaction");
    const entries = await this.getMaintainedClosureEntries();
    await this.run(disableMaintainedClosures(await this.getCapabilities()));
    await this.refreshCompactCapabilities();
    this.closureSuspended = true;
    try {
      await fn();
      await this.run(rebuildMaintainedClosures(entries, await this.getCapabilities()));
      await this.refreshCompactCapabilities();
    } finally {
      this.closureSuspended = false;
    }
  }

  private async mutate<T>(
    program: SplitProgram<T>,
    candidates?: { inserts: readonly Fact[]; deletes: readonly FactPattern[] },
  ): Promise<T> {
    return await this.run(
      this.closureSuspended
        ? program
        : maintainClosureMutation(
            await this.getCapabilities(),
            program,
            this.compactState,
            candidates,
          ),
    );
  }

  private async refreshCompactCapabilities(): Promise<void> {
    await this.readCompactCapabilities();
  }

  private async readCompactCapabilities(): Promise<StoreCapabilities> {
    const layout = await this.run(compactLayout("split-table", this.capabilities?.layout));
    const key = JSON.stringify(layout);
    if (!this.capabilities || this.layoutKey !== key) {
      this.capabilities = await readSqliteCapabilitiesAsync(this.adapter, layout);
      this.layoutKey = key;
    }
    const physical = this.capabilities;
    const identityCodec = await this.getIdentityCodecSnapshot();
    const maintainedClosures = await this.run(readMaintainedClosures({ identityCodec }));
    const keyWithCodec = JSON.stringify([physical.key, identityCodec, maintainedClosures]);
    if (this.compactCapabilities?.key === keyWithCodec) return this.compactCapabilities;
    return (this.compactCapabilities = Object.freeze({
      ...physical,
      identityCodec,
      maintainedClosures,
      key: keyWithCodec,
    }));
  }

  private async run<T>(program: SplitProgram<T>): Promise<T> {
    let step = program.next();
    while (!step.done) {
      const operation = step.value;
      let rows: Record<string, unknown>[] = [];
      let affected = 0;
      if (operation.kind === "ddl") {
        await this.adapter.execMulti(operation.sql);
      } else if (operation.kind === "exec") {
        affected = await this.adapter.exec(operation.sql, ...(operation.params ?? []));
      } else {
        rows = await this.adapter.query(operation.sql, ...(operation.params ?? []));
        affected = rows.length;
      }
      if (operation.tableChange) {
        const { table, kind } = operation.tableChange;
        await this.adapter.recordTableChange?.({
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
