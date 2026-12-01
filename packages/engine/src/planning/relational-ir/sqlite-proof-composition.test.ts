import { expect, it, vi } from "vitest";
import { createSqliteProgramEvaluation } from "../../sql-engine.js";
import { NodeSqliteAdapter } from "../../store/node-adapter.js";
import { SqliteFactStore } from "../../store/sqlite.js";
import { constant, type Fact, type Query, type Rule } from "../../types.js";

import { compileProgram } from "../goal-ir/compile-program.js";
import { specializeSource } from "../goal-ir/specialize.js";
import { lowerRelational } from "./lower.js";
import { composeAcyclicProof } from "./acyclic-proof.js";
import { verifyRelational } from "./verify.js";

it("composes separate invocations of an acyclic derived predicate into complete evidence", async () => {
  const x = { kind: "variable" as const, name: "x" };
  const predicate = (name: string, terms: Query["terms"]) => ({
    kind: "predicate" as const,
    predicate: { name, terms },
  });
  const rules: Rule[] = [
    { head: { name: "derived", terms: [x] }, body: predicate("base", [x]) },
    {
      head: { name: "both", terms: [constant("left"), constant("right")] },
      body: {
        kind: "and",
        conditions: [
          predicate("derived", [constant("left")]),
          predicate("derived", [constant("right")]),
        ],
      },
    },
  ];
  const facts: Fact[] = ["left", "right"].map((value) => ({
    name: "base",
    terms: [constant(value)],
  }));
  const adapter = new NodeSqliteAdapter();
  try {
    const store = new SqliteFactStore(adapter);
    for (const fact of facts) await store.insert(fact);
    await store.getCapabilities();
    const querySql = vi.fn((sql: string, ...params: unknown[]) => adapter.query(sql, ...params));
    const evaluation = createSqliteProgramEvaluation(
      { rules },
      {
        adapter: { query: querySql },
        getCapabilities: () => store.getCapabilities(),
      },
    );
    const query = { name: "both", terms: [constant("left"), constant("right")] };
    const result = await evaluation.prove(query);
    expect(result).toMatchObject({ result: true, evidence: {} });
    if (result.evidence === null) throw Error("Expected complete evidence");
    const nodes = result.evidence.trace.nodes;
    for (const value of ["left", "right"]) {
      const derived = nodes.find(
        ({ claim }) =>
          claim.kind === "rule" &&
          claim.ruleIndex === 0 &&
          claim.bindings.x?.kind === "constant" &&
          claim.bindings.x.value === value,
      );
      const base = nodes.find(
        ({ claim }) =>
          claim.kind === "fact" &&
          claim.fact.name === "base" &&
          claim.fact.terms[0]?.kind === "constant" &&
          claim.fact.terms[0].value === value,
      );
      expect(derived?.supports).toContain(base?.id);
    }
    expect(querySql.mock.calls).toHaveLength(1);
    expect(querySql.mock.calls[0][0]).not.toContain("proof_search");
  } finally {
    adapter.clearStatementCache();
  }
});

it.each([
  ["operator-column", "missing-column"],
  ["binding-column", "trace-column"],
  ["route-index", "trace-provenance"],
] as const)("rejects a composed Proof route with invalid %s", (kind, code) => {
  const query = { name: "base", terms: [constant("left")] };
  const specialized = specializeSource(compileProgram({ rules: [], programId: "proof-verifier" }), {
    query,
    result: "proof",
  });
  if (specialized.kind !== "ok") throw Error(specialized.reason);
  const plan = composeAcyclicProof(lowerRelational(specialized.plan));
  expect(verifyRelational(plan)).toEqual([]);
  const trace = plan.checkWithProof!;
  const route = trace.acyclicRoutes![0];
  const missing = { kind: "column" as const, column: "missing-proof-column" };
  const changed =
    kind === "operator-column"
      ? {
          ...route,
          batch: {
            ...route.batch,
            input: {
              ...route.batch.input,
              kind: "select" as const,
              input: route.batch.input,
              predicate: { kind: "equal" as const, left: missing, right: constant("left") },
            },
          },
        }
      : kind === "binding-column"
        ? { ...route, terms: [missing] }
        : { ...route, index: trace.batches.length };
  expect(
    verifyRelational({ ...plan, checkWithProof: { ...trace, acyclicRoutes: [changed] } }).map(
      (diagnostic) => diagnostic.code,
    ),
  ).toContain(code);
});
