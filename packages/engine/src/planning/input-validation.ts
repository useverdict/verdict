import { isComparisonPredicate } from "./clause-ir/normalize.js";
import { isIntegerValue, normalizeInteger } from "@useverdict/values";
import { validateIdentityType } from "../type-symbols.js";
import { validateConstantValue, type Fact } from "../types.js";
import type { Diagnostic } from "./query-types.js";

/** Check captured facts in order after shape and runtime-name validation. */
export function diagnoseGroundFactHeads(facts: readonly Fact[]): readonly Diagnostic[] {
  const diagnostics: Diagnostic[] = [];
  for (const [index, fact] of facts.entries()) {
    diagnoseRuleHead(fact.name, index, diagnostics);
    for (const term of fact.terms) {
      if (term.kind === "identity") {
        validateIdentityType(term.type);
        continue;
      }
      try {
        if (isIntegerValue(term.value)) normalizeInteger(term.value);
        else validateConstantValue(term.value);
      } catch (error) {
        diagnostics.push({ code: "invalid-constant", reason: String(error), nodeIds: [] });
      }
    }
  }
  return diagnostics;
}

/** Built-in comparisons cannot have user-defined producers. */
export function diagnoseRuleHead(name: string, index: number, diagnostics: Diagnostic[]): void {
  if (isComparisonPredicate(name))
    diagnostics.push({
      code: "reserved-head",
      reason: "Comparison names cannot be defined by rules.",
      nodeIds: [`clause:${index}`],
    });
}
