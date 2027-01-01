import { afterAll, expect, test } from "vitest";
import { column, createClient, identity, wildcard } from "@useverdict/verdict";
import { createPostgresCompiler } from "@useverdict/postgres/compile";
import { createPostgresBackend } from "@useverdict/postgres";
import { createCompilationFixture } from "../../run.js";
import { captureCompiledSql, expectBindings } from "../../sql-assertions.js";
import { loadFixture, selectFacts } from "../../suites.js";
import { observingPostgresAdapter, openPostgresDatabase } from "../../postgres-fixture.js";
import { formatSqlForSnapshot, sqlSnapshotPath } from "../../sql-target.js";
import type { Statement } from "../../sql-target.js";

const definition = { target: "embedded-postgres", datasets: { base: "base.vd" } } as const;
const queries = createCompilationFixture(import.meta.url, definition, { datasets: ["base"] });
const { rules } = loadFixture(import.meta.url, definition);
const sqlite = createCompilationFixture(
  import.meta.url,
  { ...definition, target: "sqlite-split", rules },
  { datasets: ["base"] },
);
afterAll(sqlite.close);
afterAll(queries.close);

async function snapshot(name: string, statements: readonly Statement[], fixture = queries) {
  const target = fixture.sqlCase(name);
  await expect(formatSqlForSnapshot(target.target, statements)).toMatchFileSnapshot(
    sqlSnapshotPath(target),
  );
}

const user = identity("User", "alice");
const documents = ["first", "second", "third"].map((id) => identity("Document", id));
const accepted = documents.slice(0, 2);

function expectFold(statements: readonly Statement[]) {
  const sql = statements.map((s) => s.sql).join(" ");
  expect(sql).toMatch(/"role" = 'admin' OR .*"role" = 'editor'/);
  expect(sql.match(/"project_roles"/g)).toHaveLength(1);
  expect(sql.match(/"project_documents"/g)).toHaveLength(1);
  expect(sql).not.toMatch(/UNION ALL|OR EXISTS/);
  expect(sql).not.toContain("WITH");
}

test("checks each role alternative in a multi-table helper", async () => {
  const query = "can_edit(User:alice, Document:first)";
  expect(await queries.client.check(query)).toBe(true);
  const { statements, runtimeMatch } = await captureCompiledSql(queries, query, {
    result: "check",
  });
  expect(runtimeMatch).toBe(true);
  expect(statements[0].sql).toMatch(/"role" = 'admin'[\s\S]*OR EXISTS[\s\S]*"role" = 'editor'/);
  await snapshot("check", statements);
});

