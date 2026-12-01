import { DatabaseSync } from "node:sqlite";
import type { SqlAdapterAsync } from "../store/adapter-async.js";

/** Wraps a native test database with awaited, adapter-owned transaction boundaries. */
export function createAsyncTestAdapter(): SqlAdapterAsync & { close(): Promise<void> } {
  const database = new DatabaseSync(":memory:");
  let inTransaction = false;
  const assertAvailable = () => {
    if (database.isTransaction && !inTransaction)
      throw Error("SQLite connection has an active caller-owned transaction");
  };
  return {
    isTransactionActive: () => database.isTransaction,
    async execMulti(sql) {
      assertAvailable();
      database.exec(sql);
    },
    async exec(sql, ...params) {
      assertAvailable();
      return Number(database.prepare(sql).run(...params).changes);
    },
    async query(sql, ...params) {
      assertAvailable();
      return database.prepare(sql).all(...params) as Record<string, unknown>[];
    },
    async transaction(fn) {
      assertAvailable();
      if (inTransaction) throw Error("Nested SQLite transactions are not supported");
      database.exec("BEGIN");
      inTransaction = true;
      try {
        await fn();
        database.exec("COMMIT");
      } catch (error) {
        database.exec("ROLLBACK");
        throw error;
      } finally {
        inTransaction = false;
      }
    },
    async close() {
      database.close();
    },
  };
}
