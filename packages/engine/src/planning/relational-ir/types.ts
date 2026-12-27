import type {
  Demand,
  FixedpointRegion,
  GroundType,
  SemanticPlan,
  SemanticTerm,
  TermType,
  ReachabilityCandidate,
} from "../goal-ir/types.js";

export type Column = { readonly id: string; readonly type: TermType };
export type Expression =
  | { readonly kind: "proof-route"; readonly index: number }
  | { readonly kind: "column"; readonly column: string }
  | { readonly kind: "term-type"; readonly value: Expression }
  | { readonly kind: "ground-type"; readonly type: GroundType }
  | Exclude<SemanticTerm, { kind: "variable" }>;
export type Predicate =
  | {
      readonly kind: "literal-set";
      readonly value: Expression;
      readonly literals: readonly Extract<Expression, { kind: "policy-literal" }>[];
      readonly variable?: string;
    }
  | { readonly kind: "equal"; readonly left: Expression; readonly right: Expression }
  | { readonly kind: "type"; readonly value: Expression; readonly type: GroundType }
  | {
      readonly kind: "compare";
      readonly left: Expression;
      readonly right: Expression;
      readonly operator: "eq" | "neq" | "lt" | "lte" | "gt" | "gte";
    };
/** Original literal demand inputs mapped onto one correlated domain row.
 * Semantic demands remain separate; columns name the emitted domain bindings. */
export type LiteralDemand = {
  readonly origin: string;
  readonly demand: string;
  readonly bindings: readonly {
    readonly position: number;
    readonly literal: string;
    readonly column: string;
  }[];
};

type Base = {
  readonly id: string;
  readonly origins: readonly string[];
  readonly columns: readonly Column[];
  readonly semantics: "bag" | "set";
};
export type Operator = Base &
  (
    | ReachabilityCheck
    | { readonly kind: "unit" | "empty" }
    | {
        readonly kind: "scan" | "reference";
        readonly definition: string;
        readonly demand: string | null;
        readonly specialization: string | null;
        readonly literalDemands?: readonly LiteralDemand[];
      }
    | { readonly kind: "select"; readonly input: Operator; readonly predicate: Predicate }
    | {
        readonly kind: "project";
        readonly input: Operator;
        readonly values: readonly { readonly column: Column; readonly value: Expression }[];
      }
    | { readonly kind: "join"; readonly left: Operator; readonly right: Operator }
    | { readonly kind: "union"; readonly inputs: readonly Operator[] }
    | {
        readonly kind: "anti";
        readonly input: Operator;
        readonly inner: Operator;
        readonly correlation: readonly string[];
      }
    | { readonly kind: "exists"; readonly input: Operator }
  );
export type AuthorizationReachabilityStrategy = "baseline" | "resource-first-v1" | "actor-first-v1";
export type ReachabilitySource = Extract<ReachabilityCandidate, { kind: "recognized" }>;
export type ReachabilityCheck = {
  readonly kind: "reachability-check";
  readonly version: "reachability-check-v1";
  readonly strategy: Exclude<AuthorizationReachabilityStrategy, "baseline">;
  readonly source: ReachabilitySource;
  readonly calls: readonly string[];
  readonly outputs: readonly { readonly column: Column; readonly key: Column }[];
  readonly invocation: {
    readonly input: Operator;
    readonly mode: "fixed" | "keyed";
    /** Complete typed argument tuple, including context and start node. */
    readonly key: readonly Column[];
    readonly context: readonly Column[];
    readonly start: Column;
  };
  readonly node: Column;
  readonly stateKey: readonly Column[];
  readonly edges: readonly {
    readonly input: Operator;
    readonly from: Column;
    readonly to: Column;
    readonly witness: ReachabilitySource["edges"][number];
  }[];
  readonly terminals: readonly {
    readonly input: Operator;
    readonly node: Column;
    readonly witness: ReachabilitySource["terminals"][number];
  }[];
};

