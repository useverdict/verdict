import { stringifyValues } from "@useverdict/values";
import { getPredicateId } from "../../evaluation/dependency-graph.js";
import type { Term } from "../../types.js";
import type { ClausePlan } from "./specialize.js";
import { inputs, type Definition } from "./definitions.js";
import type { Clause } from "./normalize.js";

export type LinearStep = { moving: number; edge: string; from: number; rule: Clause };

/** Recognize a single self-reference with one changing position. The edge
 * starts at the new head value and ends at the previous working value. */
export function linearStep(definition: Definition): LinearStep | undefined {
  return findLinearStep(definition, false);
}

/** A reverse walk can evaluate invariant filters on the reached base rows. */
export function findLinearStep(
  definition: Definition,
  allowInvariantFilters: boolean,
): LinearStep | undefined {
  if (definition.arity < 1 || definition.arity > 3) return;
  const id = definition.id ?? `${definition.name}/${definition.arity}`;
  const steps = definition.clauses.filter((c) =>
    c.joins.some((j) => (j.relation ?? getPredicateId(j.predicate)) === id),
  );
  if (steps.length !== 1) return;
  const rule = steps[0];
  if (
    rule.joins.length !== 2 ||
    (!allowInvariantFilters && rule.tests.length) ||
    rule.equalities.length ||
    (!allowInvariantFilters && rule.literalFilters.length)
  )
    return;
  const self = rule.joins.find((j) => (j.relation ?? getPredicateId(j.predicate)) === id)!;
  const edge = rule.joins.find((j) => (j.relation ?? getPredicateId(j.predicate)) !== id);
  if (!edge || edge.predicate.terms.length !== 2) return;
  const head = rule.head.terms;
  const prior = self.predicate.terms;
  let moving = -1;
  for (const [i, term] of head.entries()) {
    if (sameVariable(term, prior[i])) continue;
    if (constantContext(definition, i, term) && stringifyValues(term) === stringifyValues(prior[i]))
      continue;
    if (moving >= 0) return;
    moving = i;
  }
  if (
    moving < 0 ||
    head.some((t) => sameVariable(t, prior[moving])) ||
    prior.some((t) => sameVariable(t, head[moving]))
  )
    return;
  const from = edge.predicate.terms.findIndex((t) => sameVariable(t, head[moving]));
  if (from < 0 || !sameVariable(edge.predicate.terms[1 - from], prior[moving])) return;
  if (allowInvariantFilters) {
    const changes = [head[moving], prior[moving]];
    if (
      rule.tests.some((t) =>
        t.predicate.terms.some((v) => changes.some((c) => sameVariable(c, v))),
      ) ||
      rule.literalFilters.some((f) => changes.some((c) => sameVariable(c, f.term)))
    )
      return;
  }
  return { moving, edge: edge.relation ?? getPredicateId(edge.predicate), from, rule };
}

/** A reverse closure can start at the first neighbor only if the sole
 * seed projects the same edge without extra constraints. */
export function strictClosure(definition: Definition, step: LinearStep): boolean {
  if (definition.arity !== 2 || definition.clauses.length !== 2 || hasOtherProducers(definition))
    return false;
  const seed = definition.clauses.find((c) => c !== step.rule);
  if (
    !seed ||
    seed.joins.length !== 1 ||
    seed.tests.length ||
    seed.equalities.length ||
    seed.literalFilters.length
  )
    return false;
  const edge = seed.joins[0].predicate;
  if ((seed.joins[0].relation ?? getPredicateId(edge)) !== step.edge) return false;
  const head = seed.head.terms;
  return (
    [...head, ...edge.terms].every((t) => t.kind === "variable" && !t.qualifier) &&
    !sameVariable(head[0], head[1]) &&
    sameVariable(edge.terms[step.from], head[step.moving]) &&
    sameVariable(edge.terms[1 - step.from], head[1 - step.moving])
  );
}

/** Repeatedly following a strict closure reaches exactly the same fixed point
 * as following its base edges. Check the original producers too, since demand
 * specialization can hide a mapping or a second seed. */
export function contractStep(plan: ClausePlan, step: LinearStep): Clause {
  const helper = plan.definitions.get(step.edge)!;
  const original = plan.original?.get(`${helper.name}/${helper.arity}`) ?? helper;
  const shape = linearStep(original);
  // A reversed seed also defines a strict closure, but replacing the call
  // without swapping its arguments would reverse the outer traversal.
  if (!shape || shape.from !== shape.moving || !strictClosure(original, shape)) return step.rule;
  const inner = linearStep(helper);
  if (
    !inner ||
    inner.from !== inner.moving ||
    !strictClosure(helper, inner) ||
    plan.components.has(step.edge)
  )
    return step.rule;
  const edge = inner.rule.joins.find((j) => j.relation === inner.edge)!;
  if (edge.proofSeed || inner.edge === helper.id) return step.rule;

  return {
    ...step.rule,
    joins: step.rule.joins.map((j) =>
      j.relation === step.edge
        ? { ...j, relation: inner.edge, predicate: { ...j.predicate, name: edge.predicate.name } }
        : j,
    ),
  };
}

function sameVariable(a: Term, b: Term): boolean {
  return a.kind === "variable" && b.kind === "variable" && a.name === b.name;
}

