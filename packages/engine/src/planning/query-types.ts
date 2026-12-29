import type { GroundTerm, Query, Rule } from "../types.js";
import type { ClausePlan } from "./clause-ir/specialize.js";
import type { Definition } from "./clause-ir/definitions.js";

export type Immutable<T> = T extends object ? { readonly [K in keyof T]: Immutable<T[K]> } : T;

/** Experimental, in-process contracts; not a persisted or public engine format. */
export type ContractVersion = 1;
export type NodeId = string;
export type ScopeId = string;
export type VariableId = string;
export type QuerySlotId = string;
export type ProgramLiteralId = string;
export type SpecializationKey = string;
export type GroundType =
  | { readonly kind: "constant"; readonly valueType: "string" | "number" | "boolean" }
  | { readonly kind: "identity"; readonly type: string };

export type TermType = GroundType | { readonly kind: "any" };
export type PredicateKey = { readonly name: string; readonly arity: number };

/** Identity comes from origin, never from equality of runtime values. */
export type SlotTerm =
  | { readonly kind: "variable"; readonly variable: VariableId }
  | { readonly kind: "policy-literal"; readonly literal: ProgramLiteralId }
  | { readonly kind: "query-slot"; readonly slot: QuerySlotId };

export type ProgramLiteral = {
  readonly id: ProgramLiteralId;
  readonly value: Immutable<GroundTerm>;
};
/** Display spelling belongs to an occurrence, not to its lifted variable type. */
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

export type Projection = {
  readonly name: string;
  readonly value: SlotTerm;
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
      readonly left: SlotTerm;
      readonly right: SlotTerm;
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
  readonly setOutput?: boolean;
  /** A finite policy action class, independent of other request values. */
  readonly actionClass?: string | null;
  readonly key: SpecializationKey;
  readonly query: PredicateKey;
  readonly arguments: readonly SlotTerm[];
  readonly variables: readonly Variable[];
  readonly slots: readonly QuerySlot[];
  readonly assumptions: readonly SpecializationAssumption[];
  readonly result: ResultRequirements;
  /** Null means schema-independent; otherwise namespace semantic reuse by this identity. */
  readonly capabilityKey: string | null;
};

export type Diagnostic = {
  readonly code: string;
  readonly reason: string;
  readonly nodeIds: readonly NodeId[];
};

export type PlanOutcome =
  | { readonly kind: "ok"; readonly plan: PreparedQuery }
  | ({
      readonly kind: "invalid" | "unsupported";
      readonly diagnostics?: readonly Diagnostic[];
    } & Diagnostic);

export type ProgramInput = {
  readonly rules: readonly Immutable<Rule>[];
  readonly programId: string;
};
export type SpecializeInput = {
  readonly setOutput?: boolean;
  readonly correlatedArgument?: number;
  readonly parameterizedPositions?: readonly number[];
  readonly query: Immutable<Query>;
  readonly result: "check" | "bindings" | "proof";
};
export type CompileProgram = (input: ProgramInput) => ClauseProgram;

/** Policy-owned clauses remain independent of request bindings. */
export type ClauseProgram = {
  readonly version: ContractVersion;
  readonly producerVersion: string;
  readonly programId: string;
  readonly rules: readonly Rule[];
  readonly definitions: readonly Definition[];
  readonly literals: readonly ProgramLiteral[];
  readonly diagnostics: readonly Diagnostic[];
};
export type PreparedQuery = ClauseProgram & {
  readonly clauses?: ClausePlan;
  readonly root: string;
  readonly parameters: readonly QuerySlot[];
  readonly specialization: SpecializationIdentity;
  readonly specializationKey: string;
  readonly result: ResultRequirements;
};
