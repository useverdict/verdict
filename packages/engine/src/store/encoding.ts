import { validateIdentityType } from "../type-symbols.js";
import { normalizeInteger } from "@useverdict/values";
import { validateConstantValue, type GroundTerm } from "../types.js";

/** Validate semantic terms before the codec selects a type code and payload. */
export function validateGroundTerm(term: GroundTerm): void {
  if (term.kind === "identity") {
    validateIdentityType(term.type);
    if (typeof term.id !== "string") throw new Error("Identity IDs must be strings");
  } else validateConstantValue(term.value);
}

/** Encode a JS value into its (vtype, val) pair for SQLite storage. */
export function encodeValue(value: string | number | bigint | boolean): {
  vtype: "str" | "int" | "bool";
  val: string | number;
} {
  if (typeof value === "boolean") {
    // Stored as INTEGER (1/0). The vtype discriminator is what distinguishes
    // booleans from the integers 1 and 0 during decoding.
    return { vtype: "bool", val: value ? 1 : 0 };
  }
  if (typeof value === "number" || typeof value === "bigint") {
    validateConstantValue(value);
    const normalized = normalizeInteger(value);
    return { vtype: "int", val: typeof normalized === "bigint" ? String(normalized) : normalized };
  }
  return { vtype: "str", val: value };
}
