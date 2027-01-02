import type { Assumption } from "../public-contract.js";
import type { Optimization } from "./invariant.js";
import type { FactSource } from "../fact-source.js";
import type { SqlCompositionShape } from "../sql-composition.js";
import type { Bindings, Fact, GroundTerm, Query, Rule, Term } from "../types.js";
import type { EvaluationTermCodec, IdentityCodecSnapshot } from "../store/identity-codec.js";
import type { SqlRuntimeInput } from "./execution/execute.js";
import type {
  CompileProgram,
  ContractVersion,
  Diagnostic,
  GroundType,
  Immutable,
  NodeId,
  PlanOutcome,
  ProgramLiteral,
  ClauseProgram,
  PredicateKey,
  QuerySlotId,
  QuerySlotValues,
  ResultRequirements,
  PreparedQuery,
  SpecializationIdentity,
  SpecializeInput,
  TermType,
} from "./query-types.js";

export type EncodedComponent = "typeCode" | "val";
export type SqlValue = string | number | bigint | null | Uint8Array;
export type SqlRow = Readonly<Record<string, unknown>>;
export type TermColumns = {
  readonly typeCode: string;
  readonly val: string;
};

/** Shared execution capabilities; physical layouts and legality belong to each backend. */
export type BackendCapabilities = {
  readonly composition?: SqlCompositionShape;
  readonly key: string;
  readonly contextFacts?: readonly Immutable<Fact>[];
  readonly limits: { readonly maxParameters: number; readonly maxSqlBytes: number };
};

/** Carries one backend's physical representations through the shared pipeline. */
export type SqlBackendTypes = {
  readonly capabilities: BackendCapabilities;
  readonly encoding: unknown;
  readonly component: unknown;
  readonly columns: unknown;
  readonly value: unknown;
};
export type SqliteBackendTypes = {
  readonly capabilities: StoreCapabilities;
  readonly encoding: EvaluationTermCodec;
  readonly component: EncodedComponent;
  readonly columns: TermColumns;
  readonly value: SqlValue;
};

/** Backend-owned encoding and invalidation, independent of connection lifetime. */
export type SqlBackend<B extends SqlBackendTypes = SqliteBackendTypes> = {
  readonly prepareEncoding: (input: SqlRuntimeInput<B>) => B["encoding"] | Failure;
  readonly encodingKey: (encoding: B["encoding"]) => string | undefined;
  readonly encodeComponent: (
    term: Immutable<GroundTerm>,
    component: B["component"],
    encoding: B["encoding"],
  ) => { readonly kind: "ok"; readonly value: B["value"] } | Failure;
  readonly encodeContextArray?: (
    reference: Extract<ParameterReference<B["component"]>, { kind: "context-array" }>,
    capabilities: B["capabilities"],
    encoding: B["encoding"],
  ) => { readonly kind: "ok"; readonly value: B["value"] } | Failure;
  /** A change retires all SQL templates owned by this cache, even when individual identities differ. */
  readonly cacheScope?: (capabilities: B["capabilities"]) => unknown;
};

/** Executors are selected at execution time and never retained in compilation caches. */
export type StatementExecutor<Value = SqlValue> = {
  readonly query: (sql: string, ...parameters: Value[]) => readonly SqlRow[];
};
export type StatementExecutorAsync<Value = SqlValue> = {
  readonly query: (sql: string, ...parameters: Value[]) => Promise<readonly SqlRow[]>;
};

/** Capability keys include table presence, mappings, schema revision and legality limits. */
export type StoreCapabilities = BackendCapabilities & {
  readonly identityCodec: IdentityCodecSnapshot;
  readonly sqlite: { readonly version: string; readonly sourceId?: string };
  readonly schemaRevision?: string;
  readonly layout:
    | {
        readonly kind: "single-table";
        readonly table: string;
        readonly predicateColumn: string;
        readonly arityColumn: string;
        readonly factIdColumn: string | null;
        readonly terms: readonly TermColumns[];
      }
    | {
        readonly kind: "split-table";
        /** An absent predicate is empty EDB, not an absent semantic definition. */
        readonly tables: readonly {
          readonly predicate: PredicateKey;
          readonly table: string;
          /** Trusted backend-produced SELECT exposing the declared term columns; never application SQL input. */
          readonly sql?: string;
          /** Trusted mapped scan exposing the declared term columns with residual validation and possible duplicates. */
          readonly mappedScanSql?: string;
          readonly sources?: readonly FactSource[];
          readonly typeCodes?: readonly (number | null)[];
          /** Positions that can contain identities in any mapped source arm. */
          readonly mappedIdentityPositions?: readonly boolean[];
          readonly factIdColumn: string | null;
          readonly terms: readonly TermColumns[];
        }[];
      };
  readonly recursiveCte: {
    readonly supported: boolean;
    readonly maxRecursiveReferences: number;
    readonly recursiveReferenceInSubquery: boolean;
    readonly mutualRecursion: boolean;
    readonly compoundRecursiveTerms: boolean;
  };
  readonly limits: {
    readonly maxParameters: number;
    readonly maxCompoundTerms: number;
    readonly maxSqlBytes: number;
  };
};

