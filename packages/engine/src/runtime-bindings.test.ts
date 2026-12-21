import { afterEach, expect, it, vi } from "vitest";
import { createSqliteProgramEvaluation, createSqliteProgramEvaluationAsync } from "./sql-engine.js";
import { NodeSqliteAdapter } from "./store/node-adapter.js";
import { SqliteFactStore } from "./store/sqlite.js";
import type { GroundTerm, Rule } from "./types.js";
const c = (value: string | number | bigint | boolean) => ({ kind: "constant" as const, value });
const v = (name: string) => ({ kind: "variable" as const, name });
const runtime = (name: string) => ({ kind: "runtime" as const, name });
let adapter: NodeSqliteAdapter;
afterEach(() => adapter?.close());
function fixture(rules: Rule[]) {
  adapter = new NodeSqliteAdapter();
  const store = new SqliteFactStore(adapter);
  return {
    store,
    evaluation: createSqliteProgramEvaluation(
      { rules },
      { adapter, getCapabilities: () => store.getCapabilities() },
    ),
  };
}
it("discovers missing runtime inputs before a negated fact can authorize", () => {
  const { evaluation } = fixture([
    {
      head: { name: "allowed", terms: [] },
      body: {
        kind: "not",
        condition: { kind: "predicate", predicate: { name: "blocked", terms: [runtime("actor")] } },
      },
    },
  ]);
  expect(evaluation.runtimeDependencies({ name: "allowed", terms: [] })).toEqual(["actor"]);
  expect(() => evaluation.check({ name: "allowed", terms: [] })).toThrow(/actor/);
  expect(
    evaluation.check({ name: "allowed", terms: [] }, { runtimeBindings: { actor: c("alice") } }),
  ).toBe(true);
});
it("captures generic ground values in repeated terms and request proof evidence", () => {
  const { evaluation } = fixture([
    {
      head: { name: "value", terms: [v("x")] },
      body: { kind: "predicate", predicate: { name: "eq", terms: [v("x"), runtime("input")] } },
    },
  ]);
  for (const value of [
    c("hello"),
    c(true),
    c(9223372036854775807n),
    { kind: "identity", type: "User", id: "alice" },
  ] as GroundTerm[]) {
    const options = { runtimeBindings: { input: value } };
    expect(evaluation.query({ name: "value", terms: [v("x")] }, options)).toEqual([{ x: value }]);
    expect(evaluation.prove({ name: "value", terms: [value] }, options)).toMatchObject({
      result: true,
      evidence: { scope: "request" },
    });
  }
});
it("resolves direct query runtime terms without retaining their values", () => {
  const { evaluation, store } = fixture([]);
  for (const value of [c("a"), c("b")]) {
    expect(
      evaluation.check(
        { name: "eq", terms: [runtime("input"), value] },
        { runtimeBindings: { input: value } },
      ),
    ).toBe(true);
    store.insert({ name: "value", terms: [value] });
    expect(
      evaluation.prove(
        { name: "value", terms: [runtime("input")] },
        { runtimeBindings: { input: value } },
      ),
    ).toMatchObject({
      evidence: { scope: "request" },
      context: { runtimeBindings: { input: value } },
    });
  }
});
it("copies async runtime input before capability discovery", async () => {
  const { store } = fixture([
    {
      head: { name: "value", terms: [v("x")] },
      body: { kind: "predicate", predicate: { name: "eq", terms: [v("x"), runtime("input")] } },
    },
  ]);
  const evaluation = createSqliteProgramEvaluationAsync(
    {
      rules: [
        {
          head: { name: "value", terms: [v("x")] },
          body: { kind: "predicate", predicate: { name: "eq", terms: [v("x"), runtime("input")] } },
        },
      ],
    },
    {
      adapter: { query: async (sql, ...params) => adapter.query(sql, ...params) },
      getCapabilities: async () => store.getCapabilities(),
    },
  );
  const options = { runtimeBindings: { input: c("original") } };
  const pending = evaluation.query({ name: "value", terms: [v("x")] }, options);
  options.runtimeBindings.input = c("changed");
  expect(await pending).toEqual([{ x: c("original") }]);
});

