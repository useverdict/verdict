import type { GroundTerm, Variable } from "../types.js";
import { primitiveQualifierType, validateIdentityType } from "../type-symbols.js";
import type { EvaluationTermCodec } from "./identity-codec.js";

export type StoredPatternTerm = GroundTerm | Variable | null;

export function validateQualifier(type: string): void {
  if (primitiveQualifierType(type)) return;
  if (typeof type !== "string" || type.length === 0)
    throw new Error("Expected an identity type, int, string, or boolean");
  validateIdentityType(type);
}

export function patternIdentityTypes(terms: readonly StoredPatternTerm[]): string[] {
  return terms.flatMap((term) => {
    if (term?.kind === "identity") return [term.type];
    if (term?.kind !== "variable" || term.qualifier === undefined) return [];
    validateQualifier(term.qualifier);
    return primitiveQualifierType(term.qualifier) ? [] : [term.qualifier];
  });
}

/** Build typed term constraints; repeated variable names compare type and value. */
export function storedPatternFilter(
  terms: readonly StoredPatternTerm[],
  codec: EvaluationTermCodec,
): { conditions: string[]; params: unknown[] } {
  const conditions: string[] = [];
  const params: unknown[] = [];
  const variables = new Map<string, number>();
  terms.forEach((term, index) => {
    if (term === null) return;
    const pos = index + 1;
    if (term.kind === "variable") {
      if (!term.name) throw new Error("Variable name is required");
      if (term.qualifier !== undefined) {
        validateQualifier(term.qualifier);
        const code =
          term.qualifier === "string"
            ? 1
            : term.qualifier === "boolean"
              ? 2
              : term.qualifier === "int"
                ? 3
                : codec.identityCode(term.qualifier);
        conditions.push(`t${pos}_type_code = ?`);
        params.push(code);
      }
      const previous = variables.get(term.name);
      if (previous !== undefined)
        conditions.push(
          `t${pos}_type_code = t${previous}_type_code AND t${pos}_val = t${previous}_val`,
        );
      else variables.set(term.name, pos);
      return;
    }
    const encoded = codec.encode(term);
    conditions.push(
      `t${pos}_type_code = ? AND t${pos}_val = ${encoded.typeCode === 3 ? "CAST(? AS INTEGER)" : "?"}`,
    );
    params.push(encoded.typeCode, encoded.val);
  });
  return { conditions, params };
}
