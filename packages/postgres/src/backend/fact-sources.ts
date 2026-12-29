import type { GroundTerm } from "@useverdict/engine";
export type ContextFact = { readonly name: string; readonly terms: readonly GroundTerm[] };

/** Return the SQL transport tag for a concrete request term. */
export function groundTag(term: GroundTerm): string {
  if (term.kind === "identity") return `identity:${term.type}`;
  if (typeof term.value === "string") return "string";
  if (typeof term.value === "boolean") return "boolean";
  return "integer";
}
