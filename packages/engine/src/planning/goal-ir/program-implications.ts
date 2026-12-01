import { stringifyValues } from "@useverdict/values";
import type { Clause, Goal, SemanticPlan, SemanticTerm } from "./types.js";

export type ProgramImplication = {
  readonly clause: Clause;
  readonly call: Extract<Goal, { kind: "relation" }>;
};
export type ProgramImplicationRoute = {
  readonly steps: readonly ProgramImplication[];
  readonly terminal: string;
  readonly stored: boolean;
};

type ImplicationIndexes = ReturnType<typeof indexImplicationInputs>;

/** Preserve variable arguments while allowing ground program literal positions to change. */
export function findProgramImplications(
  plan: SemanticPlan,
): ReadonlyMap<string, readonly ProgramImplication[]> {
  if (plan.demandProgram) return new Map();
  return recognizeProgramImplications(plan, indexImplicationInputs(plan));
}

/** Simple source routes suffice for invariant alias cycles and single-position literal cycles. */
export function programImplicationRoutes(
  plan: SemanticPlan,
  recognized: ReadonlyMap<string, readonly ProgramImplication[]>,
  definition: string,
  limit = 256,
): readonly ProgramImplicationRoute[] | undefined {
  return enumerateImplicationRoutes(indexImplicationInputs(plan), recognized, definition, limit);
}

/**
 * Enumerate eligible routes while sharing lookup indexes across all roots.
 * @param plan Semantic input whose definitions may be implication roots.
 * @returns Complete route lists by eligible definition.
 */
export function findProgramImplicationRoutes(
  plan: SemanticPlan,
): ReadonlyMap<string, readonly ProgramImplicationRoute[]> {
  const routes = new Map<string, readonly ProgramImplicationRoute[]>();
  if (plan.demandProgram) return routes;
  const indexes = indexImplicationInputs(plan);
  const recognized = recognizeProgramImplications(plan, indexes);
  for (const id of recognized.keys()) {
    const paths = enumerateImplicationRoutes(indexes, recognized, id);
    if (
      paths &&
      (indexes.definitions.get(id)!.region !== null || paths.some((path) => path.steps.length > 1))
    )
      routes.set(id, paths);
  }
  for (const region of plan.regions)
    if (region.members.some((member) => !routes.has(member.definition)))
      for (const member of region.members) routes.delete(member.definition);
  return routes;
}

/**
 * Index the stable inputs used by recognition and route traversal.
 * @param plan Semantic input shared across all implication roots.
 * @returns Definition and canonical literal lookups.
 */
function indexImplicationInputs(plan: SemanticPlan) {
  return {
    definitions: new Map(plan.definitions.map((definition) => [definition.id, definition])),
    literals: new Map(plan.literals.map((literal) => [literal.id, stringifyValues(literal.value)])),
  };
}

/**
 * Recognize forwarding clauses and guard the argument invariants of recursive regions.
 * @param plan Semantic input containing the candidate clauses and regions.
 * @param indexes Shared definition and literal indexes.
 * @returns Implication clauses by eligible definition.
 */
