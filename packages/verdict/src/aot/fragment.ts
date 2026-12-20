import { quoteColumn, validateChunks } from "@useverdict/postgres/adapters";
import type {
  AotSqlChunkTemplate,
  AotSqlOptions,
  SqlFormatter,
} from "@useverdict/postgres/adapters";

/** Parameterized PostgreSQL SQL suitable for embedding in a caller's statement. */
export interface SqlFragment {
  readonly sql: string;
  readonly parameters: readonly unknown[];
  readonly parameterOrigins: readonly string[];
  readonly startParameter: number;
  readonly nextParameter: number;
  readonly physicalType: string;
  readonly dialect: "postgres";
  readonly column?: string;
}

/** Composes pre-split SQL without parsing literals or interpolating caller values. */
export function composeSqlFragment<B, S, C>(
  template: AotSqlChunkTemplate,
  args: readonly unknown[],
  options: AotSqlOptions<C>,
  formatter: SqlFormatter<B, S, C>,
  kind: "isAuthorized",
): B;
export function composeSqlFragment<B, S, C>(
  template: AotSqlChunkTemplate,
  args: readonly unknown[],
  options: AotSqlOptions<C>,
  formatter: SqlFormatter<B, S, C>,
  kind: "authorizedIds",
): S;
export function composeSqlFragment(
  template: AotSqlChunkTemplate,
  args: readonly unknown[],
  options?: AotSqlOptions,
): SqlFragment;
export function composeSqlFragment<B, S, C>(
  template: AotSqlChunkTemplate,
  args: readonly unknown[],
  options: AotSqlOptions<C> = {},
  formatter?: SqlFormatter<B, S, C>,
  kind: "isAuthorized" | "authorizedIds" = "isAuthorized",
): SqlFragment | B | S {
  if (formatter) return formatter[kind](template, args, options);
  const columns = options.columns ?? [];
  validateChunks(template, args, columns);
  const start = options.startParameter ?? 1;
  if (!Number.isSafeInteger(start) || start < 1 || start > 65535 || start + args.length > 65536)
    throw new RangeError("Invalid PostgreSQL fragment parameter range");
  let sql = template.chunks[0];
  for (const [index, slot] of template.slots.entries()) {
    sql +=
      slot.kind === "parameter"
        ? `$${start + slot.index}`
        : quoteColumn(String(columns[slot.index]));
    sql += template.chunks[index + 1];
  }
  return {
    sql,
    parameters: [...args],
    parameterOrigins: [...template.parameterOrigins],
    startParameter: start,
    nextParameter: start + args.length,
    physicalType: template.physicalType,
    dialect: "postgres",
    column: template.column,
  };
}

/** Default connectionless formatter for raw PostgreSQL fragments. */
export const rawSqlFormatter: SqlFormatter<SqlFragment, SqlFragment> = {
  isAuthorized: composeSqlFragment,
  authorizedIds: composeSqlFragment,
};
