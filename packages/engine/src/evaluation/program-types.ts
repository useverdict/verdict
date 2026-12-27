import type { Fact, BoundQuery, Query, GroundTerm } from "../types.js";
import type { BindingsResult, ProofResult } from "../public-contract.js";
import type { SQLiteAdapter } from "../store/adapter.js";
import type { SqlAdapterAsync } from "../store/adapter-async.js";
import type { ExecutionScope, StoreCapabilities } from "../planning/contracts.js";
import type {
  BoundDependencySelection,
  DependencyCacheOptions,
  DependencyCacheStats,
} from "./dependency-template-cache.js";
import type { OperationLeaseProvider } from "../store/operation-lease.js";
export type RuntimeContext = OperationLeaseProvider & {
  readonly adapter: Pick<SQLiteAdapter, "query">;
  readonly getCapabilities: () => StoreCapabilities;
};
export type SqliteSourceAsync = OperationLeaseProvider & {
  readonly adapter: Pick<SqlAdapterAsync, "query">;
  readonly getCapabilities: () => Promise<StoreCapabilities>;
};

export type EvaluationOptions = {
  /** Query-only bound on distinct binding rows returned by SQL; zero selects DISTINCT without a cap, and omission retains bag semantics. */
  readonly distinctLimit?: number;
  /** Facts available only for this call. Duplicates are ignored; storage is unchanged. */
  readonly contextFacts?: readonly Fact[];
  /** Scalar request inputs keyed by runtime identifier, without the $ prefix. */
  readonly runtimeBindings?: Readonly<Record<string, GroundTerm>>;
};

/** Bound operations sharing one captured query, runtime bindings and store capabilities. */
export type CapturedBoundQuery = {
  readonly query: BoundQuery;
  readonly programId: string;
  /** Execution scope of the last successful operation; statement before any operation completes. */
  readonly executionScope?: ExecutionScope;
  readonly check: () => boolean;
  readonly proof: () => ProofResult;
};
export type CapturedBoundQueryAsync = Omit<CapturedBoundQuery, "check" | "proof"> & {
  readonly check: () => Promise<boolean>;
  readonly proof: () => Promise<ProofResult>;
};

export type ProgramRuntime = {
  readonly captureBoundQuery: (
    query: BoundQuery,
    options?: EvaluationOptions,
  ) => CapturedBoundQuery;
  readonly runtimeDependencies: (query: Query) => readonly string[];
  readonly dependencies: (
    query: BoundQuery,
    options?: EvaluationOptions,
  ) => BoundDependencySelection;
  readonly dependencyCacheStats: () => DependencyCacheStats;
  readonly check: (query: BoundQuery, options?: EvaluationOptions) => boolean;
  readonly query: (query: Query, options?: EvaluationOptions) => BindingsResult;
  readonly prove: (query: BoundQuery, options?: EvaluationOptions) => ProofResult;
};
export type SqliteProgramEvaluationAsync = {
  readonly captureBoundQuery: (
    query: BoundQuery,
    options?: EvaluationOptions,
  ) => Promise<CapturedBoundQueryAsync>;
  readonly runtimeDependencies: (query: Query) => readonly string[];
  readonly dependencies: (
    query: BoundQuery,
    options?: EvaluationOptions,
  ) => Promise<BoundDependencySelection>;
  readonly dependencyCacheStats: () => DependencyCacheStats;
  readonly check: (query: BoundQuery, options?: EvaluationOptions) => Promise<boolean>;
  readonly query: (query: Query, options?: EvaluationOptions) => Promise<BindingsResult>;
  readonly prove: (query: BoundQuery, options?: EvaluationOptions) => Promise<ProofResult>;
};

/**
 * Controls the plan caches owned by one captured program facade. Each limit must be a
 * nonnegative safe integer. Cache limits affect reuse only. A valid query still executes
 * when its plan is too large for the configured cache.
 */
export type RuntimeOptions = {
  /** Inlines compile-time policy literals into generated SQLite SQL by default. Set to false to bind them as parameters for tighter SQL byte budgets. */
  readonly inlinePolicyLiterals?: boolean;
  readonly maintainedClosure?: "persisted-witness-v1";
  readonly dependencies?: DependencyCacheOptions;
  readonly cache?: {
    /** Maximum cached Semantic IR plans. The default is 64. Set to 0 to disable admission. */
    readonly maxSemanticEntries?: number;
    /** Maximum cached SQL executables. The default is 64. Set to 0 to disable admission. */
    readonly maxSqlEntries?: number;
    /** Maximum UTF-8 bytes retained for SQL text and cache keys. The default is 4 MiB. Set to 0 to disable SQL admission. */
    readonly maxSqlBytes?: number;
  };
};

/** Application-facing stateful program evaluator with synchronous execution. */
export type ProgramEvaluator = ProgramRuntime;
/** Application-facing stateful program evaluator with asynchronous execution. */
export type ProgramEvaluatorAsync = SqliteProgramEvaluationAsync;
