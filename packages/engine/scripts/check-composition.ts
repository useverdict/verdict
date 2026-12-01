import {
  createSqliteEngine,
  createSqliteEngineAsync,
  SqliteSplitFactStore,
  SqliteFactStore,
  SqliteFactStoreAsync,
  SqliteSplitFactStoreAsync,
  type SQLiteAdapter,
  type SqlAdapterAsync,
  partitionStaticFacts,
  type BoundQuery,
  type Query,
  type ProgramRuntime,
  type Rule,
} from "@useverdict/engine";
import { NodeSqliteAdapter } from "@useverdict/engine/sqlite";
import {
  compileProgram,
  createMaintainedClosureAnalysis,
  deriveSemanticCacheIdentity,
  specializeSource,
  specializeExecutionSource,
  lowerRelationalBaseline,
  flattenProgramImplications,
  assembleRelationalExecutable,
  renderSqlitePhysical,
  createRelationalLowering,
  type SqlLowering,
  type DeriveSqlCacheIdentity,
  type RelationalPlan,
} from "@useverdict/engine/internal";
import {
  createCheckPreparation,
  createProofPreparation,
  createCheckEvaluation,
  createProofEvaluation,
  createCheckEvaluationAsync,
  createProofEvaluationAsync,
  createSourceSelectionCache,
  shareCheckSource,
  type CheckPreparation,
  type ProofPreparation,
  type DecisionInput,
  createSqlitePreparationContext,
  sqlitePreparationBackend,
  createSemanticPlanPreparation,
  createSemanticPreparation,
  createSqlLowering,
  createExecutablePreparation,
  createSemanticPreparationCache,
  createSqlLoweringCache,
  bindPreparedSql,
  executePrepared,
  executePreparedAsync,
  decodePrepared,
  isFailure,
  type SqlRuntimeInput,
  type ExecutionOutcome,
} from "@useverdict/engine/internal";
import {
  captureProgram,
  captureBoundQuery,
  captureBoundQueryAsync,
  checkProgramQuery,
  queryProgram,
  checkProgramQueryAsync,
  proveProgramQuery,
  proveProgramQueryAsync,
  type ProgramOperationContext,
} from "@useverdict/engine/internal";

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}
const identity = (id: string) => ({ kind: "identity" as const, type: "User", id });
const variable = { kind: "variable" as const, name: "actor" };
const rules: Rule[] = [
  {
    head: { name: "p", terms: [variable] },
    body: { kind: "predicate", predicate: { name: "source", terms: [variable] } },
  },
];
const query = (id: string): BoundQuery => ({ name: "p", terms: [identity(id)] });

