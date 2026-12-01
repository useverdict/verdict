import { afterEach, expect, it } from "vitest";
import { createSqliteProgramEvaluation, createSqliteProgramEvaluationAsync } from "./sql-engine.js";
import { NodeSqliteAdapter } from "./store/node-adapter.js";
import { SqliteFactStore } from "./store/sqlite.js";
import { SqliteSplitFactStore } from "./store/sqlite-split.js";
import { PositiveAuthorizationCache } from "./evaluation/positive-authorization-cache.js";
import { PatternAuthorizationCache } from "./evaluation/pattern-authorization-cache.js";
import type { Fact, Rule, BoundQuery } from "./types.js";
const c = (value: string | number | boolean) => ({ kind: "constant" as const, value });
const v = (name: string) => ({ kind: "variable" as const, name });
const rules: Rule[] = [
  {
    head: { name: "can_read", terms: [v("a"), v("b"), v("r")] },
    body: {
      kind: "and",
      conditions: [
        { kind: "predicate", predicate: { name: "grant", terms: [v("a"), v("b"), v("r")] } },
        {
          kind: "not",
          condition: { kind: "predicate", predicate: { name: "blocked", terms: [v("a")] } },
        },
      ],
    },
  },
];
let adapter: NodeSqliteAdapter;
afterEach(() => adapter?.close());
it("returns binding rows for a fully bound query", () => {
  adapter = new NodeSqliteAdapter();
  const store = new SqliteFactStore(adapter);
  const query = { name: "grant", terms: [c("alice"), c("read"), c("doc")] };
  store.insert(query);
  const evaluation = createSqliteProgramEvaluation(
    { rules },
    { adapter, getCapabilities: () => store.getCapabilities() },
  );
  expect(evaluation.query(query)).toEqual([{}]);
  expect(evaluation.query({ ...query, terms: [c("bob"), c("read"), c("doc")] })).toEqual([]);
});

it.each(["unified", "split"] as const)(
  "%s isolates typed request facts across all query operations",
  (layout) => {
    adapter = new NodeSqliteAdapter();
    const store =
      layout === "split" ? new SqliteSplitFactStore(adapter) : new SqliteFactStore(adapter);
    const evaluation = createSqliteProgramEvaluation(
      { rules },
      { adapter, getCapabilities: () => store.getCapabilities() },
    );
    const query = { name: "can_read", terms: [c(true), c("read"), c("doc")] };
    const grant = { name: "grant", terms: query.terms };
    const options = { contextFacts: [grant, grant] };
    expect(evaluation.check(query, options)).toBe(true);
    expect(evaluation.check({ ...query, terms: [c(1), c("read"), c("doc")] }, options)).toBe(false);
    expect(
      evaluation.check(query, {
        contextFacts: [{ name: "grant", terms: [c(1), c("read"), c("doc")] }],
      }),
    ).toBe(false);
    expect(
      evaluation.query({ ...query, terms: [v("actor"), c("read"), c("doc")] }, options),
    ).toEqual([{ actor: c(true) }]);
    expect(evaluation.prove(query, options)).toMatchObject({
      result: true,
      evidence: { scope: "request" },
    });

    const blocked = { contextFacts: [grant, { name: "blocked", terms: [c(true)] }] };
    expect(evaluation.check(query, blocked)).toBe(false);
    expect(evaluation.query(query, blocked)).toEqual([]);
    expect(evaluation.prove(query, blocked).result).toBe(false);

    expect(evaluation.check(query)).toBe(false);
    expect(evaluation.query(query)).toEqual([]);
    expect(evaluation.prove(query).result).toBe(false);

    expect(
      adapter.query(layout === "split" ? "SELECT * FROM fact_predicates" : "SELECT * FROM facts"),
    ).toEqual([]);
  },
);

