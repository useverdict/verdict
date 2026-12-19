import { PostgresBackendError } from "./config.js";
import type { PostgresFactSource } from "./config.js";

import {
  epochBigintExpr,
  isTimestampStorage,
  sqlTypeName,
  timestampOperands,
} from "./timestamptz.js";

type NativeType = PostgresFactSource["terms"][number]["physicalType"];
/** Undefined denotes a column with no contributing rows. Null denotes tagged JSONB. */
export type Storage = NativeType | null | undefined;

/** A logical tag and canonical JSONB expression, with native storage when available. */
export type TermSql = {
  tag: string;
  value: string;
  empty?: true;
  native?: NativeSql;
};

type NativeSql = { sql: string; type: NativeType; inheritsC?: true };

/** Choose one positional SQL type for alternatives, widening only lossless numeric pairs. */
export function mergeStorage(left: Storage, right: Storage): Storage {
  if (left === undefined) return right;
  if (right === undefined || left === right) return left;
  return numeric(left) && numeric(right) ? "bigint" : null;
}

/** Attach the native SQL expression and its canonical boxed form to a logical tag. */
export function nativeTerm(tag: string, sql: string, type: NativeType): TermSql {
  return {
    tag,
    value: isTimestampStorage(type)
      ? `to_jsonb((${epochBigintExpr(sql, type)})::text)`
      : `to_jsonb(${sql}::text)`,
    native: { sql, type },
  };
}

/** Bind one projected PostgreSQL position using its producer's storage type. */
export function physicalTerm(alias: string, index: number, storage: Storage): TermSql {
  const tag = `${alias}.t${index}_tag`;
  const value = `${alias}.t${index}_value`;
  if (!storage) return { tag, value, ...(storage === undefined ? { empty: true } : {}) };
  const term = nativeTerm(tag, value, storage);
  // Every producer establishes C on native text before exposing a positional alias.
  if (storage === "text") term.native!.inheritsC = true;
  return term;
}

/** Specify the collation at projection as well as comparison so DISTINCT uses Verdict equality. */
export function projection(terms: readonly TermSql[], layout: readonly Storage[]): string {
  return terms.length
    ? terms
        .flatMap((term, i) => [
          `${term.tag} AS t${i}_tag`,
          `${physicalValue(term, layout[i])} AS t${i}_value`,
        ])
        .join(", ")
    : "1 AS unit";
}

/** Render a scalar with the type and collation required by its output position. */
export function physicalValue(term: TermSql, storage: Storage): string {
  if (!storage) return term.value;
  if (term.empty) return `NULL::${sqlTypeName(storage)}${collation(storage)}`;
  if (!term.native || mergeStorage(term.native.type, storage) !== storage)
    throw new PostgresBackendError("invalid-plan", "Incompatible PostgreSQL column layout.");
  const { sql, type } = term.native;
  if (isTimestampStorage(type) && storage === "bigint") return epochBigintExpr(sql, type);
  return `${sql}${storage === type ? "" : `::${sqlTypeName(storage)}`}${term.native.inheritsC ? "" : collation(storage)}`;
}

/** Convert a result value to the text transport consumed by the ground-term decoder. */
export function textValue(term: TermSql): string {
  if (!term.native) return `${term.value} #>> '{}'`;
  if (isTimestampStorage(term.native.type))
    return `(${epochBigintExpr(term.native.sql, term.native.type)})::text`;
  return term.native.type === "text" ? term.native.sql : `${term.native.sql}::text`;
}

/** Use native comparison only when the scalar types preserve Verdict comparison semantics. */
export function nativeComparison(
  left: TermSql,
  right: TermSql,
  operator: string,
): string | undefined {
  if (!left.native || !right.native) return undefined;
  const ts = timestampOperands(left, right, operator !== "=");
  if (ts) return `${ts[0]} ${operator} ${ts[1]}`;
  const l = left.native,
    r = right.native;
  if (l.type === r.type || (numeric(l.type) && numeric(r.type))) {
    if (operator !== "=" && l.type === "uuid") return undefined;
    return `${l.sql}${l.inheritsC && r.inheritsC ? "" : collation(l.type)} ${operator} ${r.sql}`;
  }
  if (operator === "=") {
    if (l.type === "uuid" && r.type === "text") return `${l.sql} = (${uuidFromText(r)})`;
    if (r.type === "uuid" && l.type === "text") return `${r.sql} = (${uuidFromText(l)})`;
  }
}

/** Compare both the logical tag and the scalar, retaining two-valued inequality for UUID probes. */
export function equality(left: TermSql, right: TermSql, negate = false): string {
  const scalar = nativeComparison(left, right, "=") ?? `${left.value} = ${right.value}`;
  const equal = `${left.tag} = ${right.tag} AND ${scalar}`;
  // A text value outside the canonical UUID format has no native UUID match.
  return negate ? `((${equal}) IS NOT TRUE)` : equal;
}

function numeric(type: Storage): boolean {
  return type === "integer" || type === "bigint" || isTimestampStorage(type);
}

function collation(type: Storage): string {
  return type === "text" ? ' COLLATE "C"' : "";
}

/** PostgreSQL accepts uppercase and abbreviated UUIDs, which are distinct Verdict IDs. */
export function uuidFromText(text: NativeSql): string {
  return `CASE WHEN ${text.sql}${text.inheritsC ? "" : collation("text")} ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN ${text.sql}::uuid END`;
}
