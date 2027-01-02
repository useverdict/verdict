import { specialize, specializeSource } from "./planning/query.js";
import type { ClauseProgram, Immutable, PredicateKey, Diagnostic } from "./planning/query-types.js";
import type { SqlPreparationStages, SqlRuntimeInput } from "./planning/execution/execute.js";
import type { ProgramDefinition, Query, EvaluationOptions, RuntimeOptions, Fact } from "./index.js";
import type {
  RuntimeDependencies,
  SqlBackendTypes,
  SqliteBackendTypes,
  ParameterReference,
  OutputMapping,
} from "./planning/contracts.js";
import { compileProgram } from "./planning/query.js";

import { createSqlPreparationStages, isFailure } from "./planning/execution/execute.js";
import { runtimeDependencies } from "./evaluation/runtime-dependencies.js";
import {
  captureEvaluationInput,
  contextCapabilities,
  requireBoundQuery,
  captureProgram,
} from "./evaluation/program-operations.js";
import { validateProgramDefinition } from "./static-facts.js";
import { createCheckPreparation } from "./planning/execution/result-paths.js";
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
export type ProgramPreparation<B extends SqlBackendTypes = SqliteBackendTypes> = {
  readonly policy: ClauseProgram;
  readonly runtimeConstants?: readonly string[];
  readonly runtimeDependencies: (query: Query) => readonly string[];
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
  readonly runtimeDependencies: (query: Query) => readonly string[];
  readonly sourceDependencies: (query: Query) => readonly PredicateKey[];
  readonly compile: (query: Query, options?: CompilationOptions) => SqlCompilation<B>;
};

/**
 * Capture a policy and assemble its preparation stages once for both inspection and execution.
 * @param definition Complete policy rules; callers replace the assembly when policy changes.
 * @param producers Matching backend lowering, encoding, and identity computations.
 * @param options Policy-scoped retention options.
 * @param requestCapabilities Backend-specific request capability normalization.
 * @returns Shared policy, stages, and executor-independent request capture.
 */
export function createProgramPreparation<B extends SqlBackendTypes>(
  definition: ProgramDefinition,
  producers: Omit<RuntimeDependencies<B>, "adapter" | "specialize" | "compileProgram">,
  options?: RuntimeOptions,
  requestCapabilities: (
    capabilities: B["capabilities"],
    facts: ReturnType<typeof captureEvaluationInput>["facts"],
  ) => B["capabilities"] = contextCapabilities,
): ProgramPreparation<B> {
  validateProgramDefinition(definition);
  const policy = captureProgram(
    compileProgram({ rules: definition.rules, programId: definition.key ?? "public" }),
  );
  const runtimeConstants =
    definition.runtimeConstants && Object.freeze([...definition.runtimeConstants]);
  const requiredInputs = (query: Query) => runtimeDependencies(policy, query);
  const stages = createSqlPreparationStages<B>(
    { ...producers, compileProgram, specialize },
    options,
  );
  return {
    policy,
    runtimeConstants,
    runtimeDependencies: requiredInputs,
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
        requiredInputs,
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
  preparation: ProgramPreparation<B>,
  getCapabilities: () => B["capabilities"],
): QueryCompiler<B> {
  const check = createCheckPreparation(preparation.stages);
  return {
    runtimeDependencies: preparation.runtimeDependencies,
    sourceDependencies(query) {
      const selected = specializeSource(preparation.policy, { query, result: "bindings" });
      if (selected.kind !== "ok")
        throw EngineError.fromFailure({ ...selected, diagnostics: selected.diagnostics ?? [] });
      return (selected.plan.clauses?.order ?? []).map(({ name, arity }) => ({ name, arity }));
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

/** @deprecated Use ProgramPreparation instead. */
export type PolicyPreparation<B extends SqlBackendTypes = SqliteBackendTypes> =
  ProgramPreparation<B>;

/** @deprecated Use createProgramPreparation instead. */
export const createPolicyPreparation: typeof createProgramPreparation = createProgramPreparation;
