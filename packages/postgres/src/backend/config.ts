import { validateWhere, renderWhere } from "@useverdict/engine/internal";
import { validateIdentityType } from "@useverdict/engine";
import type { FactSourceTerm, FactSourcePhysicalTypes, PolicyFactSource } from "@useverdict/engine";
import type { GroundType } from "@useverdict/engine/internal";

/** Mapping for one column in a PostgreSQL table or view. */
export type PostgresTerm = FactSourceTerm & {
  readonly physicalType: FactSourcePhysicalTypes["postgres"];
};
/** Mapping for a PostgreSQL table or view. Duplicate rows represent the same fact. */
export type PostgresFactSource = PolicyFactSource<"postgres">;
/** Explicit unsupported semantics and malformed source contracts never become denials. */
export class PostgresBackendError extends Error {
  constructor(
    readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = "PostgresBackendError";
  }
}
/** Captures and validates the immutable mapping used by a policy evaluator. */
export function captureSources(
  sources: readonly PostgresFactSource[],
): readonly PostgresFactSource[] {
  if (!Array.isArray(sources)) throw new TypeError("PostgreSQL sources must be an array.");
  const captured: readonly PostgresFactSource[] = structuredClone(sources);
  for (const source of captured) {
    validateWhere(source.where, "postgres");
    for (const identifier of [
      source.predicate,
      source.table,
      ...source.terms.map((t) => t.column),
    ]) {
      if (typeof identifier !== "string" || !identifier.length || identifier.includes("\0"))
        throw new PostgresBackendError(
          "source-config",
          "Source names must be nonempty strings without NUL bytes.",
        );
    }
    if (typeof source.schema !== "string" || source.schema.includes("\0"))
      throw new PostgresBackendError("source-config", "Invalid PostgreSQL source schema.");
    for (const term of source.terms) {
      const type = term.type;
      if (type.kind === "identity") {
        if (!type.type.length)
          throw new PostgresBackendError("source-config", "Identity types must be nonempty.");
        validateIdentityType(type.type);
      } else if (
        type.kind !== "constant" ||
        !["string", "number", "boolean"].includes(type.valueType)
      ) {
        throw new PostgresBackendError(
          "source-config",
          "Every source position needs a concrete Verdict type.",
        );
      }
      const expected =
        type.kind === "identity" || type.valueType === "string"
          ? "text"
          : type.valueType === "number"
            ? "bigint"
            : "boolean";
      if (
        !(
          expected === "text"
            ? ["text", "uuid"]
            : expected === "bigint"
              ? ["bigint", "integer", "timestamptz:s", "timestamptz:ms"]
              : ["boolean"]
        ).includes(term.physicalType)
      )
        throw new PostgresBackendError(
          "source-config",
          `Source ${source.predicate} needs ${expected} for column ${term.column}.`,
        );
    }
  }
  return captured;
}
/** Quotes a single identifier. Schema and relation names must be passed separately. */
export function identifier(value: string): string {
  return '"' + value.replaceAll('"', '""') + '"';
}
/** Resolves a table through search_path when its schema is empty. */
export function relationName(source: Pick<PostgresFactSource, "schema" | "table">): string {
  return source.schema
    ? `${identifier(source.schema)}.${identifier(source.table)}`
    : identifier(source.table);
}

/** Quotes renderer-owned text constants; caller values use query parameters. */
export function literal(value: string): string {
  return "'" + value.replaceAll("'", "''") + "'";
}
/** Stable tags are transport metadata supplied by the table mappings, never stored row codecs. */
export function typeTag(type: GroundType): string {
  return type.kind === "identity"
    ? `identity:${type.type}`
    : type.valueType === "number"
      ? "integer"
      : type.valueType;
}

/** Keep the row filter inside the relation used by every scan, join, and recursive step. */
export function sourceRelation(source: PostgresFactSource): string {
  const table = relationName(source);
  if (!source.where) return table;
  const columns = [...new Set(source.terms.map((term) => identifier(term.column)))];
  return `(SELECT ${columns.join(", ") || "1"} FROM ${table} AS s WHERE ${renderWhere(source.where, "postgres", "s")})`;
}
