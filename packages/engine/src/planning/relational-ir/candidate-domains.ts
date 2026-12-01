import { isRuntimePredicate } from "../../runtime-context.js";
import type { SemanticPlan, SemanticTerm } from "../goal-ir/types.js";

/**
 * Find finite unary request domains shared by every caller of an acyclic helper.
 * @param plan Verified source whose conjunctions establish candidate bindings.
 * @returns Per-definition argument restrictions; unrestricted callers erase a restriction.
 */
export function candidateDomains(
  plan: SemanticPlan,
): ReadonlyMap<string, readonly (string | null)[]> {
  if (plan.regions.length) return new Map();
  const definitions = new Map(plan.definitions.map((d) => [d.id, d]));
  const goals = new Map(plan.goals.map((g) => [g.id, g]));
  const root = goals.get(plan.root);
  if (root?.kind !== "relation") return new Map();
  const incoming = new Map<string, (string | null)[]>();
  const pending = new Set<string>();
  const enqueue = (id: string, domains: (string | null)[]) => {
    const previous = incoming.get(id);
    if (!previous) {
      incoming.set(id, domains);
      pending.add(id);
    } else
      domains.forEach((domain, i) => {
        if (previous[i] !== null && previous[i] !== domain) {
          previous[i] = null;
          pending.add(id);
        }
      });
  };
  enqueue(
    root.reference.definition,
    root.arguments.map(() => null),
  );
  const lookup = (term: SemanticTerm, env: ReadonlyMap<string, string>) =>
    term.kind === "variable" ? (env.get(term.variable) ?? null) : null;
  const visit = (id: string, env: Map<string, string>): void => {
    const goal = goals.get(id)!;
    if (goal.kind === "and") goal.goals.forEach((child) => visit(child, env));
    else if (goal.kind === "or")
      goal.branches.forEach((branch) => visit(branch.goal, new Map(env)));
    else if (goal.kind === "not") visit(goal.goal, new Map(env));
    else if (goal.kind === "equal") {
      const left = lookup(goal.left, env),
        right = lookup(goal.right, env);
      if (left && goal.right.kind === "variable") env.set(goal.right.variable, left);
      if (right && goal.left.kind === "variable") env.set(goal.left.variable, right);
    } else if (goal.kind === "relation") {
      const definition = definitions.get(goal.reference.definition)!;
      enqueue(
        definition.id,
        goal.arguments.map((term) => lookup(term, env)),
      );
      // Only a positive call exports this restriction to subsequent conjunction goals.
      // Negation and alternatives receive independent environments above.
      if (
        definition.clauses.length === 0 &&
        definition.predicate.arity === 1 &&
        isRuntimePredicate(definition.predicate.name) &&
        goal.arguments[0].kind === "variable"
      )
        env.set(goal.arguments[0].variable, definition.id);
    }
  };
  while (pending.size) {
    const id = pending.values().next().value!;
    pending.delete(id);
    const definition = definitions.get(id)!;
    for (const clause of definition.clauses) {
      const env = new Map<string, string>();
      clause.head.forEach((term, i) => {
        const domain = incoming.get(id)![i];
        if (domain && term.kind === "variable") env.set(term.variable, domain);
      });
      visit(clause.goal, env);
    }
  }
  return incoming;
}
