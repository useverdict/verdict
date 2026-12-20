import type { GroundTerm, Query, Rule, RuleProvenance } from "../../types.js";

export type Immutable<T> = T extends object ? { readonly [K in keyof T]: Immutable<T[K]> } : T;

/** Experimental, in-process contracts; not a persisted or public engine format. */
export type ContractVersion = 1;
export type NodeId = string;
export type ScopeId = string;
export type VariableId = string;
export type DefinitionId = string;
export type ClauseId = string;
export type RegionId = string;
export type DemandId = string;
export type QuerySlotId = string;
export type ProgramLiteralId = string;
export type SourceId = string;
export type SpecializationKey = string;

export type GroundType =
  | { readonly kind: "constant"; readonly valueType: "string" | "number" | "boolean" }
  | { readonly kind: "identity"; readonly type: string };

export type TermType = GroundType | { readonly kind: "any" };
export type PredicateKey = { readonly name: string; readonly arity: number };

/** Identity comes from origin, never from equality of runtime values. */
export type SemanticTerm =
  | { readonly kind: "variable"; readonly variable: VariableId }
  | { readonly kind: "policy-literal"; readonly literal: ProgramLiteralId }
  | { readonly kind: "query-slot"; readonly slot: QuerySlotId };

export type ProgramLiteral = {
  readonly id: ProgramLiteralId;
  readonly value: Immutable<GroundTerm>;
};
/** Display spelling belongs to an occurrence, not to its lifted variable type. */
export type SourceTerm =
  | {
      readonly kind: "variable";
      readonly variable: VariableId;
      readonly name: string;
      readonly qualifier: string | null;
    }
  | Exclude<SemanticTerm, { kind: "variable" }>;

export type SourceNode = {
  readonly id: SourceId;
  readonly goal: NodeId;
  readonly clause: ClauseId | null;
  readonly scope: ScopeId;
} & (
  | {
      readonly kind: "call";
      readonly definition: DefinitionId;
      readonly arguments: readonly SourceTerm[];
      readonly recipe: "relation-call-v1";
    }
  | {
      readonly kind: "comparison";
      readonly operator: "eq" | "neq" | "gt" | "gte" | "lt" | "lte";
      readonly left: SourceTerm;
      readonly right: SourceTerm;
      readonly recipe: "comparison-v1";
    }
  | {
      readonly kind: "and" | "or";
      readonly children: readonly SourceId[];
      readonly recipe: "source-boolean-v1";
    }
  | { readonly kind: "not"; readonly child: SourceId; readonly recipe: "source-not-v1" }
  | { readonly kind: "unit"; readonly recipe: "bodyless-rule-empty-and-v1" }
);

export type ClausePresentation = {
  readonly clause: ClauseId;
  readonly head: readonly SourceTerm[];
  readonly body: SourceId;
  /** Residual checks may wrap the unchanged source body only when the clause needs them. */
  readonly recipe: "inline-body-v1" | "inline-body-with-qualifier-wrapper-v1";
  readonly displayBindings: readonly {
    readonly variable: VariableId;
    readonly sourceName: string;
    readonly source:
      | { readonly kind: "call-argument"; readonly position: number }
      | { readonly kind: "local"; readonly naming: "invocation-scoped-v1" };
  }[];
};

export type DefinitionPresentation = {
  readonly definition: DefinitionId;
  readonly clauses: readonly ClausePresentation[];
  readonly recipe: {
    readonly kind: "relation-alternatives-v1";
    readonly noApplicableClause: "pattern";
    readonly oneDerivedAlternative: "inline";
    readonly manyAlternatives: "or";
    readonly recursionCut: "fixedpoint";
    readonly storedFacts: "additive";
  };
};

export type ProgramPresentation = {
  readonly version: "source-presentation-v1";
  readonly nodes: readonly SourceNode[];
  readonly definitions: readonly DefinitionPresentation[];
  readonly synthesized: readonly {
    readonly goal: NodeId;
    readonly clause: ClauseId;
    readonly purpose: "qualifier-check" | "qualifier-wrapper";
  }[];
};
export type QueryPresentationShape = {
  readonly version: "query-presentation-v1";
  readonly arguments: readonly SourceTerm[];
};
export type QueryPresentation = ProgramPresentation & {
  readonly root: SourceId;
  readonly query: QueryPresentationShape;
};
export type QuerySlot = {
  readonly id: QuerySlotId;
  readonly argumentPosition: number;
  readonly type: GroundType;
};
export type QuerySlotValues = Readonly<Record<QuerySlotId, Immutable<GroundTerm>>>;

export type Variable = {
  readonly id: VariableId;
  readonly scope: ScopeId;
  readonly type: TermType;
};