export type RelationalDefinition = {
  readonly id: string;
  readonly columns: readonly Column[];
  readonly input: Operator;
  /** Retained individual execution inputs, not source inventory. Grouped nonrecursive checks
   * use input only; semantic.definitions.clauses always retains the original clauses. */
  readonly clauses: readonly { readonly id: string; readonly input: Operator }[];
  readonly region: string | null;
  readonly tupleKey: readonly string[];
};
export type RelationalPlan = {
  readonly maintainedClosures?: readonly import("./maintained-closure.js").MaintainedClosureSelection[];
  readonly semantic: SemanticPlan;
  readonly proofSource?: {
    readonly semantic: SemanticPlan;
    readonly definitions: readonly RelationalDefinition[];
  };
  /** Source templates are descriptors; their presence does not retain execution closures. */
  readonly reachabilitySource?: {
    readonly strategy: ReachabilityCheck["strategy"];
    readonly semantic: SemanticPlan;
    readonly definitions: readonly RelationalDefinition[];
    readonly proof?: SuccessfulTrace;
    readonly recoveryReferences: readonly string[];
  };
  readonly root: Operator;
  readonly definitions: readonly RelationalDefinition[];
  readonly fixedpoints: readonly FixedpointRegion[];
  readonly demands: readonly Demand[];
  readonly semanticToOperators: Readonly<Record<string, readonly string[]>>;
  /** Physical seed substitution leaves original clause operators intact for explanations. */
  readonly transitiveClosures: readonly {
    readonly region: string;
    readonly definition: string;
    readonly seed: Operator;
    readonly step: Operator;
    readonly seedReference: string;
  }[];
  readonly checkWithProof?: SuccessfulTrace;
};

export type ProofClaimTemplate =
  | { readonly kind: "relation"; readonly name: string; readonly stratum: number }
  | {
      readonly kind: "rule";
      readonly name: string;
      readonly arity: number;
      readonly ruleIndex: number;
      readonly bindings: readonly string[];
    }
  | { readonly kind: "and" | "not" }
  | {
      readonly kind: "no-match";
      readonly bindings: readonly { readonly name: string; readonly term: number }[];
    }
  | {
      readonly kind: "comparison";
      readonly operator: "eq" | "neq" | "lt" | "lte" | "gt" | "gte";
      readonly pattern?: readonly (
        | number
        | { readonly kind: "variable"; readonly name: string; readonly qualifier?: string }
      )[];
    };

/** Grounded evidence keys do not participate in recursive tuple identity. */
export type SupportReference = { readonly node: number; readonly terms: readonly Expression[] };
export type SuccessfulTrace = {
  readonly acyclicRoutes?: readonly import("./acyclic-proof.js").ProofRouteExecution[];
  readonly groups?: readonly {
    readonly indexes: readonly number[];
    readonly batch: SuccessfulTrace["batches"][number];
    readonly selection: Expression;
    readonly expressions: readonly Expression[];
  }[];
  readonly nodes: readonly {
    readonly id: number;
    readonly origin: string;
    readonly sourceId?: string;
    readonly arity: number;
    readonly status?: "matched" | "failed";
    readonly claim:
      | ProofClaimTemplate
      | { readonly kind: "or" }
      | {
          readonly kind: "absence";
          readonly name: string;
          readonly stratum: number;
          readonly pattern?: readonly (
            | number
            | { readonly kind: "variable"; readonly name: string; readonly qualifier?: string }
          )[];
          readonly bindings?: readonly { readonly name: string; readonly term: number }[];
        };
  }[];
  readonly batches: readonly {
    readonly input: Operator;
    readonly claims: readonly SupportReference[];
    readonly edges: readonly {
      readonly parent: SupportReference;
      readonly child: SupportReference;
      /** Source-child position for deterministic proof reconstruction; not part of proof identity. */
      readonly order: number;
    }[];
    readonly unlessStored?: { readonly definition: string; readonly terms: readonly Expression[] };
    readonly unlessStoredAlso?: readonly {
      readonly definition: string;
      readonly terms: readonly Expression[];
    }[];
  }[];
  readonly root: SupportReference;
};
