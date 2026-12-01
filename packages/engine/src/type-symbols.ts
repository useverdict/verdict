import type { GroundType, TermType } from "./planning/goal-ir/types.js";

export function primitiveQualifierType(name: string): GroundType | undefined {
  if (name === "int") return { kind: "constant", valueType: "number" };
  if (name === "string" || name === "boolean") return { kind: "constant", valueType: name };
  return undefined;
}

export function reservedIdentityTypeMessage(name: string): string | undefined {
  const spelling = name.toLowerCase();
  const canonical =
    spelling === "int" || spelling === "integer" || spelling === "number"
      ? "int"
      : spelling === "string"
        ? "string"
        : spelling === "boolean" || spelling === "bool"
          ? "boolean"
          : undefined;
  return canonical === undefined
    ? undefined
    : `Type name "${name}" is reserved. Use "${canonical}" for a primitive type constraint; reserved names cannot be identity types.`;
}

export function validateIdentityType(name: string): void {
  const message = reservedIdentityTypeMessage(name);
  if (message) throw new Error(message);
}

export function qualifierType(name?: string): TermType {
  if (!name) return { kind: "any" };
  const primitive = primitiveQualifierType(name);
  if (primitive) return primitive;
  validateIdentityType(name);
  return { kind: "identity", type: name };
}

export function sameTermType(left: TermType, right: TermType): boolean {
  return (
    left.kind === right.kind &&
    (left.kind === "any" ||
      (left.kind === "constant" &&
        right.kind === "constant" &&
        left.valueType === right.valueType) ||
      (left.kind === "identity" && right.kind === "identity" && left.type === right.type))
  );
}