for (const cacheSemantic of [false, true]) {
  for (const cacheSql of [false, true]) {
    const adapter = new NodeSqliteAdapter();
    try {
      const store = new SqliteSplitFactStore(adapter);
      store.insert({ name: "source", terms: [identity("alice")] });
      store.insert({ name: "source", terms: [identity("bob")] });
      const policy = captureProgram(
        compileProgram({ ...partitionStaticFacts({ rules }).program, programId: "consumer" }),
      );
      const counts = { specialization: 0, lowering: 0, insertedPass: 0, sql: 0 };
      const log: string[] = [];
      const sourceCache = createSourceSelectionCache(policy);
      const selectSource = shareCheckSource(sourceCache.select);
      const specialize = (
        policy: Parameters<typeof specializeSource>[0],
        input: Parameters<typeof specializeSource>[1],
      ) => {
        counts.specialization++;
        const source = selectSource(policy, input);
        return source.kind === "ok" ? specializeExecutionSource(source.plan) : source;
      };
      const originalIdentity = createRelationalLowering("B0", {
        enumeration: "public-bag",
      }).deriveSqlCacheIdentity;
      const deriveSqlCacheIdentity: DeriveSqlCacheIdentity = (plan, capabilities, codec) => {
        const result = originalIdentity(plan, capabilities, codec);
        return result.kind === "ok"
          ? {
              ...result,
              identity: {
                ...result.identity,
                renderer: result.identity.renderer + "/consumer-physical-v1",
              },
            }
          : result;
      };
      const insertedPass = (plan: RelationalPlan): RelationalPlan => {
        counts.insertedPass++;
        log.push("relational-pass");
        return plan;
      };
      // This composition replaces physical optimization and inserts a relational pass.
      const lower: SqlLowering = (plan, capabilities, codec) => {
        counts.lowering++;
        const baseline = lowerRelationalBaseline(plan, "public-bag");
        const relational = insertedPass(
          plan.proofSource ? baseline : flattenProgramImplications(baseline),
        );
        const physical = {
          relational,
          root: relational.root,
          omittedDefinition: null,
          materializedDefinitions: new Set<string>(),
        };
        const rendered = renderSqlitePhysical(physical, capabilities, codec);
        const result = deriveSqlCacheIdentity(plan, capabilities, codec);
        if (result.kind !== "ok") return result;
        return {
          kind: "ok",
          executable: assembleRelationalExecutable(plan, relational, rendered, {
            candidate: result.identity.candidate,
            renderer: result.identity.renderer,
            recursion: result.identity.recursion,
            rewrites: result.identity.rewrites,
            applications: [],
            rejectedGuards: [],
          }),
        };
      };
      const semanticProducer = createSemanticPlanPreparation({ specialize });
      const semanticCache = createSemanticPreparationCache(semanticProducer);
      const semantic = createSemanticPreparation(
        { deriveSemanticCacheIdentity },
        cacheSemantic ? semanticCache.prepare : semanticProducer,
      );
      const sqlProducer = createSqlLowering({ lower, backend: sqlitePreparationBackend });
      const sqlCache = createSqlLoweringCache(sqlProducer);
      const executable = createExecutablePreparation(
        { deriveSqlCacheIdentity },
        cacheSql ? sqlCache.prepare : sqlProducer,
      );
      const prepare = (input: SqlRuntimeInput) => {
        const context = createSqlitePreparationContext(input);
        if (isFailure(context)) return context;
        const selected = semantic(context);
        if (isFailure(selected)) return selected;
        const lowered = executable(selected);
        return isFailure(lowered) ? lowered : bindPreparedSql(lowered, sqlitePreparationBackend);
      };
      const loggedAdapter = {
        query(sql: string, ...parameters: unknown[]) {
          counts.sql++;
          log.push("sql");
          return adapter.query(sql, ...parameters);
        },
      };
      const evaluate = (input: SqlRuntimeInput): ExecutionOutcome => {
        const prepared = prepare(input);
        if (isFailure(prepared)) return prepared;
        const rows = executePrepared(loggedAdapter, prepared);
        return isFailure(rows) ? rows : decodePrepared(prepared, rows);
      };
      const checkPreparation = createCheckPreparation({
        semantic,
        executable,
        context: createSqlitePreparationContext,
        bind: (prepared) => bindPreparedSql(prepared, sqlitePreparationBackend),
      });
      const proofPreparation = createProofPreparation({
        semantic,
        executable,
        context: createSqlitePreparationContext,
        bind: (prepared) => bindPreparedSql(prepared, sqlitePreparationBackend),
      });
      const context: ProgramOperationContext = {
        policy,
        getCapabilities: () => store.getCapabilities(),
        check: createCheckEvaluation(checkPreparation, loggedAdapter),
        proof: createProofEvaluation(proofPreparation, loggedAdapter),
        evaluateQuery: evaluate,
      };
      assert(checkProgramQuery(context, query("alice")), "Check contract");
      const bob = checkProgramQuery(context, query("bob"));
      assert(bob, "Cached parameters rebind to Bob");
      assert(
        counts.specialization === (cacheSemantic ? 1 : 2),
        "Semantic cache independently selects reuse",
      );
      assert(counts.lowering === (cacheSql ? 1 : 2), "SQL cache independently selects reuse");
      assert(
        counts.insertedPass === counts.lowering && counts.sql === 2,
        "Pass and SQL execute at selected boundaries",
      );
      const missing = checkProgramQuery(context, query("missing"));
      assert(!missing, "Denial remains distinct from failure");
      const bindings = queryProgram(context, { name: "p", terms: [variable] });
      assert(bindings.length === 2, "Bindings contract");
      const proof = proveProgramQuery(context, query("alice"));
      assert(
        proof.result && proof.evidence !== null && proof.evidence.present.length === 1,
        "Complete evidence contract",
      );
      assert(
        sourceCache.stats().builds === 2,
        "Check and Proof reuse source selection; Bindings has its own source",
      );
      const beforeProofReuse = counts.lowering;
      const reboundProof = proveProgramQuery(context, query("bob"));
      assert(
        reboundProof.evidence !== null &&
          reboundProof.evidence.present[0].terms[0].kind === "identity" &&
          reboundProof.evidence.present[0].terms[0].id === "bob",
        "Proof binds current values after a Check populated shared caches",
      );
      assert(
        counts.lowering === beforeProofReuse + (cacheSql ? 0 : 1),
        "Proof retains its own executable entry in the shared SQL cache",
      );
      const asyncEvaluate = async (input: SqlRuntimeInput): Promise<ExecutionOutcome> => {
        const prepared = prepare(input);
        if (isFailure(prepared)) return prepared;
        const rows = await executePreparedAsync(
          { query: async (sql, ...parameters) => loggedAdapter.query(sql, ...parameters) },
          prepared,
        );
        return isFailure(rows) ? rows : decodePrepared(prepared, rows);
      };
      const asyncAdapter = {
        query: async (sql: string, ...parameters: unknown[]) =>
          loggedAdapter.query(sql, ...parameters),
      };
      const asynchronous = {
        ...context,
        getCapabilities: async () => store.getCapabilities(),
        check: createCheckEvaluationAsync(checkPreparation, asyncAdapter),
        proof: createProofEvaluationAsync(proofPreparation, asyncAdapter),
        evaluateQuery: asyncEvaluate,
      };
      const answer = await checkProgramQueryAsync(asynchronous, query("alice"));
      assert(answer, "Async Check composition");
      assert(
        (await proveProgramQueryAsync(asynchronous, query("alice"))).evidence !== null,
        "Async Proof composition",
      );
      const invalid = evaluate({
        policy,
        query: query("alice"),
        result: "check",
        capabilities: {
          ...store.getCapabilities(),
          key: store.getCapabilities().key + "/tiny-budget",
          limits: { ...store.getCapabilities().limits, maxSqlBytes: 1 },
        },
      });
      assert(invalid.kind === "unsupported", "Omitting caches retains capability validation");
      const before = counts.lowering;
      sqlCache.clear();
      proveProgramQuery(context, query("alice"));
      assert(
        counts.lowering === before + 1,
        "Clearing the shared SQL owner clears Proof retention",
      );
      checkProgramQuery(context, query("alice"));
      assert(counts.lowering === before + 2, "Clearing the same owner also clears Check retention");
      for (const asyncMode of [false, true]) {
        const captured: DecisionInput[] = [];
        let capabilityReads = 0;
        const check = (input: DecisionInput) => {
          captured.push(input);
          return context.check(input);
        };
        const proof = (input: DecisionInput) => {
          captured.push(input);
          return {
            kind: "incomplete" as const,
            code: "max-rows-exceeded",
            reason: "retryable Proof failure",
            diagnostics: [],
          };
        };
        const capturing = {
          ...context,
          check,
          proof,
          getCapabilities: () => {
            capabilityReads++;
            return store.getCapabilities();
          },
        };
        const request = asyncMode
          ? await captureBoundQueryAsync(
              {
                ...capturing,
                check: async (input) => check(input),
                proof: async (input) => proof(input),
                getCapabilities: async () => capturing.getCapabilities(),
              },
              query("alice"),
            )
          : captureBoundQuery(capturing, query("alice"));
        let failed = false;
        try {
          await request.proof();
        } catch (error) {
          failed = error instanceof Error && error.message === "retryable Proof failure";
        }
        assert(failed, "Captured Proof reports its failure without retrying");
        assert(
          await request.check(),
          "A caller may explicitly select captured Check after Proof fails",
        );
        assert(
          captured.length === 2 && captured[0] === captured[1] && capabilityReads === 1,
          "Explicit operations reuse the captured request and capabilities",
        );
      }
      assert(
        log.includes("relational-pass") && log.includes("sql"),
        "Decorators observe their selected stages",
      );
    } finally {
      adapter.close();
    }
  }
}
console.log(
  "Public composition consumer passed: independent caches, pass substitution, sync/async operations and failures.",
);

