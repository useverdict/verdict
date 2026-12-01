import { isIntegerValue, normalizeInteger } from "@useverdict/values";
import { stringifyValues } from "@useverdict/values";
import type { GroundTerm, Query, Term } from "../types.js";
import { validateConstantValue } from "../types.js";

/**
 * Structural encoding keeps term types and tuple boundaries distinct even when
 * caller-supplied values contain delimiters. Object property order is irrelevant.
 */
export function buildResultCacheKey(query: Query, programId?: string): string {
  return stringifyValues([programId ?? null, query.name, query.terms.map(encodeResultTerm)]);
}

/** Fact identity is independent of SQLite row IDs and program identity. */
export function buildFactKey(fact: {
  readonly name: string;
  readonly terms: readonly GroundTerm[];
}): string {
  return stringifyValues([fact.name, fact.terms.map(encodeResultTerm)]);
}

/** The mask supplies positions; the projection preserves typed tuple boundaries. */
export function buildFactProjectionKey(
  terms: readonly GroundTerm[],
  positions: readonly number[],
): string {
  return stringifyValues(positions.map((position) => encodeResultTerm(terms[position])));
}

function encodeResultTerm(term: Term): readonly unknown[] {
  switch (term.kind) {
    case "constant": {
      validateConstantValue(term.value);
      return isIntegerValue(term.value)
        ? ["c", "int", String(normalizeInteger(term.value))]
        : ["c", typeof term.value, term.value];
    }
    case "identity":
      return ["i", term.type, term.id];
    case "runtime":
      return ["runtime", term.name];
    case "variable":
      return ["v", term.qualifier ?? null, term.name];
  }
}
