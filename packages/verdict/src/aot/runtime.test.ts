import type { PostgresAdapter } from "@useverdict/postgres/adapters";
import { PGlite } from "@electric-sql/pglite";
import { expect, it, vi } from "vitest";
import {
  execCheck,
  execFilter,
  execRead,
  composeSqlFragment,
  verifyTables,
  TableVerificationError,
} from "./index.js";

vi.setConfig({ testTimeout: 60000 });

it("returns a static denial without issuing a query", async () => {
  const session = { query: vi.fn(async () => ({ rows: [{ result: false }] })) };
  const template = {
    sql: "SELECT FALSE AS result",
    parameterOrigins: [],
    comparisonValidation: false,
  };
  expect(await execCheck(session, template, [])).toBe(false);
  expect(session.query).not.toHaveBeenCalled();
});

it("filters distinct candidates in one statement while retaining input duplicates", async () => {
  const db = new PGlite();
  const statements: string[] = [];
  const session = {
    async query(sql: string, args: unknown[]) {
      statements.push(sql);
      return db.query<Record<string, unknown>>(sql, args);
    },
  };
  try {
    const template = {
      sql: "SELECT id AS result FROM unnest($1::text[]) AS id WHERE id <> 'b'",
      parameterOrigins: ["ids"],
      comparisonValidation: false,
    };
    expect(
      await execFilter(session, ["a", "b", "a"], 2, (s, ids) =>
        execRead(s, template, [ids], (row) => String(row.result)),
      ),
    ).toEqual(["a", "a"]);
    expect(statements).toEqual([template.sql]);
    expect(
      await execCheck(
        session,
        { sql: "SELECT true AS result", parameterOrigins: [], comparisonValidation: false },
        [],
      ),
    ).toBe(true);
  } finally {
    await db.close();
  }
});

it("composes repeated parameter slots and quotes outer references", () => {
  expect(
    composeSqlFragment(
      {
        chunks: ["", " = ", " OR ", " IS NULL"],
        slots: [
          { kind: "column", index: 0 },
          { kind: "parameter", index: 0 },
          { kind: "parameter", index: 0 },
        ],
        parameterOrigins: ["id"],
        physicalType: "text",
      },
      ["a"],
      { columns: ["d.id"], startParameter: 4 },
    ),
  ).toMatchObject({ sql: '"d"."id" = $4 OR $4 IS NULL', parameters: ["a"], nextParameter: 5 });
});

it("validates guarded results, exact integers, and overflow", async () => {
  const db = new PGlite();
  try {
    const session = {
      query: (sql: string, args: unknown[]) => db.query<Record<string, unknown>>(sql, args),
    };
    const template = {
      sql: "SELECT false AS invalid_identity_operand, true AS found, '9223372036854775807' AS result UNION ALL SELECT false, true, '1'",
      parameterOrigins: [],
      comparisonValidation: true,
    };
    const { decodeInteger, QueryLimitExceededError } = await import("./index.js");
    expect(
      await execRead(session, template, [], (row, mode) => decodeInteger(row.result, mode), {
        limit: 1,
        overflow: "truncate",
      }),
    ).toEqual({ values: [9223372036854775807n], truncated: true });
    await expect(
      execRead(session, template, [], (row) => row.result, { limit: 1 }),
    ).rejects.toBeInstanceOf(QueryLimitExceededError);
    await expect(
      execCheck(
        session,
        {
          ...template,
          sql: "SELECT true AS invalid_identity_operand, false AS found, false AS result",
        },
        [],
      ),
    ).rejects.toThrow(/identity operand/);
  } finally {
    await db.close();
  }
});

it("uses one snapshot and savepoints for multiple distinct candidate chunks", async () => {
  const db = new PGlite();
  const statements: string[] = [];
  const executor = {
    connection: "dedicated" as const,
    async query(sql: string, values: unknown[]) {
      statements.push(sql);
      return db.query<Record<string, unknown>>(sql, values);
    },
  };
  const adapter: PostgresAdapter<never, never> = {
    async withConnection(_selection, operation) {
      return operation({ executor, transaction: false });
    },
    async transaction(_selection, operation) {
      await executor.query("BEGIN", []);
      try {
        const value = await operation({ sql: executor, tx: undefined as never });
        await executor.query("COMMIT", []);
        return value;
      } catch (error) {
        await executor.query("ROLLBACK", []);
        throw error;
      }
    },
  };
  const template = {
    sql: "SELECT id AS result FROM unnest($1::text[]) AS id WHERE id <> 'b'",
    parameterOrigins: ["ids"],
    comparisonValidation: false,
  };
  try {
    expect(
      await execFilter(adapter, ["a", "b", "c", "a"], 2, (s, ids) =>
        execRead(s, template, [ids], (row) => String(row.result)),
      ),
    ).toEqual(["a", "c", "a"]);
    expect(statements).toEqual([
      "BEGIN",
      "SET TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY",
      "SAVEPOINT verdict_filter_chunk",
      template.sql,
      "RELEASE SAVEPOINT verdict_filter_chunk",
      "SAVEPOINT verdict_filter_chunk",
      template.sql,
      "RELEASE SAVEPOINT verdict_filter_chunk",
      "COMMIT",
    ]);
  } finally {
    await db.close();
  }
});

it("checks generated catalog metadata for filter and mapped columns", async () => {
  const db = new PGlite();
  try {
    await db.exec("CREATE TABLE docs (id text, active boolean)");
    const session = {
      query: (sql: string, values: unknown[]) => db.query<Record<string, unknown>>(sql, values),
    };
    const table = {
      schema: "",
      table: "docs",
      columns: [{ column: "id", physicalType: "text" }],
      whereColumns: [{ column: "active", allowedTypes: ["bool"], deterministic: false }],
      whereSql: "active = true",
    };
    await expect(verifyTables(session, [table])).resolves.toBeUndefined();
    await expect(
      verifyTables(session, [
        {
          ...table,
          whereColumns: [{ column: "active", allowedTypes: ["text"], deterministic: true }],
        },
      ]),
    ).rejects.toBeInstanceOf(TableVerificationError);
  } finally {
    await db.close();
  }
});
