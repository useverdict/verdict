import { stringifyValues } from "@useverdict/values";
import { comparisonMayRejectIdentity } from "../goal-ir/input-validation.js";
import type { Goal, SemanticPlan } from "../goal-ir/types.js";

type OrGoal = Extract<Goal, { kind: "or" }>;
type RelationGoal = Extract<Goal, { kind: "relation" }>;

export type CommonRelationProbe = {
  readonly or: OrGoal;
  readonly branches: readonly RelationGoal[];
  readonly differingPositions: readonly number[];
};

const same = (left: unknown, right: unknown) => stringifyValues(left) === stringifyValues(right);

/** Finds compatible OR siblings for a shared nonrecursive probe, retaining bag occurrences. */
export function findCommonRelationProbes(semantic: SemanticPlan): readonly CommonRelationProbe[] {
  if (semantic.result.kind !== "check" && semantic.result.kind !== "bindings") return [];

  const goals = new Map(semantic.goals.map((goal) => [goal.id, goal]));
  const definitions = new Map(
    semantic.definitions.map((definition) => [definition.id, definition]),
  );
  const scopes = new Map(semantic.scopes.map((scope) => [scope.id, scope]));
  const literals = new Map(semantic.literals.map((literal) => [literal.id, literal]));
  const validationMemo = new Map<string, boolean>();
  const containsValidation = (id: string): boolean => {
    const known = validationMemo.get(id);
    if (known !== undefined) return known;
    const goal = goals.get(id);
    const contains =
      goal?.kind === "equal" ||
      (goal?.kind === "compare" &&
        (goal.operator === "eq" ||
          goal.operator === "neq" ||
          comparisonMayRejectIdentity(semantic, goal))) ||
      (goal?.kind === "and" && goal.goals.some(containsValidation)) ||
      (goal?.kind === "or" && goal.branches.some((branch) => containsValidation(branch.goal))) ||
      (goal?.kind === "not" && containsValidation(goal.goal));
    validationMemo.set(id, contains);
    return contains;
  };
  const ineligibleContexts = new Set<string>();
  const visitedContexts = new Set<string>();
  const markContext = (id: string, ineligible: boolean): void => {
    const key = `${id}:${ineligible}`;
    if (visitedContexts.has(key)) return;
    visitedContexts.add(key);
    const goal = goals.get(id);
    if (!goal) return;
    if (goal.kind === "or") {
      if (ineligible) ineligibleContexts.add(goal.id);
      for (const branch of goal.branches) markContext(branch.goal, ineligible);
      return;
    }
    if (goal.kind === "and") {
      const validates = goal.goals.some(containsValidation);
      for (const child of goal.goals) markContext(child, ineligible || validates);
      return;
    }
    if (goal.kind === "not") markContext(goal.goal, true);
  };
  markContext(semantic.root, false);
  for (const definition of semantic.definitions)
    for (const clause of definition.clauses) markContext(clause.goal, false);
  const recursiveClauseScopes = new Set(
    semantic.definitions
      .filter((definition) => definition.region !== null)
      .flatMap((definition) => definition.clauses.map((clause) => clause.scope)),
  );
  const insideRecursiveClause = (scope: string) => {
    let current: string | null = scope;
    while (current !== null) {
      if (recursiveClauseScopes.has(current)) return true;
      current = scopes.get(current)?.parent ?? null;
    }
    return false;
  };

  const matches: CommonRelationProbe[] = [];
  for (const candidate of semantic.goals) {
    if (candidate.kind !== "or" || candidate.branches.length < 2) continue;
    if (ineligibleContexts.has(candidate.id) || insideRecursiveClause(candidate.scope)) continue;

    const branches = candidate.branches.map((branch) => goals.get(branch.goal));
    if (branches.some((branch) => branch?.kind !== "relation")) continue;
    const relations = branches as RelationGoal[];
    const first = relations[0];
    if (definitions.get(first.reference.definition)?.region !== null) continue;
    if (
      relations.some(
        (relation) =>
          relation.reference.definition !== first.reference.definition ||
          relation.reference.specialization !== first.reference.specialization ||
          relation.arguments.length !== first.arguments.length,
      )
    )
      continue;

    const firstBranch = candidate.branches[0];
    const firstScope = scopes.get(firstBranch.scope);
    if (!firstScope) continue;
    if (
      candidate.branches.some((branch) => {
        const scope = scopes.get(branch.scope);
        return (
          !scope ||
          scope.parent !== firstScope.parent ||
          !same(scope.captures, firstScope.captures) ||
          !same(branch.exports, firstBranch.exports)
        );
      })
    )
      continue;

    const differingPositions = first.arguments.flatMap((argument, position) =>
      relations.every((relation) => same(relation.arguments[position], argument)) ? [] : [position],
    );
    // Identical Bindings arms still represent separate occurrences. Use their
    // literal slots as a bag domain rather than applying Boolean idempotence.
    if (differingPositions.length === 0 && semantic.result.kind === "bindings")
      differingPositions.push(
        ...first.arguments.flatMap((argument, position) =>
          argument.kind === "policy-literal" ? [position] : [],
        ),
      );
    if (differingPositions.length === 0) continue;
    const alternatives = relations.map((relation) =>
      differingPositions.map((position) => relation.arguments[position]),
    );
    if (alternatives.some((tuple) => tuple.some((term) => term.kind !== "policy-literal")))
      continue;
    const values = alternatives.map((tuple) =>
      stringifyValues(
        tuple.map(
          (term) =>
            literals.get((term as Extract<typeof term, { kind: "policy-literal" }>).literal)?.value,
        ),
      ),
    );
    if (semantic.result.kind === "check" && new Set(values).size !== values.length) continue;

    matches.push({ or: candidate, branches: relations, differingPositions });
  }
  return matches;
}