export type Specialize<B extends SqlBackendTypes = SqliteBackendTypes> = (
  policy: ClauseProgram,
  input: SpecializeInput,
  capabilities: B["capabilities"],
) => PlanOutcome;

/** Array order is placeholder order. Program literals never become query slots. */
export type ParameterReference<Component = EncodedComponent> =
  | {
      readonly kind: "context-term";
      readonly factIndex: number;
      readonly argumentPosition: number;
      readonly encodedComponent: Component;
    }
  | {
      readonly kind: "context-array";
      readonly predicate: string;
      readonly tags: readonly (string | null)[];
      readonly argumentPosition: number;
      readonly arrayComponent: "tag" | "value" | "unit";
    }
  | {
      readonly kind: "query-slot";
      readonly querySlot: QuerySlotId;
      readonly type: GroundType;
      readonly encodedComponent: Component;
    }
  | {
      readonly kind: "policy-literal";
      readonly policyLiteral: ProgramLiteral;
      readonly encodedComponent: Component;
    };

export type OutputMapping<Columns = TermColumns> = {
  readonly result: ResultRequirements;
  readonly bindings: readonly {
    readonly name: string;
    readonly type: TermType;
    /** A projected term can be constant or query-bound without a SQL column. */
    readonly source:
      | { readonly kind: "columns"; readonly columns: Columns }
      | { readonly kind: "query-slot"; readonly querySlot: QuerySlotId }
      | { readonly kind: "policy-literal"; readonly policyLiteral: ProgramLiteral };
  }[];
};

/** Candidate-owned decoding interprets these aliases; no shared renderer is required. */
export type TraceMapping = {
  readonly format: string;
  readonly nodes: readonly {
    readonly node: NodeId;
    readonly ruleIndex: number | null;
    readonly columns: Readonly<Record<string, string>>;
  }[];
};

export type Strategy = {
  readonly candidate: string;
  readonly renderer: string;
  readonly recursion: string;
  readonly rewrites: readonly string[];
  readonly applications: readonly {
    readonly rewrite: string;
    readonly nodeIds: readonly NodeId[];
  }[];
  readonly rejectedGuards: readonly { readonly rewrite: string; readonly diagnostic: Diagnostic }[];
};

export type Failure = {
  readonly kind: "invalid" | "unsupported" | "execution-error" | "incomplete";
  readonly code: string;
  readonly reason: string;
  readonly diagnostics: readonly Diagnostic[];
  readonly cause?: unknown;
};

/** Evidence is a finite graph of claims, not the public trace serialization. */
export type TraceEvidence = {
  readonly roots: readonly string[];
  readonly nodes: readonly {
    readonly id: string;
    readonly assumption?: Assumption;
    /** Original program occurrence, when the selected claim has one. */
    readonly sourceId?: string;
    readonly status: "matched" | "failed";
    readonly claim:
      | { readonly kind: "fact"; readonly fact: Immutable<Fact>; readonly factId: string | null }
      | {
          readonly kind: "rule";
          readonly ruleIndex: number;
          readonly head: Immutable<Fact>;
          readonly bindings: Immutable<Bindings>;
        }
      | { readonly kind: "and" | "or" | "not" }
      | {
          /** The source subquery has no matches under these captured outer bindings. */
          readonly kind: "no-match";
          readonly bindings: Immutable<Bindings>;
        }
      | {
          readonly kind: "absence";
          readonly query: Immutable<Query>;
          /** Ground values for symbolic query variables; omission means an empty environment. */
          readonly bindings?: Immutable<Bindings>;
          readonly completedStratum: number;
        }
      | {
          readonly kind: "comparison";
          readonly operator: "eq" | "neq" | "gt" | "gte" | "lt" | "lte";
          readonly left: Immutable<Term>;
          readonly right: Immutable<Term>;
        }
      | { readonly kind: "recursive-reference"; readonly tuple: Immutable<Fact> };
    /** Links must resolve within this finite evidence graph. */
    readonly supports: readonly string[];
  }[];
};

