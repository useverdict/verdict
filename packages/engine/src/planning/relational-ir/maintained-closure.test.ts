import { createMaintainedClosureAnalysis } from "../goal-ir/maintained-closure.js";
import { contextCapabilities } from "../../evaluation/program-operations.js";
import { expect, it } from "vitest";
import { NodeSqliteAdapter } from "../../store/node-adapter.js";
import { SqliteFactStore } from "../../store/sqlite.js";
import { SqliteSplitFactStore } from "../../store/sqlite-split.js";
import { compileProgram, specialize, deriveSemanticCacheIdentity } from "../goal-ir/index.js";
import { createSqlRuntime } from "../experiments/execute.js";
import { createRelationalLowering } from "../experiments/relational.js";
import { validateSuccessfulEvidence } from "../../../../../test/test-fixtures/src/compiler/successful-evidence.js";
import { constant, type Rule, type Fact, type Condition } from "../../types.js";
const v = (name: string) => ({ kind: "variable" as const, name });
const atom = (name: string, ...terms: Rule["head"]["terms"]): Condition => ({
  kind: "predicate",
  predicate: { name, terms },
});
const rules: Rule[] = [
  { head: { name: "path", terms: [v("x"), v("y")] }, body: atom("edge", v("x"), v("y")) },
  {
    head: { name: "path", terms: [v("x"), v("y")] },
    body: { kind: "and", conditions: [atom("edge", v("x"), v("z")), atom("path", v("z"), v("y"))] },
  },
];
const fact = (name: string, ...values: string[]): Fact => ({ name, terms: values.map(constant) });
it.each([
  ["unified", SqliteFactStore],
  ["split", SqliteSplitFactStore],
] as const)("recovers source evidence through persisted predecessors (%s)", (_layout, Store) => {
  const adapter = new NodeSqliteAdapter();
  try {
    const store = new Store(adapter);
    const facts = [
      fact("edge", "a", "b"),
      fact("edge", "a", "c"),
      fact("edge", "b", "d"),
      fact("edge", "c", "d"),
      fact("edge", "d", "a"),
      fact("path", "d", "terminal"),
      fact("edge", "self", "self"),
    ];
    store.batch(facts, []);
    const policy = compileProgram({ programId: "closure-proof", rules });
    store.buildMaintainedClosure(createMaintainedClosureAnalysis(policy).graphs[0], {});
    const lowering = createRelationalLowering("B0", {
      maintainedClosure: "persisted-witness-v1",
      verifyPlan: true,
    } as Parameters<typeof createRelationalLowering>[1]);
    const sql: string[] = [];
    const runtime = createSqlRuntime({
      compileProgram,
      specialize,
      deriveSemanticCacheIdentity,
      ...lowering,
      adapter: {
        query(statement, ...params) {
          sql.push(statement);
          return adapter.query(statement, ...params);
        },
      },
      cacheMode: "both",
    });
    for (const [start, target] of [
      ["a", "d"],
      ["a", "a"],
      ["a", "terminal"],
      ["a", "missing"],
      ["self", "self"],
      ["d", "terminal"],
    ]) {
      const query = { name: "path", terms: [constant(start), constant(target)] };
      const capabilities = store.getCapabilities();
      const result = runtime.evaluate({ policy, query, result: "proof", capabilities });
      expect(result, JSON.stringify(result)).toMatchObject({
        kind: "success",
        answer: { kind: "proof", value: target !== "missing" },
      });
      if (target !== "missing" && result.kind === "success" && result.answer.kind === "proof") {
        expect(
          validateSuccessfulEvidence({
            rules,
            facts,
            query,
            evidence: result.answer.evidence!,
            limits: { maxIterations: 100, maxTuples: 10000 },
          }),
        ).toMatchObject({ kind: "valid" });
      }
      expect(sql.at(-1)).toContain("closure_predecessors");
      expect(runtime.evaluate({ policy, query, result: "check", capabilities })).toMatchObject({
        kind: "success",
        answer: { kind: "boolean", value: target !== "missing" },
      });
      expect(sql.at(-1)).not.toContain("closure_predecessors");
      expect(sql.at(-1)).toContain("verdict_closure_1");
    }
  } finally {
    adapter.close();
  }
});

