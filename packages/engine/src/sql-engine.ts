import {
  createSqlitePolicyPreparation,
  createPreparedRuntime,
  createPreparedRuntimeAsync,
  createCheckPreparation,
  createProofPreparation,
  createCheckEvaluation,
  createProofEvaluation,
  createCheckEvaluationAsync,
  createProofEvaluationAsync,
} from "./internal.js";
import {
  EngineError,
  checkProgramQuery,
  checkProgramQueryAsync,
  queryProgram,
  queryProgramAsync,
  captureBoundQuery,
  captureBoundQueryAsync,
  proveProgramQuery,
  proveProgramQueryAsync,
  captureEvaluationInput,
  contextCapabilities,
  requireBoundQuery,
  readCapabilities,
  readCapabilitiesAsync,
} from "./internal.js";
import type {
  ProgramRuntime,
  SqliteProgramEvaluationAsync,
  RuntimeOptions,
  RuntimeContext,
  SqliteSourceAsync,
} from "./internal.js";
import type { ProgramDefinition } from "./internal.js";
export type {
  EvaluationOptions,
  CapturedBoundQuery,
  CapturedBoundQueryAsync,
  ProgramRuntime,
  SqliteProgramEvaluationAsync,
  RuntimeOptions,
  RuntimeContext,
  SqliteSourceAsync,
} from "./internal.js";

/** Default synchronous assembly. Alternative roots assemble the exported components directly. */
export function createSqliteProgramEvaluation(
  input: ProgramDefinition,
  source: RuntimeContext,
  options?: RuntimeOptions,
): ProgramRuntime {
  if (options?.maintainedClosure && !source.acquireOperationLease)
    throw new EngineError(
      "invalid_input",
      "Maintained closure evaluation requires an operation lease provider",
      { code: "operation-lease-required" },
    );
  const { policy, runtimeConstants, dependencyCache, stages } = createSqlitePolicyPreparation(
    input,
    options,
  );
  const context = {
    policy,
    runtimeConstants,
    runtimeDependencies: dependencyCache.runtimeDependencies.bind(dependencyCache),
    acquireOperationLease: source.acquireOperationLease
      ? () => source.acquireOperationLease!()
      : undefined,
    getCapabilities: () => source.getCapabilities(),
    check: createCheckEvaluation(createCheckPreparation(stages), source.adapter),
    proof: createProofEvaluation(createProofPreparation(stages), source.adapter),
    evaluateQuery: createPreparedRuntime(stages, source.adapter).evaluate,
  };
  return {
    runtimeDependencies: dependencyCache.runtimeDependencies.bind(dependencyCache),
    dependencies: (query, options) => {
      requireBoundQuery(query);
      const directNames = query.terms
        .filter((term) => term.kind === "runtime")
        .map((term) => term.name);
      const captured = captureEvaluationInput(
        query,
        options,
        undefined,
        undefined,
        runtimeConstants,
      );
      const selection = dependencyCache.select(
        captured.query,
        contextCapabilities(readCapabilities(source), captured.facts),
      );
      return selection.kind === "ok"
        ? {
            ...selection,
            runtimeDependencies: [
              ...new Set([...selection.runtimeDependencies, ...directNames]),
            ].sort(),
          }
        : selection;
    },
    dependencyCacheStats: () => dependencyCache.stats(),
    captureBoundQuery: (query, options) => captureBoundQuery(context, query, options),
    check: (query, options) => checkProgramQuery(context, query, options),
    query: (query, options) => queryProgram(context, query, options),
    prove: (query, options) => proveProgramQuery(context, query, options),
  };
}

/** Default asynchronous assembly; request capture remains before asynchronous capability reads. */
export function createSqliteProgramEvaluationAsync(
  input: ProgramDefinition,
  source: SqliteSourceAsync,
  options?: RuntimeOptions,
): SqliteProgramEvaluationAsync {
  if (options?.maintainedClosure && !source.acquireOperationLease)
    throw new EngineError(
      "invalid_input",
      "Maintained closure evaluation requires an operation lease provider",
      { code: "operation-lease-required" },
    );
  const { policy, runtimeConstants, dependencyCache, stages } = createSqlitePolicyPreparation(
    input,
    options,
  );
  const context = {
    policy,
    runtimeConstants,
    runtimeDependencies: dependencyCache.runtimeDependencies.bind(dependencyCache),
    acquireOperationLease: source.acquireOperationLease
      ? () => source.acquireOperationLease!()
      : undefined,
    getCapabilities: () => source.getCapabilities(),
    check: createCheckEvaluationAsync(createCheckPreparation(stages), source.adapter),
    proof: createProofEvaluationAsync(createProofPreparation(stages), source.adapter),
    evaluateQuery: createPreparedRuntimeAsync(stages, source.adapter).evaluate,
  };
  return {
    runtimeDependencies: dependencyCache.runtimeDependencies.bind(dependencyCache),
    async dependencies(query, options) {
      requireBoundQuery(query);
      const directNames = query.terms
        .filter((term) => term.kind === "runtime")
        .map((term) => term.name);
      const captured = captureEvaluationInput(
        query,
        options,
        undefined,
        undefined,
        runtimeConstants,
      );
      const selection = dependencyCache.select(
        captured.query,
        contextCapabilities(await readCapabilitiesAsync(source), captured.facts),
      );
      return selection.kind === "ok"
        ? {
            ...selection,
            runtimeDependencies: [
              ...new Set([...selection.runtimeDependencies, ...directNames]),
            ].sort(),
          }
        : selection;
    },
    dependencyCacheStats: () => dependencyCache.stats(),
    captureBoundQuery: (query, options) => captureBoundQueryAsync(context, query, options),
    check: (query, options) => checkProgramQueryAsync(context, query, options),
    query: (query, options) => queryProgramAsync(context, query, options),
    prove: (query, options) => proveProgramQueryAsync(context, query, options),
  };
}
