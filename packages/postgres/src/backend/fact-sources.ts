import { isRuntimePredicate } from "@useverdict/engine/internal";
import type { GroundTerm } from "@useverdict/engine";
import type { SemanticPlan } from "@useverdict/engine/internal";
import { typeTag } from "./config.js";
import type { PostgresFactSource } from "./config.js";

export type FactDefinition = SemanticPlan["definitions"][number];
export type ContextFact = { readonly name: string; readonly terms: readonly GroundTerm[] };

/** Select catalog mappings by predicate signature and the specialized argument types. */
export function mappedSources(definition: FactDefinition, sources: readonly PostgresFactSource[]) {
  if (definition.edb === "exclude" || isRuntimePredicate(definition.predicate.name)) return [];
  return sources.filter(
    (source) =>
      source.predicate === definition.predicate.name &&
      source.terms.length === definition.predicate.arity &&
      source.terms.every((term, index) => {
        const type = definition.typeRestriction?.arguments[index];
        return !type || type.kind === "any" || typeTag(type) === typeTag(term.type);
      }),
  );
}

/** Match the request fact shape without depending on values in the SQL template cache. */
export function matchesContextFact(definition: FactDefinition, fact: ContextFact): boolean {
  return (
    definition.edb !== "exclude" &&
    fact.name === definition.predicate.name &&
    fact.terms.length === definition.predicate.arity &&
    fact.terms.every((term, index) => {
      const type = definition.typeRestriction?.arguments[index];
      return !type || type.kind === "any" || typeTag(type) === groundTag(term);
    })
  );
}

/** Return the SQL transport tag for a concrete request term. */
export function groundTag(term: GroundTerm): string {
  if (term.kind === "identity") return `identity:${term.type}`;
  if (typeof term.value === "string") return "string";
  if (typeof term.value === "boolean") return "boolean";
  return "integer";
}
