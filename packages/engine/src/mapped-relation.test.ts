import { DatabaseSync } from "node:sqlite";
import { expect, it } from "vitest";
import { createSqliteProgramEvaluation } from "./sql-engine.js";
import { readSqliteCapabilities } from "./store/sqlite-capabilities.js";
import type { SQLiteAdapter } from "./store/adapter.js";

it("evaluates backend-owned derived fact relations with context and evidence", () => {
  const db = new DatabaseSync(":memory:");
  const adapter = {
    query: (sql: string, ...values: unknown[]) => db.prepare(sql).all(...values),
  } as SQLiteAdapter;
  const layout = {
    kind: "split-table" as const,
    tables: [
      {
        predicate: { name: "role", arity: 1 },
        table: "not_a_managed_table",
        sql: "SELECT 1 AS t0, 'reader' AS v0",
        factIdColumn: null,
        terms: [{ typeCode: "t0", val: "v0" }],
      },
    ],
  };
  const capabilities = {
    ...readSqliteCapabilities(adapter, layout),
    identityCodec: {
      encoding: "compact-v1" as const,
      allocationVersion: 1 as const,
      nextCode: 16,
      entries: [],
    },
  };
  const program = createSqliteProgramEvaluation(
    { rules: [] },
    {
      adapter,
      getCapabilities: () => capabilities,
    },
  );
  const query = { name: "role", terms: [{ kind: "constant" as const, value: "reader" }] };
  try {
    expect(program.check(query)).toBe(true);
    expect(program.prove(query).result).toBe(true);
    expect(
      program.query(
        { name: "role", terms: [{ kind: "variable", name: "r" }] },
        {
          contextFacts: [{ name: "role", terms: [{ kind: "constant", value: "admin" }] }],
        },
      ),
    ).toEqual(
      expect.arrayContaining([
        { r: { kind: "constant", value: "reader" } },
        { r: { kind: "constant", value: "admin" } },
      ]),
    );
  } finally {
    db.close();
  }
});
