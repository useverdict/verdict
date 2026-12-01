import type { Client, Pool, PoolClient } from "@neondatabase/serverless";
import type { PostgresAdapter } from "./types.js";
import { createAdapter } from "./lifecycle.js";
import { decodePostgresText, encodeParameters, preserveExactIntegers } from "./values.js";

/**
 * Adapts Neon's session-capable Pool/Client API, which requires a WebSocket transport.
 * @param pool Optional default pool; acquired clients are released after each operation.
 * @returns An adapter accepting native Client or PoolClient values for conn and tx.
 */
export function createNeonAdapter(
  pool?: Pool,
): PostgresAdapter<Client | PoolClient, Client | PoolClient> {
  return createAdapter<Client | PoolClient, Client | PoolClient>({
    acquire: pool ? () => pool.connect() : undefined,
    release: (connection) => {
      (connection as PoolClient).release();
    },
    async transaction(connection, operation) {
      await connection.query("BEGIN");
      try {
        const result = await operation(connection);
        await connection.query("COMMIT");
        return result;
      } catch (error) {
        await connection.query("ROLLBACK");
        throw error;
      }
    },
    executor: (connection) => ({
      connection: "dedicated",
      async query(text, values) {
        const result = await connection.query({
          text,
          values: encodeParameters(values),
          types: {
            getTypeParser: (oid: number) => (text: string) => decodePostgresText(oid, text),
          },
        });
        preserveExactIntegers(result.rows);
        return { rows: result.rows };
      },
    }),
  });
}
