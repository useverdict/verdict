import { PostgresBackendError } from "../errors.js";
import type { PostgresSessionExecutor } from "./types.js";
import type {
  PostgresAdapter,
  PostgresBoundSession,
  PostgresConnectionSelection,
  PostgresSavepointSession,
} from "./types.js";

/**
 * Centralizes operation-scoped acquisition and caller-owned connection lifetimes.
 * @param options Native acquisition, release, and executor binding.
 * @returns A PostgreSQL adapter supporting caller-owned connections and transactions.
 */
export function createAdapter<Conn, Tx>(options: {
  readonly acquire?: () => Promise<Conn>;
  readonly release: (connection: Conn) => void | Promise<void>;
  readonly executor: (connection: Conn | Tx) => PostgresSessionExecutor;
  readonly transactionDefault?: <R>(operation: (tx: Tx) => Promise<R>) => Promise<R>;
  readonly transaction: <R>(connection: Conn, operation: (tx: Tx) => Promise<R>) => Promise<R>;
}): PostgresAdapter<Conn, Tx> {
  let savepoint = 0;
  return {
    async transaction(selection, operation) {
      if (selection.conn !== undefined && selection.tx !== undefined)
        throw new PostgresBackendError(
          "connection-selection",
          "Supply either conn or tx, not both.",
        );
      if (selection.tx !== undefined) {
        const tx = selection.tx;
        const sql = options.executor(tx);
        const name = `verdict_transaction_${++savepoint}`;
        return executePostgresTransaction(sql, true, name, () => operation({ tx, sql }));
      }
      if (selection.conn === undefined && options.transactionDefault)
        return options.transactionDefault((tx) => operation({ tx, sql: options.executor(tx) }));
      const acquired = selection.conn === undefined;
      if (acquired && !options.acquire)
        throw new PostgresBackendError(
          "connection-default",
          "No default PostgreSQL database is configured; supply conn or tx.",
        );
      const conn = selection.conn ?? (await options.acquire!());
      try {
        return await options.transaction(conn, (tx) =>
          operation({ tx, sql: options.executor(tx) }),
        );
      } finally {
        if (acquired) await options.release(conn);
      }
    },
    async withConnection(selection, operation) {
      if (selection.conn !== undefined && selection.tx !== undefined)
        throw new PostgresBackendError(
          "connection-options",
          "Supply either conn or tx, never both.",
        );
      const supplied = selection.tx ?? selection.conn;
      if (supplied !== undefined)
        return operation({
          executor: options.executor(supplied),
          transaction: selection.tx !== undefined,
        });
      if (!options.acquire)
        throw new PostgresBackendError(
          "connection-default",
          "No default PostgreSQL database is configured; supply conn or tx.",
        );
      const connection = await options.acquire();
      try {
        return await operation({ executor: options.executor(connection), transaction: false });
      } finally {
        await options.release(connection);
      }
    },
  };
}

/** Runs SQL-owned transactions or savepoints for dedicated execution-only integrations. */
export async function executePostgresTransaction<R>(
  sql: PostgresBoundSession,
  outer: boolean,
  name: string,
  operation: () => Promise<R>,
): Promise<R> {
  await sql.query(outer ? `SAVEPOINT ${name}` : "BEGIN", []);
  try {
    const result = await operation();
    await sql.query(outer ? `RELEASE SAVEPOINT ${name}` : "COMMIT", []);
    return result;
  } catch (error) {
    await sql.query(outer ? `ROLLBACK TO SAVEPOINT ${name}` : "ROLLBACK", []);
    if (outer) await sql.query(`RELEASE SAVEPOINT ${name}`, []);
    throw error;
  }
}

/** Runs all filter statements on one snapshot and gives each statement its own savepoint. */
export function withPostgresSnapshot<Conn, Tx, T>(
  adapter: PostgresAdapter<Conn, Tx>,
  selection: PostgresConnectionSelection<Conn, Tx>,
  operation: (session: PostgresBoundSession) => Promise<T>,
): Promise<T> {
  if (selection.tx !== undefined)
    return adapter.withConnection(selection, ({ executor }) =>
      operation(isolatePostgresStatements(executor, "verdict_filter_chunk")),
    );
  const run = (session: PostgresSavepointSession) =>
    runPostgresReadOnlySnapshot(session, operation);
  if (adapter.snapshotTransaction) return adapter.snapshotTransaction(selection, run);
  return adapter.transaction(selection, ({ sql }) => run(sql));
}

/** Sets isolation before running any statements in a newly opened transaction. */
export async function runPostgresReadOnlySnapshot<T>(
  session: PostgresSavepointSession,
  operation: (session: PostgresBoundSession) => Promise<T>,
): Promise<T> {
  await session.query("SET TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY", []);
  return operation(isolatePostgresStatements(session, "verdict_filter_chunk"));
}

/** Isolates a failed query without aborting its enclosing transaction. */
export function isolatePostgresStatements(
  session: PostgresSavepointSession,
  name: string,
): PostgresBoundSession {
  return {
    query(sql, values) {
      if (session.savepoint) return session.savepoint((nested) => nested.query(sql, values));
      return executePostgresTransaction(session, true, name, () => session.query(sql, values));
    },
  };
}
