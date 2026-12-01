import { stringifyValues } from "@useverdict/values";
import type { ProgramPlan, RecursionClause, PredicateKey, DefinitionId } from "./types.js";

export type MaintainedClosureGraph = {
  readonly key: string;
  readonly descriptor: {
    readonly version: "structural-closure-graph-v1";
    readonly edge: PredicateKey;
    readonly direction: "argument-0-to-1";
    readonly filters: readonly [];
    readonly equality: "complete-tagged-term";
    readonly paths: "positive-length";
  };
};

export type MaintainedClosureConsumer = {
  readonly definition: DefinitionId;
  readonly predicate: PredicateKey;
  readonly edgeDefinition: DefinitionId;
  readonly graphKey: string;
  readonly clauses: readonly RecursionClause[];
  readonly membership: "closure-or-stored-or-closure-join-stored-v1";
  readonly storedSeed: {
    readonly definition: DefinitionId;
    readonly prefixPositions: readonly [0, 0];
    readonly joinPositions: readonly [1, 0];
    readonly terminalPositions: readonly [1, 1];
    readonly precedence: "stored-first";
  };
  readonly dependencies: readonly PredicateKey[];
};

export type MaintainedClosureAnalysis = {
  readonly version: "maintained-closure-v1";
  readonly graphs: readonly MaintainedClosureGraph[];
  readonly consumers: readonly MaintainedClosureConsumer[];
};

const analyses = new WeakMap<ProgramPlan, MaintainedClosureAnalysis>();

/**
 * Adapt neutral recursion patterns to persisted maintained-closure consumers.
 * @param program Captured program whose analysis describes source clauses.
 * @returns Eligible graph descriptors and membership recipes, cached by program.
 * The adapter independently checks source eligibility before producing storage recipes.
 * Descriptor serialization is a persisted contract and must remain unchanged.
 */
export function createMaintainedClosureAnalysis(policy: ProgramPlan): MaintainedClosureAnalysis {
  const cached = analyses.get(policy);
  if (cached) return cached;
  const definitions = new Map(policy.definitions.map((definition) => [definition.id, definition]));
  const goals = new Map(policy.goals.map((goal) => [goal.id, goal]));
  const graphs = new Map<string, MaintainedClosureGraph>();
  const consumers: MaintainedClosureConsumer[] = [];
  for (const pattern of policy.recursionAnalysis?.patterns ?? []) {
    const edge = definitions.get(pattern.edgeDefinition);
    if (
      !edge ||
      edge.edb !== "include" ||
      edge.region !== null ||
      !edge.clauses.every(
        (clause) =>
          goals.get(clause.goal)?.kind === "true" &&
          clause.head.every((term) => term.kind === "policy-literal"),
      )
    )
      continue;
    const descriptor: MaintainedClosureGraph["descriptor"] = {
      version: "structural-closure-graph-v1",
      edge: edge.predicate,
      direction: "argument-0-to-1",
      filters: [],
      equality: "complete-tagged-term",
      paths: "positive-length",
    };
    const key = stringifyValues(descriptor);
    if (!graphs.has(key)) graphs.set(key, { key, descriptor });
    consumers.push({
      definition: pattern.definition,
      predicate: pattern.predicate,
      edgeDefinition: pattern.edgeDefinition,
      graphKey: key,
      clauses: pattern.clauses,
      membership: "closure-or-stored-or-closure-join-stored-v1",
      storedSeed: {
        definition: pattern.definition,
        prefixPositions: [0, 0],
        joinPositions: [1, 0],
        terminalPositions: [1, 1],
        precedence: "stored-first",
      },
      dependencies: pattern.dependencies,
    });
  }
  const result: MaintainedClosureAnalysis = {
    version: "maintained-closure-v1",
    graphs: [...graphs.values()],
    consumers,
  };
  analyses.set(policy, result);
  return result;
}