it.each(["check", "query", "prove"] as const)(
  "captures and isolates asynchronous %s context before capability reads",
  async (operation) => {
    adapter = new NodeSqliteAdapter();
    const store = new SqliteFactStore(adapter);
    const evaluation = createSqliteProgramEvaluationAsync(
      { rules },
      {
        adapter: { query: async (sql, ...params) => adapter.query(sql, ...params) },
        getCapabilities: async () => store.getCapabilities(),
      },
    );
    const query: BoundQuery = { name: "can_read", terms: [c("alice"), c("read"), c("doc")] };
    const options = { contextFacts: [{ name: "grant", terms: [...query.terms] } as Fact] };
    const pending = evaluation[operation](query, options);
    query.name = "changed";
    options.contextFacts[0].terms[0] = c("changed");
    const cleanQuery = { name: "can_read", terms: [c("alice"), c("read"), c("doc")] };
    const [matched, missing] = await Promise.all([pending, evaluation[operation](cleanQuery)]);
    if (operation === "check") {
      expect(matched).toBe(true);
      expect(missing).toBe(false);
    } else if (operation === "query") {
      expect(matched).toEqual([{}]);
      expect(missing).toEqual([]);
    } else if (operation === "prove") {
      expect(matched).toMatchObject({ result: true, evidence: { scope: "request" } });
      expect(missing).toMatchObject({ result: false });
    }
  },
);

it.each(["check", "query", "prove"] as const)(
  "%s rejects invalid context facts even when unused",
  (operation) => {
    adapter = new NodeSqliteAdapter();
    const store = new SqliteFactStore(adapter);
    const evaluation = createSqliteProgramEvaluation(
      { rules },
      { adapter, getCapabilities: () => store.getCapabilities() },
    );
    const query = { name: "can_read", terms: [c("alice"), c("read"), c("doc")] };
    expect(() =>
      evaluation[operation](query, {
        contextFacts: [{ name: "unused", terms: [v("x")] }] as unknown as Fact[],
      }),
    ).toThrow(/ground/i);
    expect(() =>
      evaluation[operation](query, { contextFacts: [{ name: "unused", terms: [] }] }),
    ).toThrow(/one to three/i);
  },
);

it.each(["sync", "async"] as const)(
  "%s keeps context-backed proofs out of authorization caches",
  async (mode) => {
    adapter = new NodeSqliteAdapter();
    const store = new SqliteFactStore(adapter);
    const grant: Fact = { name: "grant", terms: [c("alice"), c("read"), c("doc")] };
    const query = { name: "can_read", terms: grant.terms };
    let contextFacts: Fact[] = [grant];
    const capabilities = () => ({
      ...store.getCapabilities(),
      key: JSON.stringify(contextFacts.map((fact) => [fact.name, fact.terms.length])),
      contextFacts,
    });
    const evaluation =
      mode === "sync"
        ? createSqliteProgramEvaluation({ rules }, { adapter, getCapabilities: capabilities })
        : createSqliteProgramEvaluationAsync(
            { rules },
            {
              adapter: { query: async (sql, ...params) => adapter.query(sql, ...params) },
              getCapabilities: async () => capabilities(),
            },
          );
    const cache = new PositiveAuthorizationCache();
    const granted = await evaluation.prove(query);
    expect(granted).toMatchObject({ result: true, evidence: { scope: "request" } });
    cache.admit("query", granted);
    expect(cache.get("query")).toBeUndefined();
    contextFacts = [];
    expect((await evaluation.prove(query)).result).toBe(false);

    store.insert(grant);
    contextFacts = [{ name: "blocked", terms: [c("other")] }];
    const absence = await evaluation.prove(query);
    expect(absence).toMatchObject({ result: true, evidence: { scope: "request" } });
    cache.admit("query", absence);
    expect(cache.get("query")).toBeUndefined();

    contextFacts = [{ name: "blocked", terms: [c("alice")] }];
    expect((await evaluation.prove(query)).result).toBe(false);
    const denial = new PatternAuthorizationCache(false);
    denial.admit("query", await evaluation.dependencies(query));
    expect(denial.get("query")).toBeUndefined();

    contextFacts = [{ name: "unrelated", terms: [c("value")] }];
    const stored = await evaluation.prove(query);
    expect(stored).toMatchObject({ result: true, evidence: { scope: "store" } });
    cache.admit("query", stored);
    expect(cache.get("query")).toBe(true);
  },
);
