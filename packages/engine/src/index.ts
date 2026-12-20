export type {
  Constant,
  RuntimeTerm,
  Identity,
  Variable,
  Term,
  GroundTerm,
  Predicate,
  Fact,
  FactPattern,
  Condition,
  PredicateCondition,
  AndCondition,
  OrCondition,
  NotCondition,
  Rule,
  RuleProvenance,
  Query,
  BoundQuery,
  Bindings,
} from "./types.js";

export type { BatchResult, BatchMutationResult, MutationDelta } from "./store/types.js";
export type { SQLiteAdapter } from "./store/adapter.js";
export { SqliteFactStore } from "./store/sqlite.js";
export { SqliteSplitFactStore } from "./store/sqlite-split.js";
export { buildResultCacheKey, buildFactKey } from "./evaluation/cache-key.js";
export { PositiveAuthorizationCache } from "./evaluation/positive-authorization-cache.js";
export type { PositiveAuthorizationCacheStats } from "./evaluation/positive-authorization-cache.js";
export { PatternAuthorizationCache } from "./evaluation/pattern-authorization-cache.js";
export type { PatternAuthorizationCacheStats } from "./evaluation/pattern-authorization-cache.js";

export type {
  QueryResult,
  BindingsResult,
  ProofResult,
  Proof,
  IncompleteProof,
  ProofEvidence,
  ProofContext,
  ProgramDefinition,
} from "./public-contract.js";

export type {
  EvaluationOptions,
  CapturedBoundQuery,
  CapturedBoundQueryAsync,
  ProgramRuntime,
  SqliteProgramEvaluationAsync,
  RuntimeOptions,
} from "./sql-engine.js";
export type {
  BoundFactDependency,
  BoundDependencySelection,
  DependencyCacheOptions,
  DependencyCacheStats,
} from "./evaluation/dependency-template-cache.js";

// Async store
export { SqliteFactStoreAsync } from "./store/sqlite-async.js";
export type { SqlAdapterAsync } from "./store/adapter-async.js";

export { partitionStaticFacts, validateProgramDefinition } from "./static-facts.js";
export {
  primitiveQualifierType,
  reservedIdentityTypeMessage,
  validateIdentityType,
  qualifierType,
} from "./type-symbols.js";

export { SqliteSplitFactStoreAsync } from "./store/sqlite-split-async.js";

export {
  createEvaluationTermCodec,
  validateIdentityCodecSnapshot,
} from "./store/identity-codec.js";
export type {
  IdentityAllocationMode,
  IdentityCodecSnapshot,
  EvaluationTermCodec,
  CompactTerm,
} from "./store/identity-codec.js";
export { COMPACT_FACT_ROW_PROJECTION, decodeCompactFact } from "./store/compact-operations.js";

export { isBoundQuery } from "./types.js";

export {
  storedPatternFilter,
  patternIdentityTypes,
  validateQualifier,
} from "./store/pattern-filter.js";
export type { StoredPatternTerm } from "./store/pattern-filter.js";

export { EngineError } from "./errors.js";
export type { EngineErrorCategory, EngineErrorOptions } from "./errors.js";

// Named contracts needed to inspect supported evaluation results and sources.
export type { TraceEvidence, ExecutionScope } from "./planning/experiments/contracts.js";
export type { PredicateKey } from "./planning/goal-ir/types.js";

export {
  ConnectionSelectionError,
  validateConnectionSelection,
  createConnectionAdapter,
  createConnectionAdapterAsync,
} from "./store/connection.js";
export type {
  ConnectionSelection,
  ConnectionSession,
  ConnectionAdapter,
  ConnectionAdapterAsync,
} from "./store/connection.js";

export { createEngine } from "./engine.js";
export type { Engine, Backend, Evaluator, BackendCapabilities, BackendAccess } from "./engine.js";
export { createSqliteBackend, createSqliteBackendAsync } from "./sqlite-backend.js";
export type {
  SqliteBackend,
  SqliteBackendAsync,
  SqliteBackendOptions,
  SqliteBackendAsyncOptions,
} from "./sqlite-backend.js";
export type { ProgramEvaluator, ProgramEvaluatorAsync } from "./evaluation/program-types.js";
export { createSqliteEngine, createSqliteEngineAsync } from "./sqlite-engine.js";

export type {
  TransactionalStore,
  TransactionalStoreAsync,
  SQLiteSql,
  SQLiteSqlAsync,
  NativeTransactionProvider,
  SQLiteTransactionContext,
  SQLiteTransactionContextAsync,
} from "./store/transaction.js";

export { TableVerificationError } from "./fact-source.js";
export type {
  FactSource,
  WhereExpr,
  WhereComparison,
  WhereValue,
  FactSourcePhysicalTypes,
  FactSourceTerm,
  SourceProvenance,
  PolicyFactSource,
  LogicalSourceTerm,
  ContextDeclaration,
  TableMismatchIssue,
} from "./fact-source.js";

export { boundedAuthorizationRules } from "./bounded-authorization.js";

export { rejectRuntimeConstantOverrides } from "./evaluation/program-operations.js";
