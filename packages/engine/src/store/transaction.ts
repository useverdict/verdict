import type { SQLiteAdapter } from "./adapter.js";
import type { SqlAdapterAsync } from "./adapter-async.js";

/** A synchronous store whose transaction context is supplied by its backend. */
export interface TransactionalStore<Context> {
  transaction<R>(
    operation: (context: Context) => R & (R extends PromiseLike<unknown> ? never : unknown),
  ): R;
}

/** An asynchronous store awaiting its callback before completing the transaction. */
export interface TransactionalStoreAsync<Context> {
  transaction<R>(operation: (context: Context) => Promise<R>): Promise<R>;
}

/** Statement execution only; transaction and connection lifetime remain store-owned. */
export type SQLiteSql = Pick<SQLiteAdapter, "execMulti" | "exec" | "query">;
/** Promise-based statement execution on one transaction-bound connection. */
export type SQLiteSqlAsync = Pick<SqlAdapterAsync, "execMulti" | "exec" | "query">;
/** Optional driver capability supplying a genuine native handle inside its transaction. */
export interface NativeTransactionProvider<Tx> {
  getTransactionHandle(): Tx;
}
/** Native tx is exposed only when the adapter explicitly supports it. */
export type SQLiteTransactionContext<Adapter> = {
  readonly sql: SQLiteSql;
} & (Adapter extends NativeTransactionProvider<infer Tx> ? { readonly tx: Tx } : {});
/** Async SQL context preserves the adapter's native handle, when available. */
export type SQLiteTransactionContextAsync<Adapter> = {
  readonly sql: SQLiteSqlAsync;
} & (Adapter extends NativeTransactionProvider<infer Tx> ? { readonly tx: Tx } : {});

/**
 * Binds only SQL execution to the selected adapter for a transaction callback.
 * @param adapter The store-owned adapter already executing its transaction.
 * @returns A context and revocation function; no synthetic native handle is created.
 */
export function createSqliteTransactionContext<A extends SQLiteAdapter | SqlAdapterAsync>(
  adapter: A,
): {
  readonly context: { readonly sql: SQLiteSql | SQLiteSqlAsync; readonly tx?: unknown };
  readonly release: () => void;
} {
  let active = true;
  const requireActive = () => {
    if (!active) throw new Error("Transaction SQL context is no longer active");
  };
  const sql = Object.freeze({
    execMulti: (statement: string) => {
      requireActive();
      return adapter.execMulti(statement);
    },
    exec: (statement: string, ...params: unknown[]) => {
      requireActive();
      return adapter.exec(statement, ...params);
    },
    query: (statement: string, ...params: unknown[]) => {
      requireActive();
      return adapter.query(statement, ...params);
    },
  });
  const native = adapter as A & Partial<NativeTransactionProvider<unknown>>;
  const context = Object.freeze(
    native.getTransactionHandle ? { sql, tx: native.getTransactionHandle() } : { sql },
  );
  return {
    context: context as { readonly sql: SQLiteSql | SQLiteSqlAsync; readonly tx?: unknown },
    release: () => {
      active = false;
    },
  };
}

/**
 * Rejects thenable callback results before a synchronous store commits.
 * @param result Callback result whose work must have completed synchronously.
 * @returns Nothing for a synchronous result.
 * @throws Error for promises or other thenable values.
 */
export function assertSynchronousTransactionResult(result: unknown): void {
  if (
    result !== null &&
    (typeof result === "object" || typeof result === "function") &&
    typeof (result as { then?: unknown }).then === "function"
  ) {
    throw new Error("Synchronous store transaction callbacks must complete synchronously");
  }
}
