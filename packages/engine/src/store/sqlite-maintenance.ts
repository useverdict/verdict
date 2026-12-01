export interface SqliteTableChange {
  table: string;
  inserted?: number;
  deleted?: number;
  schemaChanged?: boolean;
}

export type SqliteMaintenanceHint = "ready" | "bulk-load-complete";

interface TableState {
  rowCount: number;
  analyzedSize: number;
  changes: number;
  schemaChanged: boolean;
}

export interface PendingSqliteMaintenance {
  tablesDue: string[];
  schemaChanged: boolean;
}

export class SqliteMaintenancePolicy {
  private committed = new Map<string, TableState>();
  private transactions: Map<string, TableState>[] = [];

  has(table: string): boolean {
    return this.lookup(table) !== undefined;
  }

  tables(): string[] {
    const names = new Set(this.committed.keys());
    for (const transaction of this.transactions) {
      for (const name of transaction.keys()) names.add(name);
    }
    return [...names];
  }

  rowCount(table: string): number {
    return this.requireTable(table).rowCount;
  }

  schemaTables(): string[] {
    if (this.transactions.length) return [];
    return [...this.committed].filter(([, state]) => state.schemaChanged).map(([table]) => table);
  }

  seed(table: string, rowCount: number, analyzedSize: number = rowCount): void {
    if (this.has(table)) return;
    this.requireCount(rowCount);
    this.requireCount(analyzedSize);
    this.destination().set(table, {
      rowCount,
      analyzedSize,
      changes: 0,
      schemaChanged: false,
    });
  }

  begin(): void {
    this.transactions.push(new Map());
  }

  commit(): void {
    const transaction = this.transactions.pop();
    if (!transaction) throw new Error("No SQLite maintenance transaction to commit");
    for (const [table, state] of transaction) this.destination().set(table, state);
  }

  rollback(): void {
    if (!this.transactions.pop()) {
      throw new Error("No SQLite maintenance transaction to roll back");
    }
  }

  record(change: SqliteTableChange): void {
    const inserted = change.inserted ?? 0;
    const deleted = change.deleted ?? 0;
    this.requireCount(inserted);
    this.requireCount(deleted);
    const previous = this.requireTable(change.table);
    const rowCount = previous.rowCount + inserted - deleted;
    this.requireCount(rowCount);
    this.destination().set(change.table, {
      rowCount,
      analyzedSize: previous.analyzedSize,
      changes: previous.changes + inserted + deleted,
      schemaChanged: previous.schemaChanged || change.schemaChanged === true,
    });
  }

  pendingMaintenance(options: { force?: boolean } = {}): PendingSqliteMaintenance {
    // Uncommitted mutations cannot trigger statistics maintenance.
    if (this.transactions.length) return { tablesDue: [], schemaChanged: false };
    const tablesDue: string[] = [];
    let schemaChanged = false;
    for (const [table, state] of this.committed) {
      schemaChanged ||= state.schemaChanged;
      if (
        (options.force && (state.changes > 0 || state.schemaChanged)) ||
        this.analysisDue(state)
      ) {
        tablesDue.push(table);
      }
    }
    return { tablesDue, schemaChanged };
  }

  markAnalyzed(table: string, actualSize: number): void {
    this.requireCommitted();
    this.requireCount(actualSize);
    const state = this.requireTable(table);
    this.committed.set(table, {
      ...state,
      rowCount: actualSize,
      analyzedSize: actualSize,
      changes: 0,
    });
  }

  markSchemaMaintained(tables: Iterable<string> = this.committed.keys()): void {
    this.requireCommitted();
    for (const table of tables) this.requireTable(table).schemaChanged = false;
  }

  private analysisDue(state: TableState): boolean {
    const difference = state.rowCount - state.analyzedSize;
    return (
      (state.analyzedSize > 0 && state.rowCount === 0) ||
      (difference >= 256 && state.rowCount >= 2 * state.analyzedSize) ||
      (difference <= -256 && state.rowCount <= state.analyzedSize / 2) ||
      state.changes >= Math.max(1000, Math.ceil(state.analyzedSize * 0.25))
    );
  }

  private lookup(table: string): TableState | undefined {
    for (let index = this.transactions.length - 1; index >= 0; index--) {
      const state = this.transactions[index]!.get(table);
      if (state) return state;
    }
    return this.committed.get(table);
  }

  private requireTable(table: string): TableState {
    const state = this.lookup(table);
    if (!state) throw new Error(`SQLite maintenance table has not been seeded: ${table}`);
    return state;
  }

  private destination(): Map<string, TableState> {
    return this.transactions.at(-1) ?? this.committed;
  }

  private requireCommitted(): void {
    if (this.transactions.length) {
      throw new Error("SQLite statistics maintenance requires a committed transaction");
    }
  }

  private requireCount(count: number): void {
    if (!Number.isSafeInteger(count) || count < 0) {
      throw new Error("SQLite maintenance row counts must be nonnegative safe integers");
    }
  }
}
