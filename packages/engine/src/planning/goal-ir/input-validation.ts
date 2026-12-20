import { isIntegerValue, normalizeInteger } from "@useverdict/values";
import { validateIdentityType } from "../../type-symbols.js";
import { validateConstantValue, type Constant, type Fact } from "../../types.js";
import type { Diagnostic, Goal, SemanticPlan } from "./types.js";

const comparisons = new Set(["eq", "neq", "gt", "gte", "lt", "lte"]);

/**
 * Checks the rule-input constraints that apply to a captured batch of ground,
 * bodyless facts. Callers check fact shape and reserved runtime names first.
 * @param facts Captured facts in request order.
 * @returns Rule diagnostics in source order.
 * @throws Error when an identity term uses an invalid type.
 */
export function diagnoseGroundFactHeads(facts: readonly Fact[]): readonly Diagnostic[] {
  const diagnostics: Diagnostic[] = [];
  for (const [index, fact] of facts.entries()) {
    diagnoseRuleHead(fact.name, index, diagnostics);
    for (const term of fact.terms) {
      if (term.kind === "identity") validateIdentityType(term.type);
      else normalizePolicyConstant(term.value, diagnostics);
    }
  }
  return diagnostics;
}

/** Returns whether the name denotes an engine comparison instead of a rule predicate. */
export function isComparisonPredicate(name: string): boolean {
  return comparisons.has(name);
}

/**
 * Records a diagnostic when a rule head would redefine a built-in comparison.
 * @param name Rule head predicate.
 * @param index Rule index in the input batch.
 * @param diagnostics Diagnostics accumulated in source order.
 */
export function diagnoseRuleHead(name: string, index: number, diagnostics: Diagnostic[]): void {
  if (isComparisonPredicate(name))
    diagnostics.push({
      code: "reserved-head",
      reason: "Comparison names cannot be defined by rules.",
      nodeIds: [`clause:${index}`],
    });
}

/**
 * Validates a source constant and canonicalizes its integer representation.
 * @param value Constant payload.
 * @param diagnostics Diagnostics accumulated in source order.
 * @returns The normalized value, or the original payload after recording an error.
 */
export function normalizePolicyConstant(
  value: Constant["value"],
  diagnostics: Diagnostic[],
): Constant["value"] {
  try {
    if (isIntegerValue(value)) return normalizeInteger(value);
    validateConstantValue(value);
  } catch (error) {
    diagnostics.push({ code: "invalid-constant", reason: String(error), nodeIds: [] });
  }
  return value;
}

/** Ordering can report an identity operand even when its result would be filtered out. */
export function comparisonMayRejectIdentity(
  plan: Pick<SemanticPlan, "variables" | "literals"> & Partial<Pick<SemanticPlan, "parameters">>,
  goal: Extract<Goal, { kind: "compare" }>,
): boolean {
  if (goal.operator === "eq" || goal.operator === "neq") return false;
  return [goal.left, goal.right].some((term) => {
    switch (term.kind) {
      case "policy-literal":
        return (
          plan.literals.find((literal) => literal.id === term.literal)?.value.kind !== "constant"
        );
      case "query-slot":
        return plan.parameters?.find((slot) => slot.id === term.slot)?.type.kind !== "constant";
      case "variable":
        return (
          plan.variables.find((variable) => variable.id === term.variable)?.type.kind !== "constant"
        );
    }
  });
}
