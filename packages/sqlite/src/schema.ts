import { whereColumns } from "@useverdict/engine/internal";
import { TableVerificationError } from "@useverdict/engine";
import type { TableMismatchIssue } from "@useverdict/engine";
import type { SqliteFactSource, SqliteAdapter, SqliteAdapterAsync } from "./source.js";

/**
 * Verify mapped SQLite columns through the same connection used for evaluation.
 * @param adapter Caller-owned synchronous database execution.
 * @param sources Captured physical mappings.
 * @returns Nothing when every mapped projection is compatible.
 * @throws {TableVerificationError} If a mapped table, view, or column fails verification.
 */
export function verifySqliteTables(
  adapter: SqliteAdapter,
  sources: readonly SqliteFactSource[],
): void {
  const issues: TableMismatchIssue[] = [];
  for (const group of groupSources(sources)) {
    const source = group[0];
    const rows = adapter.query(
      `PRAGMA ${quote(source.schema ?? "main")}.table_xinfo(${quote(source.table)})`,
    );
    for (const mapping of group) inspect(mapping, rows, issues);
    if (!rows.length) continue;
    if (
      group.some((mapping) =>
        columns(mapping).some((term) => !rows.some((row) => row.name === term.column)),
      )
    )
      continue;
    try {
      adapter.query(projection(group));
    } catch (error) {
      for (const mapping of group) unreadable(mapping, error, issues);
    }
  }
  if (issues.length) throw new TableVerificationError(issues);
}
/**
 * Async verification retains adapter ownership and never opens another connection.
 * @param adapter Caller-owned asynchronous database execution.
 * @param sources Captured physical mappings.
 * @returns Resolves when every mapped projection is compatible.
 * @throws {TableVerificationError} If a mapped table, view, or column fails verification.
 */
export async function verifySqliteTablesAsync(
  adapter: SqliteAdapterAsync,
  sources: readonly SqliteFactSource[],
): Promise<void> {
  const issues: TableMismatchIssue[] = [];
  for (const group of groupSources(sources)) {
    const source = group[0];
    const rows = await adapter.query(
      `PRAGMA ${quote(source.schema ?? "main")}.table_xinfo(${quote(source.table)})`,
    );
    for (const mapping of group) inspect(mapping, rows, issues);
    if (!rows.length) continue;
    if (
      group.some((mapping) =>
        columns(mapping).some((term) => !rows.some((row) => row.name === term.column)),
      )
    )
      continue;
    try {
      await adapter.query(projection(group));
    } catch (error) {
      for (const mapping of group) unreadable(mapping, error, issues);
    }
  }
  if (issues.length) throw new TableVerificationError(issues);
}
function columns(source: SqliteFactSource) {
  return [
    ...source.terms.map((term) => ({
      column: term.column,
      type:
        term.physicalType ??
        (term.type.kind === "identity" || term.type.valueType === "string"
          ? "text"
          : term.type.valueType === "number"
            ? "integer"
            : "boolean"),
    })),
    ...whereColumns(source.where),
  ];
}
function inspect(
  source: SqliteFactSource,
  rows: Record<string, unknown>[],
  issues: TableMismatchIssue[],
): void {
  const base = {
    predicate: source.predicate,
    schema: source.schema ?? "main",
    table: source.table,
  };
  if (!rows.length) {
    issues.push({
      ...base,
      kind: "missing-relation",
      expected: "readable table or view",
      actual: null,
      message: `Missing table or view ${source.table}`,
    });
    return;
  }
  for (const term of columns(source)) {
    const column = rows.find((row) => row.name === term.column);
    if (!column) {
      issues.push({
        ...base,
        column: term.column,
        kind: "missing-column",
        expected: term.column,
        actual: null,
        message: `Missing column ${source.table}.${term.column}`,
      });
      continue;
    }
    const declared = String(column.type ?? "").toUpperCase();
    const expected = term.type;
    if (expected === "any") continue;
    // Views can omit declared types. Their zero-row projection verifies expansion and column names.
    if (!declared) continue;
    const valid =
      expected === "text"
        ? /CHAR|CLOB|TEXT/.test(declared) && !declared.includes("INT")
        : expected === "boolean"
          ? /BOOL|INT/.test(declared)
          : declared.includes("INT");
    if (!valid)
      issues.push({
        ...base,
        column: term.column,
        kind: "type-mismatch",
        expected,
        actual: declared,
        message: `Column ${source.table}.${term.column} needs ${expected}, got ${declared}`,
      });
  }
}
function unreadable(source: SqliteFactSource, error: unknown, issues: TableMismatchIssue[]): void {
  if (
    !(error instanceof Error) ||
    !/no such (table|column)|not authorized|permission/i.test(error.message)
  )
    throw error;
  issues.push({
    predicate: source.predicate,
    schema: source.schema ?? "main",
    table: source.table,
    kind: "unreadable-relation",
    expected: "readable projection",
    actual: error.message,
    message: error.message,
  });
}
function projection(group: readonly SqliteFactSource[]): string {
  const source = group[0];
  return `SELECT ${[...new Set(group.flatMap((mapping) => columns(mapping).map((t) => quote(t.column))))].join(", ")} FROM ${quote(source.schema ?? "main")}.${quote(source.table)} LIMIT 0`;
}
function quote(value: string): string {
  return '"' + value.replaceAll('"', '""') + '"';
}

/** Group projections by physical relation while retaining every logical mapping for diagnostics. */
function groupSources(sources: readonly SqliteFactSource[]): SqliteFactSource[][] {
  const groups = new Map<string, SqliteFactSource[]>();
  for (const source of sources) {
    const key = JSON.stringify([source.schema ?? "main", source.table]);
    const group = groups.get(key) ?? [];
    group.push(source);
    groups.set(key, group);
  }
  return [...groups.values()];
}
