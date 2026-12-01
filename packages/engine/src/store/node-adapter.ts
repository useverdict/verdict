import { DatabaseSync, type StatementSync } from "node:sqlite";
import type { NativeTransactionProvider } from "./transaction.js";
import type { SQLiteAdapter } from "./adapter.js";
import {
  SqliteMaintenancePolicy,
  type SqliteTableChange,
  type SqliteMaintenanceHint,
} from "./sqlite-maintenance.js";

/**
 * SQLiteAdapter implementation backed by node:sqlite (built-in, Node 22+).
 *
 * `execMulti` uses `db.exec()` for multi-statement DDL strings since
 * `db.prepare()` only accepts a single statement. `exec` and `query` use
 * prepared statements for parameterized DML and SELECT.
 */
class DatabaseAdapter implements SQLiteAdapter {
  private stmtCache = new Map<string, StatementSync>();
  private statistics = new SqliteMaintenancePolicy();
  private transactionDepth = 0;
  private bulkDepth = 0;
  private readyPending = false;
  private forcePending = false;

  constructor(protected readonly db: DatabaseSync) {}

  /**
   * Returns the genuine native connection only during an adapter-owned transaction.
   * @returns The database participating in the current transaction.
   * @throws Error outside this adapter's transaction callback.
   */
  getTransactionHandle(): DatabaseSync {
    if (!this.transactionDepth) throw new Error("No adapter-owned transaction is active");
    return this.db;
  }

  /** Reports native state, including transactions started directly by the caller. */
  isTransactionActive(): boolean {
    return this.db.isTransaction;
  }

  /**
   * Drop all cached prepared statements. The next `exec` or `query` call
   * for each SQL string will re-prepare from scratch.
   *
   * Call this when the database schema changes (e.g. after a program update)
   * to ensure stale plans aren't reused.
   */
  clearStatementCache(): void {
    this.stmtCache.clear();
  }

  execMulti(sql: string): void {
    this.assertConnectionAvailable();
    this.db.exec(sql);
  }

  exec(sql: string, ...params: unknown[]): number {
    return this.prepare(sql).run(...params).changes;
  }

  query(sql: string, ...params: unknown[]): Record<string, unknown>[] {
    return this.prepare(sql).all(...params) as Record<string, unknown>[];
  }

  transaction(fn: () => void): void {
    this.assertConnectionAvailable();
    this.db.exec("BEGIN");
    this.statistics.begin();
    this.transactionDepth++;
    try {
      fn();
      this.db.exec("COMMIT");
    } catch (error) {
      try {
        this.db.exec("ROLLBACK");
      } finally {
        this.statistics.rollback();
      }
      throw error;
    } finally {
      this.transactionDepth--;
    }
    this.statistics.commit();
    this.maintainAfterWrite();
  }

  recordTableChange(change: SqliteTableChange): void {
    this.assertConnectionAvailable();
    if (!change.schemaChanged && !(change.inserted || change.deleted)) return;
    if (!this.statistics.has(change.table)) {
      const current = this.countRows(change.table);
      const previous = current - (change.inserted ?? 0) + (change.deleted ?? 0);
      const analyzed = this.analyzedSize(change.table);
      this.statistics.seed(change.table, previous, analyzed ?? previous);
      if (analyzed === undefined)
        this.statistics.record({ table: change.table, schemaChanged: true });
    }
    this.statistics.record(change);
    if (!this.transactionDepth) this.maintainAfterWrite();
  }

  maintenance(hint: SqliteMaintenanceHint): void {
    this.assertConnectionAvailable();
    if (hint === "ready") this.readyPending = true;
    this.runMaintenance(hint === "bulk-load-complete");
  }

  withBulkLoad<T>(fn: () => T): T {
    this.assertConnectionAvailable();
    this.bulkDepth++;
    try {
      return fn();
    } finally {
      this.bulkDepth--;
      this.maintainAfterWrite(true);
    }
  }

