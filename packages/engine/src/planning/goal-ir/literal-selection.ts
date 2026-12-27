import { isIntegerValue, normalizeInteger, stringifyValues } from "@useverdict/values";
import type { Constant } from "../../types.js";
import type {
  Clause,
  FixedpointRegion,
  Goal,
  ProgramPlan,
  RelationDefinition,
  SemanticPlan,
  SemanticTerm,
} from "./types.js";
import { relationGoals, variablesIn, rebuildSourceRegions } from "./compile-program.js";
import { buildDemands } from "./demands.js";

type LiteralProgram = Pick<ProgramPlan, "definitions" | "goals" | "literals" | "regions">;

/**
 * Reconsider literal routes after typed views remove incompatible callers.
 * @param plan Typed source with its verified pre-specialization source retained.
 * @returns The same source on ineligible/no-op analysis, or a filtered graph
 * preserving stored alternatives, original clause presentation and slot origins.
 */
export function refineTypedSourceLiterals(plan: SemanticPlan): SemanticPlan {
  const goals = new Map(plan.goals.map((g) => [g.id, g]));
  const root = goals.get(plan.root);
  if (root?.kind !== "relation" || !plan.typeSpecialization) return plan;
  const assumption = plan.specialization.assumptions[0];
  const position =
    assumption && "slot" in assumption
      ? (plan.parameters.find((s) => s.id === assumption.slot)?.argumentPosition ?? -1)
      : -1;
  const key =
    assumption?.kind === "slot-value" && assumption.value.kind === "constant"
      ? literalKey(assumption.value.value)
      : null;
  const analysis = buildPropagatedLiteralAnalysis(
    plan,
    root.reference.definition,
    position,
    plan.parameters.map((s) => s.argumentPosition),
  );
  const selected = analysis?.select(key);
  if (!selected) return plan;
  const retained = new Set<string>();
  const visit = (id: string): void => {
    if (retained.has(id)) return;
    retained.add(id);
    const g = goals.get(id)!;
    if (g.kind === "and") g.goals.forEach(visit);
    else if (g.kind === "or") g.branches.forEach((b) => visit(b.goal));
    else if (g.kind === "not") visit(g.goal);
  };
  visit(plan.root);
  for (const definition of selected.definitions)
    for (const clause of definition.clauses) visit(clause.goal);
  const presentations = new Map(plan.presentation?.definitions.map((d) => [d.definition, d]));
  return {
    ...plan,
    definitions: selected.definitions,
    regions: selected.regions ?? plan.regions,
    goals: plan.goals.filter((g) => retained.has(g.id)),
    demands: [],
    provenance: plan.provenance.filter((p) => retained.has(p.node)),
    presentation: plan.presentation && {
      ...plan.presentation,
      nodes: plan.presentation.nodes.filter((n) => retained.has(n.goal)),
      definitions: selected.definitions.map((d) => {
        const presentation = presentations.get(d.id)!;
        const retained = new Set(d.clauses.map((c) => c.id));
        return {
          ...presentation,
          clauses: presentation.clauses.filter((c) => retained.has(c.clause)),
        };
      }),
      synthesized: plan.presentation.synthesized.filter((s) => retained.has(s.goal)),
    },
  };
}

export type LiteralAnalysis = {
  readonly known: ReadonlyMap<string, Constant>;
  readonly select: (key: string | null) => {
    readonly definitions: readonly RelationDefinition[];
    readonly regions?: readonly FixedpointRegion[];
  } | null;
};

/**
 * Encode tagged primitive constants without consulting caller serialization hooks.
 * @param value Primitive policy or query literal.
 * @returns A stable key that preserves primitive type and normalizes integers.
 */
export function literalKey(value: Constant["value"]): string {
  return stringifyValues([
    isIntegerValue(value) ? "number" : typeof value,
    isIntegerValue(value) ? normalizeInteger(value) : value,
  ]);
}

/**
 * Union incoming restrictions so shared callees retain every caller's routes.
 * @param policy Program or typed source graph without request fact contents.
 * @param rootId Definition reached by the query.
 * @param position Restricted root argument, or -1 for body literals alone.
 * @param boundPositions Query positions whose slots establish input bindings.
 * @returns Lazy literal-class selection, or null for unsupported source shapes.
 */
