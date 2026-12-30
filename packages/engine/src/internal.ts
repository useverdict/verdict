/** Unstable composition API. Pin exact package versions; minor releases may change or remove exports. */

export {
  compileProgram,
  specialize,
  specializeSource,
  deriveSemanticCacheIdentity,
} from "./planning/query.js";
export type {
  Immutable,
  ContractVersion,
  NodeId,
  QuerySlotId,
  GroundType,
  TermType,
  PredicateKey,
  SlotTerm,
  ProgramLiteral,
  QuerySlot,
  QuerySlotValues,
  Projection,
  ResultRequirements,
  SpecializationAssumption,
  SpecializationIdentity,
  ClauseProgram,
  PreparedQuery,
  Diagnostic,
  PlanOutcome,
  ProgramInput,
  SpecializeInput,
  CompileProgram,
} from "./planning/query-types.js";
export { analyzeBoundDependencies, analyzeSourcePlan } from "./planning/dependency-analysis.js";
export type {
  DependencyAnalysis,
  SignedFactDependency,
  FactClassTerm,
} from "./planning/dependency-analysis.js";
export { createMaintainedClosureAnalysis } from "./planning/maintained-closure.js";
export type {
  MaintainedClosureGraph,
  MaintainedClosureConsumer,
  MaintainedClosureAnalysis,
} from "./planning/maintained-closure.js";
export {
  resolveDependencyConditions,
  compileDependencyConditions,
  matchesDependencyGuard,
} from "./planning/dependency-conditions.js";
export type {
  DependencyCondition,
  DependencyTerm,
  DependencyGuard,
} from "./planning/dependency-conditions.js";
export {
  withCompilerObserver,
  compilerStage,
  skippedCompilerStage,
  compilerStageCatalog,
} from "./planning/compiler-stages.js";
export type {
  CompilerStageId,
  CompilerStageStatus,
  CompilerObserver,
} from "./planning/compiler-stages.js";
export type {
  EncodedComponent,
  SqlValue,
  SqlRow,
  TermColumns,
  BackendCapabilities,
  SqlBackendTypes,
  SqliteBackendTypes,
  SqlBackend,
  StatementExecutor,
  StatementExecutorAsync,
  StoreCapabilities,
  Specialize,
  ParameterReference,
  OutputMapping,
  TraceMapping,
  Strategy,
  Failure,
  TraceEvidence,
  CanonicalAnswer,
  RawMultiplicity,
  ExecutionScope,
  Success,
  ExecutionOutcome,
  ReferenceOutcome,
  ExpectedAnswer,
  Decode,
  Executable,
  LoweringResult,
  SqlLowering,
  CacheMode,
  SemanticCacheIdentity,
  SqlCacheIdentity,
  CacheIdentityOutcome,
  DeriveSemanticCacheIdentity,
  DeriveSqlCacheIdentity,
  ExecutionLimits,
  Execute,
  RuntimeDependencies,
  ExperimentalRuntime,
  CreateRuntime,
  ReferenceLimits,
  EvaluateReference,
  CorpusQuery,
  FixtureOperation,
  CorpusCase,
  FixtureV1,
} from "./planning/contracts.js";
export {
  createExperimentalRuntime,
  createSqlRuntime,
  createPreparedRuntime,
  createSqlRuntimeAsync,
  createPreparedRuntimeAsync,
  createSqlPreparation,
  createSqlPreparationStages,
  createPreparationContext,
  createPreparedQueryPreparation,
  createSemanticPreparation,
  createSqlLowering,
  createExecutablePreparation,
  bindPreparedSql,
  executePrepared,
  executePreparedAsync,
  decodePrepared,
  isFailure,
} from "./planning/execution/execute.js";
export type {
  SqlRuntimeInput,
  PreparedSql,
  SqlPreparation,
  SqlPreparationOptions,
  SqlRuntime,
  SqlRuntimeAsync,
  SqlPreparationStages,
  SqlPreparationContext,
  SemanticPreparationInput,
  SemanticPrepared,
  SqlLoweringInput,
  ExecutablePrepared,
  PreparedQueryPreparation,
  SemanticPreparationStage,
  SqlLowered,
  SqlLoweringStage,
  ExecutablePreparationStage,
} from "./planning/execution/execute.js";
export {
  createSemanticPreparationCache,
  createSqlLoweringCache,
  canonicalSerialize,
} from "./planning/execution/preparation-cache.js";
export type { PreparationCache } from "./planning/execution/preparation-cache.js";
export {
  buildDependencyTemplate,
  createSourceSelectionCache,
  shareCheckSource,
  createDependencyTemplateRetention,
  runtimeDependencies,
  bindDependencyTemplate,
  DependencyTemplateCache,
} from "./evaluation/dependency-template-cache.js";
export type {
  BoundFactDependency,
  BoundDependencySelection,
  DependencyCacheOptions,
  DependencyCacheStats,
  DependencyTemplate,
  SourceSelection,
  DependencyTemplateBuilder,
  DependencyRetentionStats,
} from "./evaluation/dependency-template-cache.js";
export {
  evaluationIdentityAssignments,
  validateIdentityCodecSnapshot,
  createEvaluationTermCodec,
  FIRST_IDENTITY_CODE,
  MAX_IDENTITY_CODE,
} from "./store/identity-codec.js";
export type {
  IdentityAllocationMode,
  IdentityCodecSnapshot,
  CompactTerm,
  EvaluationTermCodec,
  EvaluationIdentityAssignments,
} from "./store/identity-codec.js";
export {
  readSqliteCapabilities,
  readSqliteCapabilitiesAsync,
} from "./store/sqlite-capabilities.js";
export type {
  SqliteLimits,
  DeclaredSqliteCapabilities,
  PhysicalCapabilities,
} from "./store/sqlite-capabilities.js";
export type {
  RuntimeContext,
  SqliteSourceAsync,
  EvaluationOptions,
  CapturedBoundQuery,
  CapturedBoundQueryAsync,
  ProgramRuntime,
  SqliteProgramEvaluationAsync,
  RuntimeOptions,
} from "./evaluation/program-types.js";
export type { SQLiteAdapter } from "./store/adapter.js";
export type { SqlAdapterAsync } from "./store/adapter-async.js";
export {
  createCheckSemanticPreparation,
  createProofSemanticPreparation,
  createCheckExecutablePreparation,
  createProofExecutablePreparation,
  createCheckPreparation,
  createProofPreparation,
  decodeCheckPrepared,
  decodeProofPrepared,
  createCheckEvaluation,
  createProofEvaluation,
  createCheckEvaluationAsync,
  createProofEvaluationAsync,
} from "./planning/execution/result-paths.js";
export type {
  DecisionInput,
  CheckOutcome,
  ProofOutcome,
  CheckExecutable,
  ProofExecutable,
  PreparedCheckSql,
  PreparedProofSql,
  CheckPreparation,
  ProofPreparation,
  CheckEvaluation,
  ProofEvaluation,
  CheckEvaluationAsync,
  ProofEvaluationAsync,
  DecisionPlan,
  DecisionSemantic,
  CheckSemanticPrepared,
  ProofSemanticPrepared,
  CheckSemanticPreparation,
  ProofSemanticPreparation,
  CheckExecutablePreparation,
  ProofExecutablePreparation,
} from "./planning/execution/result-paths.js";
export {
  initializeMaintainedClosures,
  readMaintainedClosures,
  buildMaintainedClosure,
  reconcileMaintainedClosures,
  disableMaintainedClosures,
  maintainClosureMutation,
  rebuildMaintainedClosures,
  reclaimMaintainedClosures,
} from "./store/maintained-closure.js";
export type {
  MaintainedClosureCapability,
  MaintainedClosureBuildBudget,
} from "./store/maintained-closure.js";
export {
  withOperationLease,
  withOperationLeaseAsync,
  OperationLeaseOwner,
} from "./store/operation-lease.js";
export type { OperationLease, OperationLeaseProvider } from "./store/operation-lease.js";
export { PatternAuthorizationCache } from "./evaluation/pattern-authorization-cache.js";
export type { PatternAuthorizationCacheStats } from "./evaluation/pattern-authorization-cache.js";
export { PositiveAuthorizationCache } from "./evaluation/positive-authorization-cache.js";
export type { PositiveAuthorizationCacheStats } from "./evaluation/positive-authorization-cache.js";
export { EngineError } from "./errors.js";
export type { EngineErrorCategory, EngineErrorOptions } from "./errors.js";
export {
  createSqlitePreparationContext,
  sqlitePreparationBackend,
} from "./store/sqlite-preparation.js";

