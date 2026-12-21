import type { FactSourceTerm, GroundTerm } from "@useverdict/engine";

/** Match seed facts against a mapping's logical signature and literal restriction. */
export function matchesMappedTerm(mapping: FactSourceTerm, term: GroundTerm): boolean {
  const { type } = mapping;
  const { literal } = type;
  if (type.kind === "identity")
    return (
      term.kind === "identity" &&
      term.type === type.type &&
      (literal === undefined || literal === term.id)
    );
  if (term.kind !== "constant") return false;
  const value = term.value;
  const valueType = typeof value === "bigint" ? "number" : typeof value;
  return (
    valueType === type.valueType &&
    (literal === undefined ||
      (typeof literal === "object" ? String(value) === literal.integer : value === literal))
  );
}
