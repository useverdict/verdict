import { TableVerificationError } from "@useverdict/engine";
import type { TableMismatchIssue } from "@useverdict/engine";
import { identifier } from "./config.js";
import type { PostgresFactSource } from "./config.js";
import { isolatePostgresStatements } from "../adapters/lifecycle.js";
import type { PostgresSavepointSession } from "../adapters/types.js";

/**
 * Check mapped PostgreSQL relations through the selected session without acquiring connections.
 * @param sources Captured physical mappings and type expectations.
 * @param session Session used to read the PostgreSQL catalog.
 * @param inTransaction Whether to isolate permission probes in savepoints.
 * @returns Resolves when every mapped projection is compatible.
 * @throws {TableVerificationError} If a mapped table, view, or column fails verification.
 */
export async function verifyPostgresTables(
  sources: readonly PostgresFactSource[],
  session: PostgresSavepointSession,
  inTransaction: boolean,
): Promise<void> {
  const probeSession = inTransaction
    ? isolatePostgresStatements(session, "verdict_schema_probe")
    : session;
  const issues: TableMismatchIssue[] = [];
  for (const source of sources) {
    const base = { predicate: source.predicate, schema: source.schema, table: source.table };
    const relation = `${identifier(source.schema)}.${identifier(source.table)}`;
    const { rows } = await session.query(
      `SELECT a.attname AS column, t.typname AS type, c.relkind AS relation_kind, coll.collisdeterministic AS deterministic FROM pg_class c JOIN pg_attribute a ON a.attrelid=c.oid JOIN pg_type t ON t.oid=a.atttypid LEFT JOIN pg_collation coll ON coll.oid=a.attcollation WHERE c.oid=to_regclass($1) AND a.attnum>0 AND NOT a.attisdropped`,
      [relation],
    );
    if (!rows.length) {
      issues.push({
        ...base,
        kind: "missing-relation",
        expected: "readable table or view",
        actual: null,
        message: `Missing table or view ${relation}`,
      });
      continue;
    }
    if (rows.some((row) => !["r", "p", "v", "m", "f"].includes(String(row.relation_kind)))) {
      issues.push({
        ...base,
        kind: "unreadable-relation",
        expected: "table or view",
        actual: String(rows[0].relation_kind),
        message: `Expected a readable table or view at ${relation}`,
      });
      continue;
    }
    for (const term of source.terms) {
      const column = rows.find((row) => row.column === term.column);
      const expected = (
        { text: "text", uuid: "uuid", integer: "int4", bigint: "int8", boolean: "bool" } as const
      )[term.physicalType];
      if (!column)
        issues.push({
          ...base,
          column: term.column,
          kind: "missing-column",
          expected,
          actual: null,
          message: `Missing column ${relation}.${term.column}`,
        });
      else if (column.type !== expected)
        issues.push({
          ...base,
          column: term.column,
          kind: "type-mismatch",
          expected,
          actual: String(column.type),
          message: `Column ${relation}.${term.column} needs ${expected}, got ${column.type}`,
        });
      else if (expected === "text" && column.deterministic !== true)
        issues.push({
          ...base,
          column: term.column,
          kind: "non-deterministic-collation",
          expected: "deterministic",
          actual: String(column.deterministic),
          message: `Column ${relation}.${term.column} requires deterministic collation`,
        });
    }
    if (source.terms.some((term) => !rows.some((row) => row.column === term.column))) continue;
    try {
      await probeSession.query(
        `SELECT ${source.terms.map((t) => identifier(t.column)).join(", ")} FROM ${relation} LIMIT 0`,
        [],
      );
    } catch (error) {
      if ((error as { code?: string }).code !== "42501") throw error;
      issues.push({
        ...base,
        kind: "unreadable-relation",
        expected: "readable",
        actual: String(error),
        message: `Cannot read ${relation}`,
      });
    }
  }
  if (issues.length) throw new TableVerificationError(issues);
}
