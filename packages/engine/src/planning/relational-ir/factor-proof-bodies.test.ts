import { expect, it } from "vitest";
import { compileRules } from "../../../../../test/test-fixtures/src/compiler/compile-rules.js";
import { buildProofBodyFactoringCase } from "../../../../../test/test-fixtures/src/compiler/proof-body-factoring-fixtures.js";
import { createSqliteProgramEvaluation } from "../../sql-engine.js";
import { validateGroundEvidence } from "../../../../../test/test-fixtures/src/compiler/ground-evidence.js";
import { NodeSqliteAdapter } from "../../store/node-adapter.js";
import { SqliteFactStore } from "../../store/sqlite.js";
import { partitionStaticFacts } from "../../static-facts.js";
import { compileProgram, specialize } from "../goal-ir/index.js";
import type { SemanticPlan } from "../goal-ir/types.js";
import { lowerRelational } from "./lower.js";
import { verifyRelational } from "./verify.js";
import { operatorChildren } from "./reachability.js";
import type { Operator } from "./types.js";

function sourcePlan(position = 1): SemanticPlan {
  const fixture = buildProofBodyFactoringCase();
  const adapter = new NodeSqliteAdapter(":memory:");
  try {
    const store = new SqliteFactStore(adapter);
    const policySource = permutePermissionSource(fixture.source, position);
    const rules = compileRules(policySource);
    const prepared = partitionStaticFacts({ rules });
    store.replaceStaticFacts(prepared.facts);
    store.batch(fixture.facts, []);
    const outcome = specialize(
      // An uncaptured plan preserves read/write routes for proof-body factoring.
      { ...compileProgram({ programId: "proof-body-eligibility", rules }) },
      {
        query: fixture.checks.find((check) => check.name === "u read Instance")!.query,
        result: "proof",
      },
      store.getCapabilities(),
    );
    if (outcome.kind !== "ok") throw Error(outcome.reason);
    const source = outcome.plan.proofSource ?? outcome.plan;
    return source.typeSpecialization?.source ?? source;
  } finally {
    adapter.close();
  }
}

it("retains source proof recipes and live origins when sharing joined recursive bodies", () => {
  const source = sourcePlan();
  const before = JSON.stringify(source);
  const plan = lowerRelational(source);
  expect(verifyRelational(plan)).toEqual([]);
  expect(JSON.stringify(source)).toBe(before);
  expect(plan.checkWithProof?.groups?.map((group) => group.indexes)).toEqual([
    [1, 2],
    [3, 4],
  ]);
  for (const group of plan.checkWithProof!.groups!) {
    const live = new Set<string>();
    const visit = (input: Operator) => {
      live.add(input.id);
      operatorChildren(input).forEach(visit);
    };
    visit(group.batch.input);
    for (const index of group.indexes) {
      const rule = plan.checkWithProof!.batches[index].claims.find(
        (claim) => plan.checkWithProof!.nodes[claim.node].claim.kind === "rule",
      )!;
      const origin = plan.checkWithProof!.nodes[rule.node].origin;
      expect(plan.semanticToOperators[origin].some((id) => live.has(id))).toBe(true);
    }
  }
});

it.each(["guard", "correlation", "demand", "capture", "child"] as const)(
  "retains separate recursive routes with incompatible %s",
  (difference) => {
    const source = sourcePlan();
    const definition = source.definitions.find((d) => d.predicate.name === "has_permission")!;
    const clause = definition.clauses[3];
    const goals = new Set<string>();
    const visit = (id: string) => {
      goals.add(id);
      const goal = source.goals.find((candidate) => candidate.id === id)!;
      if (goal.kind === "and") goal.goals.forEach(visit);
    };
    visit(clause.goal);
    const relation = source.goals.find(
      (goal) =>
        goals.has(goal.id) &&
        goal.kind === "relation" &&
        goal.reference.definition !== definition.id,
    )!;
    if (relation.kind !== "relation") throw Error("Expected relationship call");
    const child = source.goals.find(
      (goal) =>
        goals.has(goal.id) &&
        goal.kind === "relation" &&
        goal.reference.definition === definition.id,
    )!;
    if (child.kind !== "relation") throw Error("Expected recursive call");
    const changed: SemanticPlan = {
      ...source,
      goals: source.goals.map((goal) => {
        if (
          difference === "guard" &&
          goals.has(goal.id) &&
          goal.kind === "type" &&
          goal.type.kind === "identity" &&
          goal.type.type === "Organisation"
        )
          return { ...goal, type: { kind: "identity", type: "Instance" } };
        if (difference === "correlation" && goal.id === relation.id)
          return {
            ...relation,
            arguments: [relation.arguments[0], relation.arguments[1], clause.head[2]],
          };
        if (difference === "child" && goal.id === child.id)
          return {
            ...child,
            reference: { ...child.reference, specialization: "different-specialization" },
          };
        return goal;
      }),
      demands: source.demands.map((demand) =>
        difference === "demand" && demand.id === child.reference.demand
          ? { ...demand, unionWith: [relation.reference.demand!] }
          : demand,
      ),
      scopes: source.scopes.map((scope) =>
        difference === "capture" && scope.id === clause.scope
          ? { ...scope, captures: [definition.formals[0]] }
          : scope,
      ),
    };
    expect(lowerRelational(changed).checkWithProof?.groups?.map((group) => group.indexes)).toEqual([
      [1, 2],
    ]);
  },
);

it.each([0, 2])("shares joined recursive Proof bodies with literal position %s", (position) => {
  const plan = lowerRelational(sourcePlan(position));
  expect(verifyRelational(plan)).toEqual([]);
  expect(plan.checkWithProof?.groups?.map((group) => group.indexes)).toEqual([
    [1, 2],
    [3, 4],
  ]);
  const fixture = buildProofBodyFactoringCase();
  const rules = compileRules(permutePermissionSource(fixture.source, position));
  const adapter = new NodeSqliteAdapter(":memory:");
  try {
    const store = new SqliteFactStore(adapter);
    store.batch(fixture.facts, []);
    const evaluation = createSqliteProgramEvaluation(
      { rules },
      { adapter, getCapabilities: () => store.getCapabilities() },
    );
    for (const { query, expected } of fixture.checks) {
      expect(evaluation.check(query)).toBe(expected);
      const proof = evaluation.prove(query);
      expect(proof.result).toBe(expected);
      if (!expected) continue;
      if (!proof.evidence) throw Error("Expected complete original-source evidence");
      expect(
        validateGroundEvidence({
          rules,
          facts: fixture.facts,
          query,
          evidence: proof.evidence.trace,
          limits: { maxIterations: 200, maxTuples: 20_000 },
        }),
      ).toEqual({ kind: "valid", valid: true, issues: [] });
    }
  } finally {
    adapter.close();
  }
});

function permutePermissionSource(source: string, position: number): string {
  return source.replace(/has_permission\(([^)]+)\)/g, (_, terms: string) => {
    const args = terms.split(",").map((term) => term.trim());
    const [literal] = args.splice(1, 1);
    args.splice(position, 0, literal);
    return `has_permission(${args.join(", ")})`;
  });
}