it("rejects corrupted witnesses instead of returning denial or complete evidence", () => {
  const adapter = new NodeSqliteAdapter();
  try {
    const store = new SqliteFactStore(adapter);
    store.batch([fact("edge", "a", "b"), fact("edge", "b", "c"), fact("edge", "a", "x")], []);
    const policy = compileProgram({ programId: "corrupt", rules });
    store.buildMaintainedClosure(createMaintainedClosureAnalysis(policy).graphs[0], {});
    const capabilities = store.getCapabilities();
    const runtime = createSqlRuntime({
      compileProgram,
      specialize,
      deriveSemanticCacheIdentity,
      ...createRelationalLowering("B0", { maintainedClosure: "persisted-witness-v1" }),
      adapter,
      cacheMode: "both",
    });
    const query = { name: "path", terms: [constant("a"), constant("c")] };
    for (const predecessor of ["absent", "c", "x"]) {
      adapter.exec(
        "UPDATE verdict_closure_1 SET predecessor_val=? WHERE source_val='a' AND target_val='c'",
        predecessor,
      );
      expect(
        runtime.evaluate({ policy, query, result: "proof", capabilities }),
        predecessor,
      ).toMatchObject({ kind: "execution-error" });
    }
  } finally {
    adapter.close();
  }
});

it("guards disabled tables in the statement and excludes request-local closure inputs", () => {
  const adapter = new NodeSqliteAdapter();
  try {
    const store = new SqliteFactStore(adapter);
    store.batch([fact("edge", "a", "b"), fact("edge", "b", "c")], []);
    const policy = compileProgram({ programId: "guard", rules });
    store.buildMaintainedClosure(createMaintainedClosureAnalysis(policy).graphs[0], {});
    const capabilities = store.getCapabilities();
    const sql: string[] = [];
    const runtime = createSqlRuntime({
      compileProgram,
      specialize,
      deriveSemanticCacheIdentity,
      ...createRelationalLowering("B0", { maintainedClosure: "persisted-witness-v1" }),
      adapter: {
        query(statement, ...params) {
          sql.push(statement);
          return adapter.query(statement, ...params);
        },
      },
      cacheMode: "both",
    });
    adapter.exec("UPDATE verdict_closure_catalog SET state='disabled'");
    adapter.exec("DELETE FROM verdict_closure_1");
    const query = { name: "path", terms: [constant("a"), constant("c")] };
    expect(runtime.evaluate({ policy, query, result: "proof", capabilities })).toMatchObject({
      kind: "success",
      answer: { kind: "proof", value: true },
    });
    expect(sql).toHaveLength(1);
    const local = contextCapabilities(capabilities, [fact("path", "c", "local")]);
    expect(
      runtime.evaluate({
        policy,
        query: { ...query, terms: [constant("a"), constant("local")] },
        result: "proof",
        capabilities: local,
      }),
    ).toMatchObject({ kind: "success", answer: { kind: "proof", value: true } });
    expect(sql.at(-1)).not.toContain("verdict_closure_1");
  } finally {
    adapter.close();
  }
});

it("requires an operation lease provider when the facade selects maintained closures", async () => {
  const { createSqliteProgramEvaluation } = await import("../../sql-engine.js");
  const adapter = new NodeSqliteAdapter();
  try {
    const store = new SqliteFactStore(adapter);
    expect(() =>
      createSqliteProgramEvaluation(
        { rules },
        { adapter, getCapabilities: () => store.getCapabilities() },
        { maintainedClosure: "persisted-witness-v1" } as never,
      ),
    ).toThrow("operation lease provider");
  } finally {
    adapter.close();
  }
});

it.each(["unified", "split"])(
  "leases delayed operations and reacquires capabilities for idle captured handles (%s)",
  async (layout) => {
    const { createAsyncTestAdapter } = await import("../../testing/async-sqlite.js");
    const { SqliteFactStoreAsync } = await import("../../store/sqlite-async.js");
    const { SqliteSplitFactStoreAsync } = await import("../../store/sqlite-split-async.js");
    const { createSqliteProgramEvaluationAsync } = await import("../../sql-engine.js");
    const adapter = createAsyncTestAdapter();
    try {
      const store = await (
        layout === "unified" ? SqliteFactStoreAsync : SqliteSplitFactStoreAsync
      ).create(adapter);
      await store.batch([fact("edge", "a", "b"), fact("edge", "b", "c")], []);
      const policy = compileProgram({ programId: "lease", rules });
      const graph = createMaintainedClosureAnalysis(policy).graphs[0];
      await store.buildMaintainedClosure(graph, {});
      let delay: Promise<void> | undefined;
      let release!: () => void;
      const evaluator = createSqliteProgramEvaluationAsync(
        { rules },
        {
          adapter,
          acquireOperationLease: store.acquireOperationLease,
          async getCapabilities() {
            const capabilities = await store.getCapabilities();
            if (delay) await delay;
            return capabilities;
          },
        },
        { maintainedClosure: "persisted-witness-v1" },
      );
      const query = { name: "path", terms: [constant("a"), constant("c")] };
      const captured = await evaluator.captureBoundQuery(query);
      delay = new Promise<void>((resolve) => {
        release = resolve;
      });
      const pending = evaluator.prove(query);
      await store.buildMaintainedClosure(graph, {});
      expect(await store.reclaimMaintainedClosures()).toBe(0);
      release();
      delay = undefined;
      expect(await pending).toMatchObject({ result: true });
      expect(
        await adapter.query("SELECT name FROM sqlite_master WHERE name='verdict_closure_1'"),
      ).toEqual([]);
      expect(await captured.proof()).toMatchObject({ result: true });
      expect(await captured.check()).toBe(true);
    } finally {
      await adapter.close();
    }
  },
);

