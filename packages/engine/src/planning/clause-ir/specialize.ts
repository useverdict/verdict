import { stringifyValues } from "@useverdict/values";
import { getPredicateId, detectSCCs } from "../../evaluation/dependency-graph.js";
import type { GroundTerm, Term } from "../../types.js";
import { inputs, type Definition } from "./definitions.js";
import { planStorage, logicalTag } from "../storage.js";
import type { Clause } from "./normalize.js";
import type { PhysicalType } from "../sql-plan.js";

export type Demand = {
  tag?: string;
  literal?: GroundTerm;
  slot?: number;
  otherLiteral?: boolean;
  outer?: readonly string[];
  physical?: PhysicalType;
};
export type ClausePlan = {
  root: string;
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
): ClausePlan {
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
    const clauses = original.clauses.filter((c) => {
      if (!matches(c.head.terms, demand)) return false;
      const inferred = bindings(c, [], layouts);
      return c.head.terms.every(
        (term, i) =>
          !demand[i]?.tag ||
          !constraint(term, inferred).tag ||
          constraint(term, inferred).tag === demand[i].tag,
      );
    });
    const prior = active.get(name);
    if (prior) {
      const parent = definitions.get(prior)!;
      if (
        parent.sources.length === sources.length &&
        parent.sources.every((source, i) => source === sources[i]) &&
        parent.clauses.length === clauses.length &&
        parent.clauses.every((c, i) => c.head === clauses[i].head)
      )
        return prior;
    }
    const id = byDemand.size ? `${name}#${byDemand.size}` : name;
    byDemand.set(key, id);
    const view = {
      ...original,
      id,
      sources,
      clauses: clauses.map((c) => ({
        ...c,
        literalFilters: c.literalFilters.slice(),
        joins: c.joins.map((j) => ({ ...j })),
        tests: c.tests.map((t) => ({ ...t })),
      })),
    };
    definitions.set(id, view);
    demands.set(id, demand);
    const deps = new Set<string>();
    edges.set(id, deps);
    active.set(name, id);
    for (const clause of view.clauses) {
      const bound = bindings(clause, demand, layouts);
      for (const call of inputs(clause)) {
        const target = getPredicateId(call.predicate);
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
  return { root: selected, definitions, order, recursive, demands, components: groups };
}

function matches(terms: Term[], input: Demand[]): boolean {
  return terms.every((term, i) => {
    const requested = input[i];
    if (!requested) return true;
    const actual = constraint(term, new Map());
    if (requested.otherLiteral && actual.literal?.kind === "constant") return false;
    if (actual.tag && requested.tag && actual.tag !== requested.tag) return false;
    return (
      !actual.literal ||
      !requested.literal ||
      stringifyValues(actual.literal) === stringifyValues(requested.literal)
    );
  });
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
  for (const join of clause.joins) {
    for (const [i, term] of join.predicate.terms.entries()) {
      if (term.kind !== "variable") continue;
      const inferred = layouts.get(getPredicateId(join.predicate))?.[i]?.tag;
      const tag = constraint(term, new Map()).tag ?? inferred;
      if (tag && !result.get(term.name)?.tag)
        result.set(term.name, { ...result.get(term.name), tag });
    }
  }
  return result;
}

function constraint(term: Term, bound: Map<string, Demand>): Demand {
  if (term.kind === "identity") return { tag: `identity:${term.type}`, literal: term };
  if (term.kind === "constant") {
    const tag =
      typeof term.value === "number" || typeof term.value === "bigint"
        ? "integer"
        : typeof term.value;
    return { tag, literal: term };
  }
  if (term.kind === "variable" && bound.has(term.name)) return bound.get(term.name)!;
  const q = term.qualifier;
  if (!q || q === "any" || q === "primitive") return {};
  return { tag: q === "int" ? "integer" : q === "string" || q === "boolean" ? q : `identity:${q}` };
}
