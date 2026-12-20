import { afterAll, expect, it } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import { createFactSources, parseAndCompileProgram } from "@useverdict/language";
import { createPostgresCompiler } from "../compile.js";
import { createPostgresPolicyEvaluator } from "./evaluation.js";
import { testPostgresAdapter } from "../testing/adapter.js";

const db = new PGlite();
const adapter = testPostgresAdapter({
  query: (sql, values) => db.query<Record<string, unknown>>(sql, values),
});

afterAll(async () => {
  await db.close();
});

it("lowers timestamptz:s and timestamptz:ms comparisons, projections, out-of-range guards, and verifyTables", async () => {
  await db.exec(`
    CREATE TABLE leases (
      doc_id text NOT NULL,
      starts_at timestamptz NOT NULL,
      expires_at timestamptz NOT NULL
    );
    INSERT INTO leases VALUES
      ('doc-1', to_timestamp(1700000000), to_timestamp(1700003600)),
      ('doc-2', to_timestamp(1700000000.500), to_timestamp(1700000001.250));
  `);

  const source = `
    @database("postgres")
    @table("leases", doc_id: "text", starts_at: "timestamptz:s", expires_at: "timestamptz:s")
    declare lease_s(Document, int, int);
    @table("leases", doc_id: "text", starts_at: "timestamptz:ms", expires_at: "timestamptz:ms")
    declare lease_ms(Document, int, int);
    active_s(d, now) if lease_s(d, s, e) and s <= now and now < e;
    valid_window(d) if lease_s(d, s, e) and s < e;
    active_ms(d, now) if lease_ms(d, s, e) and s <= now and now < e;
  `;
  const compiled = parseAndCompileProgram(source);
  const sources = createFactSources(compiled, "postgres");
  const compiler = createPostgresCompiler({ rules: compiled.clauses }, { sources });
  const evaluator = createPostgresPolicyEvaluator(
    { rules: compiled.clauses },
    { sources, adapter },
  );

  await expect(evaluator.verifyTables()).resolves.toBeUndefined();

  // SARGable to_timestamp comparison against epoch seconds bind.
  const [checkStmt] = compiler.compile(
    {
      name: "active_s",
      terms: [
        { kind: "identity", type: "Document", id: "doc-1" },
        { kind: "constant", value: 1700001000 },
      ],
    },
    { result: "check" },
  ).statements;
  expect(checkStmt.sql).toContain("to_timestamp(");
  expect(checkStmt.sql).toContain("'-infinity'::timestamptz");

  expect(
    await evaluator.check({
      name: "active_s",
      terms: [
        { kind: "identity", type: "Document", id: "doc-1" },
        { kind: "constant", value: 1700001000 },
      ],
    }),
  ).toBe(true);
  // Out-of-range epoch ordering uses infinities cleanly without PostgreSQL overflow.
  expect(
    await evaluator.check({
      name: "active_s",
      terms: [
        { kind: "identity", type: "Document", id: "doc-1" },
        { kind: "constant", value: 9223372036854775807n },
      ],
    }),
  ).toBe(false);
  // Native column-to-column timestamp comparison stays native without epoch extraction.
  const [colStmt] = compiler.compile(
    {
      name: "valid_window",
      terms: [{ kind: "identity", type: "Document", id: "doc-1" }],
    },
    { result: "check" },
  ).statements;
  expect(colStmt.sql).toContain(" < ");
  expect(colStmt.sql).not.toContain("EXTRACT(EPOCH");
  expect(
    await evaluator.check({
      name: "valid_window",
      terms: [{ kind: "identity", type: "Document", id: "doc-1" }],
    }),
  ).toBe(true);

  // Millisecond resolution comparison and epoch projection.
  expect(
    await evaluator.check({
      name: "active_ms",
      terms: [
        { kind: "identity", type: "Document", id: "doc-2" },
        { kind: "constant", value: 1700000000750n },
      ],
    }),
  ).toBe(true);
  const projected = await evaluator.query({
    name: "lease_ms",
    terms: [
      { kind: "identity", type: "Document", id: "doc-2" },
      { kind: "variable", name: "starts" },
      { kind: "variable", name: "ends" },
    ],
  });
  expect(projected).toEqual([
    {
      starts: { kind: "constant", value: 1700000000500 },
      ends: { kind: "constant", value: 1700000001250 },
    },
  ]);
});