test("executes authorization and composed SQL over the same role alternatives", async () => {
  const fixture = loadFixture(import.meta.url, definition);
  if (!fixture.postgres || !fixture.program) throw new Error("Missing PostgreSQL fixture");
  const sources = fixture.postgres.sources;
  const db = await openPostgresDatabase(sources, selectFacts(fixture, ["base"]));
  const statements: Statement[] = [];
  try {
    const program = fixture.program;
    const compiler = createPostgresCompiler(
      { rules: fixture.rules },
      { sources, defensiveCollation: true },
    );
    const [mapped] = compiler.compile(
      { name: "readable_document", terms: [user, documents[0]] },
      { result: "check" },
    ).statements;
    expect(mapped.sql).toContain(`"role" COLLATE "C" IN ('admin', 'editor''s')`);
    expect((await db.query(mapped.sql, [...mapped.parameters])).rows).toEqual([{ result: true }]);
    await snapshot("mapped-check", [mapped]);

    const client = createClient({
      profile: "authorization",
      program,
      backend: createPostgresBackend({
        sources,
        adapter: observingPostgresAdapter(db, statements),
        defensiveCollation: true,
      }),
    });
    expect(await client.authorize(user, "edit", documents[0])).toBe(true);
    expect(statements[0].sql).toMatch(/"role" = 'admin'[\s\S]*OR EXISTS[\s\S]*"role" = 'editor'/);
    expect(statements[0].sql.match(/EXISTS \(/g)).toHaveLength(3);
    await snapshot("authorize", statements);
    statements.length = 0;
    expect(await client.filter(user, "edit", documents)).toEqual(accepted);
    expectFold(statements);
    await snapshot("filter", statements);
    statements.length = 0;
    expect(await client.enumerate(user, "edit", wildcard("Document"))).toEqual(new Set(accepted));
    expect(statements[0].sql).toMatch(/"role" = 'admin'\s+UNION\s+[\s\S]*"role" = 'editor'/);
    await snapshot("enumerate", statements);
    const probe = client.sql.isAuthorized(user, "edit", column("d.document_id", "Document"), {
      correlated: true,
    });
    expect(probe.sql.match(/EXISTS \(/g)).toHaveLength(3);
    const ids = client.sql.authorizedIds(user, "edit", wildcard("Document"));
    for (const [name, fragment, sql] of [
      [
        "is-authorized",
        probe,
        `SELECT document_id AS value FROM project_documents d WHERE ${probe.sql}`,
      ],
      ["authorized-ids", ids, ids.sql],
    ] as const) {
      const { rows } = await db.query<{ value: string }>(sql, [...fragment.parameters]);
      expect(rows.map((row) => row.value).sort()).toEqual(["first", "second"]);
      expect(fragment.sql).toMatch(/"role" = 'admin'[\s\S]*"role" = 'editor'/);
      expect(fragment.sql).toMatch(/"role" = 'admin'[\s\S]*"role" = 'editor'/);
      await snapshot(name, [fragment]);
    }
  } finally {
    await db.close();
  }
});

const boundaries = [
  ["negation", "conditional(User:alice, document)", "document", ["first", "first"]],
  ["paired", "paired(project)", "project", ["alpha", "beta"]],
  ["mixed-tags", "mixed(User:alice, project)", "project", ["delta", "epsilon"]],
  [
    "repeated",
    "duplicate_grants(User:alice, document)",
    "document",
    ["first", "first", "first", "second"],
  ],
] as const;
for (const fixture of [queries, sqlite]) {
  test.each(boundaries)(
    `${fixture.sqlCase("check").target} %s preserves independent alternatives`,
    async (name, query, variable, expected) => {
      const rows = await fixture.client.query(query);
      expectBindings(
        rows,
        expected.map((id) => ({
          [variable]: identity(variable === "document" ? "Document" : "Project", id),
        })),
      );
      const { statements, runtimeMatch } = await captureCompiledSql(fixture, query, {
        result: "bindings",
      });
      expect(runtimeMatch).toBe(true);
      expect(statements[0].sql).not.toMatch(/ IN \([^)]*(?:admin|editor|\?)/);
      expect(statements[0].sql).toMatch(/VALUES|UNION ALL/);
      await snapshot(name, statements, fixture);
    },
  );
}

test("retains distinct mapped role matches after projecting away the role", async () => {
  const query = "readable_document(User:alice, document)";
  expectBindings(await queries.client.query(query), [
    { document: documents[0] },
    { document: documents[0] },
  ]);
  const { statements, runtimeMatch } = await captureCompiledSql(queries, query, {
    result: "bindings",
  });
  expect(runtimeMatch).toBe(true);
  expect(statements[0].sql).toContain(`IN ('admin'::text, 'editor''s'::text)`);
  expect(statements[0].sql).not.toContain("UNION ALL");
  await snapshot("mapped-bindings", statements);
});

test("SQLite checks and enumerates the shared role filter", async () => {
  const check = "can_edit(User:alice, Document:first)";

  const bindings = "can_edit(User:alice, document)";

  for (const [name, query, result] of [
    ["check", check, "check"],
    ["bindings", bindings, "bindings"],
  ] as const) {
    if (result === "check") expect(await sqlite.client.check(query)).toBe(true);
    else
      expectBindings(await sqlite.client.query(query), [
        { document: documents[0] },
        { document: documents[0] },
        { document: documents[1] },
      ]);
    const { statements, runtimeMatch } = await captureCompiledSql(sqlite, query, { result });
    expect(runtimeMatch).toBe(true);
    expect(statements[0].sql).toContain(" IN ('admin', 'editor')");
    expect(statements[0].parameters).toHaveLength(result === "check" ? 2 : 1);
    expect(statements[0].sql).not.toContain("UNION ALL");
    await snapshot(name, statements, sqlite);
  }
});
