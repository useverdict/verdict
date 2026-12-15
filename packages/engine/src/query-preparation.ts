import { specializeSource } from "./planning/goal-ir/specialize.js";
import { analyzeSourcePlan } from "./planning/goal-ir/dependency-analysis.js";
import { resolveDependencyConditions } from "./planning/goal-ir/dependency-conditions.js";
import type { ProgramPlan, Immutable, PredicateKey, Diagnostic } from "./planning/goal-ir/types.js";
import type { SqlPreparationStages, SqlRuntimeInput } from "./planning/experiments/execute.js";
import type { ProgramDefinition, Query, EvaluationOptions, RuntimeOptions, Fact } from "./index.js";
import type {
  RuntimeDependencies,
  SqlBackendTypes,
  SqliteBackendTypes,
  ParameterReference,
  OutputMapping,
} from "./planning/experiments/contracts.js";
import { compileProgram } from "./planning/goal-ir/compile-program.js";

import { createSqlPreparationStages, isFailure } from "./planning/experiments/execute.js";
import { DependencyTemplateCache } from "./evaluation/dependency-template-cache.js";
import {
  captureEvaluationInput,
  contextCapabilities,
  requireBoundQuery,
  captureProgram,
} from "./evaluation/program-operations.js";
import { validateProgramDefinition } from "./static-facts.js";
import { createCheckPreparation } from "./planning/experiments/result-paths.js";
import { EngineError } from "./errors.js";

/** Request inputs shared by executing callers and SQL inspection. */
export type CompilationOptions = EvaluationOptions & {
  readonly result?: "check" | "bindings";
  /** Positions whose ground terms declare parameter types without selecting literal branches. */
  readonly parameterizedPositions?: readonly number[];
};

/** SQL inspection retains effective inputs and backend capabilities without execution handles. */
export type SqlCompilation<B extends SqlBackendTypes = SqliteBackendTypes> = {
  readonly target: B["capabilities"];
  readonly invocation: Query;
  readonly result: "check" | "bindings";
  readonly statements: readonly {
    readonly sql: string;
    readonly parameters: readonly B["value"][];
    readonly parameterOrigins: readonly ParameterReference<B["component"]>[];
  }[];
  readonly output: OutputMapping<B["columns"]>;
  readonly diagnostics: readonly Diagnostic[];
};

/** Policy-owned preparation and request capture, with no executor dependency. */
export type PolicyPreparation<B extends SqlBackendTypes = SqliteBackendTypes> = {
  readonly policy: ProgramPlan;
  readonly runtimeConstants?: readonly string[];
  readonly dependencyCache: DependencyTemplateCache;
  readonly stages: SqlPreparationStages<B>;
  readonly capture: (
    query: Query,
    request: EvaluationOptions | undefined,
    getCapabilities: () => B["capabilities"],
  ) => {
    input: Pick<SqlRuntimeInput<B>, "policy" | "query" | "capabilities">;
    query: Query;
    facts: readonly Immutable<Fact>[];
  };
};

/** Concrete query inspection over the selected backend's production preparation. */
export type QueryCompiler<B extends SqlBackendTypes = SqliteBackendTypes> = {
  readonly runtimeDependencies: DependencyTemplateCache["runtimeDependencies"];
  readonly sourceDependencies: (query: Query) => readonly PredicateKey[];
  readonly compile: (query: Query, options?: CompilationOptions) => SqlCompilation<B>;
};

/**
 * Capture a policy and assemble its preparation stages once for both inspection and execution.
 * @param definition Complete policy rules; callers replace the assembly when policy changes.
 * @param producers Matching backend lowering, encoding, and identity computations.
 * @param options Policy-scoped retention and dependency options.
 * @param requestCapabilities Backend-specific request capability normalization.
 * @returns Shared policy, dependency cache, stages, and executor-independent request capture.
 */