/** A child can read only listed captures; OR branches export explicit bindings. */
export type Scope = {
  readonly id: ScopeId;
  readonly parent: ScopeId | null;
  readonly variables: readonly VariableId[];
  readonly captures: readonly VariableId[];
};

export type Goal = { readonly id: NodeId; readonly scope: ScopeId } & (
  | { readonly kind: "true" | "false" }
  | { readonly kind: "and"; readonly goals: readonly NodeId[] }
  | {
      readonly kind: "or";
      readonly branches: readonly {
        readonly goal: NodeId;
        readonly scope: ScopeId;
        readonly exports: readonly { readonly target: VariableId; readonly value: SemanticTerm }[];
      }[];
    }
  | {
      readonly kind: "relation";
      readonly reference: RelationReference;
      readonly arguments: readonly SemanticTerm[];
    }
  | { readonly kind: "equal"; readonly left: SemanticTerm; readonly right: SemanticTerm }
  | { readonly kind: "type"; readonly term: SemanticTerm; readonly type: GroundType }
  | {
      readonly kind: "compare";
      readonly operator: "eq" | "neq" | "gt" | "gte" | "lt" | "lte";
      readonly left: SemanticTerm;
      readonly right: SemanticTerm;
      readonly requiredBindings: readonly VariableId[];
      /**
       * Equality and inequality compare complete tagged terms. Mixed constant types
       * compare unequal; ordered comparisons between mixed primitive types are false.
       * Unbound filter operands and identity ordering are invalid, not successful denial.
       */
      readonly semantics: "tagged-comparison-v2";
    }
  | {
      readonly kind: "not";
      readonly goal: NodeId;
      readonly innerScope: ScopeId;
      readonly requiredBindings: readonly VariableId[];
      readonly completedDependencies: readonly RelationReference[];
    }
);

export type RelationReference = {
  readonly definition: DefinitionId;
  readonly specialization: SpecializationKey;
  readonly demand: DemandId | null;
};

export type Clause = {
  readonly id: ClauseId;
  readonly scope: ScopeId;
  /** Exact source names for clause variables and descendant NOT locals. Names are unique within each owning scope. */
  readonly sourceVariables: readonly {
    readonly name: string;
    readonly variable: VariableId;
  }[];
  /** Head matching binds formals to these terms; constants and qualifiers remain live. */
  readonly head: readonly SemanticTerm[];
  readonly goal: NodeId;
};

export type RelationDefinition = {
  readonly id: DefinitionId;
  readonly predicate: PredicateKey;
  readonly scope: ScopeId;
  readonly formals: readonly VariableId[];
  /** The producer decides eligibility. Unresolved eligibility must block lowering. */
  readonly edb: "include" | "exclude" | "unresolved";
  readonly clauses: readonly Clause[];
  readonly stratum: number;
  readonly region: RegionId | null;
  readonly typeRestriction?: {
    readonly sourceDefinition: DefinitionId;
    readonly arguments: readonly TermType[];
    readonly literals?: readonly (ProgramLiteralId | null)[];
  };
};

/** Tuple identity includes tagged argument values, never trace/provenance columns. */
export type FixedpointRegion = {
  readonly id: RegionId;
  readonly stratum: number;
  readonly members: readonly {
    readonly definition: DefinitionId;
    readonly seedClauses: readonly ClauseId[];
    readonly stepClauses: readonly ClauseId[];
    readonly tupleKeyPositions: readonly number[];
  }[];
  readonly externalDependencies: readonly {
    readonly reference: RelationReference;
    readonly polarity: "positive" | "negative";
    readonly stratum: number;
  }[];
  readonly semantics: "least-fixedpoint-typed-set";
};

export type Demand = {
  readonly id: DemandId;
  readonly definition: DefinitionId;
  readonly specialization: SpecializationKey;
  readonly inputs: readonly {
    readonly position: number;
    readonly source: SemanticTerm;
    readonly boundBy: readonly NodeId[];
  }[];
  readonly consumers: readonly NodeId[];
  readonly propagation: readonly {
    readonly from: DemandId;
    readonly through: readonly NodeId[];
  }[];
  /** Only compatible demands may be unioned; incompatible specializations stay separate. */
  readonly unionWith: readonly DemandId[];
};

/** A specialization-owned positive magic program; lowerers consume its definitions directly. */
export type DemandProgram = {
  readonly strategy: "positive-magic-v1";
  readonly adornments: readonly {
    readonly definition: DefinitionId;
    readonly sourceDefinition: DefinitionId;
    readonly predicate: string;
    readonly pattern: string;
    readonly guardDefinition: DefinitionId | null;
  }[];
  readonly propagations: readonly {
    readonly from: DefinitionId;
    readonly to: DefinitionId;
    readonly call: NodeId;
    readonly inputs: readonly {
      readonly position: number;
      readonly source: SemanticTerm;
      /** Null means a preceding positive relation produced the value. */
      readonly origin: SemanticTerm | null;
    }[];
  }[];
};

