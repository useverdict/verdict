import { getPredicateId } from "../../evaluation/dependency-graph.js";
import type { Term } from "../../types.js";
import { literalStorage, logicalTag, qualifierTag } from "../storage.js";
import { isComparisonPredicate, type Clause } from "./normalize.js";
import type { Definition } from "./definitions.js";

type Signature = readonly (string | null)[];
type Variant = { id: string; tags: Signature; definition: Definition };
type Alternative = { joins: Clause["joins"]; variables: Map<string, string> };

/** Infer logical signatures before demand selection. A physical representation
 * belongs to the scan, so two tables with the same signature share a variant. */
export function expandVariants(
  program: ReadonlyMap<string, Definition>,
  root: string,
  context: readonly { name: string; tags: readonly string[] }[] = [],
  typedContext = false,
): ReadonlyMap<string, Definition> {
  if (!typedContext && ![...program.values()].some((def) => def.sources.length)) return program;
  const variants = new Map<string, Variant[]>();
  let size = 0;
  function variant(key: string, tags: Signature): Variant {
    const choices = variants.get(key) ?? [];
    const found = choices.find((v) => v.tags.every((tag, i) => tag === tags[i]));
    if (found) return found;
    const original = program.get(key)!;
    const id = `${original.name}#${choices.length}/${original.arity}`;
    const definition = { ...original, id, clauses: [], sources: [], facts: [], context: [] };
    const next = { id, tags, definition };
    choices.push(next);
    size++;
    variants.set(key, choices);
    return next;
  }
  for (const [key, def] of program) {
    for (const source of def.sources)
      variant(
        key,
        source.terms.map((t) => logicalTag(t.type)),
      ).definition.sources.push(source);
    for (const fact of def.facts)
      variant(
        key,
        fact.terms.map((t) => literalStorage(t).tag),
      ).definition.facts.push(fact);
    for (const declaration of def.context)
      variant(
        key,
        declaration.terms.map((t) =>
          t.kind === "identity" || t.kind === "constant" ? logicalTag(t) : null,
        ),
      ).definition.context.push(declaration);
    if (!def.sources.length && !def.context.length && !def.clauses.length) {
      for (const fact of context) {
        if (fact.name !== def.name || fact.tags.length !== def.arity) continue;
        const choice = variant(key, fact.tags);
        if (!choice.definition.context.length)
          choice.definition.context.push({
            predicate: def.name,
            terms: fact.tags.map((tag) =>
              tag.startsWith("identity:")
                ? { kind: "identity", type: tag.slice("identity:".length) }
                : {
                    kind: "constant",
                    valueType:
                      tag === "integer" ? "number" : tag === "boolean" ? "boolean" : "string",
                  },
            ),
          });
      }
    }
    // Runtime relations with no declarations have an open signature.
    if (!def.clauses.length && !variants.has(key)) variant(key, Array(def.arity).fill(null));
  }
  let previous = -1;
  while (size !== previous) {
    previous = size;
    for (const choices of variants.values()) for (const v of choices) v.definition.clauses = [];
    for (const [key, def] of program) {
      for (const clause of def.clauses) {
        for (const { joins, variables } of alternatives(clause, variants)) {
          const tags = clause.head.terms.map((t) => typeOf(t, variables));
          const tests = clause.tests.flatMap((test) => {
            if (isComparisonPredicate(test.predicate.name)) return [test];
            const choices = variants.get(getPredicateId(test.predicate)) ?? [];
            return choices
              .filter(({ tags }) =>
                test.predicate.terms.every((term, i) => {
                  const actual = typeOf(term, variables);
                  return !actual || !tags[i] || actual === tags[i];
                }),
              )
              .map(({ id }) => ({ ...test, relation: id }));
          });
          variant(key, tags).definition.clauses.push({ ...clause, joins, tests });
        }
      }
    }
  }
  const output = new Map(program);
  for (const [key, choices] of variants) {
    if (choices.length === 1) {
      output.set(key, choices[0].definition);
      continue;
    }
    for (const choice of choices) output.set(choice.id, choice.definition);
    const def = program.get(key)!;
    output.set(key, { ...def, clauses: choices.flatMap((v) => v.definition.clauses) });
  }
  // Keep the public root and calls to a single signature under their original IDs.
  for (const def of output.values()) {
    for (const clause of def.clauses) {
      for (const join of [...clause.joins, ...clause.tests]) {
        const key = getPredicateId(join.predicate);
        if (variants.get(key)?.length === 1) join.relation = key;
      }
    }
  }
  if (!output.has(root)) throw new Error(`Missing definition ${root}`);
  return output;
}

/** Expand positive calls in source order, rejecting incompatible shared variables. */
function alternatives(clause: Clause, variants: Map<string, Variant[]>): Alternative[] {
  const variables = new Map<string, string>();
  for (const t of clause.head.terms) {
    const tag = typeOf(t, variables);
    if (t.kind === "variable" && tag) variables.set(t.name, tag);
  }
  let branches: Alternative[] = [{ joins: [], variables }];
  for (const join of clause.joins) {
    const key = getPredicateId(join.predicate);
    const next: Alternative[] = [];
    for (const branch of branches) {
      for (const choice of variants.get(key) ?? []) {
        const vars = new Map(branch.variables);
        const matches = join.predicate.terms.every((term, i) => {
          const type = typeOf(term, vars);
          const expected = choice.tags[i];
          if (type && expected && type !== expected) return false;
          if (term.kind === "variable" && expected) vars.set(term.name, expected);
          return true;
        });
        if (matches)
          next.push({
            joins: [...branch.joins, { ...join, relation: choice.id }],
            variables: vars,
          });
        if (next.length > 4096) throw new Error("Too many typed alternatives");
      }
    }
    branches = next;
  }
  for (const branch of branches) {
    for (const assignment of clause.equalities) {
      const type = typeOf(assignment.term, branch.variables);
      if (type && !branch.variables.has(assignment.name))
        branch.variables.set(assignment.name, type);
    }
    for (const test of clause.tests) {
      if (test.negated || test.predicate.name !== "eq") continue;
      const [a, b] = test.predicate.terms;
      for (const [left, right] of [
        [a, b],
        [b, a],
      ]) {
        if (left.kind !== "variable" || branch.variables.has(left.name)) continue;
        const type = typeOf(right, branch.variables);
        if (type) branch.variables.set(left.name, type);
      }
    }
  }
  return branches;
}

function typeOf(term: Term, variables: Map<string, string>): string | null {
  if (term.kind === "runtime") return null;
  if (term.kind !== "variable") return literalStorage(term).tag;
  return qualifierTag(term.qualifier) ?? variables.get(term.name) ?? null;
}
