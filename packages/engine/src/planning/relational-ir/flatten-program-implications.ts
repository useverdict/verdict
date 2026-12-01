import { mapReachabilityChildren, reachabilityChildren } from "./reachability.js";
import {
  findProgramImplicationRoutes,
  type ProgramImplicationRoute,
} from "../goal-ir/program-implications.js";
import { inlineProofReference } from "./proof-route.js";
import type { Expression, Operator, RelationalPlan, SuccessfulTrace } from "./types.js";

/**
 * Lower finite program routes while keeping the semantic plan's original source inventory.
 * @param plan Constructed relational graph.
 * @param routes Precomputed routes for this plan's semantic input, if available.
 * @returns The plan with eligible implication routes lowered.
 */
export function flattenProgramImplications(
  plan: RelationalPlan,
  routes?: ReadonlyMap<string, readonly ProgramImplicationRoute[]>,
): RelationalPlan {
  // Implication reconstruction does not yet carry invocation-view filters through stored terminals.
  if (plan.semantic.typeSpecialization) return plan;
  if (plan.semantic.result.kind !== "check" && plan.semantic.result.kind !== "proof") return plan;
  routes ??= findProgramImplicationRoutes(plan.semantic);
  if (!routes.size) return plan;
  const originalDefinitions = new Map(
    plan.definitions.map((definition) => [definition.id, definition]),
  );
  const semanticDefinitions = new Map(
    plan.semantic.definitions.map((definition) => [definition.id, definition]),
  );
  const clauseOwners = new Map(
    plan.semantic.definitions.flatMap((definition) =>
      definition.clauses.map((clause) => [clause.id, definition.id] as const),
    ),
  );
  const clauseInputs = new Map(
    plan.definitions.flatMap((definition) =>
      definition.clauses.map((clause) => [clause.id, clause.input] as const),
    ),
  );
  let serial = 0;
  const batchIndexes = new Map<number, number>();
  const fresh = (operator: Operator): Operator => {
    const id = `implication:${serial++}`;
    switch (operator.kind) {
      case "reachability-check":
        return { ...mapReachabilityChildren(operator, fresh), id };
      case "project":
        return {
          ...operator,
          id,
          input: fresh(operator.input),
          values: operator.values.map((entry) => ({
            ...entry,
            value:
              entry.value.kind === "proof-route"
                ? {
                    ...entry.value,
                    index: batchIndexes.get(entry.value.index) ?? entry.value.index,
                  }
                : entry.value,
          })),
        };
      case "select":
      case "exists":
        return { ...operator, id, input: fresh(operator.input) };
      case "anti":
        return { ...operator, id, input: fresh(operator.input), inner: fresh(operator.inner) };
      case "join":
        return { ...operator, id, left: fresh(operator.left), right: fresh(operator.right) };
      case "union":
        return { ...operator, id, inputs: operator.inputs.map(fresh) };
      default:
        return { ...operator, id };
    }
  };
  const scan = (id: string, stored: boolean): Operator => ({
    id: `implication:${serial++}`,
    origins: [id],
    kind: stored ? "scan" : "reference",
    definition: id,
    demand: null,
    specialization: null,
    columns: originalDefinitions.get(id)!.columns,
    semantics: "set",
  });
  const head = (id: string): Expression[] =>
    semanticDefinitions.get(id)!.formals.map((column) => ({ kind: "column", column }));
  const definitions = plan.definitions.map((definition) => {
    const paths = routes.get(definition.id);
    if (!paths) return definition;
    const inputs = paths.map((path) => {
      let input = scan(path.terminal, path.stored);
      for (const step of [...path.steps].reverse()) {
        const owner = clauseOwners.get(step.clause.id)!;
        const inlined = inlineProofReference(
          clauseInputs.get(step.clause.id)!,
          step.call.reference.definition,
          input,
          head(step.call.reference.definition),
        );
        if (!inlined)
          throw Error("Recognized implication must have one replaceable relation reference");
        input = fresh({
          ...inlined,
          columns: originalDefinitions.get(owner)!.columns,
          kind: "project",
          input: inlined,
          values: originalDefinitions
            .get(owner)!
            .columns.map((column, position) => ({ column, value: head(owner)[position] })),
        });
      }
      if (path.steps.length === 0 && path.terminal !== definition.id)
        throw Error("Invalid implication terminal");
      return input;
    });
    return {
      ...definition,
      region: null,
      clauses: [],
      input: {
        ...definition.input,
        id: `implication:${serial++}`,
        kind: "union" as const,
        columns: definition.columns,
        semantics: "set" as const,
        inputs,
      },
    };
  });
  const trace = plan.checkWithProof;
  const descriptors = new Map(trace?.nodes.map((node) => [node.id, node]));
  const sourceBatches = new Map(
    trace?.batches.flatMap((batch) =>
      batch.claims.flatMap((claim) =>
        descriptors.get(claim.node)?.claim.kind === "rule"
          ? [[descriptors.get(claim.node)!.origin, batch] as const]
          : [],
      ),
    ),
  );
  const storedBatches = new Map(
    trace?.batches.flatMap((batch) =>
      batch.input.kind === "scan" ? [[batch.input.definition, batch] as const] : [],
    ),
  );
  const replacements = trace?.batches.map((batch) => {
    const definition = descriptors.get(batch.claims[0].node)?.origin;
    const paths = definition ? routes.get(definition) : undefined;
    if (!paths) return [batch];
    const firstRule = batch.claims.find((claim) => trace.nodes[claim.node].claim.kind === "rule");
    if (!firstRule) return [batch];
    const firstClause = trace.nodes[firstRule.node].origin;
    return paths
      .filter((path) => path.steps[0]?.clause.id === firstClause)
      .map((path) => {
        let result = batch;
        for (let position = 1; position <= path.steps.length; position++) {
          const target = path.steps[position - 1].call.reference.definition;
          const last = position === path.steps.length;
          if (last && !path.stored) break;
          const child = last
            ? storedBatches.get(target)!
            : sourceBatches.get(path.steps[position].clause.id)!;
          const input = inlineProofReference(
            result.input,
            target,
            child.input,
            child.claims[0].terms,
          );
          if (!input)
            throw Error("Recognized implication proof must have one replaceable reference");
          const tuple = child.claims[0].node;
          const selected = child.edges.find((edge) => edge.parent.node === tuple)!.child;
          const guards = [
            ...(result.unlessStoredAlso ?? []),
            ...(child.unlessStored ? [child.unlessStored] : []),
          ];
          result = {
            ...result,
            input,
            claims: [...result.claims, ...child.claims.filter((claim) => claim.node !== tuple)],
            edges: [
              ...result.edges.map((edge) =>
                edge.child.node === tuple ? { ...edge, child: selected } : edge,
              ),
              ...child.edges.filter((edge) => edge.parent.node !== tuple),
            ],
            ...(guards.length ? { unlessStoredAlso: guards } : {}),
          };
        }
        return { ...result, input: fresh(result.input) };
      });
  });
  let offset = 0;
  replacements?.forEach((batches, index) => {
    batchIndexes.set(index, offset);
    offset += batches.length;
  });
  const rewritten: SuccessfulTrace | undefined =
    trace && replacements
      ? {
          ...trace,
          batches: replacements.flat(),
          ...(trace.groups
            ? {
                groups: trace.groups.map((group) => ({
                  ...group,
                  indexes: group.indexes.map((index) => batchIndexes.get(index)!),
                  batch: { ...group.batch, input: fresh(group.batch.input) },
                })),
              }
            : {}),
        }
      : undefined;
  const fixedpoints = plan.fixedpoints.filter(
    (region) => !region.members.every((member) => routes.has(member.definition)),
  );
  const semanticToOperators: Record<string, string[]> = {};
  const seen = new Set<string>();
  function index(operator: Operator) {
    if (seen.has(operator.id)) return;
    seen.add(operator.id);
    for (const origin of operator.origins) (semanticToOperators[origin] ??= []).push(operator.id);
    if (operator.kind === "reachability-check") reachabilityChildren(operator).forEach(index);
    if ("input" in operator) index(operator.input);
    if ("inner" in operator) index(operator.inner);
    if ("left" in operator) {
      index(operator.left);
      index(operator.right);
    }
    if (operator.kind === "union") operator.inputs.forEach(index);
  }
  definitions.forEach((definition) => index(definition.input));
  index(plan.root);
  rewritten?.batches.forEach((batch) => index(batch.input));
  rewritten?.groups?.forEach((group) => index(group.batch.input));
  return {
    ...plan,
    definitions,
    fixedpoints,
    semanticToOperators,
    ...(rewritten ? { checkWithProof: rewritten } : {}),
  };
}
