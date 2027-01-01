import { getPredicateId } from "../../evaluation/dependency-graph.js";
import type { ContextDeclaration, FactSource } from "../../fact-source.js";
import type { Fact, Rule } from "../../types.js";
import { isComparisonPredicate, normalizeRule, type Clause } from "./normalize.js";

export type Definition = {
  id?: string;
  name: string;
  arity: number;
  clauses: Clause[];
  sources: FactSource[];
  context: ContextDeclaration[];
  facts: Fact[];
};

/** Collect producers by signature, including stored relations used only in bodies. */
export function buildDefinitions(program: {
  rules: readonly Rule[];
  sources?: readonly FactSource[];
  context?: readonly ContextDeclaration[];
  facts?: readonly Fact[];
  unrestrictedArity?: boolean;
}): Map<string, Definition> {
  const preserveAlternatives =
    "preserveAlternatives" in program && program.preserveAlternatives === true;
  const definitions = new Map<string, Definition>();
  function declare(name: string, arity: number, synthetic = false): Definition {
    if (!program.unrestrictedArity && !synthetic && (arity < 1 || arity > 3))
      throw new Error(`Invalid predicate arity: ${name}/${arity}`);
    const id = `${name}/${arity}`;
    const existing = definitions.get(id);
    if (existing) return existing;
    const definition = { name, arity, clauses: [], sources: [], context: [], facts: [] };
    definitions.set(id, definition);
    return definition;
  }
  for (const source of program.sources ?? [])
    declare(source.predicate, source.terms.length).sources.push(source);
  for (const context of program.context ?? [])
    declare(context.predicate, context.terms.length).context.push(context);
  for (const fact of program.facts ?? []) declare(fact.name, fact.terms.length).facts.push(fact);
  for (const [index, rule] of program.rules.entries()) {
    for (const clause of normalizeRule(rule, index, preserveAlternatives)) {
      if (!program.unrestrictedArity) validateClause(clause);
      declare(clause.head.name, clause.head.terms.length, clause.synthetic).clauses.push(clause);
      for (const { predicate } of inputs(clause)) {
        if (!definitions.has(getPredicateId(predicate)))
          declare(predicate.name, predicate.terms.length);
      }
    }
  }
  return definitions;
}

/** Count each resolved occurrence, including antijoins and recursive references. */
export function relationUses(definitions: Iterable<Definition>): Map<string, number> {
  const uses = new Map<string, number>();
  for (const definition of definitions) {
    for (const clause of definition.clauses) {
      for (const { predicate, relation } of inputs(clause)) {
        const id = relation ?? getPredicateId(predicate);
        uses.set(id, (uses.get(id) ?? 0) + 1);
      }
    }
  }
  return uses;
}

export function inputs(clause: Clause): Clause["joins"] {
  return [
    ...clause.joins,
    ...clause.tests.filter((test) => !isComparisonPredicate(test.predicate.name)),
  ];
}

/** Positive joins and resolved equalities supply the inputs of comparisons.
 * A disjunction helper cannot rely on a binding supplied by a later query. */
function validateClause(clause: Clause): void {
  if (clause.synthetic && clause.unbound.length)
    throw new Error(`Unbound output in disjunction of rule ${clause.index}`);
  const bound = new Set(clause.equalities.map((a) => a.name));
  for (const join of clause.joins) {
    for (const term of join.predicate.terms) if (term.kind === "variable") bound.add(term.name);
  }
  for (const { predicate } of clause.tests) {
    if (!isComparisonPredicate(predicate.name)) continue;
    if (predicate.terms.length !== 2)
      throw new Error(`Invalid comparison arity: ${predicate.name}`);
    if (predicate.terms.some((t) => t.kind === "variable" && !bound.has(t.name)))
      throw new Error(`Unbound comparison in ${clause.head.name}`);
  }
}
