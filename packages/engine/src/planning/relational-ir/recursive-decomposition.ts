import type { FixedpointRegion, SemanticPlan } from "../goal-ir/types.js";
import type { Operator, RelationalDefinition, RelationalPlan } from "./types.js";

export type RecursiveDecompositionReason =
  | "missing-definition"
  | "mutual-recursion"
  | "incomplete-clause-inventory"
  | "nonlinear-recursion"
  | "recursive-input"
  | "unresolved-input"
  | "nonpositive-input"
  | "comparison-input"
  | "unsupported-capture";

export type RecursiveDecomposition =
  | { readonly kind: "unsupported"; readonly reason: RecursiveDecompositionReason }
  | {
      readonly kind: "decomposed";
      readonly definition: RelationalDefinition;
      readonly region: FixedpointRegion;
      readonly stored: Operator | null;
      readonly seeds: RelationalDefinition["clauses"];
      readonly steps: RelationalDefinition["clauses"];
    };

/** Requires verified plans. Steps retain one self reference per positive arm for
 * frontier substitution; complete typed tuples, not evidence, are fixedpoint keys.
 * Source-proof definitions use their own semantic inventory and original clauses. */
export function decomposeRecursiveDefinition(
  plan: RelationalPlan,
  id: string,
): RecursiveDecomposition {
  let semantic: SemanticPlan = plan.semantic;
  let definition = plan.definitions.find((candidate) => candidate.id === id);
  if (!definition && plan.proofSource) {
    definition = plan.proofSource.definitions.find((candidate) => candidate.id === id);
    semantic = plan.proofSource.semantic;
  }
  const unsupported = (reason: RecursiveDecompositionReason): RecursiveDecomposition => ({
    kind: "unsupported",
    reason,
  });
  const region = semantic.regions.find((candidate) => candidate.id === definition?.region);
  if (!definition || !region) return unsupported("missing-definition");
  if (region.members.length !== 1) return unsupported("mutual-recursion");
  const member = region.members[0];
  const definitions = new Map(semantic.definitions.map((candidate) => [candidate.id, candidate]));
  const source = definitions.get(id);
  if (!source || member.definition !== id) return unsupported("missing-definition");
  if (source.edb === "unresolved") return unsupported("unresolved-input");
  const clauseIds = [...member.seedClauses, ...member.stepClauses];
  if (
    new Set(clauseIds).size !== clauseIds.length ||
    source.clauses.length !== clauseIds.length ||
    definition.clauses.length !== clauseIds.length ||
    source.clauses.some((clause) => !clauseIds.includes(clause.id)) ||
    definition.clauses.some((clause) => !clauseIds.includes(clause.id))
  )
    return unsupported("incomplete-clause-inventory");

  const goals = new Map(semantic.goals.map((goal) => [goal.id, goal]));
  const scopes = new Map(semantic.scopes.map((scope) => [scope.id, scope]));
  const completed = new Set<string>();
  const active = new Set<string>();
  type Count = { min: number; max: number } | RecursiveDecompositionReason;
  function independent(id: string): RecursiveDecompositionReason | undefined {
    if (completed.has(id)) return;
    const source = definitions.get(id);
    if (!source || source.edb === "unresolved") return "unresolved-input";
    if (source.region !== null || active.has(id)) return "recursive-input";
    active.add(id);
    for (const clause of source.clauses) {
      if (scopes.get(clause.scope)?.captures.length) return "unsupported-capture";
      const count = countGoal(clause.goal, false);
      if (typeof count === "string") return count;
    }
    active.delete(id);
    completed.add(id);
  }
  function countGoal(goalId: string, selfAllowed: boolean): Count {
    const goal = goals.get(goalId);
    if (!goal) return "unresolved-input";
    switch (goal.kind) {
      case "not":
        return "nonpositive-input";
      case "equal":
      case "compare":
        return "comparison-input";
      case "true":
      case "false":
      case "type":
        return { min: 0, max: 0 };
      case "relation": {
        if (goal.reference.definition === id)
          return selfAllowed ? { min: 1, max: 1 } : "recursive-input";
        return independent(goal.reference.definition) ?? { min: 0, max: 0 };
      }
      case "and": {
        let min = 0,
          max = 0;
        for (const child of goal.goals) {
          const count = countGoal(child, selfAllowed);
          if (typeof count === "string") return count;
          min += count.min;
          max += count.max;
        }
        return { min, max };
      }
      case "or": {
        let min = Infinity,
          max = 0;
        for (const branch of goal.branches) {
          if (
            scopes.get(branch.scope)?.captures.length ||
            branch.exports.some(
              (binding) =>
                binding.value.kind !== "variable" || binding.value.variable !== binding.target,
            )
          )
            return "unsupported-capture";
          const count = countGoal(branch.goal, selfAllowed);
          if (typeof count === "string") return count;
          min = Math.min(min, count.min);
          max = Math.max(max, count.max);
        }
        return { min: Number.isFinite(min) ? min : 0, max };
      }
    }
  }
  for (const clause of source.clauses) {
    if (scopes.get(clause.scope)?.captures.length) return unsupported("unsupported-capture");
    const count = countGoal(clause.goal, true);
    if (typeof count === "string") return unsupported(count);
    const expected = member.stepClauses.includes(clause.id) ? 1 : 0;
    if (count.min !== expected || count.max !== expected) return unsupported("nonlinear-recursion");
  }
  const stored: Operator | null =
    source.edb === "include"
      ? {
          id: id + ":decomposition-stored",
          origins: [id],
          kind: "scan",
          definition: id,
          demand: null,
          specialization: null,
          columns: definition.columns,
          semantics: "set",
        }
      : null;
  const byId = new Map(definition.clauses.map((clause) => [clause.id, clause]));
  return {
    kind: "decomposed",
    definition,
    region,
    stored,
    seeds: member.seedClauses.map((clause) => byId.get(clause)!),
    steps: member.stepClauses.map((clause) => byId.get(clause)!),
  };
}
