import { describe, expect, it } from "vitest";
import type { ProofResult } from "../public-contract.js";
import { constant } from "../types.js";
import type { Fact, Query, Rule, Condition } from "../types.js";
import { NodeSqliteAdapter } from "../store/node-adapter.js";
import { SqliteFactStore } from "../store/sqlite.js";
import { createSqliteProgramEvaluation } from "../sql-engine.js";
import { PositiveAuthorizationCache } from "./positive-authorization-cache.js";

const fact = (value: string | number | bigint | boolean): Fact => ({
  name: "member",
  terms: [{ kind: "constant", value }],
});
const proof = (present: Fact[], absent: Fact[] = []): ProofResult => ({
  result: true,
  evidence: { scope: "store", trace: { roots: [], nodes: [] }, present, absent },
  context: {
    programId: "policy",
    query: { name: "allow", terms: [] },
    executionScope: { kind: "statement" },
  },
});

describe("proof cache storage", () => {
  it.each(["inserted", "deleted"] as const)(
    "invalidates coarse evidence on %s facts but preserves empty deltas and unrelated exact proofs",
    (mutation) => {
      const cache = new PositiveAuthorizationCache();
      const result = proof([fact("support")]);
      if (result.evidence === null) throw Error("Expected complete proof");
      cache.admit("coarse", {
        ...result,
        evidence: { ...result.evidence, invalidation: "coarse" },
      });
      cache.admit("exact", proof([fact("support")]));
      cache.evict({ inserted: [], deleted: [] });
      expect(cache.get("coarse")).toBe(true);
      expect(cache.stats()).toMatchObject({ coarseEntries: 1, dependencyLinks: 1 });
      cache.evict({ inserted: [], deleted: [], [mutation]: [fact("unrelated")] });
      expect(cache.get("coarse")).toBeUndefined();
      expect(cache.get("exact")).toBe(true);
      expect(cache.stats()).toMatchObject({ coarseEntries: 0, mutationEvictions: 1 });
    },
  );

  it("combines a positive witness with grounded insertion guards for coarse no-match evidence", () => {
    const cache = new PositiveAuthorizationCache();
    const result = proof([fact("support")]);
    if (result.evidence === null) throw Error("Expected complete proof");
    const coarse = { ...result, evidence: { ...result.evidence, invalidation: "coarse" as const } };
    cache.admit("query", coarse, {
      kind: "ok",
      runtimeDependencies: [],
      dependencies: [
        {
          predicate: { name: "blocked", arity: 1 },
          polarity: "negative",
          terms: [constant("alice")],
        },
      ],
    });
    cache.evict({ inserted: [fact("unrelated")], deleted: [] });
    expect(cache.get("query")).toBe(true);
    cache.evict({ inserted: [], deleted: [fact("support")] });
    expect(cache.get("query")).toBeUndefined();
    cache.admit("query", coarse, {
      kind: "ok",
      runtimeDependencies: [],
      dependencies: [
        {
          predicate: { name: "blocked", arity: 1 },
          polarity: "negative",
          terms: [constant("alice")],
        },
      ],
    });
    cache.evict({ inserted: [{ name: "blocked", terms: [constant("alice")] }], deleted: [] });
    expect(cache.get("query")).toBeUndefined();
    expect(coarse.evidence.invalidation).toBe("coarse");
  });

  it("cleans coarse membership on replacement, capacity eviction and clear", () => {
    const cache = new PositiveAuthorizationCache({ maxEntries: 1 });
    const result = proof([]);
    if (result.evidence === null) throw Error("Expected complete proof");
    const coarse = { ...result, evidence: { ...result.evidence, invalidation: "coarse" as const } };
    cache.admit("query", coarse);
    cache.admit("query", proof([fact("support")]));
    expect(cache.stats()).toMatchObject({ coarseEntries: 0, dependencyLinks: 1 });
    cache.evict({ inserted: [fact("unrelated")], deleted: [] });
    expect(cache.get("query")).toBe(true);
    cache.admit("query", coarse);
    expect(cache.stats()).toMatchObject({ coarseEntries: 1, dependencyLinks: 0 });
    cache.admit("other", proof([]));
    expect(cache.stats()).toMatchObject({ coarseEntries: 0, capacityEvictions: 1 });
    cache.admit("query", coarse);
    cache.clear();
    expect(cache.stats()).toMatchObject({ coarseEntries: 0, entries: 0, estimatedBytes: 0 });
  });

  it("cleans reverse indexes on replacement, capacity eviction, mutation eviction and clear", () => {
    const cache = new PositiveAuthorizationCache({ maxEntries: 2 });
    cache.admit("alice", proof([fact("old")], [fact("old-block")]));
    cache.admit("alice", proof([fact("current")], [fact("block")]));
    cache.admit("bob", proof([fact("shared")], [fact("block")]));
    expect(cache.stats()).toMatchObject({ presentFacts: 2, absentFacts: 1, dependencyLinks: 4 });
    cache.evict({ inserted: [fact("old-block")], deleted: [fact("old")] });
    expect(cache.get("alice")).toBe(true);
    cache.admit("charlie", proof([fact("shared"), fact("shared")]));
    expect(cache.get("bob")).toBeUndefined();
    expect(cache.stats()).toMatchObject({
      presentFacts: 2,
      absentFacts: 1,
      dependencyLinks: 3,
      capacityEvictions: 1,
    });
    cache.evict({ inserted: [fact("block")], deleted: [] });
    expect(cache.stats()).toMatchObject({
      entries: 1,
      presentFacts: 1,
      absentFacts: 0,
      dependencyLinks: 1,
      mutationEvictions: 1,
    });
    cache.clear();
    expect(cache.stats()).toMatchObject({
      entries: 0,
      presentFacts: 0,
      absentFacts: 0,
      dependencyLinks: 0,
      estimatedBytes: 0,
    });
  });

  it("rejects oversized complete proofs without changing their evidence", () => {
    const adapter = new NodeSqliteAdapter();
    try {
      const store = new SqliteFactStore(adapter);
      const query = { name: "allow", terms: [constant("alice")] };
      const runtime = createSqliteProgramEvaluation(
        { rules: [{ head: query }] },
        {
          adapter,
          getCapabilities: () => store.getCapabilities(),
        },
      );
      const result = runtime.prove(query);
      if (result.evidence === null) throw Error("Expected complete proof");
      const nodeCount = result.evidence.trace.nodes.length;
      expect(nodeCount).toBeGreaterThan(0);
      const cache = new PositiveAuthorizationCache({ maxEvidenceNodes: nodeCount - 1 });
      cache.admit("oversized", result);
      expect(cache.get("oversized")).toBeUndefined();
      expect(cache.stats()).toMatchObject({ skippedSize: 1, entries: 0 });
      expect(result.evidence.trace.nodes).toHaveLength(nodeCount);
      const fitting = new PositiveAuthorizationCache({ maxEvidenceNodes: nodeCount });
      fitting.admit("fits", result);
      expect(fitting.get("fits")).toBe(true);
    } finally {
      adapter.close();
    }
  });

  it("bounds dependency storage by total and per-entry budgets", () => {
    const cache = new PositiveAuthorizationCache({
      maxEntries: 10,
      maxBytes: 1_000,
      maxEntryBytes: 800,
    });
    cache.admit("oversized", proof([fact("x".repeat(1_000))]));
    expect(cache.stats()).toMatchObject({ entries: 0, presentFacts: 0, skippedSize: 1 });
    cache.admit("alice", proof([fact("a".repeat(180))]));
    cache.admit("bob", proof([fact("b".repeat(180))]));
    expect(cache.size).toBe(1);
    expect(cache.get("alice")).toBeUndefined();
    expect(cache.get("bob")).toBe(true);
    expect(cache.stats()).toMatchObject({
      presentFacts: 1,
      dependencyLinks: 1,
      capacityEvictions: 1,
    });
    expect(cache.stats().estimatedBytes).toBeLessThanOrEqual(1_000);
  });

  it("keeps typed tuple keys distinct and ignores property order", () => {
    const cache = new PositiveAuthorizationCache({ maxEntries: 10 });
    cache.admit("number", proof([fact(1)]));
    cache.admit("bigint", proof([fact(1n)]));
    cache.admit("large", proof([fact(9007199254740993n)]));
    cache.admit("string", proof([fact("1")]));
    cache.admit("boolean", proof([fact(true)]));
    cache.admit(
      "identity",
      proof([{ name: "member", terms: [{ kind: "identity", type: "User", id: "1" }] }]),
    );
    cache.admit(
      "other-type",
      proof([{ name: "member", terms: [{ kind: "identity", type: "Team", id: "1" }] }]),
    );
    cache.evict({
      inserted: [],
      deleted: [{ terms: [{ value: 1, kind: "constant" }], name: "member" }],
    });
    expect(cache.get("number")).toBeUndefined();
    expect(cache.get("bigint")).toBeUndefined();
    expect(cache.get("large")).toBe(true);
    for (const key of ["string", "boolean", "identity", "other-type"])
      expect(cache.get(key)).toBe(true);
    cache.evict({
      inserted: [],
      deleted: [{ terms: [{ id: "1", type: "User", kind: "identity" }], name: "member" }],
    });
    expect(cache.get("identity")).toBeUndefined();
    expect(cache.get("other-type")).toBe(true);
  });
});

