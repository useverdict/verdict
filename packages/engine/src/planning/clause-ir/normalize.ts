import type { Assumption } from "../../public-contract.js";
import { literalStorage } from "../storage.js";
import { stringifyValues } from "@useverdict/values";
import type { Condition, GroundTerm, Predicate, Rule, Term, Variable } from "../../types.js";

export type LiteralFilter = { term: Variable; values: GroundTerm[] };
type Input = {
  predicate: Predicate;
  index: number;
  relation?: string;
  proofSeed?: { name: string; index: number; terms: Term[] };
};
export type Clause = {
  evidence?: { source: Assumption; predicate?: Predicate }[];
  head: Predicate;
  index: number;
  synthetic: boolean;
  provenance?: Rule["provenance"];
  joins: Input[];
  tests: (Input & { negated: boolean })[];
  equalities: { name: string; term: Term }[];
  unbound: number[];
  literalFilters: LiteralFilter[];
};

type Factor = Condition | { kind: "filter"; filter: LiteralFilter };
const maxProductArms = 8;

/** Expand small products in source order. Keep larger factors as local relations
 * so each derivation still contributes one row to a bag projection. */
export function normalizeRule(rule: Rule, index: number, preserveAlternatives = false): Clause[] {
  const clauses: Clause[] = [];
  let next = 0;
  function helper(arms: Factor[][], terms: Variable[]): Factor[][] {
    const head = { name: `_vd_or_${index}_${++next}`, terms };
    for (const arm of arms) clauses.push(lower(head, arm, index, true, rule.provenance));
    return [[{ kind: "predicate", predicate: head }]];
  }

  function expand(body: Condition, outer: Set<string>): Factor[][] {
    if (body.kind === "not" && body.condition.kind !== "predicate") {
      if (body.condition.kind === "not") return expand(body.condition.condition, outer);
      const variablesInScope = variables([...names(body)].filter((name) => outer.has(name)));
      const inner = helper(expand(body.condition, outer), variablesInScope)[0][0];
      if (inner.kind !== "predicate") throw new Error("Expected a negated helper");
      return [[{ kind: "not", condition: inner }]];
    }
    if (body.kind === "or") {
      const folded = !preserveAlternatives && foldAlternatives(body, `#literal_${index}_${++next}`);
      if (folded) return [folded];
      return body.conditions.flatMap((child) => expand(child, outer));
    }
    if (body.kind !== "and") return [[body]];
    const siblings = flatten(body);
    const groups = siblings.filter((c) => c.kind === "or").length;

    const counts = new Map<string, number>();
    for (const child of siblings) {
      for (const name of names(child)) counts.set(name, (counts.get(name) ?? 0) + 1);
    }
    let arms: Factor[][] = [[]];
    for (const [i, child] of siblings.entries()) {
      if (child.kind !== "or") {
        if (child.kind === "not" && child.condition.kind !== "predicate") {
          const shared = new Set([
            ...outer,
            ...[...names(child)].filter((name) => counts.get(name)! > 1),
          ]);
          const sub = expand(child, shared);
          arms = arms.flatMap((arm) => sub.map((factors) => [...arm, ...factors]));
        } else for (const arm of arms) arm.push(child);
        continue;
      }
      const filter = literalGroup(child, siblings);
      if (preserveAlternatives && filter && siblings.slice(i + 1).some((c) => positive(c))) {
        const choices = expand(child, outer);
        arms = arms.flatMap((left) => choices.map((right) => [...left, ...right]));
        continue;
      }
      if (filter) {
        for (const arm of arms) arm.push({ kind: "filter", filter });
        continue;
      }
      const live = [...names(child)].filter((name) => outer.has(name) || counts.get(name)! > 1);
      let right = expand(child, new Set(live));
      if (arms.length * right.length > maxProductArms && (arms.length > 1 || groups > 1)) {
        if (arms.length > 1 && !right.every((arm) => selfContained(arm, live))) {
          const needed = new Set(outer);
          for (const tail of siblings.slice(i)) for (const name of names(tail)) needed.add(name);
          const prefix = new Set(arms.flatMap((arm) => arm.flatMap((f) => [...names(f)])));
          arms = helper(arms, variables([...prefix].filter((name) => needed.has(name))));
        } else {
          right = helper(right, variables(live));
        }
      }
      arms = arms.flatMap((left) => right.map((arm) => [...left, ...arm]));
    }
    return arms;
  }

  const outer = names({ kind: "predicate", predicate: rule.head });
  const arms = rule.body ? expand(rule.body, outer) : [[]];
  for (const arm of arms) clauses.push(lower(rule.head, arm, index, false, rule.provenance));
  if (!preserveAlternatives) return clauses;
  const seen = new Set<string>();
  return clauses.filter(({ joins, tests, head, equalities, literalFilters }) => {
    const key = stringifyValues([head, joins, tests, equalities, literalFilters]);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

/** Replace a single changing literal in otherwise identical positive calls.
 * Duplicate alternatives contribute bag rows and must stay separate. */
function foldAlternatives(
  body: Extract<Condition, { kind: "or" }>,
  name: string,
): Factor[] | undefined {
  const branches = body.conditions;
  const first = branches[0];
  if (branches.length < 2 || first.kind !== "predicate" || !positive(first)) return;
  const predicate = first.predicate;
  let position = -1;
  for (const branch of branches) {
    if (
      branch.kind !== "predicate" ||
      branch.predicate.name !== predicate.name ||
      branch.predicate.terms.length !== predicate.terms.length
    )
      return;
    for (const [i, t] of branch.predicate.terms.entries()) {
      if (stringifyValues(t) === stringifyValues(predicate.terms[i])) continue;
      if (position >= 0 && position !== i) return;
      position = i;
    }
  }
  if (position < 0) return;
  const values: GroundTerm[] = [];
  const seen = new Set<string>();
  for (const branch of branches) {
    if (branch.kind !== "predicate") return;
    const term = branch.predicate.terms[position];
    if (term.kind !== "constant" && term.kind !== "identity") return;
    if (values.length && literalStorage(term).tag !== literalStorage(values[0]).tag) return;
    const key = stringifyValues(term);
    if (seen.has(key)) return;
    seen.add(key);
    values.push(term);
  }
  const term: Variable = { kind: "variable", name };
  const terms = predicate.terms.slice();
  terms[position] = term;
  return [
    { kind: "predicate", predicate: { ...predicate, terms } },
    { kind: "filter", filter: { term, values } },
  ];
}

function variables(names: string[]): Variable[] {
  return names.map((name) => ({ kind: "variable", name }));
}

function flatten(body: Condition): Condition[] {
  return body.kind === "and" ? body.conditions.flatMap(flatten) : [body];
}

function names(factor: Factor): Set<string> {
  if (factor.kind === "filter") return new Set([factor.filter.term.name]);
  if (factor.kind === "not") return names(factor.condition);
  if (factor.kind !== "predicate") return new Set(factor.conditions.flatMap((c) => [...names(c)]));
  return new Set(factor.predicate.terms.flatMap((t) => (t.kind === "variable" ? [t.name] : [])));
}

function positive(factor: Factor): factor is Extract<Condition, { kind: "predicate" }> {
  return factor.kind === "predicate" && !isComparisonPredicate(factor.predicate.name);
}

/** A helper must supply its projection and all operands of residual tests. */
function selfContained(arm: Factor[], live: string[]): boolean {
  const needed = new Set(live);
  const bound = new Set<string>();
  for (const factor of arm) {
    const target = positive(factor) ? bound : needed;
    for (const name of names(factor)) target.add(name);
  }
  return [...needed].every((name) => bound.has(name));
}

/** Only fold equalities that test an existing binding of one logical type. */
function literalGroup(
  group: Extract<Condition, { kind: "or" }>,
  siblings: Condition[],
): LiteralFilter | undefined {
  let term: Variable | undefined;
  const values = new Map<string, GroundTerm>();
  for (const branch of group.conditions) {
    if (branch.kind !== "predicate" || branch.predicate.name !== "eq") return;
    let [left, right] = branch.predicate.terms;
    if (right.kind === "variable") [left, right] = [right, left];
    if (left.kind !== "variable" || (right.kind !== "identity" && right.kind !== "constant"))
      return;
    if (
      term &&
      (left.name !== term.name ||
        left.qualifier !== term.qualifier ||
        literalStorage(right).tag !== literalStorage(values.values().next().value!).tag)
    )
      return;
    term = left;
    const key = stringifyValues(right);
    if (values.has(key)) return;
    values.set(key, right);
  }
  if (!term || !siblings.some((c) => positive(c) && names(c).has(term!.name))) return;
  return { term, values: [...values.values()] };
}

/** Resolve equality chains after positive joins and retain the original tests
 * for type checks and proof evidence. */
function lower(
  head: Predicate,
  arm: Factor[],
  index: number,
  synthetic: boolean,
  provenance: Rule["provenance"],
): Clause {
  const clause: Clause = {
    head,
    index,
    synthetic,
    provenance,
    joins: [],
    tests: [],
    equalities: [],
    unbound: [],
    literalFilters: [],
  };
  const bound = new Set<string>();
  for (const factor of arm) {
    if (factor.kind === "filter") {
      clause.literalFilters.push(factor.filter);
      continue;
    }
    const input = factor.kind === "not" ? factor.condition : factor;
    if (input.kind !== "predicate") throw new Error("Expected a predicate under negation");
    const entry = { predicate: input.predicate, index: clause.joins.length + clause.tests.length };
    if (positive(factor)) {
      clause.joins.push(entry);
      for (const name of names(factor)) bound.add(name);
    } else {
      clause.tests.push({ ...entry, negated: factor.kind === "not" });
    }
  }
  const available = (term: Term) => term.kind !== "variable" || bound.has(term.name);
  let changed = true;
  while (changed) {
    changed = false;
    for (const { predicate, negated } of clause.tests) {
      if (negated || predicate.name !== "eq") continue;
      const [a, b] = predicate.terms;
      for (const [left, right] of [
        [a, b],
        [b, a],
      ]) {
        if (left.kind === "variable" && !bound.has(left.name) && available(right)) {
          clause.equalities.push({ name: left.name, term: right });
          bound.add(left.name);
          changed = true;
        }
      }
    }
  }
  for (const [position, term] of head.terms.entries())
    if (!available(term)) clause.unbound.push(position);
  return clause;
}

const comparisons = new Set(["eq", "neq", "gt", "gte", "lt", "lte"]);

/** Returns whether the name denotes an engine comparison instead of a rule predicate. */
export function isComparisonPredicate(name: string): boolean {
  return comparisons.has(name);
}
