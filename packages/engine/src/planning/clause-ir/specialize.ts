import type { Optimization } from "../invariant.js";
import { optimizeInvariants, uniqueProjection } from "../invariant.js";
import type { ProgramDefinition } from "../../public-contract.js";
import { expandVariants } from "./variants.js";

import { stringifyValues } from "@useverdict/values";
import { getPredicateId, detectSCCs } from "../../evaluation/dependency-graph.js";
import type { GroundTerm, Term } from "../../types.js";
import { inputs, type Definition } from "./definitions.js";
import { planStorage, logicalTag, literalStorage, qualifierTag } from "../storage.js";
import type { Clause } from "./normalize.js";
import type { PhysicalType } from "../sql-plan.js";

export type Demand = {
  tag?: string;
  literal?: GroundTerm;
  domain?: readonly string[];
  slot?: number;
  otherLiteral?: boolean;
  outer?: readonly string[];
  physical?: PhysicalType;
};
export type ClausePlan = {
  root: string;
  uniqueProjection?: boolean;
  audit?: boolean;
  hasInvariants?: boolean;
  optimizations?: Optimization[];
  original?: ReadonlyMap<string, Definition>;
  order: Definition[];
  definitions: Map<string, Definition>;
  recursive: Set<string>;
  components: Map<string, readonly string[]>;
  demands: Map<string, Demand[]>;
};
const maxDemandVariants = 8;

/** Resolve each call against compatible producers before computing SCCs.
 * A recursive call can reuse the working relation only when the resolved
 * producer set and its fixed bindings agree. */
export function specializeClauses(
  program: ReadonlyMap<string, Definition>,
  root: string,
  input: Demand[],
  context?: readonly { name: string; tags: readonly string[] }[],
  policy?: ProgramDefinition,
  proof = false,
  setOutput = false,
): ClausePlan {
  const originalProgram = program;
  const mappedSet = context && [...program.values()].some((d) => d.sources.length);
  const typedContext = policy?.contextDeclarations?.some((d, i, all) =>
    all
      .slice(0, i)
      .some((other) => other.predicate === d.predicate && other.terms.length === d.terms.length),
  );
  program = expandVariants(program, root, context, typedContext);
  const optimizations = policy?.dataInvariants?.length
    ? optimizeInvariants(program, policy, context ?? [], root)
    : [];
  const unique =
    setOutput &&
    !!policy?.dataInvariants?.length &&
    !proof &&
    input.some((d) => d.slot === undefined && !d.literal && !d.outer) &&
    root !== "authorize/3" &&
    uniqueProjection(program, policy, context ?? [], root, optimizations);
  const layouts = planStorage(program);
  const definitions = new Map<string, Definition>();
  const demands = new Map<string, Demand[]>();
  const variants = new Map<string, Map<string, string>>();
  const edges = new Map<string, Set<string>>();
  const active = new Map<string, string>();
  function visit(name: string, requested: Demand[]): string {
    const original = program.get(name);
    if (!original) throw new Error(`Missing definition ${name}`);
    const byDemand = variants.get(name) ?? new Map<string, string>();
    variants.set(name, byDemand);
    let demand = requested;
    let key = stringifyValues(demand);
    if (!byDemand.has(key) && byDemand.size >= maxDemandVariants - 1) {
      demand = [];
      key = stringifyValues(demand);
    }
    const existing = byDemand.get(key);
    if (existing) return existing;
    const sources = original.sources.filter((source) =>
      source.terms.every((term, i) => !demand[i]?.tag || demand[i].tag === logicalTag(term.type)),
    );
    const feasible = original.clauses.flatMap((c) => {
      if (!matches(c.head.terms, demand)) return [];
      const inferred = bindings(c, [], layouts);
      if (
        !c.head.terms.every(
          (term, i) =>
            (mappedSet &&
              i === 1 &&
              (original.name === "allow" || original.name === "deny") &&
              term.kind === "variable") ||
            compatible(constraint(term, inferred), demand[i]),
        )
      )
        return [];
      const clause = {
        ...c,
        literalFilters: c.literalFilters.slice(),
        equalities: c.equalities.slice(),
        joins: c.joins.map((j) => ({ ...j })),
        tests: c.tests.map((t) => ({ ...t })),
      };
      if (context && !proof) {
        const bound = bindings(clause, demand, layouts);
        if (!foldLiteralJoins(clause, originalProgram, (term) => constraint(term, bound), context))
          return [];
      }
      return [clause];
    });
    const prior = active.get(name);
    if (prior) {
      const parent = definitions.get(prior)!;
      if (
        parent.sources.length === sources.length &&
        parent.sources.every((source, i) => source === sources[i]) &&
        parent.clauses.length === feasible.length &&
        parent.clauses.every((c, i) => c.head === feasible[i].head)
      )
        return prior;
    }
    const id = byDemand.size ? `${name}:${byDemand.size}` : name;
    byDemand.set(key, id);
    const view = {
      ...original,
      id,
      sources,
      clauses: feasible,
    };
    definitions.set(id, view);
    demands.set(id, demand);
    const deps = new Set<string>();
    edges.set(id, deps);
    active.set(name, id);
    for (const clause of view.clauses) {
      const bound = bindings(clause, demand, layouts);
      for (const call of inputs(clause)) {
        const target = call.relation ?? getPredicateId(call.predicate);
        const args = call.predicate.terms.map((t) => constraint(t, bound));
        if (target === name) {
          for (const [i, term] of call.predicate.terms.entries()) {
            const head = clause.head.terms[i];
            if (term.kind === "variable" && (head.kind !== "variable" || term.name !== head.name))
              args[i] = { tag: args[i].tag };
          }
        }
        call.relation = visit(target, args);
        deps.add(call.relation);
      }
    }
    if (prior) active.set(name, prior);
    else active.delete(name);
    return id;
  }
  const selected = visit(root, input);
  const components = detectSCCs({ edges, predicates: new Set(definitions.keys()) });
  const recursive = new Set<string>();
  const groups = new Map<string, readonly string[]>();
  const order: Definition[] = [];
  for (const component of components) {
    for (const id of component.predicates) {
      if (component.isRecursive) recursive.add(id);
      if (component.predicates.size > 1) groups.set(id, [...component.predicates]);
      order.push(definitions.get(id)!);
    }
  }
  return {
    root: selected,
    optimizations,
    audit: policy?.audit,
    hasInvariants: !!policy?.dataInvariants?.length,
    uniqueProjection: unique,
    original: originalProgram,
    definitions,
    order,
    recursive,
    demands,
    components: groups,
  };
}