export function createPolicyPreparation<B extends SqlBackendTypes>(
  definition: ProgramDefinition,
  producers: Omit<RuntimeDependencies<B>, "adapter" | "specialize" | "compileProgram">,
  options?: RuntimeOptions,
  requestCapabilities: (
    capabilities: B["capabilities"],
    facts: ReturnType<typeof captureEvaluationInput>["facts"],
  ) => B["capabilities"] = contextCapabilities,
): PolicyPreparation<B> {
  validateProgramDefinition(definition);
  const policy = captureProgram(
    compileProgram({ rules: definition.rules, programId: definition.key ?? "public" }),
  );
  const runtimeConstants =
    definition.runtimeConstants && Object.freeze([...definition.runtimeConstants]);
  const dependencyCache = new DependencyTemplateCache(policy, options?.dependencies);
  const stages = createSqlPreparationStages<B>(
    { ...producers, compileProgram, specialize: dependencyCache.specialize },
    options,
  );
  return {
    policy,
    runtimeConstants,
    dependencyCache,
    stages,
    capture(
      query: Query,
      request: EvaluationOptions | undefined,
      getCapabilities: () => B["capabilities"],
    ) {
      const captured = captureEvaluationInput(
        query,
        request,
        policy,
        dependencyCache.runtimeDependencies.bind(dependencyCache),
        runtimeConstants,
      );
      const capabilities = requestCapabilities(getCapabilities(), captured.facts);
      return {
        input: { policy, query: captured.query, capabilities },
        query: captured.query,
        facts: capabilities.contextFacts ?? [],
      };
    },
  };
}

/**
 * Compose database-free inspection over production preparation stages.
 * @param preparation Policy-scoped assembly shared with runtime callers.
 * @param getCapabilities Live or static snapshot provider; discovery must complete outside preparation.
 * @returns Concrete-input compilation, with failures preserving engine classifications.
 */
export function createQueryCompiler<B extends SqlBackendTypes>(
  preparation: PolicyPreparation<B>,
  getCapabilities: () => B["capabilities"],
): QueryCompiler<B> {
  const check = createCheckPreparation(preparation.stages);
  return {
    runtimeDependencies: preparation.dependencyCache.runtimeDependencies.bind(
      preparation.dependencyCache,
    ),
    sourceDependencies(query) {
      const selected = specializeSource(preparation.policy, { query, result: "bindings" });
      if (selected.kind !== "ok")
        throw EngineError.fromFailure({ ...selected, diagnostics: selected.diagnostics ?? [] });
      const analysis = analyzeSourcePlan(selected.plan);
      if (analysis.kind !== "ok")
        throw new EngineError(
          "invalid_input",
          "Cannot establish source dependencies for inspection",
          { code: "unsupported-dependency-analysis" },
        );
      return analysis.dependencies
        .filter((dependency) => resolveDependencyConditions(dependency.conditions, query).possible)
        .map((dependency) => dependency.predicate);
    },
    compile(query: Query, options?: CompilationOptions): SqlCompilation<B> {
      const result = options?.result ?? "bindings";
      if (result === "check") requireBoundQuery(query);
      const captured = preparation.capture(query, options, getCapabilities);
      const input = { ...captured.input, parameterizedPositions: options?.parameterizedPositions };
      const prepared =
        result === "check" && options?.distinctLimit === undefined
          ? check(input)
          : preparation.stages.prepare({
              ...input,
              result,
              distinctLimit: options?.distinctLimit,
            });
      if (isFailure(prepared)) throw EngineError.fromFailure(prepared);
      return {
        target: structuredClone(captured.input.capabilities),
        invocation: captured.query,
        result,
        statements: [
          {
            sql: prepared.executable.sql,
            parameters: prepared.parameters,
            parameterOrigins: structuredClone(prepared.executable.parameters),
          },
        ],
        output: structuredClone(prepared.executable.output),
        diagnostics: structuredClone(prepared.executable.diagnostics),
      };
    },
  };
}