it("preserves fixed policy edges and recursive seeds with original source evidence", () => {
  const adapter = new NodeSqliteAdapter();
  try {
    const store = new SqliteFactStore(adapter);
    const facts = [fact("edge", "a", "b")];
    store.batch(facts, []);
    const sourceRules: Rule[] = [
      ...rules,
      { head: fact("edge", "b", "c") },
      { head: fact("path", "c", "terminal") },
    ];
    const policy = compileProgram({ programId: "fixed", rules: sourceRules });
    store.buildMaintainedClosure(createMaintainedClosureAnalysis(policy).graphs[0], {});
    const runtime = createSqlRuntime({
      compileProgram,
      specialize,
      deriveSemanticCacheIdentity,
      ...createRelationalLowering("B0", { maintainedClosure: "persisted-witness-v1" }),
      adapter,
      cacheMode: "both",
    });
    for (const target of ["c", "terminal"]) {
      const query = { name: "path", terms: [constant("a"), constant(target)] };
      const result = runtime.evaluate({
        policy,
        query,
        result: "proof",
        capabilities: store.getCapabilities(),
      });
      expect(result, JSON.stringify(result)).toMatchObject({
        kind: "success",
        answer: { kind: "proof", value: true },
      });
      if (result.kind === "success" && result.answer.kind === "proof")
        expect(
          validateSuccessfulEvidence({
            rules: sourceRules,
            facts,
            query,
            evidence: result.answer.evidence!,
            limits: { maxIterations: 100, maxTuples: 10000 },
          }),
        ).toMatchObject({ kind: "valid" });
    }
  } finally {
    adapter.close();
  }
});

it("follows the selected witness while preserving typed joins and unrelated recursion", () => {
  const adapter = new NodeSqliteAdapter();
  try {
    const store = new SqliteSplitFactStore(adapter);
    const sourceRules: Rule[] = [
      ...rules,
      {
        head: { name: "permission", terms: [v("u"), v("n")] },
        body: atom("grant", v("u"), v("n")),
      },
      {
        head: { name: "permission", terms: [v("u"), v("n")] },
        body: {
          kind: "and",
          conditions: [atom("parent", v("n"), v("p")), atom("permission", v("u"), v("p"))],
        },
      },
      {
        head: { name: "allow", terms: [v("u"), v("x"), v("y")] },
        body: {
          kind: "and",
          conditions: [atom("path", v("x"), v("y")), atom("permission", v("u"), v("y"))],
        },
      },
    ];
    const facts = [
      fact("edge", "a", "b"),
      fact("edge", "a", "c"),
      fact("edge", "b", "d"),
      fact("edge", "c", "d"),
      fact("parent", "d", "root"),
      fact("grant", "alice", "root"),
      { name: "edge", terms: [constant(1), constant("d")] },
    ];
    store.batch(facts, []);
    const policy = compileProgram({ programId: "mixed", rules: sourceRules });
    store.buildMaintainedClosure(createMaintainedClosureAnalysis(policy).graphs[0], {});
    adapter.exec(
      "UPDATE verdict_closure_1 SET predecessor_val='c' WHERE source_val='a' AND target_val='d'",
    );
    const sql: string[] = [];
    const runtime = createSqlRuntime({
      compileProgram,
      specialize,
      deriveSemanticCacheIdentity,
      ...createRelationalLowering("B0", {
        maintainedClosure: "persisted-witness-v1",
        verifyPlan: true,
      }),
      adapter: {
        query(statement, ...params) {
          sql.push(statement);
          return adapter.query(statement, ...params);
        },
      },
      cacheMode: "both",
    });
    for (const start of [constant("a"), constant(1), constant("1")]) {
      const query = { name: "allow", terms: [constant("alice"), start, constant("d")] };
      const result = runtime.evaluate({
        policy,
        query,
        result: "proof",
        capabilities: store.getCapabilities(),
      });
      expect(result, JSON.stringify(result)).toMatchObject({
        kind: "success",
        answer: { kind: "proof", value: start.value !== "1" },
      });
      if (result.kind === "success" && result.answer.kind === "proof" && result.answer.value) {
        expect(
          validateSuccessfulEvidence({
            rules: sourceRules,
            facts,
            query,
            evidence: result.answer.evidence!,
            limits: { maxIterations: 100, maxTuples: 10000 },
          }),
        ).toMatchObject({ kind: "valid" });
        if (start.value === "a") {
          const used = result.answer
            .evidence!.nodes.filter((node) => node.claim.kind === "fact")
            .map((node) => JSON.stringify(node.claim));
          expect(used.some((entry) => entry.includes('"value":"c"'))).toBe(true);
          expect(used.some((entry) => entry.includes('"value":"b"'))).toBe(false);
        }
      }
      expect(sql.at(-1)).toContain("closure_predecessors");
      expect(sql.at(-1)).not.toContain("magic:");
    }
  } finally {
    adapter.close();
  }
});