export function buildPropagatedLiteralAnalysis(
  policy: LiteralProgram,
  rootId: string,
  position: number,
  boundPositions: readonly number[],
): LiteralAnalysis | null {
  const definitions = new Map(policy.definitions.map((d) => [d.id, d]));
  const goals = new Map(policy.goals.map((g) => [g.id, g]));
  const literals = new Map(policy.literals.map((l) => [l.id, l.value]));
  const root = definitions.get(rootId);
  if (!root || position >= root.predicate.arity) return null;
  const regions = new Map(policy.regions.map((r) => [r.id, r.members.length]));
  const boundInputs = groundedDefinitionInputs(policy, root, boundPositions);
  const reached = new Set([rootId]);
  const known = new Map<string, Constant>();
  const termKey = (term: SemanticTerm): string | undefined => {
    const value = term.kind === "policy-literal" ? literals.get(term.literal) : undefined;
    return value?.kind === "constant" ? literalKey(value.value) : undefined;
  };
  for (const id of reached) {
    const definition = definitions.get(id)!;
    // Independent output binding keeps pruning from hiding source diagnostics.
    if (!abandonedDefinitionCalls(definition, goals, regions, boundInputs.get(id))) return null;
    for (const clause of definition.clauses) {
      const vars = variablesIn(clause.head);
      if (vars.length !== clause.head.filter((t) => t.kind === "variable").length) return null;
      for (const term of clause.head) {
        const value = term.kind === "policy-literal" ? literals.get(term.literal) : undefined;
        if (value?.kind === "constant") known.set(literalKey(value.value), value);
      }
      for (const call of relationGoals(goals, clause.goal)) reached.add(call.reference.definition);
    }
  }
  if (!known.size) return null;
  // null in a set is the program-relative other-value class; a null set is unrestricted.
  type Restriction = Set<string | null> | null;
  const selections = new Map<string | null, ReturnType<LiteralAnalysis["select"]>>();
  const select: LiteralAnalysis["select"] = (key) => {
    if (selections.has(key)) return selections.get(key)!;
    const incoming = new Map<string, Restriction[]>();
    const pending = new Set<string>();
    const enqueue = (id: string, restrictions: Restriction[]) => {
      const previous = incoming.get(id);
      if (!previous) {
        incoming.set(id, restrictions);
        pending.add(id);
        return;
      }
      let changed = false;
      restrictions.forEach((restriction, i) => {
        if (previous[i] === null) return;
        if (restriction === null) {
          previous[i] = null;
          changed = true;
        } else
          for (const value of restriction)
            if (!previous[i]!.has(value)) {
              previous[i]!.add(value);
              changed = true;
            }
      });
      if (changed) pending.add(id);
    };
    const compatible = (clause: Clause, restrictions: Restriction[]) =>
      clause.head.every((term, i) => {
        const literal = termKey(term);
        return literal === undefined || restrictions[i] === null || restrictions[i]!.has(literal);
      });
    enqueue(
      rootId,
      root.formals.map((_, i) => (i === position ? new Set([key]) : null)),
    );
    let visits = 0;
    while (pending.size) {
      // A bounded analysis falls back rather than allocating an unbounded planning graph.
      if (++visits > 4096) {
        selections.set(key, null);
        return null;
      }
      const id = pending.values().next().value!;
      pending.delete(id);
      const definition = definitions.get(id)!;
      const restrictions = incoming.get(id)!;
      for (const clause of definition.clauses) {
        if (!compatible(clause, restrictions)) continue;
        const bound = new Map<string, Restriction>();
        clause.head.forEach((term, i) => {
          if (term.kind === "variable") bound.set(term.variable, restrictions[i]);
        });
        for (const call of relationGoals(goals, clause.goal))
          enqueue(
            call.reference.definition,
            call.arguments.map((term) => {
              const literal = termKey(term);
              if (literal !== undefined) return new Set([literal]);
              const restriction = term.kind === "variable" ? bound.get(term.variable) : null;
              return restriction ? new Set(restriction) : null;
            }),
          );
      }
    }
    const selected = [...incoming].map(([id, restrictions]) => {
      const definition = definitions.get(id)!;
      return {
        ...definition,
        clauses: definition.clauses.filter((c) => compatible(c, restrictions)),
      };
    });
    if (!selected.some((d) => d.clauses.length !== definitions.get(d.id)!.clauses.length)) {
      selections.set(key, null);
      return null;
    }
    const selection = rebuildSourceRegions(selected, goals);
    selections.set(key, selection);
    return selection;
  };
  return { known, select };
}

