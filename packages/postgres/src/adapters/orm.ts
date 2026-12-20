import { createAdapter, isolatePostgresStatements } from "./lifecycle.js";
import type { PostgresSessionExecutor } from "./types.js";
import type { AotAdapter, SqlFormatter } from "./aot.js";

type OrmAdapter<Conn, Tx, B, S, C> = Omit<
  AotAdapter<Tx, B, S, C, Conn>,
  "sqlFormatter" | "withTx"
> & {
  readonly sqlFormatter: SqlFormatter<B, S, C>;
  withTx(tx: Tx): OrmAdapter<Conn, Tx, B, S, C>;
};

/** Binds ORM-owned handles to Verdict operations, preserving caller-owned transactions. */
export function ormAdapter<Conn, Tx, B, S, C>(
  db: Conn,
  executor: (handle: Conn | Tx) => PostgresSessionExecutor,
  transaction: <R>(handle: Conn, operation: (tx: Tx) => Promise<R>) => Promise<R>,
  sqlFormatter: SqlFormatter<B, S, C>,
  defaultTx?: Tx,
): OrmAdapter<Conn, Tx, B, S, C> {
  const adapter = createAdapter<Conn, Tx>({
    acquire: async () => db,
    release: () => {},
    executor,
    transaction,
  });
  const result: OrmAdapter<Conn, Tx, B, S, C> = {
    ...adapter,
    sqlFormatter,
    withTx(tx: Tx): OrmAdapter<Conn, Tx, B, S, C> {
      return {
        ...adapter,
        sqlFormatter,
        withTx: result.withTx,
        withSnapshot: (operation) =>
          operation(isolatePostgresStatements(executor(tx), "verdict_filter_chunk")),
        withConnection: (selection, operation) =>
          adapter.withConnection(
            selection.conn !== undefined || selection.tx !== undefined ? selection : { tx },
            operation,
          ),
        transaction: (selection, operation) =>
          adapter.transaction(
            selection.conn !== undefined || selection.tx !== undefined ? selection : { tx },
            operation,
          ),
      };
    },
  };
  return defaultTx === undefined ? result : result.withTx(defaultTx);
}
