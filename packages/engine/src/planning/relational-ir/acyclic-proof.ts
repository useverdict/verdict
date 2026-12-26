import { inlineProofReference, proofRouteExpressions } from "./proof-route.js";
import type {
  Expression,
  Operator,
  RelationalPlan,
  SuccessfulTrace,
  SupportReference,
} from "./types.js";

type Batch = SuccessfulTrace["batches"][number];
export type ProofRouteExecution = {
  readonly batch: Batch;
  readonly index: number;
  readonly selection: Expression | undefined;
  readonly terms: readonly Expression[];
  readonly stored?: readonly { readonly index: number; readonly terms: readonly Expression[] }[];
  readonly extraSteps?: readonly ProofRouteExecution[];
  readonly tasks?: readonly SupportReference[];
};

export function composeAcyclicProof(plan: RelationalPlan): RelationalPlan {
  const trace = plan.checkWithProof;
  if (!trace) return plan;
  const nodes = new Map(trace.nodes.map((node) => [node.id, node]));
  const definitions = new Map(
    (plan.proofSource?.definitions ?? plan.definitions).map((definition) => [
      definition.id,
      definition,
    ]),
  );
  const tupleNodes = new Set(trace.batches.map((batch) => batch.claims[0]?.node));
  const grouped = new Set(trace.groups?.flatMap((group) => group.indexes) ?? []);
  const groups = new Map(trace.groups?.map((group) => [group.indexes[0], group]) ?? []);
  const executions = trace.batches.flatMap<ProofRouteExecution>((batch, index) => {
    const group = groups.get(index);
    if (group)
      return [{ batch: group.batch, index, selection: group.selection, terms: group.expressions }];
    if (grouped.has(index)) return [];
    return [{ batch, index, selection: undefined, terms: proofRouteExpressions(batch) }];
  });
  const children = (batch: Batch) =>
    batch.edges.filter((edge) => tupleNodes.has(edge.child.node)).map((edge) => edge.child);
  const tasksFor = (execution: ProofRouteExecution): readonly SupportReference[] =>
    execution.tasks ?? children(execution.batch);
  const dependencies = new Map<number, Set<number>>();
  const alternativesByNode = new Map<number, ProofRouteExecution[]>();
  for (const execution of executions) {
    const { batch } = execution;
    const head = batch.claims[0].node;
    const alternatives = alternativesByNode.get(head) ?? [];
    alternatives.push(execution);
    alternativesByNode.set(head, alternatives);
    const targets = dependencies.get(head) ?? new Set<number>();
    for (const child of children(batch)) targets.add(child.node);
    dependencies.set(head, targets);
  }
  const reaches = (start: number, target: number): boolean => {
    const descendants = new Set(dependencies.get(start) ?? []);
    for (const node of descendants) {
      if (node === target) return true;
      for (const child of dependencies.get(node) ?? []) descendants.add(child);
    }
    return false;
  };
  const roots = executions.filter(({ batch }) => batch.claims[0].node === trace.root.node);
  const expandableNodes = new Map<number, boolean>();
  const expandable = (node: number): boolean => {
    const cached = expandableNodes.get(node);
    if (cached !== undefined) return cached;
    const result =
      definitions.get(nodes.get(node)!.origin)?.region === null &&
      !reaches(node, node) &&
      !reaches(node, trace.root.node);
    expandableNodes.set(node, result);
    return result;
  };
  let routeSerial = 0;
  const freshRoute = (execution: ProofRouteExecution): ProofRouteExecution | undefined => {
    const suffix = `:proof-invocation:${routeSerial++}`;
    const expression = (value: Expression): Expression =>
      value.kind === "column"
        ? { ...value, column: value.column + suffix }
        : value.kind === "term-type"
          ? { ...value, value: expression(value.value) }
          : value;
    const operator = (input: Operator): Operator | undefined => {
      if (input.kind === "reachability-check") return undefined;
      const base = {
        ...input,
        id: input.id + suffix,
        columns: input.columns.map((column) => ({ ...column, id: column.id + suffix })),
        ...((input.kind === "scan" || input.kind === "reference") && input.literalDemands
          ? {
              literalDemands: input.literalDemands.map((alternative) => ({
                ...alternative,
                bindings: alternative.bindings.map((binding) => ({
                  ...binding,
                  column: binding.column + suffix,
                })),
              })),
            }
          : {}),
      };
      switch (input.kind) {
        case "select": {
          const child = operator(input.input);
          if (!child) return undefined;
          const predicate = input.predicate;
          return {
            ...base,
            kind: "select",
            input: child,
            predicate:
              predicate.kind === "type" || predicate.kind === "literal-set"
                ? { ...predicate, value: expression(predicate.value) }
                : {
                    ...predicate,
                    left: expression(predicate.left),
                    right: expression(predicate.right),
                  },
          };
        }
        case "project": {
          const child = operator(input.input);
          return child
            ? {
                ...base,
                kind: "project",
                input: child,
                values: input.values.map(({ column, value }) => ({
                  column: { ...column, id: column.id + suffix },
                  value: expression(value),
                })),
              }
            : undefined;
        }
        case "anti": {
          const child = operator(input.input),
            inner = operator(input.inner);
          return child && inner
            ? {
                ...base,
                kind: "anti",
                input: child,
                inner,
                correlation: input.correlation.map((column) => column + suffix),
              }
            : undefined;
        }
        case "exists": {
          const child = operator(input.input);
          return child ? { ...base, kind: "exists", input: child } : undefined;
        }
        case "join": {
          const left = operator(input.left),
            right = operator(input.right);
          return left && right ? { ...base, kind: "join", left, right } : undefined;
        }
        case "union": {
          const inputs = input.inputs.map(operator);
          return inputs.every((child): child is Operator => child !== undefined)
            ? { ...base, kind: "union", inputs }
            : undefined;
        }
        default:
          return base as Operator;
      }
    };
    const input = operator(execution.batch.input);
    if (!input) return undefined;
    const reference = (value: SupportReference): SupportReference => ({
      ...value,
      terms: value.terms.map(expression),
    });
    const guard = (value: NonNullable<Batch["unlessStored"]>) => ({
      ...value,
      terms: value.terms.map(expression),
    });
    return {
      ...execution,
      selection: execution.selection ? expression(execution.selection) : undefined,
      terms: execution.terms.map(expression),
      batch: {
        ...execution.batch,
        input,
        claims: execution.batch.claims.map(reference),
        edges: execution.batch.edges.map((edge) => ({
          ...edge,
          parent: reference(edge.parent),
          child: reference(edge.child),
        })),
        ...(execution.batch.unlessStored
          ? { unlessStored: guard(execution.batch.unlessStored) }
          : {}),
        ...(execution.batch.unlessStoredAlso
          ? { unlessStoredAlso: execution.batch.unlessStoredAlso.map(guard) }
          : {}),
      },
    };
  };
  let expansionWork = 0;
  const expand = (execution: ProofRouteExecution, budget: number): ProofRouteExecution[] => {
    const tasks = tasksFor(execution);
    const taskIndex = tasks.findIndex((task) => expandable(task.node));
    if (taskIndex === -1 || expansionWork++ >= 4096) return [execution];
    const task = tasks[taskIndex];
    const definition = nodes.get(task.node)?.origin;
    if (!definition) return [execution];
    const alternatives = alternativesByNode.get(task.node) ?? [];
    if (!alternatives.length || alternatives.length > budget) return [execution];
    const expanded: ProofRouteExecution[] = [];
    for (const [position, route] of alternatives.entries()) {
      const child = freshRoute(route);
      if (!child) return [execution];
      const input = inlineProofReference(
        execution.batch.input,
        definition,
        child.batch.input,
        child.batch.claims[0].terms,
        true,
      );
      // Every child route must be represented before its membership reference can be removed.
      if (!input) return [execution];
      const candidate: ProofRouteExecution = {
        ...execution,
        batch: { ...execution.batch, input },
        extraSteps: [...(execution.extraSteps ?? []), child],
        tasks: [...tasks.slice(0, taskIndex), ...tasksFor(child), ...tasks.slice(taskIndex + 1)],
      };
      const available = budget - expanded.length - (alternatives.length - position - 1);
      expanded.push(...expand(candidate, available));
    }
    return expanded;
  };
  const originalRoots: ProofRouteExecution[] = [];
  for (const [position, execution] of roots.entries()) {
    const budget = 256 - originalRoots.length - (roots.length - position - 1);
    originalRoots.push(...expand(execution, budget));
  }
  return { ...plan, checkWithProof: { ...trace, acyclicRoutes: originalRoots } };
}
