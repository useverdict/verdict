import { expect, it } from "vitest";
import { DatabaseSync } from "node:sqlite";
import { createSqliteCompiler } from "./compile.js";
import { createSqliteSource, createSqliteBackend } from "./index.js";
import type { SqliteFactSource } from "./index.js";
import { createNodeSqliteAdapter } from "./node.js";
import type { ProgramDefinition, BoundQuery } from "@useverdict/engine";
import type { CompilationOptions } from "@useverdict/engine/internal";

it("compiles mapped SQLite with concrete context and runtime inputs without an adapter", () => {
  const definition: ProgramDefinition = {
    rules: [
      {
        head: { name: "allowed", terms: [{ kind: "variable", name: "u" }] },
        body: {
          kind: "and",
          conditions: [
            {
              kind: "predicate",
              predicate: { name: "member", terms: [{ kind: "variable", name: "u" }] },
            },
            {
              kind: "predicate",
              predicate: { name: "request", terms: [{ kind: "runtime", name: "actor" }] },
            },
          ],
        },
      },
    ],
  };
  const sources: SqliteFactSource[] = [
    {
      predicate: "member",
      table: "members",
      terms: [{ column: "user_id", type: { kind: "identity", type: "User" } }],
    },
  ];
  const query: BoundQuery = {
    name: "allowed",
    terms: [{ kind: "identity", type: "User", id: "alice" }],
  };
  const options: CompilationOptions = {
    result: "check",
    contextFacts: [{ name: "request", terms: [{ kind: "identity", type: "User", id: "alice" }] }],
    runtimeBindings: { actor: { kind: "identity", type: "User", id: "alice" } },
  };
  const output = createSqliteCompiler(definition, { sources }).compile(query, options);
  expect(output.statements[0].sql).toContain('"members"');
  expect(output.statements[0].parameters).toContain("alice");
  expect(output.target).not.toHaveProperty("schemaRevision");
  using database = new DatabaseSync(":memory:");
  database.exec("CREATE TABLE members (user_id TEXT); INSERT INTO members VALUES ('alice')");
  const actual = createNodeSqliteAdapter(database);
  const statements: { sql: string; parameters: unknown[] }[] = [];
  const source = createSqliteSource({
    sources,
    adapter: {
      query(sql, ...parameters) {
        statements.push({ sql, parameters });
        return actual.query(sql, ...parameters);
      },
    },
  });
  const live = createSqliteCompiler(definition, {
    getCapabilities: source.getCapabilities,
  }).compile(query, options);
  expect(live.statements).toEqual(output.statements);
  const evaluator = createSqliteBackend(source).evaluator.createProgram(definition);
  expect(evaluator.check(query, options)).toBe(true);
  expect(statements.at(-1)).toEqual({
    sql: live.statements[0].sql,
    parameters: live.statements[0].parameters,
  });
});
