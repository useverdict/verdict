import { validateConnectionSelection } from "./connection.js";
import type { ConnectionSelection } from "./connection.js";
import type { SqliteTableChange, SqliteMaintenanceHint } from "./sqlite-maintenance.js";

/**
 * Minimal SQL driver interface. Abstracts the underlying SQLite driver so
 * fact stores can run against any conforming implementation without
 * driver-specific code.
 *
 * `execMulti` exists because multi-statement DDL strings (CREATE TABLE + CREATE
 * INDEX ...) require a different execution path in some drivers (e.g.
 * `db.exec()` in node:sqlite) rather than the single-statement `exec` path.
 */
export interface SQLiteAdapter {
  /** Reports native transaction state when the driver can detect external transactions. */
  isTransactionActive?(): boolean;
  /** Report physical changes; the adapter owns accounting and maintenance policy. */
  recordTableChange?(change: SqliteTableChange): void;
  maintenance?(hint: SqliteMaintenanceHint): void;
  withBulkLoad?<T>(fn: () => T): T;
  /** Effective platform restrictions when stricter than PRAGMA compile_options. */
  readonly sqliteLimits?: import("./sqlite-capabilities.js").SqliteLimits;
  /** Complete platform profile when the adapter cannot execute SQLite introspection queries. */
  readonly sqliteCapabilities?: import("./sqlite-capabilities.js").DeclaredSqliteCapabilities;
  /**
   * Execute a multi-statement DDL string (no params). Used only for schema
   * initialization where multiple statements are concatenated in one string.
   */
  execMulti(sql: string): void;

  /**
   * Execute a single parameterized DML statement (INSERT, DELETE, etc.).
   * Returns the number of rows affected by the statement.
   */
  exec(sql: string, ...params: unknown[]): number;

  /**
   * Execute a parameterized SELECT or DML statement with RETURNING and return all rows.
   */
  query(sql: string, ...params: unknown[]): Record<string, unknown>[];

  /**
   * Execute `fn` inside a database transaction. If `fn` throws, the
   * transaction is rolled back and the error is re-thrown. Nesting is not
   * supported — calling `transaction` inside another `transaction` is an error.
   */
  transaction(fn: () => void): void;
}

/**
 * Binds one connection for a store lifetime without closing or releasing it.
 * @param defaults Already-bound default adapter owned by its composition root.
 * @param selection Optional caller-owned adapter; SQLite stores cannot join outer transactions.
 * @returns The selected adapter, checked before schema reads or initialization.
 */
export function selectSqliteConnection<Adapter extends SQLiteAdapter>(
  defaults: Adapter,
  selection: ConnectionSelection<Adapter> = {},
): Adapter {
  validateConnectionSelection(selection, false);
  const selected = selection.conn ?? defaults;
  if (selected.isTransactionActive?.())
    throw new Error("SQLite connection has an active caller-owned transaction");
  return selected;
}