function recognizeProgramImplications(
  plan: SemanticPlan,
  { definitions, literals }: ImplicationIndexes,
): ReadonlyMap<string, readonly ProgramImplication[]> {
  const goals = new Map(plan.goals.map((goal) => [goal.id, goal]));
  const scopes = new Map(plan.scopes.map((scope) => [scope.id, scope]));
  const recognized = new Map<string, readonly ProgramImplication[]>();
  for (const definition of plan.definitions) {
    if (definition.edb === "unresolved" || !definition.clauses.length) continue;
    const implications: ProgramImplication[] = [];
    for (const clause of definition.clauses) {
      const body = goals.get(clause.goal);
      const parts = body?.kind === "and" ? body.goals.map((id) => goals.get(id)) : [body];
      const calls = parts.filter((goal) => goal?.kind === "relation");
      if (calls.length !== 1 || scopes.get(clause.scope)?.captures.length) break;
      const call = calls[0] as Extract<Goal, { kind: "relation" }>;
      const target = definitions.get(call.reference.definition);
      const variables = clause.head.flatMap((term) =>
        term.kind === "variable" ? [term.variable] : [],
      );
      if (
        target?.edb === "unresolved" ||
        !target ||
        call.reference.specialization !== plan.specializationKey ||
        call.arguments.length !== clause.head.length ||
        new Set(variables).size !== variables.length ||
        clause.sourceVariables.some((source) => !variables.includes(source.variable)) ||
        parts.some(
          (goal) =>
            goal?.kind !== "relation" &&
            !(
              goal?.kind === "type" &&
              goal.term.kind === "variable" &&
              variables.includes(goal.term.variable)
            ),
        ) ||
        clause.head.some((head, position) => {
          const argument = call.arguments[position];
          return head.kind === "variable"
            ? argument.kind !== "variable" || argument.variable !== head.variable
            : head.kind !== "policy-literal" || argument.kind !== "policy-literal";
        })
      )
        break;
      implications.push({ clause, call });
    }
    if (implications.length === definition.clauses.length)
      recognized.set(definition.id, implications);
  }
  for (const region of plan.regions) {
    const changedPositions = new Set<number>();
    for (const member of region.members)
      for (const implication of recognized.get(member.definition) ?? [])
        implication.clause.head.forEach((head, position) => {
          const argument = implication.call.arguments[position];
          if (
            head.kind === "policy-literal" &&
            argument.kind === "policy-literal" &&
            literals.get(head.literal) !== literals.get(argument.literal)
          )
            changedPositions.add(position);
        });
    if (
      region.members.some((member) => !recognized.has(member.definition)) ||
      changedPositions.size > 1 ||
      (region.members.length > 1 && changedPositions.size > 0)
    )
      for (const member of region.members) recognized.delete(member.definition);
  }
  return recognized;
}

/**
 * Walk implication routes for one root with the established per-root budget.
 * @param indexes Shared definition and literal indexes.
 * @param recognized Recognized forwarding clauses by definition.
 * @param definition Root for this walk.
 * @param limit Maximum accepted routes.
 * @returns Ordered complete routes, or undefined when the traversal exceeds its budget.
 */
function enumerateImplicationRoutes(
  { definitions, literals }: ImplicationIndexes,
  recognized: ReadonlyMap<string, readonly ProgramImplication[]>,
  definition: string,
  limit = 256,
): readonly ProgramImplicationRoute[] | undefined {
  const routes: ProgramImplicationRoute[] = [];
  let overflow = false;
  let visits = 0;
  function visit(
    id: string,
    steps: readonly ProgramImplication[],
    known: readonly (SemanticTerm | null)[],
  ) {
    if (overflow) return;
    if (++visits > limit * (recognized.size + 1)) {
      overflow = true;
      return;
    }
    const source = definitions.get(id)!;
    if (!recognized.has(id)) {
      routes.push({ steps, terminal: id, stored: false });
    } else {
      if (source.edb === "include") routes.push({ steps, terminal: id, stored: true });
      for (const implication of recognized.get(id)!) {
        if (steps.some((step) => step.clause.id === implication.clause.id)) continue;
        if (
          implication.clause.head.some((head, position) => {
            const value = known[position];
            return (
              head.kind === "policy-literal" &&
              value?.kind === "policy-literal" &&
              literals.get(head.literal) !== literals.get(value.literal)
            );
          })
        )
          continue;
        const next = implication.call.arguments.map((term, position) =>
          term.kind === "policy-literal" ? term : (known[position] ?? null),
        );
        visit(implication.call.reference.definition, [...steps, implication], next);
      }
    }
    if (routes.length > limit) overflow = true;
  }
  visit(definition, [], []);
  return overflow ? undefined : routes;
}