/** Unknown fields stay eligible until the caller supplies a binding. */
function compatible(actual: Demand, requested?: Demand): boolean {
  if (!requested) return true;
  if (actual.tag && requested.tag && actual.tag !== requested.tag) return false;
  if (!actual.literal) return true;
  if (requested.otherLiteral && actual.literal.kind === "constant") return false;
  if (requested.domain && !requested.domain.includes(stringifyValues(actual.literal))) return false;
  return (
    !requested.literal || stringifyValues(actual.literal) === stringifyValues(requested.literal)
  );
}

function matches(terms: Term[], input: Demand[]): boolean {
  return terms.every((term, i) => compatible(constraint(term), input[i]));
}

/** Carry only policy literals and slot identities, never a caller's ground value. */
function bindings(
  clause: Clause,
  input: Demand[],
  layouts: ReturnType<typeof planStorage>,
): Map<string, Demand> {
  const result = new Map<string, Demand>();
  for (const [i, term] of clause.head.terms.entries()) {
    if (term.kind === "variable" && input[i]) result.set(term.name, input[i]);
  }
  for (const assignment of clause.equalities)
    result.set(assignment.name, constraint(assignment.term, result));
  for (const filter of clause.literalFilters) {
    const name = filter.term.name;
    const prior = result.get(name);
    if (!prior?.literal) {
      const domain = filter.values.map((value) => stringifyValues(value));
      result.set(name, {
        ...prior,
        domain: domain.filter((value) => !prior?.domain || prior.domain.includes(value)),
      });
    }
  }
  for (const join of clause.joins) {
    for (const [i, term] of join.predicate.terms.entries()) {
      if (term.kind !== "variable") continue;
      const inferred = layouts.get(join.relation ?? getPredicateId(join.predicate))?.[i]?.tag;
      const tag = qualifierTag(term.qualifier) ?? inferred;
      if (tag && !result.get(term.name)?.tag)
        result.set(term.name, { ...result.get(term.name), tag });
    }
  }
  return result;
}

function constraint(term: Term, bound?: Map<string, Demand>): Demand {
  if (term.kind === "variable" && bound?.has(term.name)) return bound.get(term.name)!;
  if (term.kind === "variable" || term.kind === "runtime") {
    const tag = qualifierTag(term.qualifier);
    return tag ? { tag } : {};
  }
  return { tag: literalStorage(term).tag!, literal: term };
}

/** A disjoint set of policy facts can restrict an existing binding without
 * multiplying rows. Retain joins for tuples that supply another variable. */
function foldLiteralJoins(
  clause: Clause,
  definitions: ReadonlyMap<string, Definition>,
  constraint: (term: Term) => Demand,
  context: readonly { name: string; tags: readonly string[] }[],
): boolean {
  const remaining: typeof clause.joins = [];
  for (const join of clause.joins) {
    const target = definitions.get(getPredicateId(join.predicate))!;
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
    const demand = terms.map(constraint);
    const matching = target.clauses.filter((c) => matches(c.head.terms, demand));
    if (!matching.length) return false;
    const free = terms.filter(
      (term) => term.kind === "variable" && !demand[terms.indexOf(term)].literal,
    );
    const variable = free[0];
    const shared = (name: string) =>
      clause.joins.some(
        (other) =>
          other !== join &&
          other.predicate.terms.some((t) => t.kind === "variable" && t.name === name),
      );
    if (free.length !== 1 || variable.kind !== "variable" || !shared(variable.name)) {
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
      if (term.kind === "variable" && demand[i]?.literal && !shared(term.name)) {
        clause.equalities.push({ name: term.name, term: demand[i].literal! });
      }
    }
    clause.literalFilters.push({ term: variable, values });
  }
  clause.joins = remaining;
  return true;
}
