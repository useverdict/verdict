import { sql } from "drizzle-orm";
import type { SQL } from "drizzle-orm";
import { PgTransaction } from "drizzle-orm/pg-core";
import type { PgColumn, PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";
import type { TablesRelationalConfig } from "drizzle-orm";
import { ormAdapter } from "./adapters/orm.js";
import { quoteColumn, validateChunks } from "./adapters/aot.js";
import type { AotSqlChunkTemplate, AotSqlOptions, SqlFormatter } from "./adapters/aot.js";
import type { PostgresSessionExecutor } from "./adapters/types.js";
import { preserveExactIntegers } from "./adapters/values.js";

export type DrizzleColumn = string | PgColumn;

/** Adapts a Drizzle PostgreSQL database and its native transaction handles. */
export function verdictDrizzle<
  H extends PgQueryResultHKT,
  F extends Record<string, unknown>,
  S extends TablesRelationalConfig,
>(db: PgDatabase<H, F, S>) {
  type Tx = PgTransaction<H, F, S>;

  const executor = (handle: PgDatabase<H, F, S>): PostgresSessionExecutor => ({
    connection: "dedicated",
    async query(text, values) {
      preserveExactIntegers(values);
      const result = await handle.execute(bindStatement(text, values));
      const rows = (
        Array.isArray(result) ? result : (result as { rows: Record<string, unknown>[] }).rows
      ) as Record<string, unknown>[];
      preserveExactIntegers(rows);
      return { rows };
    },
    ...(handle instanceof PgTransaction
      ? {
          savepoint: <R>(operation: (session: PostgresSessionExecutor) => Promise<R>) =>
            handle.transaction((tx) => operation(executor(tx as Tx))),
        }
      : {}),
  });
  return ormAdapter<PgDatabase<H, F, S>, Tx, SQL<boolean>, SQL, DrizzleColumn>(
    db,
    executor,
    (handle, operation) => handle.transaction(operation),
    drizzleSqlFormatter,
    db instanceof PgTransaction ? (db as Tx) : undefined,
  );
}

/** Connectionless formatter for generated SQL fragments. */
export const drizzleSqlFormatter: SqlFormatter<SQL<boolean>, SQL, DrizzleColumn> = {
  isAuthorized: (template, args, options) => format<boolean>(template, args, options),
  authorizedIds: format,
};

/** Builds a native SQL object with explicit, independently bound slots. */
function format<T>(
  template: AotSqlChunkTemplate,
  args: readonly unknown[],
  options: AotSqlOptions<DrizzleColumn> = {},
): SQL<T> {
  const columns = options.columns ?? [];
  validateChunks(template, args, columns);
  preserveExactIntegers(args);
  const result = sql<T>``;
  for (const [index, slot] of template.slots.entries()) {
    result.append(sql.raw(template.chunks[index]));
    if (slot.kind === "parameter") result.append(sql`${sql.param(args[slot.index])}`);
    else {
      const column = columns[slot.index];
      result.append(typeof column === "string" ? sql.raw(quoteColumn(column)) : sql`${column}`);
    }
  }
  return result.append(sql.raw(template.chunks.at(-1)!));
}

/** Converts executable PostgreSQL placeholders to Drizzle binds, skipping quoted SQL and comments. */
function bindStatement(text: string, values: readonly unknown[]): SQL {
  const result = sql``;
  const tokens =
    /'(?:''|[^'])*'|"(?:[^"]|"")*"|--[^\n]*|\/\*[\s\S]*?\*\/|\$([a-zA-Z_][a-zA-Z_0-9]*|)\$[\s\S]*?\$\1\$|\$(\d+)/g;
  let end = 0;
  for (const match of text.matchAll(tokens)) {
    if (!match[2]) continue;
    const index = Number(match[2]) - 1;
    if (index < 0 || index >= values.length)
      throw new TypeError("Invalid PostgreSQL parameter index");
    result.append(sql.raw(text.slice(end, match.index)));
    result.append(sql`${sql.param(values[index])}`);
    end = match.index + match[0].length;
  }
  return result.append(sql.raw(text.slice(end)));
}
