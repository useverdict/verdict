import type { ReservedSql, Sql, TransactionSql } from "postgres";
import type { PostgresAdapter, PostgresBoundSession, PostgresSessionExecutor } from "./types.js";
import { PostgresBackendError } from "../backend/config.js";
import { createAdapter, executePostgresTransaction } from "./lifecycle.js";
import { decodePostgresText, encodeParameters } from "./values.js";

/**
 * Adapts Postgres.js reserved connections and transaction callback values.
 * @param sql Optional default SQL pool. Do not configure column or row transformations.
 * @returns An adapter that reserves one default connection and preserves supplied sessions.
 */
export function createPostgresJsAdapter<T extends Record<string, unknown> = {}>(
  sql?: Sql<T>,
): PostgresAdapter<ReservedSql<T>, TransactionSql<T>> {
  const adapter = createAdapter<ReservedSql<T>, TransactionSql<T>>({
    acquire: sql ? () => sql.reserve() : undefined,
    release: (connection) => connection.release(),
    transactionDefault: sql
      ? async (operation) => {
          const result = await sql.begin(async (tx) => ({ value: await operation(tx) }));
          return result.value;
        }
      : undefined,
    async transaction() {
      throw new PostgresBackendError(
        "transaction-unsupported",
        "Postgres.js owned transactions require the configured SQL pool; supply tx to join an existing transaction.",
      );
    },
    executor: bindPostgresJsSession,
  });
  return {
    ...adapter,
    // Postgres.js records statement failures on native begin callbacks even after SQL rollback.
    snapshotTransaction: (selection, operation) =>
      adapter.withConnection(selection, ({ executor }) =>
        executePostgresTransaction(executor, false, "", () => operation(executor)),
      ),
  };
}

function bindPostgresJsSession<T extends Record<string, unknown>>(
  connection: ReservedSql<T> | TransactionSql<T>,
): PostgresSessionExecutor {
  return {
    ...("savepoint" in connection
      ? {
          async savepoint<R>(operation: (session: PostgresBoundSession) => Promise<R>) {
            const result = await connection.savepoint(async (tx) => ({
              value: await operation(bindPostgresJsSession(tx)),
            }));
            return result.value;
          },
        }
      : {}),
    connection: "dedicated",
    async query(text, values) {
      // raw bypasses custom value parsers and value transforms before int64 precision can be lost.
      const parameters = encodeParameters(values) as Parameters<typeof connection.unsafe>[1];
      const result = await connection.unsafe(text, parameters).raw();
      return {
        rows: result.map((row) =>
          Object.fromEntries(
            result.columns.map((column, index) => {
              const value = row[index];
              return [
                column.name,
                value === null ? null : decodePostgresText(column.type, value.toString("utf8")),
              ];
            }),
          ),
        ),
      };
    },
  };
}
