import { validateConnectionSelection } from "./connection.js";
import type { ConnectionSelection } from "./connection.js";
import type { SqliteTableChange, SqliteMaintenanceHint } from "./sqlite-maintenance.js";

/**
 * Async variant of SQLiteAdapter for drivers that offload SQL execution to a
 * background thread pool (e.g. node-sqlite3). Same contract as SQLiteAdapter
 * with every method returning a Promise.
 *
 * Used by SqliteFactStoreAsync to avoid blocking the event loop during
 * SQLite query execution.
 */
export interface SqlAdapterAsync {
  /** Reports native transaction state when the driver can detect external transactions. */
  isTransactionActive?(): boolean | Promise<boolean>;
  /** Report physical changes; the adapter owns accounting and maintenance policy. */
  recordTableChange?(change: SqliteTableChange): Promise<void>;
  maintenance?(hint: SqliteMaintenanceHint): Promise<void>;
  withBulkLoad?<T>(fn: () => Promise<T>): Promise<T>;
  /** Effective platform restrictions when stricter than PRAGMA compile_options. */
  readonly sqliteLimits?: import("./sqlite-capabilities.js").SqliteLimits;
  /** Complete platform profile when the adapter cannot execute SQLite introspection queries. */
  readonly sqliteCapabilities?: import("./sqlite-capabilities.js").DeclaredSqliteCapabilities;
  /**
   * Execute a multi-statement DDL string (no params). Used only for schema
   * initialization where multiple statements are concatenated in one string.
   */
  execMulti(sql: string): Promise<void>;

  /**
   * Execute a single parameterized DML statement (INSERT, DELETE, etc.).
   * Returns the number of rows affected by the statement.
   */
  exec(sql: string, ...params: unknown[]): Promise<number>;

  /**
   * Execute a parameterized row-returning statement, including DML RETURNING
   * inside a transaction, and return all rows.
   */
  query(sql: string, ...params: unknown[]): Promise<Record<string, unknown>[]>;

  /**
   * Execute `fn` inside a database transaction. If `fn` throws or its
   * returned Promise rejects, the transaction is rolled back and the error
   * is re-thrown. Nesting is not supported.
   */
  transaction(fn: () => Promise<void>): Promise<void>;
}

/**
 * Binds one connection for a store lifetime without closing or releasing it.
 * @param defaults Already-bound default adapter owned by its composition root.
 * @param selection Optional caller-owned adapter; SQLite stores cannot join outer transactions.
 * @returns The selected adapter, checked before schema reads or initialization.
 */
export async function selectSqliteConnectionAsync<Adapter extends SqlAdapterAsync>(
  defaults: Adapter,
  selection: ConnectionSelection<Adapter> = {},
): Promise<Adapter> {
  validateConnectionSelection(selection, false);
  const selected = selection.conn ?? defaults;
  if (await selected.isTransactionActive?.())
    throw new Error("SQLite connection has an active caller-owned transaction");
  return selected;
}
