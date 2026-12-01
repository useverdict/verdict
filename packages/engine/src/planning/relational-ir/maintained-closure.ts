import { createMaintainedClosureAnalysis } from "../goal-ir/maintained-closure.js";
import type { MaintainedClosureConsumer } from "../goal-ir/maintained-closure.js";
import type { StoreCapabilities } from "../experiments/contracts.js";
import type { AuthorizationReachability, SemanticPlan, SemanticTerm } from "../goal-ir/types.js";
import { stringifyValues } from "@useverdict/values";
import type { MaintainedClosureCapability } from "../../store/maintained-closure.js";
import type { RelationalPlan } from "./types.js";

export type MaintainedClosureSelection = {
  readonly consumer: MaintainedClosureConsumer;
  readonly capability: MaintainedClosureCapability;
  readonly definitions: readonly string[];
  readonly sources?: readonly Exclude<SemanticTerm, { kind: "variable" }>[];
};

function closureSources(
  plan: SemanticPlan,
  definitions: readonly string[],
  analysis?: AuthorizationReachability,
): MaintainedClosureSelection["sources"] {
  if (!analysis || analysis.source !== plan) return undefined;
  const selected = new Set(definitions);
  const goals = new Map(plan.goals.map((goal) => [goal.id, goal]));
  const recursive = new Set(
    plan.definitions
      .filter((definition) => definition.region !== null)
      .map((definition) => definition.id),
  );
  const owners = new Map<string, SemanticPlan["definitions"][number]>();
  const own = (id: string, definition: SemanticPlan["definitions"][number]): void => {
    const goal = goals.get(id);
    if (!goal || owners.has(id)) return;
    owners.set(id, definition);
    if (goal.kind === "and") goal.goals.forEach((child) => own(child, definition));
    else if (goal.kind === "or") goal.branches.forEach((branch) => own(branch.goal, definition));
    else if (goal.kind === "not") own(goal.goal, definition);
  };
  for (const definition of plan.definitions)
    for (const clause of definition.clauses) own(clause.goal, definition);
  const sources = new Map<string, Exclude<SemanticTerm, { kind: "variable" }>>();
  for (const goal of plan.goals) {
    if (goal.kind !== "relation" || !selected.has(goal.reference.definition)) continue;
    const owner = owners.get(goal.id);
    if (owner && selected.has(owner.id)) continue;
    // Recursive callers can introduce invocation sources beyond the finite source walk.
    if (owner?.region) return undefined;
    const invocations = analysis.invocations.filter((invocation) => invocation.call === goal.id);
    if (!invocations.length) return undefined;
    for (const invocation of invocations) {
      if (invocation.kind !== "bound") return undefined;
      if (
        invocation.path.some((id) => {
          const call = goals.get(id);
          return call?.kind === "relation" && recursive.has(call.reference.definition);
        })
      )
        return undefined;
      const origin = invocation.inputs.find((input) => input.position === 0)?.origin;
      if (!origin || origin.kind === "relational") return undefined;
      sources.set(stringifyValues(origin), origin);
    }
  }
  return sources.size ? [...sources.values()] : undefined;
}

/** Select whole structural consumers; request-local graph inputs require ordinary evaluation. */
export function selectMaintainedClosures(
  plan: RelationalPlan,
  capabilities: StoreCapabilities,
  analysis?: AuthorizationReachability,
): RelationalPlan {
  if (plan.semantic.result.kind !== "check" && plan.semantic.result.kind !== "proof") return plan;
  const metadata = plan.semantic.recursionAnalysis;
  if (!metadata || !capabilities.recursiveCte.supported) return plan;
  const selections = createMaintainedClosureAnalysis(
    metadata.source,
  ).consumers.flatMap<MaintainedClosureSelection>((consumer) => {
    if (
      capabilities.contextFacts?.some((fact) =>
        consumer.dependencies.some(
          (dependency) => dependency.name === fact.name && dependency.arity === fact.terms.length,
        ),
      )
    )
      return [];
    const capability = capabilities.maintainedClosures?.find(
      (entry) => entry.state === "ready" && entry.graph.key === consumer.graphKey,
    );
    if (!capability) return [];
    const definitions = plan.semantic.definitions
      .filter(
        (definition) =>
          definition.region !== null &&
          definition.predicate.name === consumer.predicate.name &&
          definition.predicate.arity === 2,
      )
      .map((definition) => definition.id);
    return definitions.length
      ? [
          {
            consumer,
            capability,
            definitions,
            sources: closureSources(plan.semantic, definitions, analysis),
          },
        ]
      : [];
  });
  return selections.length ? { ...plan, maintainedClosures: selections } : plan;
}
