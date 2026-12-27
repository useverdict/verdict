import { expect, it } from "vitest";
import { compileRules } from "../../../../../test/test-fixtures/src/compiler/compile-rules.js";
import { c, p, v } from "../../testing/ast.js";
import { compileProgram, specialize } from "../goal-ir/index.js";
import { lowerRelational } from "./lower.js";
import { mapOperatorChildren, operatorChildren } from "./reachability.js";
import type { Operator, RelationalPlan } from "./types.js";
import { verifyRelational } from "./verify.js";

function lower(policy: string, result: "bindings" | "check" | "proof" = "bindings") {
  const selected = specialize(
    compileProgram({ programId: "literal-filters", rules: compileRules(policy) }),
    {
      query: p("visible", result === "bindings" ? v("doc") : c("first")),
      result,
    },
  );
  if (selected.kind !== "ok") throw Error(selected.reason);
  const plan = lowerRelational(selected.plan, result === "bindings" ? "public-bag" : "typed-set");
  expect(verifyRelational(plan)).toEqual([]);
  return plan;
}
function filters(plan: RelationalPlan) {
  const nodes: Extract<Operator, { kind: "select" }>[] = [];
  function visit(op: Operator) {
    if (op.kind === "select" && op.predicate.kind === "literal-set") nodes.push(op);
    operatorChildren(op).forEach(visit);
  }
  visit(plan.root);
  for (const def of plan.definitions) visit(def.input);
  return nodes;
}
const inline =
  'visible(doc) if role(doc, name) and (name = "admin" or name = "editor") and active(doc);';
const probe = 'visible(doc) if role(doc, "admin") or role(doc, "editor");';
it.each([inline, probe])("retains the literal origins of %s", (policy) => {
  const plan = lower(policy);
  const [filter] = filters(plan);
  expect(filter?.predicate).toMatchObject({
    kind: "literal-set",
    literals: [{ kind: "policy-literal" }, { kind: "policy-literal" }],
  });
  const origins = plan.semantic.goals.filter(
    (g) => g.kind === "relation" && g.arguments.some((t) => t.kind === "policy-literal"),
  );
  expect(origins).toHaveLength(2);
  for (const goal of origins) {
    expect(filter.origins).toContain(goal.id);
    expect(plan.semanticToOperators[goal.id]).toContain(filter.id);
  }
});
it.each([
  'visible(doc) if role(doc, "admin") or role(doc, 1);',
  'visible(doc) if (role(doc, "admin") and active(doc)) or (role(doc, "editor") and archived(doc));',
  'visible(doc) if role(doc, "admin") or role(doc, "admin") or role(doc, "editor");',
  'visible(doc) if role(doc, "admin") or role(doc, "editor") or visible(doc);',
])("keeps independent alternatives for %s", (policy) => {
  expect(filters(lower(policy))).toEqual([]);
});
it("retains proof routes", () => {
  expect(filters(lower(inline, "proof"))).toEqual([]);
});

it.each([
  "missing-column",
  "unknown-literal",
  "duplicate",
  "mixed-tag",
  "missing-origin",
  "missing-demand",
])("rejects a literal set with %s", (defect) => {
  const plan = lower(probe);
  const [filter] = filters(plan);
  if (filter.predicate.kind !== "literal-set") throw Error("Expected literal set");
  const predicate = filter.predicate;
  const [first, second] = predicate.literals;
  const extra = { kind: "policy-literal" as const, literal: "extra" };
  const replacement = {
    ...filter,
    origins: defect === "missing-origin" ? filter.origins.slice(1) : filter.origins,
    predicate: {
      ...predicate,
      value:
        defect === "missing-column"
          ? { kind: "column" as const, column: "absent" }
          : predicate.value,
      literals:
        defect === "duplicate"
          ? [first, first]
          : defect === "unknown-literal" || defect === "mixed-tag"
            ? [first, extra]
            : [first, second],
    },
  };
  const replace = (op: Operator): Operator =>
    op === filter ? replacement : mapOperatorChildren(op, replace);
  const invalid = {
    ...plan,
    semantic:
      defect === "mixed-tag"
        ? {
            ...plan.semantic,
            literals: [...plan.semantic.literals, { id: extra.literal, value: c(1) }],
          }
        : plan.semantic,
    demands: defect === "missing-demand" ? [] : plan.demands,
    definitions: plan.definitions.map((d) => ({ ...d, input: replace(d.input) })),
  };
  expect(verifyRelational(invalid).map((d) => d.code)).toContain(
    defect === "missing-column" ? defect : "literal-set-contract",
  );
});
