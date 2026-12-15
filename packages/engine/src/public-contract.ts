import type { GroundTerm, BoundQuery, Rule } from "./types.js";
import type { ExecutionScope, TraceEvidence } from "./planning/experiments/contracts.js";
import type { ContextDeclaration } from "./fact-source.js";
import type { Fact } from "./types.js";
import type { Immutable } from "./planning/goal-ir/types.js";

/** A program snapshot captured by the supported SQLite evaluation runtime. */
export type ProgramDefinition = {
  rules: Rule[];
  readonly contextDeclarations?: readonly ContextDeclaration[];
  /** Names inlined by the language compiler and reserved against request overrides. */
  readonly runtimeConstants?: readonly string[];
  /** Optional external identity used when describing or caching the program. */
  key?: string;
};

/** Binding rows returned by query, including empty rows for fully bound matches. */
export type BindingsResult = Array<Record<string, GroundTerm>>;

/** Boolean-or-bindings DTO used by server transports and experimental result formatting. */
export type QueryResult =
  | { kind: "boolean"; result: boolean }
  | { kind: "bindings"; bindings: BindingsResult };

/** Inputs and execution scope captured for a bound query evaluation. */
export type ProofContext = {
  readonly programId: string;
  readonly query: BoundQuery;
  /** Captured required request inputs, when present; not a minimal proof witness. */
  readonly runtimeBindings?: Readonly<Record<string, Immutable<GroundTerm>>>;
  /** Statement or transaction consistency scope; not a persistent database revision. */
  readonly executionScope: ExecutionScope;
};

/** Finite evidence establishing a match; completeness does not imply exact fact dependencies. */
export type ProofEvidence = {
  /** Request-scoped evidence depends on captured request inputs. */
  readonly scope: "store" | "request";
  readonly trace: TraceEvidence;
  /** Omission means present/absent facts suffice; coarse evidence needs separate dependency analysis for selective caching. */
  readonly invalidation?: "coarse";
  readonly present: readonly Immutable<Fact>[];
  readonly absent: readonly Immutable<Fact>[];
};

/** A matching query with supporting evidence. */
export type Proof = {
  readonly result: true;
  readonly evidence: ProofEvidence;
  readonly context: ProofContext;
};

/** An established boolean answer without supporting evidence. Evaluation failures throw. */
export type IncompleteProof = {
  readonly result: boolean;
  readonly evidence: null;
  /** Explains why evidence is unavailable; do not use this text as a discriminator. */
  readonly reason: string;
  readonly context: ProofContext;
};

/** A bound query answer, optionally accompanied by its derivation. */
export type ProofResult = Proof | IncompleteProof;
