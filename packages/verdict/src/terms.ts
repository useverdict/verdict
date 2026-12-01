import type { EnumerationPlaceholder } from "./authorization.js";
import { buildFactKey, validateIdentityType } from "@useverdict/engine";
import type { Identity, Constant, GroundTerm, Fact } from "@useverdict/engine";
/**
 * Construct a validated logical identity, retaining its literal type name.
 * @param type Nonempty logical entity type.
 * @param id Entity identifier string.
 * @returns A fresh identity term.
 */
export function identity<T extends string>(type: T, id: string): Identity & { readonly type: T } {
  if (typeof type !== "string" || !type.length)
    throw new TypeError("Identity type must be a nonempty string");
  validateIdentityType(type);
  if (typeof id !== "string") throw new TypeError("Identity id must be a string");
  const term: Identity & { type: T } = { kind: "identity", type, id };
  buildFactKey({ name: "term", terms: [term] });
  return term;
}
/**
 * Construct a constant under the engine's signed integer and scalar value rules.
 * @param value String, boolean, safe integer number, or signed int64 bigint.
 * @returns A fresh constant term, rejecting invalid values.
 */
export function constant<V extends string | number | bigint | boolean>(
  value: V,
): Constant & { readonly value: V } {
  const term: Constant & { value: V } = { kind: "constant", value };
  buildFactKey({ name: "term", terms: [term] });
  return term;
}
/**
 * Construct a request-local fact without imposing declaration-hint validation.
 * @param name Logical predicate name.
 * @param terms Ground arguments in predicate order.
 * @returns A fact suitable for request context.
 */
export function fact(name: string, ...terms: GroundTerm[]): Fact {
  const value = { name, terms };
  buildFactKey(value);
  return value;
}

/**
 * Select the sole unbound enumeration position, optionally constrained to a logical type.
 * @param type Logical identity or primitive type; omission or an empty string accepts any type.
 * @returns A typed placeholder or null, accepted in any one enumeration position.
 */
export function wildcard(type?: string): EnumerationPlaceholder {
  return type ? { type } : null;
}