it("requires every reachable alternative but not unrelated policy inputs", () => {
  const { evaluation, store } = fixture([
    {
      head: { name: "allowed", terms: [c("read")] },
      body: { kind: "predicate", predicate: { name: "grant", terms: [c("read")] } },
    },
    {
      head: { name: "allowed", terms: [c("read")] },
      body: { kind: "predicate", predicate: { name: "eq", terms: [runtime("actor"), c("alice")] } },
    },
    { head: { name: "unrelated", terms: [runtime("secret")] } },
  ]);
  store.insert({ name: "grant", terms: [c("read")] });
  expect(evaluation.runtimeDependencies({ name: "allowed", terms: [c("read")] })).toEqual([
    "actor",
  ]);
  expect(() => evaluation.check({ name: "allowed", terms: [c("read")] })).toThrow(/actor/);
  expect(
    evaluation.check(
      { name: "allowed", terms: [c("read")] },
      { runtimeBindings: { actor: c("bob") } },
    ),
  ).toBe(true);
});
it("deduplicates and sorts required names and rejects invalid required values", () => {
  const { evaluation } = fixture([
    { head: { name: "pair", terms: [runtime("z"), runtime("a"), runtime("z")] } },
  ]);
  const query = { name: "pair", terms: [v("x"), v("y"), v("x")] };
  expect(evaluation.runtimeDependencies(query)).toEqual(["a", "z"]);
  expect(evaluation.query(query, { runtimeBindings: { a: c(true), z: c("z") } })).toEqual([
    { x: c("z"), y: c(true) },
  ]);
  expect(() => evaluation.query(query, { runtimeBindings: { a: c(1.5), z: c("z") } })).toThrow(
    /Invalid runtime binding 'a'/,
  );
});

it("rebinds request values without rebuilding source templates or changing SQL", () => {
  const { evaluation } = fixture([
    {
      head: { name: "value", terms: [v("x")] },
      body: { kind: "predicate", predicate: { name: "eq", terms: [v("x"), runtime("input")] } },
    },
  ]);
  const statements = vi.spyOn(adapter, "query");
  expect(
    evaluation.query(
      { name: "value", terms: [v("x")] },
      { runtimeBindings: { input: c("alpha") } },
    ),
  ).toEqual([{ x: c("alpha") }]);
  const builds = evaluation.dependencyCacheStats().sourceBuilds;
  const sql = statements.mock.calls.at(-1)![0];
  expect(
    evaluation.query({ name: "value", terms: [v("x")] }, { runtimeBindings: { input: c("beta") } }),
  ).toEqual([{ x: c("beta") }]);
  expect(evaluation.dependencyCacheStats().sourceBuilds).toBe(builds);
  expect(statements.mock.calls.at(-1)![0]).toBe(sql);
  expect(sql).not.toContain("alpha");
  expect(sql).not.toContain("beta");
});

it("compares full-width integer runtime bindings with stored integers", () => {
  const x = v("x");
  const { evaluation, store } = fixture([
    {
      head: { name: "matching", terms: [x] },
      body: {
        kind: "and",
        conditions: [
          { kind: "predicate", predicate: { name: "value", terms: [x] } },
          { kind: "predicate", predicate: { name: "eq", terms: [x, runtime("input")] } },
        ],
      },
    },
  ]);
  const values = [9007199254740992n, 9007199254740993n];
  for (const value of values) store.insert({ name: "value", terms: [c(value)] });
  for (const value of values) {
    expect(
      evaluation.query({ name: "matching", terms: [x] }, { runtimeBindings: { input: c(value) } }),
    ).toEqual([{ x: c(value) }]);
  }
});
