import type { SemanticPlan } from "./goal-ir/types.js";
import type { RelationalPlan } from "./relational-ir/types.js";
import type { SqlitePhysicalPlan } from "./relational-ir/sqlite-physical.js";
import type { RenderedSqlite } from "./relational-ir/sqlite.js";
import type { Executable, StoreCapabilities } from "./experiments/contracts.js";

export type PhysicalSelectionObservation =
  | { kind: "available"; value: SqlitePhysicalPlan; renderAttempt: number }
  | {
      kind: "unavailable";
      reason: "renderer-did-not-publish-physical" | "ambiguous-physical-selection";
      renderAttempt: number;
    };
export type SelectedLoweringArtifacts = {
  semantic: SemanticPlan;
  relational: RelationalPlan;
  rendered: RenderedSqlite;
  executable: Pick<
    Executable,
    "version" | "parameters" | "output" | "trace" | "strategy" | "diagnostics"
  >;
  capabilities: StoreCapabilities;
  renderAttempt: number;
  physical: PhysicalSelectionObservation;
  selection: "selected";
};

export const compilerStageCatalog = [
  {
    id: "lowering.acyclic-proof",
    label: "Acyclic proof composition",
    purpose: "Compose finite evidence routes into relational joins before SQLite rendering.",
  },
  {
    id: "policy.capture",
    label: "Program capture",
    purpose: "Build scoped policy definitions, dependencies, and recursion regions.",
  },
  {
    id: "policy.recursion-analysis",
    label: "Program recursion analysis",
    purpose: "Build dependency strata and strongly connected recursion regions.",
  },
  {
    id: "policy.dependency-analysis",
    label: "Program dependency analysis",
    purpose: "Collect positive and negative dependencies between definitions.",
  },
  {
    id: "policy.scc-analysis",
    label: "Strongly connected component analysis",
    purpose: "Identify recursive dependency components.",
  },
  {
    id: "policy.stratification",
    label: "Stratification and region construction",
    purpose: "Assign negation strata and partition recursive seed and step clauses.",
  },
  {
    id: "specialization",
    label: "Semantic specialization",
    purpose: "Select and transform the policy for this query.",
  },
  {
    id: "specialization.source-selection",
    label: "Source selection",
    purpose: "Derive query identity, select reachable definitions, and build source demands.",
  },
  {
    id: "specialization.literal-analysis",
    label: "Literal partition analysis",
    purpose:
      "Prove a predicate's literal partition eligibility or reuse its policy-owned analysis.",
  },
  {
    id: "specialization.literal-class-selection",
    label: "Literal class selection",
    purpose: "Select compatible literal clauses or reuse the selected class within this policy.",
  },
  {
    id: "specialization.source-demands",
    label: "Source demand analysis",
    purpose:
      "Compute incoming binding requirements and demand propagation for selected source goals.",
  },
  {
    id: "specialization.source-verification",
    label: "Source verification",
    purpose: "Check binding obligations before substitution or rewriting.",
  },
  {
    id: "specialization.argument-types",
    label: "Argument type specialization",
    purpose: "Refine invocation dependencies using compatible argument restrictions.",
  },
  {
    id: "specialization.equality-normalization",
    label: "Equality normalization",
    purpose: "Substitute proven equal terms and simplify equality constraints.",
  },
  {
    id: "specialization.implication-analysis",
    label: "Implication analysis",
    purpose: "Identify policy implication routes eligible for flattening.",
  },
  {
    id: "specialization.demand-sips",
    label: "Demand/SIPS rewriting",
    purpose:
      "Restrict recursive work using grounded query inputs when flattening cannot replace recursion.",
  },
  {
    id: "specialization.demand-attachment",
    label: "Demand attachment",
    purpose: "Attach binding-flow demands to transformed goals.",
  },
  {
    id: "specialization.execution-verification",
    label: "Execution verification",
    purpose: "Validate the transformed Semantic plan and record completed verification.",
  },
  {
    id: "lowering",
    label: "SQL lowering",
    purpose: "Produce and verify a Relational plan, render SQL, and describe its outputs.",
  },
  {
    id: "lowering.semantic-verification",
    label: "Semantic verification for lowering",
    purpose: "Check the Semantic input or reuse its completed verification.",
  },
  {
    id: "lowering.relational",
    label: "Relational construction",
    purpose: "Build relational operators and apply eligible transformations.",
  },
  {
    id: "lowering.relation-probe-analysis",
    label: "Common relation probe analysis",
    purpose: "Find OR branches that can share a relation probe.",
  },
  {
    id: "lowering.literal-body-analysis",
    label: "Common literal body analysis",
    purpose: "Find clause bodies that can share a literal-domain computation.",
  },
  {
    id: "lowering.implication-analysis",
    label: "Lowering implication analysis",
    purpose: "Identify implication routes before relational construction.",
  },
  {
    id: "lowering.invocation-analysis",
    label: "Invocation analysis",
    purpose: "Propagate grounded arguments through selected definitions.",
  },
  {
    id: "lowering.input-dependence-analysis",
    label: "Input dependence analysis",
    purpose: "Identify clauses requiring incoming query bindings and propagate their dependencies.",
  },
  {
    id: "lowering.definition-construction",
    label: "Definition construction and factoring",
    purpose:
      "Build definition operators with common probe and literal-body factoring and unit-join elimination.",
  },
  {
    id: "lowering.root-construction",
    label: "Query root construction",
    purpose: "Build query operators and apply query-variable type restrictions.",
  },
  {
    id: "lowering.transitivity-analysis",
    label: "Transitivity analysis",
    purpose: "Recognize recursive relations eligible for transitive-closure lowering.",
  },
  {
    id: "lowering.implication-flattening",
    label: "Implication flattening",
    purpose: "Replace eligible recursive implication computations with finite routes.",
  },
  {
    id: "lowering.rewrite-applications",
    label: "Rewrite application reporting",
    purpose: "Identify recognized rewrite applications for executable metadata.",
  },
  {
    id: "lowering.relational-verification",
    label: "Relational verification",
    purpose: "Check operator, column, dependency, and recursion contracts.",
  },
  {
    id: "lowering.sqlite-render",
    label: "SQLite rendering",
    purpose: "Render relational operators into SQL, parameters, and output columns.",
  },
  {
    id: "lowering.sqlite-root-inlining",
    label: "SQLite root inlining analysis",
    purpose:
      "Select an eligible root definition for inline rendering within SQLite compound-term limits.",
  },
] as const;

