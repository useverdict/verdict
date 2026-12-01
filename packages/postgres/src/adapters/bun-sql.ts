import type { ReservedSQL, SQL, TransactionSQL } from "bun";
import type { PostgresAdapter } from "./types.js";
import { createAdapter } from "./lifecycle.js";
import { preserveExactIntegers } from "./values.js";
import { encodeBunParameters } from "./bun-values.js";

/**
 * Adapts Bun SQL configured for PostgreSQL, including reserved and transaction sessions.
 * @param sql Optional default PostgreSQL SQL pool.
 * @returns An adapter that releases only reservations acquired for default operations.
 */
export function createBunSqlAdapter(sql?: SQL): PostgresAdapter<ReservedSQL, TransactionSQL> {
  return createAdapter<ReservedSQL, TransactionSQL>({
    acquire: sql ? () => sql.reserve() : undefined,
    release: (connection) => connection.release(),
    async transaction(connection, operation) {
      const result = await connection.begin(async (tx) => ({ value: await operation(tx) }));
      return result.value;
    },
    executor: (connection) => ({
      connection: "dedicated",
      async query(text, values) {
        const rows = await connection.unsafe<Record<string, unknown>[]>(
          text,
          encodeBunParameters(values),
        );
        preserveExactIntegers(rows);
        return { rows: Array.from(rows) };
      },
    }),
  });
}
