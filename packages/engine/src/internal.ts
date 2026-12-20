/** Unstable composition API. Pin exact package versions; minor releases may change or remove exports. */

export {
  compileProgram,
  specialize,
  deriveSemanticCacheIdentity,
  analyzeBoundDependencies,
  verify,
} from "./planning/goal-ir/index.js";
export type {
  DependencyAnalysis,
  FactClassTerm,
  SignedFactDependency,
  Immutable,
  ContractVersion,
  NodeId,
  ScopeId,
  VariableId,
  DefinitionId,
  ClauseId,
  RegionId,
  DemandId,
  QuerySlotId,
  ProgramLiteralId,
  SourceId,
  SpecializationKey,
  GroundType,
  TermType,
  PredicateKey,
  SemanticTerm,
  ProgramLiteral,
  SourceTerm,
  SourceNode,
  ClausePresentation,
  DefinitionPresentation,
  ProgramPresentation,
  QueryPresentationShape,
  QueryPresentation,
  QuerySlot,
  QuerySlotValues,
  Variable,
  Scope,
  Goal,
  RelationReference,
  Clause,
  RelationDefinition,
  FixedpointRegion,
  Demand,
  DemandProgram,
  Projection,
  ResultRequirements,
  SpecializationAssumption,
  SpecializationIdentity,
  Provenance,
  SemanticDefinitions,
  RecursionClause,
  LinearRecursion,
  RecursionAnalysis,
  RecursionSpecialization,
  ProgramPlan,
  SemanticPlan,
  ReachabilityFallbackReason,
  ReachabilityTemplate,
  ReachabilityCandidate,
  ReachabilityInput,
  ReachabilityInvocation,
  AuthorizationReachability,
  Diagnostic,
  PlanOutcome,
  ProgramInput,
  SpecializeInput,
  CompileProgram,
  Verify,
} from "./planning/goal-ir/index.js";
export {
  createRelationalLowering,
  relationalRewriteApplications,
  assembleRelationalExecutable,
  lower,
  deriveSqlCacheIdentity,
} from "./planning/experiments/relational.js";
export {
  lowerRelational,
  analyzeRelationalFactoring,
  analyzeRelationalLiteralBodies,
  lowerRelationalBaseline,
  findCommonLiteralBodies,
  assembleProofRelational,
  RELATIONAL_LOWERING_INTERFACE,
} from "./planning/relational-ir/lower.js";
export type {
  EnumerationMode,
  RelationalFactoring,
  LiteralBody,
} from "./planning/relational-ir/lower.js";
export {
  renderSqlite,
  renderSqlitePhysical,
  RelationalFailure,
} from "./planning/relational-ir/sqlite.js";
export type {
  RenderedCteGraph,
  RenderedSqliteDiagnostic,
  RenderedSqlite,
  SqliteCompoundRendering,
} from "./planning/relational-ir/sqlite.js";
export { verifyRelational } from "./planning/relational-ir/verify.js";
export {
  withCompilerObserver,
  compilerStage,
  skippedCompilerStage,
  hasSelectedLoweringObserver,
  publishSelectedLoweringArtifacts,
  recordSqlitePhysicalSelection,
  withSqliteRenderAttempt,
  compilerStageCatalog,
} from "./planning/compiler-stages.js";
export type {
  PhysicalSelectionObservation,
  SelectedLoweringArtifacts,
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
} from "./planning/experiments/contracts.js";
export type {
  SuccessfulTrace,
  SupportReference,
  Column,
  RelationalPlan,
  Operator,
  Expression,
  Predicate as RelationalPredicate,
  AuthorizationReachabilityStrategy,
} from "./planning/relational-ir/types.js";
export {
  specializeSource,
  selectSource,
  attachAuthorizationReachability,
  specializeExecutionSource,
  verifySemanticPlan,
  rebindSourcePlan,
  verifyForLowering,
  attachDemands,
} from "./planning/goal-ir/specialize.js";
export { normalizeEqualities } from "./planning/goal-ir/normalize-equalities.js";
export { adornGroundedPositiveCheck } from "./planning/goal-ir/adorn.js";
export { specializeArgumentTypes } from "./planning/goal-ir/type-specialization.js";
export { recognizeAuthorizationReachability } from "./planning/goal-ir/hierarchy.js";
export {
  findProgramImplications,
  programImplicationRoutes,
  findProgramImplicationRoutes,
} from "./planning/goal-ir/program-implications.js";
export type {
  ProgramImplication,
  ProgramImplicationRoute,
} from "./planning/goal-ir/program-implications.js";
export { analyzeSourcePlan } from "./planning/goal-ir/dependency-analysis.js";
export type { DependencyCondition } from "./planning/goal-ir/dependency-analysis.js";
export {
  compileDependencyConditions,
  matchesDependencyGuard,
  resolveDependencyConditions,
} from "./planning/goal-ir/dependency-conditions.js";
export type { DependencyTerm, DependencyGuard } from "./planning/goal-ir/dependency-conditions.js";
export { findCommonRelationProbes } from "./planning/relational-ir/factor-common-relation-probes.js";
export type { CommonRelationProbe } from "./planning/relational-ir/factor-common-relation-probes.js";
export { flattenProgramImplications } from "./planning/relational-ir/flatten-program-implications.js";
export {
  selectReachability,
  REACHABILITY_OPERATOR_VERSION,
  reachabilityChildren,
  mapReachabilityChildren,
} from "./planning/relational-ir/reachability.js";
export {
  planSqlitePhysical,
  selectRootInlineDefinition,
  inlineRootDefinition,
} from "./planning/relational-ir/sqlite-physical.js";
export type { SqlitePhysicalPlan } from "./planning/relational-ir/sqlite-physical.js";
export {
  partitionStaticFacts,
  validateProgramDefinition,
  validateGroundFact,
} from "./static-facts.js";
export { proofRouteExpressions } from "./planning/relational-ir/proof-route.js";
export type { SqliteLoweringOptions } from "./planning/relational-ir/sqlite-options.js";
export {
  analyzeRecursion,
  attachRecursionMappings,
  verifyRecursionAnalysis,
} from "./planning/goal-ir/recursion-analysis.js";
export { createMaintainedClosureAnalysis } from "./planning/goal-ir/maintained-closure.js";
export type {
  MaintainedClosureGraph,
  MaintainedClosureConsumer,
  MaintainedClosureAnalysis,
} from "./planning/goal-ir/maintained-closure.js";
export { selectMaintainedClosures } from "./planning/relational-ir/maintained-closure.js";
export type { MaintainedClosureSelection } from "./planning/relational-ir/maintained-closure.js";
export { decomposeRecursiveDefinition } from "./planning/relational-ir/recursive-decomposition.js";
export type {
  RecursiveDecompositionReason,
  RecursiveDecomposition,
} from "./planning/relational-ir/recursive-decomposition.js";
export { composeAcyclicProof } from "./planning/relational-ir/acyclic-proof.js";
export { createProofDecode, createProofEvidenceDecode } from "./planning/relational-ir/decode.js";
export type { ProofTermDecoder } from "./planning/relational-ir/decode.js";

export {
  createExperimentalRuntime,
  createSqlRuntime,
  createPreparedRuntime,
  createSqlRuntimeAsync,
  createPreparedRuntimeAsync,
  createSqlPreparation,
  createSqlPreparationStages,
  createPreparationContext,
  createSemanticPlanPreparation,
  createSemanticPreparation,
  createSqlLowering,
  createExecutablePreparation,
  bindPreparedSql,
  executePrepared,
  executePreparedAsync,
  decodePrepared,
  isFailure,
} from "./planning/experiments/execute.js";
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
  SemanticPlanPreparation,
  SemanticPreparationStage,
  SqlLowered,
  SqlLoweringStage,
  ExecutablePreparationStage,
} from "./planning/experiments/execute.js";
export {
  createSemanticPreparationCache,
  createSqlLoweringCache,
  canonicalSerialize,
} from "./planning/experiments/preparation-cache.js";
export type { PreparationCache } from "./planning/experiments/preparation-cache.js";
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
} from "./planning/experiments/result-paths.js";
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
} from "./planning/experiments/result-paths.js";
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
export {
  selectFiniteTraceEvidence,
  normalizeBindingRows,
  decode,
} from "./planning/relational-ir/decode.js";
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
