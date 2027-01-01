import { DatabaseSync, type SQLInputValue } from "node:sqlite";
import { isBoundQuery } from "@useverdict/engine";
import { PGlite } from "@electric-sql/pglite";
import { createFactSources, parseAndCompileProgram, parseQuery } from "@useverdict/language";
import { createPostgresCompiler } from "@useverdict/postgres/compile";
import { createSqliteCompiler } from "@useverdict/sqlite/compile";
import { createPostgresBackend } from "@useverdict/postgres";
import { createSqliteBackend, createSqliteSource } from "@useverdict/sqlite";
import { createNodeSqliteAdapter } from "@useverdict/sqlite/node";
import { expect, test } from "vitest";
import { observingPostgresAdapter } from "./postgres-fixture.js";

test.each(["postgres", "sqlite"] as const)(
  "contracts an outer walk over a cyclic closure on %s",
  async (dialect) => {
    const table = dialect === "postgres" ? "public.Verdict_Walk_0" : "Verdict_Walk_0";
    const policy = parseAndCompileProgram(`
    @database("${dialect}")
    @table("${table}", child: "text", parent: "text")
    declare edge(string, string);
    @table("grants", actor: "text", node: "text")
    declare grant(string, string);
    link(a, b) if edge(a, b);
    link(a, c) if edge(a, b) and link(b, c);
    access(u, x) if grant(u, x);
    access(u, x) if link(x, y) and access(u, y);
  `);
    const definition = { rules: policy.clauses };
    const compiler =
      dialect === "postgres"
        ? createPostgresCompiler(definition, { sources: createFactSources(policy, "postgres") })
        : createSqliteCompiler(definition, { sources: createFactSources(policy, "sqlite") });
    const statement = compiler.compile(parseQuery('access("alice", node)'), { result: "bindings" })
      .statements[0];
    const { sql, parameters } = statement;
    expect(sql).not.toContain("NOT MATERIALIZED");
    expect(sql).not.toMatch(/"verdict_walk_0"\s*\(/i);
    expect(sql.match(/"verdict_walk_\d+"\s*\(/g)).toHaveLength(1);
    const setup = `
    CREATE TABLE "Verdict_Walk_0"(child text, parent text);
    INSERT INTO "Verdict_Walk_0" VALUES ('a','b'), ('b','c'), ('c','b'), ('d','e');
    CREATE TABLE grants(actor text, node text);
    INSERT INTO grants VALUES ('alice','c'), ('bob','e');
  `;
    const db = dialect === "postgres" ? new PGlite() : new DatabaseSync(":memory:");
    try {
      await db.exec(setup);
      const statements: { sql: string; parameters: unknown[] }[] = [];
      const program =
        db instanceof PGlite
          ? createPostgresBackend({
              sources: createFactSources(policy, "postgres"),
              adapter: observingPostgresAdapter(db, statements),
            }).evaluator.createProgram(definition)
          : createSqliteBackend(
              createSqliteSource({
                sources: createFactSources(policy, "sqlite"),
                adapter: createNodeSqliteAdapter(db),
              }),
            ).evaluator.createProgram(definition);
      const query = parseQuery('access("alice", "a")');
      if (!isBoundQuery(query)) throw new Error("Expected a ground query");
      const proof = await program.prove(query);
      expect(proof.result).toBe(true);
      expect(proof.evidence).toBeTruthy();
      if (db instanceof PGlite) {
        const proofSql = statements.at(-1)!.sql;
        expect(proofSql.match(/"verdict_walk_\d+"\s*\(/g)).toHaveLength(2);
        expect(proofSql).not.toMatch(/"verdict_walk_0"\s*\(/i);
      }
      const rows =
        db instanceof PGlite
          ? (await db.query(sql, [...parameters])).rows
          : db.prepare(sql).all(...(parameters as SQLInputValue[]));
      expect(rows.map((row) => Object.values(row as object).at(-1)).sort()).toEqual([
        "a",
        "b",
        "c",
      ]);
    } finally {
      await db.close();
    }
  },
  30_000,
);

test.each(["postgres", "sqlite"] as const)("inlines a shared mapped input on %s", (dialect) => {
  const policy = parseAndCompileProgram(`
    @database("${dialect}")
    @table("input1", child: "text", parent: "text")
    @table("edges", child: "text", parent: "text")
    declare edge(string, string);
    pair(x, y) if edge(x, y) and edge(y, x);
  `);
  const definition = { rules: policy.clauses };
  const compiler =
    dialect === "postgres"
      ? createPostgresCompiler(definition, { sources: createFactSources(policy, "postgres") })
      : createSqliteCompiler(definition, { sources: createFactSources(policy, "sqlite") });
  const { sql } = compiler.compile(parseQuery('pair("a", "b")'), { result: "check" }).statements[0];
  expect(sql).toMatch(/WITH "mapped_source_\d+"\(/);
  expect(sql).not.toContain('WITH "input1"');
  expect(sql).toContain("AS NOT MATERIALIZED");
});