it("uses the selected binary closure seeds when a unary predicate shares its name", () => {
  const adapter = new NodeSqliteAdapter();
  try {
    const store = new SqliteFactStore(adapter);
    const sourceRules: Rule[] = [
      { head: { name: "path", terms: [v("x")] }, body: atom("enabled", v("x")) },
      ...rules,
      {
        head: { name: "allow", terms: [v("x"), v("y")] },
        body: { kind: "and", conditions: [atom("path", v("x")), atom("path", v("x"), v("y"))] },
      },
    ];
    const facts = [fact("enabled", "a"), fact("edge", "a", "b"), fact("path", "b", "terminal")];
    store.batch(facts, []);
    const policy = compileProgram({ programId: "overloaded-closure", rules: sourceRules });
    store.buildMaintainedClosure(createMaintainedClosureAnalysis(policy).graphs[0], {});
    const query = { name: "allow", terms: [constant("a"), constant("terminal")] };
    for (const maintainedClosure of [undefined, "persisted-witness-v1"] as const) {
      const runtime = createSqlRuntime({
        compileProgram,
        specialize,
        deriveSemanticCacheIdentity,
        ...createRelationalLowering("B0", { maintainedClosure }),
        adapter,
        cacheMode: "both",
      });
      const capabilities = store.getCapabilities();
      expect(runtime.evaluate({ policy, query, result: "check", capabilities })).toMatchObject({
        kind: "success",
        answer: { kind: "boolean", value: true },
      });
      const proof = runtime.evaluate({ policy, query, result: "proof", capabilities });
      expect(proof).toMatchObject({ kind: "success", answer: { kind: "proof", value: true } });
      if (proof.kind === "success" && proof.answer.kind === "proof")
        expect(
          validateSuccessfulEvidence({
            rules: sourceRules,
            facts,
            query,
            evidence: proof.answer.evidence!,
            limits: { maxIterations: 100, maxTuples: 10000 },
          }),
        ).toMatchObject({ kind: "valid" });
    }
  } finally {
    adapter.close();
  }
});

it("keeps a disabled graph unavailable when retirement crosses a captured proof", async () => {
  const { createAsyncTestAdapter } = await import("../../testing/async-sqlite.js");
  const { SqliteSplitFactStoreAsync } = await import("../../store/sqlite-split-async.js");
  const { createSqliteProgramEvaluationAsync } = await import("../../sql-engine.js");
  const adapter = createAsyncTestAdapter();
  try {
    const store = await SqliteSplitFactStoreAsync.create(adapter);
    await store.batch([fact("edge", "a", "b"), fact("edge", "b", "c")], []);
    const graph = createMaintainedClosureAnalysis(
      compileProgram({ programId: "disabled-retirement", rules }),
    ).graphs[0];
    const built = await store.buildMaintainedClosure(graph, { maxEdges: 2 });
    let entered!: () => void, release!: () => void;
    const started = new Promise<void>((resolve) => {
      entered = resolve;
    });
    const held = new Promise<void>((resolve) => {
      release = resolve;
    });
    const evaluation = createSqliteProgramEvaluationAsync(
      { rules },
      {
        adapter,
        acquireOperationLease: store.acquireOperationLease,
        async getCapabilities() {
          const capabilities = await store.getCapabilities();
          entered();
          await held;
          return capabilities;
        },
      },
      { maintainedClosure: "persisted-witness-v1" },
    );
    const pending = evaluation.prove({ name: "path", terms: [constant("a"), constant("c")] });
    await started;
    await store.batch([fact("edge", "x", "y")], []);
    await store.transaction(() => store.reconcileMaintainedClosuresWithinTransaction([]));
    expect(await store.reclaimMaintainedClosures()).toBe(0);
    release();
    expect(await pending).toMatchObject({ result: true, evidence: {} });
    expect(await adapter.query("SELECT name FROM sqlite_master WHERE name=?", built.table)).toEqual(
      [],
    );
  } finally {
    await adapter.close();
  }
});