export {
  checkProgramQuery,
  queryProgram,
  captureBoundQuery,
  proveProgramQuery,
  checkProgramQueryAsync,
  queryProgramAsync,
  captureBoundQueryAsync,
  proveProgramQueryAsync,
  requireBoundQuery,
  formatProof,
  captureProgram,
  readCapabilities,
  readCapabilitiesAsync,
  captureCapabilities,
  capabilityDiscoveryFailure,
  captureEvaluationInput,
  contextCapabilities,
} from "./evaluation/program-operations.js";
export type {
  ProgramOperationContext,
  ProgramOperationContextAsync,
  CheckOperationContext,
  ProofOperationContext,
  CheckOperationContextAsync,
  ProofOperationContextAsync,
  QueryOperationContext,
  QueryOperationContextAsync,
} from "./evaluation/program-operations.js";
export { formatPublicResult, formatBindingsResult } from "./planning/public-results.js";
export { normalizeBindingRows, decode } from "./planning/decode.js";
export type {
  ProgramDefinition,
  BindingsResult,
  QueryResult,
  ProofResult,
} from "./public-contract.js";
export {
  isRuntimePredicate,
  runtimePredicate,
  RUNTIME_PREDICATE_PREFIX,
} from "./runtime-context.js";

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

export { assembleSqliteBackend } from "./sqlite-backend-assembly.js";