function checkPathTypes(check: CheckPreparation, proof: ProofPreparation): void {
  // @ts-expect-error A Check executable cannot satisfy Proof preparation.
  const wrongProof: ProofPreparation = check;
  // @ts-expect-error A Proof executable cannot satisfy Check preparation.
  const wrongCheck: CheckPreparation = proof;
  void wrongProof;
  void wrongCheck;
}
void checkPathTypes;

function checkPublicOperationTypes(
  evaluation: ProgramRuntime,
  query: Query,
  bound: BoundQuery,
): void {
  const decision: boolean = evaluation.check(bound);
  const bindings: import("@useverdict/engine").BindingsResult = evaluation.query(query);
  const proof: import("@useverdict/engine").ProofResult = evaluation.prove(bound);
  // @ts-expect-error A possibly unbound query cannot enter Check.
  evaluation.check(query);
  // @ts-expect-error A possibly unbound query cannot enter Proof.
  evaluation.prove(query);
  void decision;
  void bindings;
  void proof;
}
void checkPublicOperationTypes;

// Independently composed operations share the store lease contract with the facade.
{
  const adapter = new NodeSqliteAdapter();
  try {
    const store = new SqliteSplitFactStore(adapter);
    const variable = (name: string) => ({ kind: "variable" as const, name });
    const constant = (value: string) => ({ kind: "constant" as const, value });
    const atom = (name: string, ...terms: Rule["head"]["terms"]) => ({
      kind: "predicate" as const,
      predicate: { name, terms },
    });
    const head = { name: "path", terms: [variable("x"), variable("y")] };
    const policy = compileProgram({
      programId: "composition-closure",
      rules: [
        { head, body: atom("edge", variable("x"), variable("y")) },
        {
          head,
          body: {
            kind: "and",
            conditions: [
              atom("edge", variable("x"), variable("z")),
              atom("path", variable("z"), variable("y")),
            ],
          },
        },
      ],
    });
    store.insert({ name: "edge", terms: [constant("a"), constant("b")] });
    store.buildMaintainedClosure(createMaintainedClosureAnalysis(policy).graphs[0]);
    const { createSqlPreparationStages, withOperationLeaseAsync } =
      await import("@useverdict/engine/internal");
    const { specialize } = await import("@useverdict/engine/internal");
    const stages = createSqlPreparationStages({
      cacheMode: "both",
      compileProgram,
      specialize,
      deriveSemanticCacheIdentity,
      ...createRelationalLowering("B0", { maintainedClosure: "persisted-witness-v1" }),
    });
    const context = {
      policy,
      getCapabilities: () => store.getCapabilities(),
      acquireOperationLease: store.acquireOperationLease,
      check: createCheckEvaluation(createCheckPreparation(stages), adapter),
      proof: createProofEvaluation(createProofPreparation(stages), adapter),
    };
    const query: BoundQuery = { name: "path", terms: [constant("a"), constant("b")] };
    assert(proveProgramQuery(context, query).result, "Independent maintained Proof succeeds");
    assert(checkProgramQuery(context, query), "Independent maintained Check agrees");
    const captured = captureBoundQuery(context, query);
    await withOperationLeaseAsync(store, async () => {
      store.buildMaintainedClosure(createMaintainedClosureAnalysis(policy).graphs[0]);
      assert(store.reclaimMaintainedClosures() === 0, "Leased generations cannot be reclaimed");
    });
    assert(
      adapter.query("SELECT name FROM sqlite_master WHERE name='verdict_closure_1'").length === 0,
      "Requested retirement cleanup completes after the last lease releases",
    );
    assert(
      store.reclaimMaintainedClosures() === 0,
      "Completed retirement cleanup leaves no tables to reclaim",
    );
    assert(
      captured.proof().result && captured.check(),
      "Idle captured operations refresh reclaimed capabilities",
    );
  } finally {
    adapter.close();
  }
}

