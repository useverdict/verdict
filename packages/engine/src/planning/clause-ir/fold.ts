import { stringifyValues } from "@useverdict/values";
import type { GroundTerm, Variable } from "../../types.js";
import { literalStorage } from "../storage.js";
import type { ClausePlan } from "./specialize.js";

/** A disjoint set of policy facts can restrict an existing binding without
 * multiplying rows. Retain joins for tuples that supply another variable. */
export function foldLiteralJoins(
  plan: ClausePlan,
  context: readonly { name: string; tags: readonly string[] }[],
): void {
  for (const def of plan.order) {
    for (const clause of def.clauses) {
      const remaining: typeof clause.joins = [];
      for (const join of clause.joins) {
        const target = plan.definitions.get(join.relation!)!;
        if (
          context.some((f) => f.name === target.name && f.tags.length === target.arity) ||
          target.sources.length ||
          target.context.length ||
          target.facts.length ||
          !target.clauses.length ||
          target.clauses.some(
            (c) =>
              c.joins.length ||
              c.tests.length ||
              c.head.terms.some((t) => t.kind !== "constant" && t.kind !== "identity"),
          )
        ) {
          remaining.push(join);
          continue;
        }
        const terms = join.predicate.terms;
        const vars = terms.filter((term): term is Variable => term.kind === "variable");
        const demand = plan.demands.get(join.relation!)!;
        const free = vars.filter((t) => !demand[terms.indexOf(t)]?.literal);
        const variable = free[0];
        if (
          free.length !== 1 ||
          !clause.joins.some(
            (other) =>
              other !== join &&
              other.predicate.terms.some((t) => t.kind === "variable" && t.name === variable.name),
          )
        ) {
          remaining.push(join);
          continue;
        }
        const matching = target.clauses.filter((c) =>
          c.head.terms.every(
            (term, i) =>
              !demand[i]?.literal || stringifyValues(term) === stringifyValues(demand[i].literal),
          ),
        );
        if (!matching.length) {
          remaining.push(join);
          continue;
        }
        const values = matching.map((c) => c.head.terms[terms.indexOf(variable)] as GroundTerm);
        if (
          new Set(values.map((v) => stringifyValues(v))).size !== values.length ||
          values.some((v) => literalStorage(v).tag !== literalStorage(values[0]).tag)
        ) {
          remaining.push(join);
          continue;
        }
        for (const [i, term] of terms.entries()) {
          if (
            term.kind === "variable" &&
            demand[i]?.literal &&
            !clause.joins.some(
              (other) =>
                other !== join &&
                other.predicate.terms.some((t) => t.kind === "variable" && t.name === term.name),
            )
          ) {
            clause.equalities.push({ name: term.name, term: demand[i].literal! });
          }
        }
        clause.literalFilters.push({ term: variable, values });
      }
      clause.joins = remaining;
    }
  }
}