export { createSqliteProgramEvaluation, createSqliteProgramEvaluationAsync } from "./sql-engine.js";

export { createPolicyPreparation, createQueryCompiler } from "./query-preparation.js";
export type {
  CompilationOptions,
  SqlCompilation,
  PolicyPreparation,
  QueryCompiler,
} from "./query-preparation.js";
export { createSqlitePolicyPreparation } from "./sqlite-policy-preparation.js";
export { captureSqliteCompilationCapabilities } from "./store/sqlite-capabilities.js";
export type { SqliteCompilationProfile } from "./store/sqlite-capabilities.js";

export {
  compileSqlComposition,
  quoteSqlCompositionIdentifier,
  sqlOuterColumn,
} from "./sql-composition.js";
export type {
  PrepareCorrelatedSql,
  PostgresPhysicalType,
  SqlitePhysicalType,
  SqlPhysicalType,
  SqlCompositionOptions,
  SqlCompositionRequest,
  SqlCompositionShape,
  SqlTraversalDirection,
  SqlFragment,
} from "./sql-composition.js";
export { validateWhere, whereColumns, renderWhere } from "./where.js";

export { buildDefinitions, relationUses } from "./planning/clause-ir/definitions.js";
export type { Definition } from "./planning/clause-ir/definitions.js";
export type { Clause, LiteralFilter } from "./planning/clause-ir/normalize.js";

export { linearStep, strictClosure } from "./planning/clause-ir/walk.js";
export type { LinearStep } from "./planning/clause-ir/walk.js";

export type {
  SqlPlan,
  CTE,
  Expr,
  SelectBlock,
  CompoundArm,
  ProofStep,
  DialectProfile,
} from "./planning/sql-plan.js";

export { planStorage } from "./planning/storage.js";
export type { Storage } from "./planning/storage.js";

export { specializeClauses } from "./planning/clause-ir/specialize.js";
export type { ClausePlan, Demand as ClauseDemand } from "./planning/clause-ir/specialize.js";
export { walkSeeds, linearizeClosure } from "./planning/clause-ir/walk.js";
export type { SeedJoin } from "./planning/clause-ir/walk.js";

export { buildSqlPlan } from "./planning/build-sql-plan.js";
export type { PlanRequest } from "./planning/build-sql-plan.js";
export { emitSqlite, sqliteProfile } from "./planning/sqlite-emitter.js";

export { decodeWitness } from "./planning/witness.js";
export type { PhysicalType, ProofTerm } from "./planning/sql-plan.js";

export { planArguments } from "./planning/arguments.js";

export { expandRuntimeRules } from "./runtime-context.js";

export { createSqliteLowering } from "./planning/sqlite-lowering.js";
export type {
  SqliteLoweringOptions,
  SqlitePlanTransformContext,
  SqlLoweringFailure,
} from "./planning/sqlite-lowering.js";