/**
 * Experiment normalization sorts variable names, preserves every GroundTerm tag/type/value,
 * deduplicates complete binding rows, and sorts their canonical encodings lexically.
 * Terms encode as ["constant", typeof value, value] or ["identity", type, id]. Each row
 * encodes as JSON of [name, encodedTerm] pairs sorted by name. Names and row encodings
 * use UTF-16 code-unit order, without locale ordering or coercion. Evidence compares
 * claims/support, not node IDs or traversal order.
 * This normalization does not change public enumeration's raw duplicate behavior.
 */
export type CanonicalAnswer =
  | { readonly kind: "boolean"; readonly value: boolean }
  | { readonly kind: "bindings"; readonly bindings: readonly Immutable<Bindings>[] }
  | {
      readonly kind: "proof";
      readonly value: boolean;
      readonly evidence: TraceEvidence | null;
      readonly incompleteReason?: string;
    };

export type RawMultiplicity =
  | { readonly kind: "observed"; readonly bindings: readonly Immutable<Bindings>[] }
  | { readonly kind: "unavailable"; readonly reason: string };

export type ExecutionScope = { readonly kind: "statement" | "transaction" | "non-transactional" };

export type Success = {
  readonly kind: "success";
  readonly answer: CanonicalAnswer;
  readonly snapshot?: ExecutionScope;
  readonly normalization: "typed-set";
  readonly rawMultiplicity: RawMultiplicity;
};

export type ExecutionOutcome = Success | Failure;
export type ReferenceOutcome =
  | Success
  | (Failure & { readonly kind: "invalid" | "unsupported" | "incomplete" });
export type ExpectedAnswer = ReferenceOutcome;

export type Decode<B extends SqlBackendTypes = SqliteBackendTypes> = (input: {
  readonly encoding?: B["encoding"];
  readonly rows: readonly SqlRow[];
  readonly output: OutputMapping<B["columns"]>;
  readonly trace: TraceMapping | null;
  readonly values: QuerySlotValues;
}) => ExecutionOutcome;

export type Executable<B extends SqlBackendTypes = SqliteBackendTypes> = {
  readonly version: ContractVersion;
  readonly optimizations?: readonly Optimization[];
  readonly sql: string;
  /** The backend already applies DISTINCT at the outermost projection. */
  readonly distinctOutput?: boolean;
  /** Complete rows when SQL has no runtime work, including validation. SQL remains inspectable. */
  readonly precomputedRows?: readonly SqlRow[];
  readonly parameters: readonly ParameterReference<B["component"]>[];
  readonly output: OutputMapping<B["columns"]>;
  readonly trace: TraceMapping | null;
  readonly strategy: Strategy;
  readonly diagnostics: readonly Diagnostic[];
  readonly decode: Decode<B>;
};

export type LoweringResult<B extends SqlBackendTypes = SqliteBackendTypes> =
  | { readonly kind: "ok"; readonly executable: Executable<B> }
  | (Failure & { readonly kind: "invalid" | "unsupported" });
export type SqlLowering<B extends SqlBackendTypes = SqliteBackendTypes> = (
  plan: PreparedQuery,
  capabilities: B["capabilities"],
  encoding?: B["encoding"],
) => LoweringResult<B>;

export type CacheMode = "uncached" | "semantic-only" | "SQL-only" | "both";
export type SemanticCacheIdentity = {
  readonly contractVersion: ContractVersion;
  readonly producerVersion: string;
  readonly programId: string;
  readonly specialization: SpecializationIdentity;
};
export type SqlCacheIdentity = SemanticCacheIdentity & {
  readonly candidate: Strategy["candidate"];
  readonly renderer: string;
  readonly recursion: string;
  readonly rewrites: readonly string[];
  readonly result: ResultRequirements;
  readonly capabilityKey: string;
  readonly encodingKey?: string;
};

export type CacheIdentityOutcome<Identity> =
  | { readonly kind: "ok"; readonly identity: Identity }
  | (Failure & { readonly kind: "invalid" | "unsupported" });

/**
 * Derives a complete semantic identity before specialization so a warm cache
 * can skip specialization without relying on a partial query-shaped key.
 */
