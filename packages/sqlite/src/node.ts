import type { DatabaseSync, SQLInputValue } from "node:sqlite";
import type { SqliteAdapter } from "./source.js";

/** Borrowed SQLite connection supporting query reads and synchronous snapshot envelopes. */
export type NodeSqliteAdapter = SqliteAdapter & {
  transaction<T>(operation: () => T): T;
};

/**
 * Borrows a native Node SQLite connection, including an active caller-owned transaction.
 * @param database Existing application database. Configuration and close remain caller-owned.
 * @returns Read-only execution with exact int64 results and optional operation snapshots.
 */
export function createNodeSqliteAdapter(database: DatabaseSync): NodeSqliteAdapter {
  return {
    query(sql, ...values) {
      const statement = database.prepare(sql);
      statement.setReadBigInts(true);
      return statement
        .all(...(values as SQLInputValue[]))
        .map((row) =>
          Object.fromEntries(
            Object.entries(row).map(([key, value]) => [
              key,
              typeof value === "bigint" &&
              value >= BigInt(Number.MIN_SAFE_INTEGER) &&
              value <= BigInt(Number.MAX_SAFE_INTEGER)
                ? Number(value)
                : value,
            ]),
          ),
        );
    },
    transaction<T>(operation: () => T): T {
      // A caller-owned transaction already supplies the snapshot. Never end or roll back that transaction.
      if (database.isTransaction) return operation();
      database.exec("BEGIN");
      try {
        const result = operation();
        database.exec("COMMIT");
        return result;
      } catch (error) {
        database.exec("ROLLBACK");
        throw error;
      }
    },
  };
}
