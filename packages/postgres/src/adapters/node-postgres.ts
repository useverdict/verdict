import type { Client, Pool, PoolClient } from "pg";
import type { PostgresAdapter } from "./types.js";
import { createAdapter } from "./lifecycle.js";
import { decodePostgresText, encodeParameters, preserveExactIntegers } from "./values.js";

/**
 * Adapts node-postgres sessions while preserving caller ownership and exact int64 values.
 * @param pool Optional default pool; each default operation acquires and releases one client.
 * @returns An adapter accepting native Client or PoolClient values for conn and tx.
 */
export function createNodePostgresAdapter(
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