function hasOtherProducers(definition: Definition): boolean {
  return !!(definition.sources.length || definition.context.length || definition.facts.length);
}

/** An invariant literal must also constrain every seed. */
function constantContext(definition: Definition, position: number, term: Term): boolean {
  if (term.kind !== "constant" && term.kind !== "identity") return false;
  return (
    !hasOtherProducers(definition) &&
    definition.clauses.every(
      (c) => stringifyValues(c.head.terms[position]) === stringifyValues(term),
    )
  );
}

export type SeedJoin = { joins: Clause["joins"]; keys: { position: number; name: string }[] };

/** Restrict an unbound walk only when every external use supplies a key
 * from a relation that does not depend on the walk. */
export function walkSeeds(plan: ClausePlan): Map<string, SeedJoin[]> {
  const walks = new Map<string, LinearStep>();
  const blocked = new Set<string>();
  for (const def of plan.order) {
    const id = def.id!;
    const step = linearStep(def);
    if (step && !plan.demands.get(id)?.some((d) => d.slot !== undefined)) {
      walks.set(id, step);
      blocked.add(id);
    }
    if (def.clauses.some((c) => inputs(c).some((j) => blocked.has(j.relation!)))) blocked.add(id);
  }
  const seeds = new Map<string, SeedJoin[]>();
  for (const [id, step] of walks) {
    const found: SeedJoin[] = [];
    let complete = true;
    for (const def of plan.order) {
      for (const clause of def.clauses) {
        for (const call of inputs(clause)) {
          if (call.relation !== id || clause === step.rule) continue;
          const joins = clause.joins.filter((j) => j !== call && !blocked.has(j.relation!));
          const keys = call.predicate.terms.flatMap((term, position) => {
            if (position === step.moving || term.kind !== "variable") return [];
            return joins.some((j) => j.predicate.terms.some((t) => sameVariable(t, term)))
              ? [{ position, name: term.name }]
              : [];
          });
          if (!keys.length || !clause.joins.includes(call) || plan.recursive.has(def.id!))
            complete = false;
          else found.push({ joins, keys });
        }
      }
    }
    if (complete && found.length) seeds.set(id, found);
  }
  return seeds;
}

/** The transitive closure of a single edge is unchanged by composing it
 * with that edge on the right. Reject other nonlinear fixed points. */
export function linearizeClosure(
  plan: ClausePlan,
  context: readonly { name: string; tags: readonly string[] }[],
): boolean {
  for (const def of plan.order) {
    if (!plan.recursive.has(def.id!)) continue;
    for (const clause of def.clauses) {
      const refs = clause.joins.filter((j) => j.relation === def.id);
      if (refs.length < 2) continue;
      const seed = def.clauses.find((c) => c !== clause);
      if (
        !seed ||
        def.arity !== 2 ||
        def.clauses.length !== 2 ||
        hasOtherProducers(def) ||
        context.some((f) => f.name === def.name && f.tags.length === def.arity) ||
        seed.joins.length !== 1 ||
        seed.joins[0].relation === def.id ||
        seed.tests.length ||
        seed.equalities.length ||
        seed.literalFilters.length ||
        clause.joins.length !== 2 ||
        clause.equalities.length ||
        clause.literalFilters.length
      )
        return false;
      const edge = seed.joins[0];
      const [x, y] = seed.head.terms;
      const [start, end] = clause.head.terms;
      const [a, middle] = refs[0].predicate.terms;
      const [next, b] = refs[1].predicate.terms;
      if (
        !sameVariable(x, edge.predicate.terms[0]) ||
        !sameVariable(y, edge.predicate.terms[1]) ||
        sameVariable(x, y) ||
        !matchesComposition(clause, start, end, a, middle, next, b) ||
        [...seed.head.terms, ...edge.predicate.terms].some(
          (t) => t.kind !== "variable" || t.qualifier,
        )
      )
        return false;
      refs[1].proofSeed = { name: def.name, index: seed.index, terms: seed.head.terms };
      refs[1].relation = edge.relation;
      refs[1].predicate = { ...refs[1].predicate, name: edge.predicate.name };
    }
  }
  return true;
}

/** Match the three path positions modulo positive equalities. Keep the original
 * joins and tests so proof witnesses retain every binding and comparison. */
function matchesComposition(
  clause: Clause,
  start: Term,
  end: Term,
  a: Term,
  middle: Term,
  next: Term,
  b: Term,
): boolean {
  const classes = new Map<string, string>();
  for (const term of [a, middle, next, b]) {
    if (term.kind !== "variable" || term.qualifier) return false;
    classes.set(term.name, term.name);
  }
  const group = (term: Term) =>
    term.kind === "variable" && !term.qualifier ? classes.get(term.name) : undefined;
  for (const { predicate, negated } of clause.tests) {
    if (negated || predicate.name !== "eq" || predicate.terms.length !== 2) return false;
    const left = group(predicate.terms[0]);
    const right = group(predicate.terms[1]);
    if (left === undefined || right === undefined || left === right) return false;
    for (const [name, current] of classes) if (current === right) classes.set(name, left);
  }
  return (
    group(start) === group(a) &&
    group(end) === group(b) &&
    group(middle) === group(next) &&
    new Set(classes.values()).size === 3
  );
}
