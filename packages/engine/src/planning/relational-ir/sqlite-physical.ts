import { mapReachabilityChildren, reachabilityChildren } from "./reachability.js";
import type { Operator, RelationalPlan } from "./types.js";

export type SqlitePhysicalPlan = {
  readonly relational: RelationalPlan;
  readonly root: Operator;
  readonly omittedDefinition: RelationalPlan["definitions"][number] | null;
  readonly materializedDefinitions: ReadonlySet<string>;
};

/** The selected root and omitted CTE must travel together to the renderer. */
export function planSqlitePhysical(
  plan: RelationalPlan,
  maxCompoundTerms: number,
): SqlitePhysicalPlan {
  const omittedDefinition = selectRootInlineDefinition(plan, maxCompoundTerms);
  const root = omittedDefinition ? inlineRootDefinition(plan.root, omittedDefinition) : plan.root;
  return {
    relational: plan,
    root,
    omittedDefinition,
    materializedDefinitions: selectMaterializedDefinitions(plan, root, omittedDefinition),
  };
}

/**
 * Keep shared compound CTE nodes from being expanded into each caller by SQLite.
 * Counts physical reference occurrences after root selection, rather than unique
 * dependencies. Single-use and recursive definitions retain normal planning.
 */
function selectMaterializedDefinitions(
  plan: RelationalPlan,
  root: Operator,
  omitted: RelationalPlan["definitions"][number] | null,
): ReadonlySet<string> {
  const counts = new Map<string, number>();
  for (const input of [
    root,
    ...plan.definitions.filter((d) => d !== omitted).map((d) => d.input),
    ...plan.transitiveClosures.flatMap((s) => [s.seed, s.step]),
  ]) {
    for (const reference of collectReferences(input))
      counts.set(reference.definition, (counts.get(reference.definition) ?? 0) + 1);
  }
  const containsCompound = (op: Operator): boolean =>
    (op.kind === "union" && op.inputs.length > 1) || operatorChildren(op).some(containsCompound);
  return new Set(
    plan.definitions
      .filter(
        (d) =>
          d !== omitted &&
          d.region === null &&
          (counts.get(d.id) ?? 0) > 1 &&
          containsCompound(d.input),
      )
      .map((d) => d.id),
  );
}

type RelationalDefinition = RelationalPlan["definitions"][number];

/** Selects one renderer-local rewrite whose distribution cannot expand beyond its root union. */
export function selectRootInlineDefinition(
  plan: RelationalPlan,
  maxCompoundTerms: number,
): RelationalDefinition | null {
  if (
    (plan.semantic.result.kind !== "check" && plan.semantic.result.kind !== "proof") ||
    plan.semantic.specialization.arguments.some((argument) => argument.kind === "variable") ||
    plan.root.kind !== "exists" ||
    plan.proofSource !== undefined ||
    !rootInlinePathIsSafe(plan.root.input)
  )
    return null;

  const rootReferences = collectReferences(plan.root.input);
  if (rootReferences.length !== 1) return null;
  const reference = rootReferences[0];
  const definition = plan.definitions.find((candidate) => candidate.id === reference.definition);
  if (
    !definition ||
    definition.region !== null ||
    definition.input.kind !== "union" ||
    definition.input.inputs.length < 2 ||
    definition.input.inputs.length > maxCompoundTerms ||
    reference.columns.length !== definition.columns.length ||
    definition.input.inputs.some(
      (input) => input.columns.length !== reference.columns.length || !inlineBranchIsSafe(input),
    )
  )
    return null;

  const physicalInputs = [
    plan.root,
    ...plan.definitions.map((candidate) => candidate.input),
    ...plan.transitiveClosures.flatMap((strategy) => [strategy.seed, strategy.step]),
  ];
  if (
    physicalInputs.some(containsComparison) ||
    physicalInputs.reduce((total, input) => total + countReferencesTo(input, definition.id), 0) !==
      1
  )
    return null;
  return definition;
}

