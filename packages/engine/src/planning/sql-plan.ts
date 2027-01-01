import type { FactSourcePhysicalTypes } from "../fact-source.js";

export type PhysicalType = FactSourcePhysicalTypes["postgres"] | "proof";
export type DialectProfile = {
  readonly nativeTypes: ReadonlySet<PhysicalType>;
  readonly storageEncoding: "split" | "mapped";
  readonly caseInsensitiveNames: boolean;
  readonly checkStorage: boolean;
  readonly preserveTextCollation: boolean;
  readonly nativeRangeScans: boolean;
  readonly useNativeLayouts: boolean;
  readonly pruneEmpty: boolean;
  readonly candidateMembership: boolean;
  readonly booleanTextOutput: boolean;
  readonly mutualRecursion: boolean;
  readonly lateralInRecursiveStep: boolean;
  readonly arrayUnnest: boolean;
  readonly materializationHints: boolean;
  readonly maxCompoundTerms: number;
};

export type ProofTerm = { tag: Expr; value: Expr; physical?: PhysicalType };
export type ProofStep = {
  name: Expr;
  terms: readonly ProofTerm[];
  rule: number;
  children: number;
  bindings: readonly { name: Expr; term: ProofTerm }[];
};

export type SelectBlock = {
  projection: readonly Expr[];
  from: readonly { source: Expr; on: readonly Expr[]; left?: boolean }[];
  tests: readonly Expr[];
  distinct: boolean;
  barrier: boolean;
  limit?: number;
};

export type CompoundArm = { body: Expr; notes: readonly string[] };
export type CTE = {
  name: string;
  columns: readonly string[];
  body: Expr;
  inlineHint?: boolean;
  materialized?: boolean;
  label?: string;
};

/** Values from a request appear only as slots. Names and path components
 * are identifiers that the emitter must quote for its target dialect. */
export type Expr =
  | { op: "values"; alias: string; columns: readonly string[]; rows: readonly Expr[][] }
  | { op: "source"; id: string; alias: string }
  | { op: "residual"; input: Expr }
  | {
      op: "arrayUnnest";
      alias: string;
      columns: readonly { name: string; physical: PhysicalType; input: Expr }[];
    }
  | { op: "arrayItem"; input: Expr; physical: PhysicalType }
  | { op: "arrayScan"; input: Expr; alias: string }
  | { op: "arrayField"; qualifier: string; position: number }
  | { op: "payload"; input: Expr; tag: Expr }
  | { op: "tag"; tag: string }
  | { op: "storageGuard"; input: Expr; physical: PhysicalType }
  | { op: "proofReference"; walk: string; member?: number; terms: readonly ProofTerm[] }
  | { op: "proofWitness"; terms: readonly ProofTerm[]; step: ProofStep; children: readonly Expr[] }
  | { op: "column" | "mappedColumn"; qualifier: string; name: string }
  | { op: "external"; path: readonly string[] }
  | { op: "literal"; value: string | boolean | number | bigint | null }
  | { op: "bind"; index: number; physical?: PhysicalType }
  | {
      op: "cast" | "nativeBound" | "orderedTimestamp" | "epoch";
      physical: PhysicalType;
      input: Expr;
    }
  | { op: "alias"; name: string; input: Expr }
  | {
      op: "compare";
      comparison: "eq" | "neq" | "lt" | "lte" | "gt" | "gte";
      left: Expr;
      right: Expr;
    }
  | {
      op:
        | "collate"
        | "group"
        | "not"
        | "notTrue"
        | "isNull"
        | "notNull"
        | "exists"
        | "identity"
        | "booleanText";
      input: Expr;
    }
  | { op: "and" | "or" | "coalesce" | "proofEntry" | "proofAppend"; args: readonly Expr[] }
  | { op: "in"; input: Expr; values: readonly Expr[] }
  | { op: "case"; branches: readonly { when: Expr; then: Expr }[]; otherwise?: Expr }
  | { op: "star" }
  | { op: "table"; schema?: string; name: string; alias?: string }
  | { op: "lateral"; body: Expr; alias: string; fence?: boolean }
  | { op: "derived"; body: Expr; alias: string; columns: readonly string[] }
  | { op: "select"; block: SelectBlock }
  | { op: "except"; allow: Expr; deny: Expr }
  | { op: "compound"; arms: readonly CompoundArm[]; distinct: boolean }
  | {
      op: "recursive";
      seeds: readonly CompoundArm[];
      steps: readonly CompoundArm[];
      distinct: boolean;
    }
  | { op: "with"; ctes: readonly CTE[]; body: Expr; recursive: boolean }
  | { op: "proofStep"; step: ProofStep }
  | { op: "proofContains"; ancestry: Expr; entry: Expr };

export type SqlPlan = {
  readonly validation?: {
    markerColumn: string;
    markerIndex: number;
    payloadIndices: readonly number[];
    rowWidth: number;
  };
  readonly ctes: readonly CTE[];
  readonly recursive: boolean;
  readonly body: Expr;
  readonly membership?: Expr;
  readonly gates: readonly Expr[];
  readonly wrapExists: boolean;
  readonly offset: number;
  readonly origins: readonly string[];
  readonly bindings: readonly string[];
  readonly maxCompoundTerms: number;
};