describe("public proof cache dependencies", () => {
  const actor = constant("alice"),
    doc = constant("doc");
  const variable = (name: string) => ({ kind: "variable" as const, name });
  const a = variable("actor"),
    node = variable("node"),
    next = variable("next");
  const atom = (name: string, ...terms: Query["terms"]): Condition => ({
    kind: "predicate",
    predicate: { name, terms },
  });
  const tuple = (name: string, ...terms: Fact["terms"]): Fact => ({ name, terms });
  const query: Query = { name: "allow", terms: [actor, constant("read"), doc] };
  const rules: Rule[] = [
    { head: { name: "permission", terms: [a, node] }, body: atom("grant", a, node) },
    {
      head: { name: "permission", terms: [a, node] },
      body: {
        kind: "and",
        conditions: [atom("parent", node, next), atom("permission", a, next)],
      },
    },
    {
      head: { name: "allow", terms: [a, constant("read"), node] },
      body: {
        kind: "and",
        conditions: [
          atom("permission", a, node),
          {
            kind: "not",
            condition: atom("blocked", a, node),
          },
        ],
      },
    },
  ];

  it.each(["parent", "grant"])(
    "evicts a selected %s and admits a surviving alternative",
    (deletedName) => {
      const adapter = new NodeSqliteAdapter();
      const store = new SqliteFactStore(adapter);
      const cache = new PositiveAuthorizationCache();
      const facts = [
        ...["left", "right"].flatMap((id) => [
          tuple("parent", doc, constant(id)),
          tuple("grant", actor, constant(id)),
        ]),
        tuple("parent", constant("unrelated"), constant("elsewhere")),
      ];
      store.batch(facts, []);
      const evaluation = createSqliteProgramEvaluation(
        { key: "candidate-cache", rules },
        {
          adapter,
          getCapabilities: () => store.getCapabilities(),
        },
      );
      const check = () => {
        const result = evaluation.prove(query);
        expect(result).toMatchObject({
          result: true,
          evidence: { scope: "store" },
          context: { executionScope: { kind: "statement" } },
        });
        if (result.evidence === null) throw Error("Expected complete source proof");
        return { result, dependencies: result.evidence };
      };
      try {
        const first = check();
        cache.admit("query", first.result);
        expect(cache.get("query")).toBe(true);
        const selected = first.dependencies.present.find((fact) => fact.name === deletedName)!;
        expect(selected).toBeDefined();
        const selectedFact: Fact = { name: selected.name, terms: [...selected.terms] };
        const unrelated = facts.at(-1)!;
        expect(first.dependencies.present).not.toContainEqual(unrelated);
        cache.evict(store.batchWithDelta([], [unrelated]).delta);
        expect(cache.get("query")).toBe(true);
        const noOp = store.batchWithDelta([selectedFact], [selectedFact]).delta;
        expect(noOp).toEqual({ inserted: [], deleted: [] });
        cache.evict(noOp);
        expect(cache.get("query")).toBe(true);
        cache.evict(store.batchWithDelta([], [selectedFact]).delta);
        expect(cache.get("query")).toBeUndefined();
        const replacement = check();
        expect(replacement.dependencies.present).not.toContainEqual(selected);
        cache.admit("query", replacement.result);
        expect(cache.get("query")).toBe(true);
        const absent = tuple("blocked", actor, doc);
        expect(replacement.dependencies.absent).toContainEqual(absent);
        cache.evict(store.batchWithDelta([absent], []).delta);
        expect(cache.get("query")).toBeUndefined();
        expect(evaluation.prove(query).result).toBe(false);
      } finally {
        adapter.close();
      }
    },
  );
});
