import type { Condition, Fact, GroundTerm, Predicate, Rule, Term } from "../types.js";

/** Construct a tagged literal without invoking production validation or compilation. */
export const c = (value: string | number | boolean): GroundTerm => ({ kind: "constant", value });
/** Construct typed fixture identities; equal raw IDs do not imply equal terms. */
export const identity = (type: string, id: string): GroundTerm => ({ kind: "identity", type, id });
/** Construct a fixture variable with an optional identity-type restriction. */
export const v = (name: string, qualifier?: string): Term =>
  qualifier ? { kind: "variable", name, qualifier } : { kind: "variable", name };
/** Construct an original AST predicate, preserving argument order. */
export const p = (name: string, ...terms: Term[]): Predicate => ({ name, terms });
/** Construct ground input data without any runtime store adapter. */
export const f = (name: string, ...terms: GroundTerm[]): Fact => ({ name, terms });
/** Wrap an AST predicate as a body condition. */
export const pred = (name: string, ...terms: Term[]): Condition => ({
  kind: "predicate",
  predicate: p(name, ...terms),
});
/** Preserve sequential conjunction in the fixture source. */
export const and = (...conditions: Condition[]): Condition => ({ kind: "and", conditions });
/** Preserve independently scoped alternatives in the fixture source. */
export const or = (...conditions: Condition[]): Condition => ({ kind: "or", conditions });
/** Construct correlated negation in the original AST. */
export const not = (condition: Condition): Condition => ({ kind: "not", condition });
/** Build one independently scoped policy clause. */
export const rule = (head: Predicate, body?: Condition): Rule => (body ? { head, body } : { head });
