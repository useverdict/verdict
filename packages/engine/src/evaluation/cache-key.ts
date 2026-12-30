import { isIntegerValue, normalizeInteger } from "@useverdict/values";
import { stringifyValues } from "@useverdict/values";
import type { GroundTerm } from "../types.js";
import { validateConstantValue } from "../types.js";

/** Fact identity is independent of SQLite row IDs and program identity. */
export function buildFactKey(fact: {
  readonly name: string;
  readonly terms: readonly GroundTerm[];
}): string {
  return stringifyValues([fact.name, fact.terms.map(encodeFactTerm)]);
}

function encodeFactTerm(term: GroundTerm): readonly unknown[] {
  switch (term.kind) {
    case "constant": {
      validateConstantValue(term.value);
      return isIntegerValue(term.value)
        ? ["c", "int", String(normalizeInteger(term.value))]
        : ["c", typeof term.value, term.value];
    }
    case "identity":
      return ["i", term.type, term.id];
  }
}
