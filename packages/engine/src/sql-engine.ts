import {
  createSqliteProgramPreparation,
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
  checkProgramQuery,
  checkProgramQueryAsync,
  queryProgram,
  queryProgramAsync,
  captureBoundQuery,
  captureBoundQueryAsync,
  proveProgramQuery,
  proveProgramQueryAsync,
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
  const { policy, runtimeConstants, runtimeDependencies, stages } = createSqliteProgramPreparation(
    input,
    options,
  );
  const context = {
    policy,
    runtimeConstants,
    runtimeDependencies,
    acquireOperationLease: source.acquireOperationLease
      ? () => source.acquireOperationLease!()
      : undefined,
    getCapabilities: () => source.getCapabilities(),
    check: createCheckEvaluation(createCheckPreparation(stages), source.adapter),
    proof: createProofEvaluation(createProofPreparation(stages), source.adapter),
    evaluateQuery: createPreparedRuntime(stages, source.adapter).evaluate,
  };
  return {
    runtimeDependencies,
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
  const { policy, runtimeConstants, runtimeDependencies, stages } = createSqliteProgramPreparation(
    input,
    options,
  );
  const context = {
    policy,
    runtimeConstants,
    runtimeDependencies,
    acquireOperationLease: source.acquireOperationLease
      ? () => source.acquireOperationLease!()
      : undefined,
    getCapabilities: () => source.getCapabilities(),
    check: createCheckEvaluationAsync(createCheckPreparation(stages), source.adapter),
    proof: createProofEvaluationAsync(createProofPreparation(stages), source.adapter),
    evaluateQuery: createPreparedRuntimeAsync(stages, source.adapter).evaluate,
  };
  return {
    runtimeDependencies,
    captureBoundQuery: (query, options) => captureBoundQueryAsync(context, query, options),
    check: (query, options) => checkProgramQueryAsync(context, query, options),
    query: (query, options) => queryProgramAsync(context, query, options),
    prove: (query, options) => proveProgramQueryAsync(context, query, options),
  };
}
