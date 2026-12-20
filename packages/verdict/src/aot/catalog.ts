import { isolatePostgresStatements } from "@useverdict/postgres/adapters";
import type {
  PostgresBoundSession,
  PostgresConnectionSelection,
} from "@useverdict/postgres/adapters";
import type { AotExecution } from "./runtime.js";

export interface AotColumn {
  readonly column: string;
  readonly physicalType: string;
}
export interface AotWhereColumn {
  readonly column: string;
  readonly allowedTypes: readonly string[];
  readonly deterministic: boolean;
}
export interface AotTable {
  readonly schema: string;
  readonly table: string;
  readonly columns: readonly AotColumn[];
  readonly whereColumns?: readonly AotWhereColumn[];
  readonly whereSql?: string;
}
export interface TableMismatchIssue {
  readonly kind:
    | "missing-relation"
    | "missing-column"
    | "type-mismatch"
    | "non-deterministic-collation"
    | "unreadable-relation";
  readonly relation: string;
  readonly column?: string;
  readonly expected?: string;
  readonly actual?: string;
}

/** Collects all incompatible application table mappings. */
export class TableVerificationError extends Error {
  constructor(readonly issues: readonly TableMismatchIssue[]) {
    super(`PostgreSQL tables and views have ${issues.length} mapping mismatches`);
    this.name = "TableVerificationError";
  }
}

/** Checks mapped and filter columns, collation, and SELECT permissions without compiling policy. */
export async function verifyTables<C, T>(
  adapter: AotExecution<C, T>,
  tables: readonly AotTable[],
  selection: PostgresConnectionSelection<C, T> = {},
): Promise<void> {
  if ("query" in adapter) return verify(adapter, adapter, tables);
  return adapter.withConnection(selection, ({ executor, transaction }) =>
    verify(
      executor,
      transaction ? isolatePostgresStatements(executor, "verdict_schema_probe") : executor,
      tables,
    ),
  );
}

/** Verifies catalog metadata and a zero-row SELECT for each compatible relation. */
async function verify(
  session: PostgresBoundSession,
  probe: PostgresBoundSession,
  tables: readonly AotTable[],
): Promise<void> {
  const issues: TableMismatchIssue[] = [];
  for (const table of tables) {
    const relation = [table.schema, table.table].filter(Boolean).map(quote).join(".");
    const { rows } = await session.query(
      `SELECT c.relkind AS kind, a.attname AS column, t.typname AS type,
      COALESCE(coll.collisdeterministic, TRUE) AS deterministic,
      pg_catalog.has_schema_privilege(c.relnamespace, 'USAGE') AND
      COALESCE(pg_catalog.has_column_privilege(c.oid, a.attnum, 'SELECT'), FALSE) AS readable
      FROM pg_catalog.pg_class c
      LEFT JOIN pg_catalog.pg_attribute a ON a.attrelid=c.oid AND a.attnum>0 AND NOT a.attisdropped
      LEFT JOIN pg_catalog.pg_type t ON t.oid=a.atttypid
      LEFT JOIN pg_catalog.pg_collation coll ON coll.oid=a.attcollation
      WHERE c.oid=pg_catalog.to_regclass($1)`,
      [relation],
    );
    if (!rows.length || !["r", "p", "v", "m", "f"].includes(String(rows[0].kind))) {
      issues.push({ kind: "missing-relation", relation });
      continue;
    }
    const start = issues.length;
    const checks = [
      ...table.columns.map((column) => {
        const type =
          (
            {
              integer: "int4",
              bigint: "int8",
              boolean: "bool",
              varchar: "text",
              "timestamptz:s": "timestamptz",
              "timestamptz:ms": "timestamptz",
            } as Record<string, string>
          )[column.physicalType] ?? column.physicalType;
        return {
          column: column.column,
          allowedTypes: type === "text" ? ["text", "varchar"] : [type],
          deterministic: type === "text",
        };
      }),
      ...(table.whereColumns ?? []),
    ];
    const readable = new Set<string>();
    let denied = false;
    for (const check of checks) {
      const row = rows.find((row) => row.column === check.column);
      const detail = {
        relation,
        column: check.column,
        expected: check.allowedTypes.join(" or "),
        actual: String(row?.type ?? ""),
      };
      if (!row) issues.push({ kind: "missing-column", ...detail });
      else {
        if (check.allowedTypes.length && !check.allowedTypes.includes(String(row.type)))
          issues.push({ kind: "type-mismatch", ...detail });
        else if (check.deterministic && row.deterministic !== true)
          issues.push({ kind: "non-deterministic-collation", ...detail });
        denied ||= row.readable !== true;
        readable.add(quote(check.column));
      }
    }
    if (denied) issues.push({ kind: "unreadable-relation", relation });
    else if (readable.size && (!table.whereSql || issues.length === start)) {
      try {
        await probe.query(
          `SELECT ${[...readable].join(", ")} FROM ${relation}${table.whereSql ? ` WHERE (${table.whereSql})` : ""} LIMIT 0`,
          [],
        );
      } catch (error) {
        if ((error as { code?: string }).code !== "42501") throw error;
        issues.push({ kind: "unreadable-relation", relation });
      }
    }
  }
  if (issues.length) throw new TableVerificationError(issues);
}

/** Quotes one catalog identifier independently of its qualifiers. */
function quote(name: string): string {
  return '"' + name.replaceAll('"', '""') + '"';
}
