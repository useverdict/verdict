import { CompiledQuery, sql } from "kysely";
import type { Expression, Kysely, RawBuilder, SqlBool, Transaction } from "kysely";
import { ormAdapter } from "./adapters/orm.js";
import { quoteColumn, validateChunks } from "./adapters/aot.js";
import type { AotSqlChunkTemplate, AotSqlOptions, SqlFormatter } from "./adapters/aot.js";
import { preserveExactIntegers } from "./adapters/values.js";

/** Adapts a Kysely PostgreSQL database and its native transaction handles. */
export function verdictKysely<DB>(db: Kysely<DB>) {
  return ormAdapter<Kysely<DB>, Transaction<DB>, Expression<SqlBool>, RawBuilder<unknown>, string>(
    db,
    (handle) => ({
      connection: "dedicated",
      async query(text, values) {
        preserveExactIntegers(values);
        const { rows } = await handle.executeQuery<Record<string, unknown>>(
          CompiledQuery.raw(text, values),
        );
        preserveExactIntegers(rows);
        return { rows };
      },
    }),
    (handle, operation) => handle.transaction().execute(operation),
    kyselySqlFormatter,
    db.isTransaction ? (db as Transaction<DB>) : undefined,
  );
}

/** Connectionless formatter for generated SQL fragments. */
export const kyselySqlFormatter: SqlFormatter<Expression<SqlBool>, RawBuilder<unknown>, string> = {
  isAuthorized: (template, args, options) => format<SqlBool>(template, args, options),
  authorizedIds: format,
};

/** Joins static chunks with native value and reference nodes. */
function format<T>(
  template: AotSqlChunkTemplate,
  args: readonly unknown[],
  options: AotSqlOptions = {},
): RawBuilder<T> {
  const columns = options.columns ?? [];
  validateChunks(template, args, columns);
  preserveExactIntegers(args);
  const parts: RawBuilder<unknown>[] = [];
  for (const [index, slot] of template.slots.entries()) {
    parts.push(sql.raw(template.chunks[index]));
    if (slot.kind === "parameter") parts.push(sql.val(args[slot.index]));
    else {
      const column = columns[slot.index];
      quoteColumn(column);
      parts.push(sql.ref(column));
    }
  }
  parts.push(sql.raw(template.chunks.at(-1)!));
  return sql<T>`${sql.join(parts, sql.raw(""))}`;
}
