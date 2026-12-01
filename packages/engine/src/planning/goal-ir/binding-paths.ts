import type { Goal, SemanticTerm } from "./types.js";
import { variablesIn } from "./compile-program.js";
import { stringifyValues } from "@useverdict/values";

export type EqualityGoal = Extract<Goal, { kind: "equal" }>;
export type BindingPath = {
  readonly bound: Map<string, readonly string[]>;
  readonly pending: readonly EqualityGoal[];
};

function mergePaths(paths: readonly BindingPath[]): BindingPath[] {
  const states = new Map<string, BindingPath>();
  for (const path of paths) {
    const key = stringifyValues([
      [...path.bound.keys()].sort(),
      path.pending.map((goal) => stringifyValues(goal)).sort(),
    ]);
    const old = states.get(key);
    if (!old) states.set(key, path);
    else
      states.set(key, {
        bound: new Map(
          [...old.bound].map(([variable, witnesses]) => [
            variable,
            [...new Set([...witnesses, ...path.bound.get(variable)!])].sort(),
          ]),
        ),
        pending: old.pending,
      });
  }
  return [...states.values()];
}

/** An unresolved equality carries a relationship, never a fabricated ground value. */
export function propagateEqualities(
  bound: Map<string, readonly string[]>,
  pending: readonly EqualityGoal[],
): readonly EqualityGoal[] {
  let remaining = [...pending];
  let changed = true;
  const available = (term: SemanticTerm) => term.kind !== "variable" || bound.has(term.variable);
  while (changed) {
    changed = false;
    remaining = remaining.filter((goal) => {
      const left = available(goal.left),
        right = available(goal.right);
      if (!left && !right) return true;
      for (const variable of variablesIn([goal.left, goal.right]))
        if (!bound.has(variable)) {
          bound.set(variable, [goal.id]);
          changed = true;
        }
      return false;
    });
  }
  return remaining;
}

/** Keep alternative constraints separate until their enclosing continuation consumes them. */
export function walkBindingPaths(
  goals: ReadonlyMap<string, Goal>,
  id: string,
  incoming: BindingPath,
  visit: (goal: Goal, bound: ReadonlyMap<string, readonly string[]>) => void,
  active = new Set<string>(),
): BindingPath[] {
  const goal = goals.get(id);
  if (!goal || active.has(id)) return [incoming];
  const bound = new Map(incoming.bound);
  visit(goal, bound);
  const next = new Set(active).add(id);
  if (goal.kind === "false") return [];
  if (goal.kind === "and")
    return goal.goals.reduce(
      (paths, child) =>
        mergePaths(paths.flatMap((path) => walkBindingPaths(goals, child, path, visit, next))),
      [incoming] as BindingPath[],
    );
  if (goal.kind === "or")
    return mergePaths(
      goal.branches.flatMap((branch) =>
        walkBindingPaths(goals, branch.goal, incoming, visit, next).map((path) => {
          const exports = new Map(bound);
          const pending = [...path.pending];
          for (const binding of branch.exports) {
            if (binding.value.kind !== "variable") exports.set(binding.target, [branch.goal]);
            else if (path.bound.has(binding.value.variable))
              exports.set(binding.target, path.bound.get(binding.value.variable)!);
            else if (binding.target !== binding.value.variable)
              pending.push({
                id: goal.id,
                scope: goal.scope,
                kind: "equal",
                left: { kind: "variable", variable: binding.target },
                right: binding.value,
              });
          }
          return { bound: exports, pending: propagateEqualities(exports, pending) };
        }),
      ),
    );
  if (goal.kind === "not") {
    walkBindingPaths(goals, goal.goal, incoming, visit, next);
    return [incoming];
  }
  if (goal.kind === "relation")
    variablesIn(goal.arguments).forEach((variable) => {
      if (!bound.has(variable)) bound.set(variable, [id]);
    });
  const pending = propagateEqualities(
    bound,
    goal.kind === "equal" ? [...incoming.pending, goal] : incoming.pending,
  );
  return [{ bound, pending }];
}

/** A consumer can require only bindings available on every incoming alternative. */
export function intersectBindings(
  left: ReadonlyMap<string, readonly string[]>,
  right: ReadonlyMap<string, readonly string[]>,
): Map<string, readonly string[]> {
  return new Map(
    [...left]
      .filter(([variable]) => right.has(variable))
      .map(([variable, witnesses]) => [
        variable,
        [...new Set([...witnesses, ...right.get(variable)!])].sort(),
      ]),
  );
}
