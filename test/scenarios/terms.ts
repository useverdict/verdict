import type { Fact, GroundTerm } from "@useverdict/engine";

/** Write expected scalar bindings using native TypeScript literals. */
export function constant(value: string | boolean | number | bigint): GroundTerm {
  return { kind: "constant", value };
}

/** Write expected typed identity bindings without repeating the DTO shape. */
export function identity(type: string, id: string): GroundTerm {
  return { kind: "identity", type, id };
}

/** Construct ground request facts for cases that supply context. */
export function fact(name: string, ...terms: GroundTerm[]): Fact {
  return { name, terms };
}
