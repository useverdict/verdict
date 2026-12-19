import type { Storage, TermSql } from "./columns.js";
import type { PostgresPhysicalType } from "@useverdict/engine/internal";

/** Reports whether the physical mapping stores epoch integers as PostgreSQL instants. */
export function isTimestampStorage(
  physical: Storage,
): physical is "timestamptz:s" | "timestamptz:ms" {
  return physical === "timestamptz:s" || physical === "timestamptz:ms";
}

/** Returns the PostgreSQL SQL type name for a canonical mapping physical type. */
export function sqlTypeName(physical: PostgresPhysicalType): string {
  return isTimestampStorage(physical) ? "timestamptz" : physical;
}

/** Floors the exact numeric epoch at the mapping's resolution. */
export function epochBigintExpr(
  value: string,
  physical: "timestamptz:s" | "timestamptz:ms",
): string {
  const epoch =
    physical === "timestamptz:ms"
      ? `EXTRACT(EPOCH FROM ${value}) * 1000`
      : `EXTRACT(EPOCH FROM ${value})`;
  return `FLOOR(${epoch})::bigint`;
}

/**
 * Converts an integer epoch operand so an indexed timestamptz column stays native.
 * Out-of-range equality has no match (NULL), while ordering clamps to PostgreSQL infinities.
 */
export function timestampBound(
  value: string,
  physical: "timestamptz:s" | "timestamptz:ms",
  ordering: boolean,
): string {
  const number = `(${value})::bigint`;
  const seconds =
    physical === "timestamptz:ms"
      ? `(${number})::double precision / 1000.0`
      : `(${number})::double precision`;
  const minimum = physical === "timestamptz:ms" ? "-210866760000000" : "-210866760000";
  const maximum = physical === "timestamptz:ms" ? "9224318015999999" : "9224318015999";
  const instant = `to_timestamp(${seconds})`;
  if (ordering) {
    return `CASE WHEN ${number} < ${minimum} THEN '-infinity'::timestamptz WHEN ${number} > ${maximum} THEN 'infinity'::timestamptz ELSE ${instant} END`;
  }
  return `CASE WHEN ${number} BETWEEN ${minimum} AND ${maximum} THEN ${instant} END`;
}

/**
 * Aligns numeric operands for comparisons involving native timestamps.
 * Different timestamp resolutions compare their integer epoch projections.
 */
export function timestampOperands(
  left: TermSql,
  right: TermSql,
  ordering: boolean,
): readonly [string, string] | undefined {
  if (!left.native || !right.native) return undefined;
  const l = left.native;
  const r = right.native;
  if (isTimestampStorage(l.type) && isTimestampStorage(r.type)) {
    if (l.type === r.type) return [l.sql, r.sql];
    return [epochBigintExpr(l.sql, l.type), epochBigintExpr(r.sql, r.type)];
  }
  if (isTimestampStorage(l.type) && (r.type === "integer" || r.type === "bigint")) {
    return [l.sql, timestampBound(r.sql, l.type, ordering)];
  }
  if (isTimestampStorage(r.type) && (l.type === "integer" || l.type === "bigint")) {
    return [timestampBound(left.native.sql, r.type, ordering), r.sql];
  }
  return undefined;
}
