import type { PostgresAdapter, PostgresBoundSession } from "./types.js";

/** Static SQL split at parameter and outer-column references. Indices are zero-based. */
export interface AotSqlChunkTemplate {
  readonly chunks: readonly string[];
  readonly slots: readonly { readonly kind: "parameter" | "column"; readonly index: number }[];
  readonly parameterOrigins: readonly string[];
  readonly physicalType: string;
  readonly column?: string;
}

/** SQL composition inputs shared by raw and ORM-native formatters. */
export interface AotSqlOptions<Column = string> {
  readonly columns?: readonly Column[];
  readonly startParameter?: number;
}

/** Formats explicit generated fragments for an application's SQL builder. */
export interface SqlFormatter<BooleanSql, SetSql, Column = string> {
  isAuthorized(
    template: AotSqlChunkTemplate,
    args: readonly unknown[],
    options?: AotSqlOptions<Column>,
  ): BooleanSql;
  authorizedIds(
    template: AotSqlChunkTemplate,
    args: readonly unknown[],
    options?: AotSqlOptions<Column>,
  ): SetSql;
}

/** PostgreSQL adapter carrying native composition result and column types. */
export type AotAdapter<Tx, BooleanSql, SetSql, Column = string, Conn = Tx> = PostgresAdapter<
  Conn,
  Tx
> & {
  readonly sqlFormatter?: SqlFormatter<BooleanSql, SetSql, Column>;
  withSnapshot?<R>(operation: (session: PostgresBoundSession) => Promise<R>): Promise<R>;
  withTx?(tx: Tx): AotAdapter<Tx, BooleanSql, SetSql, Column, Conn>;
};

/** Validates generated slots before handing them to a SQL builder. */
export function validateChunks(
  template: AotSqlChunkTemplate,
  args: readonly unknown[],
  columns: readonly unknown[],
): void {
  if (
    template.chunks.length !== template.slots.length + 1 ||
    args.length !== template.parameterOrigins.length
  )
    throw new TypeError("Invalid SQL template shape or argument count");
  for (const slot of template.slots) {
    const length = slot.kind === "parameter" ? args.length : columns.length;
    if (!Number.isSafeInteger(slot.index) || slot.index < 0 || slot.index >= length)
      throw new TypeError("Invalid SQL template slot");
  }
}

/** Quotes an identifier reference without accepting SQL expressions. */
export function quoteColumn(column: string): string {
  const parts = column.split(".");
  if (
    parts.length > 3 ||
    parts.some(
      (part) =>
        !/^[\p{L}_][\p{L}\p{M}\p{N}_$]*$/u.test(part) || new TextEncoder().encode(part).length > 63,
    )
  )
    throw new TypeError("Invalid SQL column reference");
  return parts.map((part) => '"' + part + '"').join(".");
}
