export { createPostgresBackend, createPostgresSqlCompiler } from "./backend/assembly.js";
export type {
  PostgresFactSources,
  PostgresProgram,
  PostgresSqlCompilation,
  PostgresSqlCompilationOptions,
  PostgresSqlCompilerProgram,
} from "./backend/assembly.js";
export { PostgresBackendError } from "./backend/config.js";
export type { PostgresFactSource, PostgresTerm } from "./backend/config.js";
export { createPostgresProgramEvaluator } from "./backend/evaluation.js";
export type {
  PostgresConnectionOptions,
  PostgresEvaluationOptions,
  PostgresProgramEvaluator,
  PostgresRequestOptions,
  PostgresRuntimeOptions,
} from "./backend/evaluation.js";
export { TableVerificationError } from "@useverdict/engine";
export type { TableMismatchIssue } from "@useverdict/engine";
export {
  createNodePostgresAdapter,
  createPostgresJsAdapter,
  createNeonAdapter,
  createBunSqlAdapter,
} from "./adapters/index.js";
export type {
  PostgresAdapter,
  PostgresConnectionSelection,
  PostgresSession,
  PostgresTransactionContext,
} from "./adapters/index.js";

/** @deprecated Use PostgresProgramEvaluator instead. */
export type { PostgresPolicyEvaluator } from "./backend/evaluation.js";

/** @deprecated Use createPostgresProgramEvaluator instead. */
export { createPostgresPolicyEvaluator } from "./backend/evaluation.js";

export { createPostgresProgramPreparation } from "./backend/preparation.js";
export { programUuidTags } from "./backend/uuid.js";

/** @deprecated Use createPostgresProgramPreparation instead. */
export { createPostgresPolicyPreparation } from "./backend/preparation.js";

/** @deprecated Use programUuidTags instead. */
export { policyUuidTags } from "./backend/uuid.js";