/** Compile-only assertions verify connection selection through built package declarations. */
function sqliteConnectionTypes(sync: SQLiteAdapter, async: SqlAdapterAsync) {
  new SqliteFactStore(sync, { conn: sync });
  new SqliteSplitFactStore(sync, { conn: sync });
  SqliteFactStoreAsync.create(async, { conn: async });
  SqliteSplitFactStoreAsync.create(async, { conn: async });
  // @ts-expect-error SQLite stores cannot join caller-owned transactions.
  new SqliteFactStore(sync, { tx: sync });
  // @ts-expect-error Split SQLite stores cannot join caller-owned transactions.
  new SqliteSplitFactStore(sync, { tx: sync });
  // @ts-expect-error Async SQLite stores cannot join caller-owned transactions.
  SqliteFactStoreAsync.create(async, { tx: async });
  // @ts-expect-error Async split SQLite stores cannot join caller-owned transactions.
  SqliteSplitFactStoreAsync.create(async, { tx: async });
  // @ts-expect-error conn and tx cannot be supplied together.
  new SqliteFactStore(sync, { conn: sync, tx: sync });
}
void sqliteConnectionTypes;

/** Compile-only checks preserve native handle inference and exclude lifecycle methods. */
function transactionContextTypes(
  native: NodeSqliteAdapter,
  sync: SQLiteAdapter,
  async: SqlAdapterAsync,
) {
  const engine = createSqliteEngine({ adapter: native });
  const result: number = engine.store.transaction(({ tx, sql }) => {
    tx.prepare("SELECT 1");
    sql.query("SELECT 1");
    // @ts-expect-error The transaction SQL interface cannot close the connection.
    sql.close();
    // @ts-expect-error Nested transactions are outside the SQL callback protocol.
    sql.transaction(() => {});
    return 1;
  });
  void result;
  // @ts-expect-error Synchronous transactions reject asynchronous callbacks.
  engine.store.transaction(async () => 1);
  createSqliteEngine({ adapter: sync }).store.transaction((context) => {
    context.sql.exec("SELECT 1");
    // @ts-expect-error Generic adapters do not promise native handles.
    const { tx } = context;
    void tx;
  });
  void createSqliteEngineAsync({ adapter: async }).then((engine) => {
    const result: Promise<string> = engine.store.transaction(async ({ sql }) => {
      await sql.query("SELECT 1");
      return "done";
    });
    return result;
  });
}
void transactionContextTypes;