export type Projection = {
  readonly name: string;
  readonly value: SemanticTerm;
  readonly type: TermType;
};

export type ResultRequirements =
  | { readonly kind: "check" }
  | { readonly kind: "bindings"; readonly outputs: readonly Projection[] }
  | {
      readonly kind: "proof";
      readonly outputs: readonly Projection[];
      readonly evidence: "finite-success-or-coarse-denial";
      readonly recursion: "finite-route";
    };

export type SpecializationAssumption =
  | {
      readonly kind: "equality";
      readonly left: SemanticTerm;
      readonly right: SemanticTerm;
      readonly equal: boolean;
    }
  | {
      readonly kind: "slot-value";
      readonly slot: QuerySlotId;
      readonly value: Immutable<GroundTerm>;
    }
  /** Program/producer-relative class, validated by rederiving identity from captured values. */
  | { readonly kind: "slot-other-value"; readonly slot: QuerySlotId }
  | { readonly kind: "bound"; readonly variable: VariableId; readonly bound: boolean };

/** Shape and assumptions must cover every dependency used to prune or specialize. */
export type SpecializationIdentity = {
  readonly key: SpecializationKey;
  readonly query: PredicateKey;
  readonly arguments: readonly SemanticTerm[];
  readonly variables: readonly Variable[];
  readonly slots: readonly QuerySlot[];
  readonly assumptions: readonly SpecializationAssumption[];
  readonly result: ResultRequirements;
  /** Null means schema-independent; otherwise namespace semantic reuse by this identity. */
  readonly capabilityKey: string | null;
  readonly presentation: QueryPresentationShape | null;
};

export type Provenance = {
  readonly node: NodeId;
  /** Demand clones retain the exact normalized source occurrence independently of descriptors. */
  readonly sourceNode?: NodeId;
  readonly ruleIndex: number | null;
  readonly clause: ClauseId | null;
  readonly role: "query" | "head" | "body" | "edb";
};

export type SemanticDefinitions = {
  readonly scopes: readonly Scope[];
  readonly variables: readonly Variable[];
  readonly literals: readonly ProgramLiteral[];
  readonly goals: readonly Goal[];
  readonly definitions: readonly RelationDefinition[];
  readonly regions: readonly FixedpointRegion[];
  readonly provenance: readonly Provenance[];
  readonly ruleProvenance?: readonly (RuleProvenance | undefined)[];
};

/** Source clauses of a recognized binary linear recursion. */
export type RecursionClause = {
  readonly clause: ClauseId;
  readonly head: readonly SemanticTerm[];
  readonly source: ClausePresentation;
} & (
  | { readonly kind: "fixed-seed" }
  | { readonly kind: "direct"; readonly edgeCall: NodeId }
  | {
      readonly kind: "step";
      readonly edgeCall: NodeId;
      readonly recursiveCall: NodeId;
      readonly intermediate: VariableId;
    }
);

/** A recognized direct-edge/recursive-step pattern, not an execution strategy. */
export type LinearRecursion = {
  readonly definition: DefinitionId;
  readonly predicate: PredicateKey;
  readonly edgeDefinition: DefinitionId;
  readonly clauses: readonly RecursionClause[];
  readonly dependencies: readonly PredicateKey[];
};

/** Currently recognizes unqualified, forward, binary recursion in a singleton SCC. */
export type RecursionAnalysis = {
  readonly version: "recursion-analysis-v1";
  readonly patterns: readonly LinearRecursion[];
};

export type RecursionSpecialization = {
  readonly source: ProgramPlan;
  readonly analysis: RecursionAnalysis;
  readonly mappings: readonly { readonly source: NodeId; readonly execution: NodeId }[];
};

/** Complete program interpretation lives here; lowerers must not request original rules. */
export type ProgramPlan = SemanticDefinitions & {
  readonly version: ContractVersion;
  readonly producerVersion: string;
  readonly programId: string;
  readonly diagnostics: readonly Diagnostic[];
  readonly recursionAnalysis?: RecursionAnalysis;
  readonly presentation: ProgramPresentation | null;
};