export type CompilerStageId = (typeof compilerStageCatalog)[number]["id"];
export type CompilerStageStatus = "ran" | "reused" | "skipped";
export interface CompilerObserver {
  enter(stage: CompilerStageId): void;
  exit(stage: CompilerStageId, status: CompilerStageStatus): void;
  artifact?(stage: CompilerStageId, value: unknown): void;
  selectedLowering?(artifact: SelectedLoweringArtifacts): void;
}

let activeObserver: CompilerObserver | undefined;

/** Observe synchronous compiler calls in this scope; nested scopes restore their parent observer. */
export function withCompilerObserver<T>(observer: CompilerObserver, operation: () => T): T {
  const previous = activeObserver;
  activeObserver = observer;
  try {
    return operation();
  } finally {
    activeObserver = previous;
  }
}

/** Run one compiler-owned stage without reading a clock; observers receive balanced nested events. */
export function compilerStage<T>(
  stage: CompilerStageId,
  operation: () => T,
  status: CompilerStageStatus | ((value: T) => CompilerStageStatus) = "ran",
): T {
  const observer = activeObserver;
  if (!observer) return operation();
  observer.enter(stage);
  let result: T;
  let completed = false;
  try {
    result = operation();
    completed = true;
    observer.artifact?.(stage, result);
    return result;
  } finally {
    observer.exit(
      stage,
      typeof status === "function" ? (completed ? status(result!) : "ran") : status,
    );
  }
}

/** Report an ineligible pass without executing its transformation. */
export function skippedCompilerStage(stage: CompilerStageId): void {
  if (!activeObserver) return;
  activeObserver.enter(stage);
  activeObserver.exit(stage, "skipped");
}

export function hasSelectedLoweringObserver(): boolean {
  return activeObserver?.selectedLowering !== undefined;
}
export function publishSelectedLoweringArtifacts(artifact: SelectedLoweringArtifacts): void {
  activeObserver?.selectedLowering?.(artifact);
}
let activeRenderAttempt:
  | { attempt: number; count: number; physical?: SqlitePhysicalPlan }
  | undefined;
export function recordSqlitePhysicalSelection(physical: SqlitePhysicalPlan): void {
  if (!activeRenderAttempt) return;
  activeRenderAttempt.count++;
  activeRenderAttempt.physical = activeRenderAttempt.count === 1 ? physical : undefined;
}
export function withSqliteRenderAttempt<T>(
  attempt: number,
  operation: () => T,
): { value: T; physical: PhysicalSelectionObservation } {
  const parent = activeRenderAttempt;
  const scope = { attempt, count: 0, physical: undefined as SqlitePhysicalPlan | undefined };
  activeRenderAttempt = scope;
  try {
    const value = operation();
    return {
      value,
      physical:
        scope.count === 1 && scope.physical
          ? { kind: "available", value: scope.physical, renderAttempt: attempt }
          : {
              kind: "unavailable",
              reason:
                scope.count === 0
                  ? "renderer-did-not-publish-physical"
                  : "ambiguous-physical-selection",
              renderAttempt: attempt,
            },
    };
  } finally {
    activeRenderAttempt = parent;
  }
}
