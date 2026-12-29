import type { ClausePlan } from "./clause-ir/specialize.js";
import type { Term } from "../types.js";

/** A projected position is unnecessary only when every consumer uses a
 * fresh, unqualified variable there. Retain the row even if all columns
 * are dead, since each derivation still contributes to bag multiplicity. */
export function deadColumns(plan: ClausePlan): Map<string, Set<number>> {
  const dead = new Map<string, Set<number>>();
  for (const def of plan.order) {
    if (def.id === plan.root || plan.recursive.has(def.id!) || !def.clauses.length) continue;
    dead.set(def.id!, new Set(def.clauses[0].head.terms.map((_, i) => i)));
  }
  for (const def of plan.order) {
    for (const clause of def.clauses) {
      const inputs = [...clause.joins, ...clause.tests];
      const used = new Set<string>();
      const repeated = new Set<string>();
      function record(term: Term) {
        if (term.kind !== "variable") return;
        if (used.has(term.name)) repeated.add(term.name);
        used.add(term.name);
      }
      for (const term of clause.head.terms) record(term);
      for (const input of inputs) for (const term of input.predicate.terms) record(term);
      for (const filter of clause.literalFilters) record(filter.term);
      for (const input of inputs) {
        const unused = dead.get(input.relation!);
        if (!unused) continue;
        for (const [i, term] of input.predicate.terms.entries()) {
          if (term.kind !== "variable" || term.qualifier || repeated.has(term.name))
            unused.delete(i);
        }
      }
    }
  }
  return dead;
}
