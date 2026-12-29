import type { ContextDeclaration } from "@useverdict/engine";
import type { ParameterReference } from "@useverdict/engine/internal";
import type { PostgresCapabilities } from "./backend.js";
import { PostgresBackendError, typeTag } from "./config.js";
import { groundTag } from "./fact-sources.js";
import type { ContextFact } from "./fact-sources.js";
import { encodeTermValue } from "./transport.js";
import { arrayLiteral } from "../adapters/bun-values.js";

export type ContextArray = Extract<ParameterReference<"text" | "uuid">, { kind: "context-array" }>;

/** Validate typed callers before any SQL parameter encoding. */
export function validateDeclaredContext(
  declarations: readonly ContextDeclaration[],
  facts: readonly ContextFact[],
): void {
  for (const fact of facts) {
    const alternatives = declarations.filter(
      ({ predicate, terms }) => predicate === fact.name && terms.length === fact.terms.length,
    );
    if (!alternatives.length) continue;
    if (
      alternatives.some(({ terms }) =>
        terms.every((type, index) => {
          const term = fact.terms[index];
          if (type.kind === "any") return true;
          if (type.kind === "primitive") return term.kind === "constant";
          if (type.kind !== "constant" && type.kind !== "identity") return false;
          if (typeTag(type) !== groundTag(term)) return false;
          if (type.literal === undefined) return true;
          const literal = type.literal;
          return (
            encodeTermValue(term) ===
            (typeof literal === "object" ? literal.integer : String(literal))
          );
        }),
      )
    )
      continue;
    throw new PostgresBackendError(
      "invalid-context-term",
      `Context fact ${fact.name}/${fact.terms.length} does not match its declaration.`,
    );
  }
}

/** Captures one column without changing PostgreSQL's exact integer text encoding. */
export function encodeContextArray(reference: ContextArray, capabilities: PostgresCapabilities) {
  const value: string[] = [];
  for (const fact of capabilities.contextFacts ?? []) {
    if (
      fact.name !== reference.predicate ||
      fact.terms.length !== reference.tags.length ||
      !fact.terms.every(
        (term, index) =>
          reference.tags[index] === null || reference.tags[index] === groundTag(term),
      )
    )
      continue;
    const term = fact.terms[reference.argumentPosition];
    value.push(
      reference.arrayComponent === "unit"
        ? "true"
        : reference.arrayComponent === "tag"
          ? groundTag(term)
          : encodeTermValue(term),
    );
  }
  return { kind: "ok" as const, value: arrayLiteral(value) };
}

/** Selects the scalar PostgreSQL type used by a homogeneous context column. */
export function arrayPhysicalType(
  tag: string | null,
  contextUuidTags?: ReadonlySet<string>,
): "bigint" | "boolean" | "uuid" | "text" {
  if (tag === "integer") return "bigint";
  if (tag === "boolean") return "boolean";
  if (tag !== null && contextUuidTags?.has(tag)) return "uuid";
  return "text";
}