  private maintainAfterWrite(force = false): void {
    // A committed write must not look like a rollback to the store's codec cache.
    try {
      this.runMaintenance(force);
    } catch (error) {
      console.warn("SQLite statistics maintenance failed; retrying on the next write", error);
    }
  }

  private runMaintenance(force: boolean): void {
    this.forcePending ||= force;
    if (this.transactionDepth || this.bulkDepth) return;
    const pending = this.statistics.pendingMaintenance({ force: this.forcePending });
    if (!this.readyPending && !pending.schemaChanged && !pending.tablesDue.length) {
      this.forcePending = false;
      return;
    }
    const analyzedTables = new Set<string>();
    if (this.readyPending || pending.schemaChanged) {
      this.db.exec(this.readyPending ? "PRAGMA optimize=0x10002" : "PRAGMA optimize");
      for (const table of this.statistics.schemaTables()) {
        if (this.analyzedSize(table) !== undefined) analyzedTables.add(table);
      }
    }
    const due = pending.tablesDue.filter((table) => !analyzedTables.has(table));
    if (due.length) {
      const previousLimit = this.db.prepare("PRAGMA analysis_limit").get()!.analysis_limit;
      try {
        this.db.exec("PRAGMA analysis_limit=1000");
        for (const table of due) {
          this.db.exec(`ANALYZE ${this.quoteTable(table)}`);
          analyzedTables.add(table);
        }
      } finally {
        this.db.exec(`PRAGMA analysis_limit=${Number(previousLimit)}`);
      }
    }
    this.clearStatementCache();
    for (const table of analyzedTables) {
      this.statistics.markAnalyzed(table, this.statistics.rowCount(table));
    }
    this.statistics.markSchemaMaintained(analyzedTables);
    this.readyPending = false;
    this.forcePending = false;
  }

  private countRows(table: string): number {
    return Number(this.db.prepare(`SELECT count(*) AS n FROM ${this.quoteTable(table)}`).get()!.n);
  }

  private analyzedSize(table: string): number | undefined {
    const exists = this.db.prepare("SELECT 1 FROM sqlite_schema WHERE name='sqlite_stat1'").get();
    if (!exists) return undefined;
    const row = this.db.prepare("SELECT stat FROM sqlite_stat1 WHERE tbl=? LIMIT 1").get(table);
    return row ? Number(String(row.stat).split(" ")[0]) : undefined;
  }

  private quoteTable(table: string): string {
    return `"${table.replaceAll('"', '""')}"`;
  }

  /** Rejects outer transactions while permitting statements in an adapter-owned transaction. */
  private assertConnectionAvailable(): void {
    if (!this.transactionDepth && this.isTransactionActive())
      throw new Error("SQLite connection has an active caller-owned transaction");
  }

  /**
   * Return a cached prepared statement for `sql`, creating one on first use.
   *
   * `node:sqlite`'s `StatementSync` is reusable — `.run()` and `.all()` can
   * be called repeatedly with different parameters without re-preparing.
   */
  private prepare(sql: string): StatementSync {
    this.assertConnectionAvailable();
    let stmt = this.stmtCache.get(sql);
    if (!stmt) {
      stmt = this.db.prepare(sql);
      this.stmtCache.set(sql, stmt);
    }
    return stmt;
  }
}

export class NodeSqliteAdapter extends DatabaseAdapter {
  constructor(path: string = ":memory:") {
    const database = new DatabaseSync(path);
    try {
      if (path !== ":memory:") {
        database.exec("PRAGMA journal_mode=WAL; PRAGMA busy_timeout=5000;");
      }
    } catch (error) {
      database.close();
      throw error;
    }
    super(database);
  }

  close(): void {
    this.clearStatementCache();
    this.db.close();
  }
}

/**
 * Borrows a native connection without changing its configuration or taking ownership of it.
 * @param database Caller-owned database outside an active transaction.
 * @returns A bound adapter; the caller closes the database after its store finishes.
 */
export function createNodeAdapter(
  database: DatabaseSync,
): SQLiteAdapter & NativeTransactionProvider<DatabaseSync> {
  return new DatabaseAdapter(database);
}