/** Derive caller bindings from the actual bound positions before pruning source clauses. */
function groundedDefinitionInputs(
  policy: LiteralProgram,
  root: RelationDefinition,
  boundPositions: readonly number[],
): Map<string, Set<number>> {
  const query: Goal = {
    id: "literal-analysis:query",
    scope: "literal-analysis:scope",
    kind: "relation",
    reference: { definition: root.id, specialization: "literal-analysis", demand: null },
    arguments: root.formals.map((variable, index) =>
      boundPositions.includes(index)
        ? { kind: "query-slot" as const, slot: `literal-analysis:${index}` }
        : { kind: "variable" as const, variable },
    ),
  };
  const inputs = new Map(
    policy.definitions.map((d) => [d.id, new Set(d.formals.map((_, i) => i))]),
  );
  for (const demand of buildDemands(
    [...policy.goals, query],
    policy.definitions,
    query.id,
    "literal-analysis",
  )) {
    const positions = new Set(demand.inputs.map((input) => input.position));
    const available = inputs.get(demand.definition)!;
    for (const position of available) if (!positions.has(position)) available.delete(position);
  }
  return inputs;
}

/** Prove dropped clauses bind outputs independently and negated calls consume bound inputs. */
export function abandonedDefinitionCalls(
  definition: RelationDefinition,
  goals: ReadonlyMap<string, Goal>,
  regionSizes: ReadonlyMap<string, number>,
  inputs: ReadonlySet<number> = new Set(),
): readonly string[] | null {
  if (definition.region !== null && regionSizes.get(definition.region) !== 1) return null;
  const calls = new Set<string>();
  for (const clause of definition.clauses) {
    const bound = new Set([...inputs].flatMap((position) => variablesIn([clause.head[position]])));
    let recursiveCalls = 0;
    let positiveCalls = 0;
    let negatedCall = false;
    const visit = (id: string): boolean => {
      const goal = goals.get(id)!;
      if (goal.kind === "and") return goal.goals.every(visit);
      if (goal.kind === "or") {
        const incoming = new Set(bound);
        const outputs = goal.branches.map((branch) => {
          bound.clear();
          incoming.forEach((variable) => bound.add(variable));
          return visit(branch.goal) ? new Set(bound) : null;
        });
        if (outputs.some((output) => output === null)) return false;
        for (const variable of bound)
          if (!outputs.every((output) => output!.has(variable))) bound.delete(variable);
        return true;
      }
      if (goal.kind === "true" || goal.kind === "false") return true;
      if (goal.kind === "compare") return goal.requiredBindings.every((v) => bound.has(v));
      if (goal.kind === "equal") {
        const missing = [goal.left, goal.right].filter(
          (term) => term.kind === "variable" && !bound.has(term.variable),
        );
        if (missing.length !== 1 || missing[0].kind !== "variable") return false;
        bound.add(missing[0].variable);
        return true;
      }
      if (goal.kind === "type") return variablesIn([goal.term]).every((v) => bound.has(v));
      if (goal.kind === "not") {
        negatedCall = true;
        const inner = goals.get(goal.goal)!;
        if (inner.kind !== "relation" || variablesIn(inner.arguments).some((v) => !bound.has(v)))
          return false;
        calls.add(inner.reference.definition);
        return true;
      }
      if (goal.kind !== "relation") return false;
      positiveCalls++;
      calls.add(goal.reference.definition);
      if (goal.reference.definition === definition.id && ++recursiveCalls > 1) return false;
      variablesIn(goal.arguments).forEach((v) => bound.add(v));
      return true;
    };
    if (
      !visit(clause.goal) ||
      (negatedCall && positiveCalls === 0) ||
      variablesIn(clause.head).some((v) => !bound.has(v))
    )
      return null;
  }
  return [...calls];
}