/** Distributes grounded root filters across stored and derived alternatives without changing IR. */
export function inlineRootDefinition(root: Operator, definition: RelationalDefinition): Operator {
  if (root.kind !== "exists" || definition.input.kind !== "union") return root;
  const replace = (operator: Operator, branch: Operator, branchIndex: number): Operator => {
    if (operator.kind === "reference" && operator.definition === definition.id)
      return {
        ...operator,
        id: `sqlite-root-inline:${branchIndex}:${operator.id}`,
        kind: "project",
        input: branch,
        values: operator.columns.map((column, index) => ({
          column,
          value: { kind: "column", column: branch.columns[index].id },
        })),
      };
    switch (operator.kind) {
      case "reachability-check":
        return mapReachabilityChildren(operator, (input) => replace(input, branch, branchIndex));
      case "select":
      case "project":
      case "exists":
        return {
          ...operator,
          id: `sqlite-root-inline:${branchIndex}:${operator.id}`,
          input: replace(operator.input, branch, branchIndex),
        };
      case "join":
        return {
          ...operator,
          id: `sqlite-root-inline:${branchIndex}:${operator.id}`,
          left: replace(operator.left, branch, branchIndex),
          right: replace(operator.right, branch, branchIndex),
        };
      case "union":
        return {
          ...operator,
          id: `sqlite-root-inline:${branchIndex}:${operator.id}`,
          inputs: operator.inputs.map((input) => replace(input, branch, branchIndex)),
        };
      case "anti":
        return {
          ...operator,
          id: `sqlite-root-inline:${branchIndex}:${operator.id}`,
          input: replace(operator.input, branch, branchIndex),
          inner: replace(operator.inner, branch, branchIndex),
        };
      default:
        return operator;
    }
  };
  const inputs = definition.input.inputs.map((branch, index) => replace(root.input, branch, index));
  return {
    ...root,
    input: {
      ...root.input,
      id: `sqlite-root-inline:${root.input.id}`,
      kind: "union",
      inputs,
    },
  };
}

function rootInlinePathIsSafe(operator: Operator): boolean {
  if (operator.kind === "reference" || operator.kind === "unit" || operator.kind === "empty")
    return true;
  if (operator.kind === "select")
    return operator.predicate.kind !== "compare" && rootInlinePathIsSafe(operator.input);
  if (operator.kind === "project") return rootInlinePathIsSafe(operator.input);
  if (operator.kind === "join")
    return rootInlinePathIsSafe(operator.left) && rootInlinePathIsSafe(operator.right);
  return false;
}

function inlineBranchIsSafe(operator: Operator): boolean {
  if (
    operator.kind === "reference" ||
    operator.kind === "scan" ||
    operator.kind === "unit" ||
    operator.kind === "empty"
  )
    return true;
  if (operator.kind === "select")
    return operator.predicate.kind !== "compare" && inlineBranchIsSafe(operator.input);
  if (operator.kind === "project") return inlineBranchIsSafe(operator.input);
  if (operator.kind === "join")
    return inlineBranchIsSafe(operator.left) && inlineBranchIsSafe(operator.right);
  return false;
}

function collectReferences(operator: Operator): (Operator & { readonly kind: "reference" })[] {
  return operator.kind === "reference"
    ? [operator as Operator & { readonly kind: "reference" }]
    : operatorChildren(operator).flatMap(collectReferences);
}

function countReferencesTo(operator: Operator, definition: string): number {
  return (
    (operator.kind === "reference" && operator.definition === definition ? 1 : 0) +
    operatorChildren(operator).reduce(
      (total, child) => total + countReferencesTo(child, definition),
      0,
    )
  );
}

function containsComparison(operator: Operator): boolean {
  return (
    (operator.kind === "select" && operator.predicate.kind === "compare") ||
    operatorChildren(operator).some(containsComparison)
  );
}

export function operatorChildren(operator: Operator): readonly Operator[] {
  switch (operator.kind) {
    case "reachability-check":
      return reachabilityChildren(operator);
    case "select":
    case "project":
    case "exists":
      return [operator.input];
    case "join":
      return [operator.left, operator.right];
    case "union":
      return operator.inputs;
    case "anti":
      return [operator.input, operator.inner];
    default:
      return [];
  }
}