export type SemanticPlan = SemanticDefinitions & {
  readonly version: ContractVersion;
  readonly producerVersion: string;
  readonly programId: string;
  readonly root: NodeId;
  readonly demands: readonly Demand[];
  readonly parameters: readonly QuerySlot[];
  readonly result: ResultRequirements;
  readonly specializationKey: SpecializationKey;
  readonly specialization: SpecializationIdentity;
  readonly typeSpecialization?: {
    readonly strategy: "argument-types-v1";
    readonly source: SemanticPlan;
  };
  /** Present when an eligible grounded Check or Proof was demand-transformed. */
  readonly demandProgram?: DemandProgram;
  readonly authorizationReachability?: AuthorizationReachability;
  readonly recursionAnalysis?: RecursionSpecialization;
  /** Original source bindings for Proof; this plan supplies descriptors, not another verdict query. */
  readonly proofSource?: SemanticPlan;
  readonly normalization?: {
    readonly strategy: "equalities-v1";
    readonly clauses: readonly {
      readonly clause: ClauseId;
      readonly sourceClause: ClauseId;
      readonly scope: ScopeId;
      readonly bindings: ReachabilityTemplate["bindings"];
    }[];
    readonly goals: readonly {
      readonly goal: NodeId;
      readonly sourceGoal: NodeId;
      readonly sourceOccurrences: readonly SourceId[];
    }[];
    readonly definitions: readonly {
      readonly sourceDefinition: DefinitionId;
      readonly definition: DefinitionId;
    }[];
  };
  readonly presentation: QueryPresentation | null;
};

export type ReachabilityFallbackReason =
  | "unsupported-result"
  | "mutual-recursion"
  | "multiple-recursive-references"
  | "context-change"
  | "unsupported-node"
  | "nonpositive-input"
  | "comparison-input"
  | "recursive-input"
  | "feedback-input"
  | "unresolved-input"
  | "unsupported-capture"
  | "incomplete-invocation-binding";

export type ReachabilityTemplate = {
  readonly clause: ClauseId;
  readonly scope: ScopeId;
  readonly head: readonly SemanticTerm[];
  readonly goals: readonly NodeId[];
  readonly sourceOccurrences: readonly SourceId[];
  readonly provenance: readonly Provenance[];
  readonly bindings: readonly {
    readonly name: string;
    readonly source: VariableId;
    readonly value: SemanticTerm;
  }[];
};
export type ReachabilityCandidate = {
  readonly definition: DefinitionId;
  readonly region: RegionId;
} & (
  | { readonly kind: "fallback"; readonly reason: ReachabilityFallbackReason }
  | {
      readonly kind: "recognized";
      readonly nodePosition: number;
      readonly contextPositions: readonly number[];
      readonly orientation: "head-to-recursive-call";
      readonly terminals: readonly (
        | { readonly kind: "stored"; readonly definition: DefinitionId }
        | ({ readonly kind: "clause" } & ReachabilityTemplate)
      )[];
      readonly edges: readonly (ReachabilityTemplate & {
        readonly recursiveCall: NodeId;
        readonly from: SemanticTerm;
        readonly to: SemanticTerm;
      })[];
      readonly dependencies: readonly DefinitionId[];
      readonly argument:
        | "positive-invariant-context-finite-path-v1"
        | "guarded-invariant-context-finite-path-v1";
    }
);
export type ReachabilityInput = {
  readonly position: number;
  readonly term: SemanticTerm;
  readonly origin:
    | Exclude<SemanticTerm, { kind: "variable" }>
    | {
        readonly kind: "relational";
        readonly call: NodeId;
        readonly position: number;
      };
};
export type ReachabilityInvocation = {
  readonly call: NodeId;
  readonly definition: DefinitionId;
  readonly path: readonly NodeId[];
} & (
  | { readonly kind: "bound"; readonly inputs: readonly ReachabilityInput[] }
  | { readonly kind: "fallback"; readonly reason: "incomplete-invocation-binding" }
);
export type AuthorizationReachability = {
  readonly version: "authorization-reachability-v1";
  /** Verified normalized source retained independently of execution-only demand clones. */
  readonly source: SemanticPlan;
  readonly candidates: readonly ReachabilityCandidate[];
  readonly invocations: readonly ReachabilityInvocation[];
  readonly mappings: readonly { readonly source: NodeId; readonly execution: NodeId }[];
};

export type Diagnostic = {
  readonly code: string;
  readonly reason: string;
  readonly nodeIds: readonly NodeId[];
};

export type PlanOutcome =
  | { readonly kind: "ok"; readonly plan: SemanticPlan }
  | ({
      readonly kind: "invalid" | "unsupported";
      readonly diagnostics?: readonly Diagnostic[];
    } & Diagnostic);

export type ProgramInput = {
  readonly rules: readonly Immutable<Rule>[];
  readonly programId: string;
};
export type SpecializeInput = {
  readonly correlatedArgument?: number;
  readonly parameterizedPositions?: readonly number[];
  readonly query: Immutable<Query>;
  readonly result: "check" | "bindings" | "proof";
};
export type CompileProgram = (input: ProgramInput) => ProgramPlan;
export type Verify = (plan: SemanticPlan) => readonly Diagnostic[];