export type DeriveSemanticCacheIdentity<B extends SqlBackendTypes = SqliteBackendTypes> = (
  policy: ClauseProgram,
  input: SpecializeInput,
  capabilities: B["capabilities"],
) => CacheIdentityOutcome<SemanticCacheIdentity>;

/**
 * Derives a candidate-owned SQL identity before lowering so a warm cache can
 * skip lowering while retaining the renderer and rewrite configuration.
 */
export type DeriveSqlCacheIdentity<B extends SqlBackendTypes = SqliteBackendTypes> = (
  plan: PreparedQuery,
  capabilities: B["capabilities"],
  encoding?: B["encoding"],
) => CacheIdentityOutcome<SqlCacheIdentity>;

export type ExecutionLimits = { readonly maxRows: number; readonly timeoutMs: number };
export type Execute = (input: {
  readonly plan: PreparedQuery;
  readonly values: QuerySlotValues;
  readonly capabilities: StoreCapabilities;
  readonly limits: ExecutionLimits;
}) => ExecutionOutcome;

/** Caches decorate injected functions; lifecycle callers must clear or change identities. */
export type RuntimeDependencies<B extends SqlBackendTypes = SqliteBackendTypes> = {
  readonly compileProgram: CompileProgram;
  readonly specialize: Specialize<B>;
  readonly deriveSemanticCacheIdentity: DeriveSemanticCacheIdentity<B>;
  readonly lower: SqlLowering<B>;
  readonly deriveSqlCacheIdentity: DeriveSqlCacheIdentity<B>;
  readonly backend: SqlBackend<B>;
  readonly adapter: StatementExecutor<B["value"]>;
  readonly cacheMode: CacheMode;
};
export type ExperimentalRuntime<B extends SqlBackendTypes = SqliteBackendTypes> = {
  readonly compileProgram: CompileProgram;
  readonly evaluate: (input: {
    readonly policy: ClauseProgram;
    readonly query: Immutable<Query>;
    readonly result: SpecializeInput["result"];
    readonly capabilities: B["capabilities"];
    readonly limits: ExecutionLimits;
  }) => ExecutionOutcome;
  readonly clearCaches: (layer: "semantic" | "sql" | "both") => void;
};
export type CreateRuntime<B extends SqlBackendTypes = SqliteBackendTypes> = (
  dependencies: RuntimeDependencies<B>,
) => ExperimentalRuntime<B>;

export type ReferenceLimits = { readonly maxIterations: number; readonly maxTuples: number };
export type EvaluateReference = (input: {
  readonly rules: readonly Immutable<Rule>[];
  readonly facts: readonly Immutable<Fact>[];
  readonly query: Immutable<Query>;
  readonly result: SpecializeInput["result"];
  readonly limits: ReferenceLimits;
}) => ReferenceOutcome;

export type CorpusQuery = {
  readonly id: string;
  readonly query: Immutable<Query>;
  readonly result: SpecializeInput["result"];
  readonly expected: ExpectedAnswer;
  readonly handDerivation: string;
};

/** Each query carries complete values and an independent answer, including hot calls. */
export type FixtureOperation =
  | { readonly kind: "query"; readonly query: CorpusQuery }
  | { readonly kind: "clear-caches"; readonly layer: "semantic" | "sql" | "both" }
  | {
      readonly kind: "replace-policy";
      readonly programId: string;
      readonly rules: readonly Immutable<Rule>[];
    }
  | {
      readonly kind: "replace-store";
      readonly capabilities: StoreCapabilities;
      readonly facts: readonly Immutable<Fact>[];
    };

export type CorpusCase = {
  readonly id: string;
  readonly programId: string;
  readonly rules: readonly Immutable<Rule>[];
  readonly facts: readonly Immutable<Fact>[];
  readonly queries: readonly CorpusQuery[];
  readonly parameterSequence: readonly FixtureOperation[];
  readonly cacheModes: readonly CacheMode[];
  readonly requiredCapabilities: readonly string[];
};

/** Fixture hashes cover the ordered lifecycle as well as rules, facts and expectations. */
export type FixtureV1 = {
  readonly version: ContractVersion;
  readonly id: string;
  readonly generator: { readonly version: string; readonly seed: string };
  readonly dimensions: Readonly<Record<string, number | string | boolean>>;
  readonly cases: readonly CorpusCase[];
  readonly hashes: {
    readonly fixture: string;
    readonly sequence: string;
    readonly expected: string;
  };
};
