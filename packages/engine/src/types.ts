import { isIntegerValue, normalizeInteger } from "@useverdict/values";
// --- Terms ---

/**
 * A constant is a plain value (not an entity). Valid values:
 * - Strings: UTF-8, max 64 KB (65,535 bytes), empty strings allowed
 * - Integers: Signed 64-bit (-2^63 to 2^63-1), represented as safe numbers or bigint
 * - Booleans: true or false
 *
 * Rejected: floats, NaN, Infinity, -Infinity, null, undefined
 */
export type Constant = {
  kind: "constant";
  value: string | number | bigint | boolean;
};

export type Identity = {
  kind: "identity";
  type: string;
  id: string;
};

export type Variable = {
  kind: "variable";
  name: string;
  qualifier?: string;
};

/** Evaluated once per query; never valid in stored facts. */
export type RuntimeTerm = { kind: "runtime"; name: string; qualifier?: string };

export type Term = Constant | Identity | Variable | RuntimeTerm;

/** A term with no variables — only concrete values. */
export type GroundTerm = Constant | Identity;

// --- Predicate ---

export type Predicate = {
  name: string;
  terms: Term[];
};

// --- Fact ---

/**
 * A predicate whose terms are all constants or identities.
 * Facts are the base data the engine reasons over.
 */
export type Fact = {
  name: string;
  terms: GroundTerm[];
};

/**
 * A stored-fact pattern with exact values, anonymous null wildcards, and
 * optionally qualified variables. Repeated variable names require typed equality.
 * Used for pattern-based deletion in batch operations.
 */
export type FactPattern = {
  name: string;
  terms: (GroundTerm | Variable | null)[];
};

// --- Rule body (boolean expression over predicates) ---

export type Condition = PredicateCondition | AndCondition | OrCondition | NotCondition;

export type PredicateCondition = {
  kind: "predicate";
  predicate: Predicate;
};

export type AndCondition = {
  kind: "and";
  conditions: Condition[];
};

export type OrCondition = {
  kind: "or";
  conditions: Condition[];
};

export type NotCondition = {
  kind: "not";
  condition: Condition;
};

// --- Rule ---

/** Source-level rule description carried into optional SQL provenance comments. */
export type RuleProvenance = {
  readonly summary: string;
  readonly call: string;
  readonly doc?: string;
};

export type Rule = {
  head: Predicate;
  body?: Condition;
  readonly provenance?: RuleProvenance;
};

// --- Query ---

export type Query = Predicate;

/** A query without variables. Runtime terms resolve once per call. */
export type BoundQuery = { name: string; terms: (GroundTerm | RuntimeTerm)[] };

export function isBoundQuery(query: Query): query is BoundQuery {
  return query.terms.every((term) => term.kind !== "variable");
}

// --- Bindings ---

export type Bindings = Record<string, GroundTerm>;

// --- Validation ---

const MAX_STRING_BYTES = 65535; // 64 KB

/**
 * Validates that a constant value meets the specification:
 * - Integers: signed 64-bit, with unsafe number inputs rejected
 * - Strings: UTF-8, max 64 KB
 * - Booleans: true or false
 * - Rejects: floats, NaN, Infinity, null, undefined
 *
 * @throws Error if the value is invalid
 */
export function validateConstantValue(
  value: unknown,
): asserts value is string | number | bigint | boolean {
  if (typeof value === "boolean") {
    return; // Booleans are always valid
  }

  if (typeof value === "string") {
    // Check UTF-8 byte length (JavaScript strings are UTF-16, so we need byte length)
    const byteLength = new TextEncoder().encode(value).length;
    if (byteLength > MAX_STRING_BYTES) {
      throw new Error(
        `String constant exceeds maximum length: ${byteLength} bytes (max ${MAX_STRING_BYTES})`,
      );
    }
    return;
  }

  if (isIntegerValue(value)) {
    normalizeInteger(value);
    return;
  }

  throw new Error(
    `Invalid constant value type: ${typeof value} (expected string, integer, or boolean)`,
  );
}

/**
 * Creates a validated constant term.
 * @throws Error if the value is invalid
 */
export function constant(value: string | number | bigint | boolean): Constant {
  validateConstantValue(value);
  return { kind: "constant", value: isIntegerValue(value) ? normalizeInteger(value) : value };
}
