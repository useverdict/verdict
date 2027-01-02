import { testPostgresAdapter } from "../testing/adapter.js";
import { expect, it } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import {
  composeAuthorizationRules,
  createFactSources,
  parseAndCompileProgram,
} from "@useverdict/language";
import { createPostgresCapabilities, createPostgresCompiler } from "../compile.js";
import { createPostgresProgramEvaluator } from "./evaluation.js";
import type { PostgresFactSource } from "./config.js";

it("binds Boolean query values through PostgreSQL's text parameter type", async () => {
  const db = new PGlite();
  const compiler = createPostgresCompiler(
    { rules: [] },
    {
      sources: [
        {
          predicate: "flag",
          schema: "public",
          table: "flags",
          terms: [
            {
              column: "value",
              type: { kind: "constant", valueType: "boolean" },
              physicalType: "boolean",
            },
          ],
        },
      ],
    },
  );
  try {
    await db.exec("CREATE TABLE flags (value boolean); INSERT INTO flags VALUES (true)");
    const [{ sql, parameters }] = compiler.compile(
      { name: "flag", terms: [{ kind: "constant", value: true }] },
      { result: "check" },
    ).statements;
    const { queryParams } = await db.describeQuery(sql);
    const textOid = 25;
    expect(queryParams.map(({ dataTypeID }) => dataTypeID)).toEqual([textOid]);
    expect((await db.query(sql, [...parameters])).rows).toEqual([{ result: true }]);
  } finally {
    await db.close();
  }
});

it("omits parameters from pruned negation without ordering comparisons", () => {
  const policy = parseAndCompileProgram(`
    @database("postgres")
    @table("owners", owner_id: "text") declare owner(user: User);
    @table("blocked", owner_id: "text") declare blocked(user: User);
    @context declare present(user: User);
    eligible(user) if owner(user) and user != User:bob and not blocked(user);
    allow(user) if eligible(user) and present(user);
  `);
  const compiler = createPostgresCompiler(
    { rules: policy.clauses },
    { sources: createFactSources(policy, "postgres") },
  );
  const { statements } = compiler.compile(
    { name: "allow", terms: [{ kind: "identity", type: "User", id: "alice" }] },
    { result: "check" },
  );
  expect(statements).toEqual([
    { sql: "SELECT FALSE AS result", parameters: [], parameterOrigins: [] },
  ]);
});

it("compiles native PostgreSQL mappings and rebinds values without a database adapter", async () => {
  const definition = { rules: [] };
  const sources: PostgresFactSource[] = [
    {
      predicate: "member",
      schema: "public",
      table: "members",
      terms: [
        { column: "user_id", type: { kind: "identity", type: "User" }, physicalType: "text" },
      ],
    },
  ];
  let target = createPostgresCapabilities({ sources });
  const compiler = createPostgresCompiler(definition, { getCapabilities: () => target });
  const query = (id: string) => ({
    name: "member",
    terms: [{ kind: "identity" as const, type: "User", id }],
  });
  const run = (id: string) => compiler.compile(query(id), { result: "check" });
  const first = run("alice"),
    second = run("bob");
  expect(first.statements[0].sql).toContain('"members"');
  expect(first.statements[0].sql).toBe(second.statements[0].sql);
  expect(first.statements[0].parameters).toContain("alice");
  expect(second.statements[0].parameters).toContain("bob");
  const evaluator = createPostgresProgramEvaluator(definition, {
    sources,
    adapter: testPostgresAdapter({
      async query(sql, parameters) {
        expect({ sql, parameters }).toEqual({
          sql: second.statements[0].sql,
          parameters: second.statements[0].parameters,
        });
        return { rows: [{ result: true }] };
      },
    }),
  });
  await expect(evaluator.check(query("bob"))).resolves.toBe(true);
  target = createPostgresCapabilities({ sources: [{ ...sources[0], table: "other_members" }] });
  expect(run("bob").statements[0].sql).toContain('"other_members"');
  target = createPostgresCapabilities({
    sources,
    limits: { maxParameters: 65535, maxSqlBytes: 1 },
  });
  expect(() => run("bob")).toThrow(expect.objectContaining({ code: "sql-length-limit-exceeded" }));
});

it("falls back when a mapped resource walk cannot fit the bind budget", () => {
  const policy = parseAndCompileProgram(`
    @database("postgres")
    @table("grants", actor: "text", node: "text") declare grant(actor: User, node: Document);
    @table("edges", child: "text", parent: "text") declare edge(child: Document, parent: Document);
    @table("blocks", actor: "text", node: "text") declare blocked(actor: User, node: Document);
    reachable(a, n) if grant(a, n);
    reachable(a, n) if edge(n, parent) and reachable(a, parent);
    allow(a, "read", n) if reachable(a, n);
    deny(a, "read", n) if blocked(a, n);
  `);
  const compiler = createPostgresCompiler(
    { rules: composeAuthorizationRules(policy.clauses) },
    {
      sources: createFactSources(policy, "postgres"),
      limits: { maxParameters: 3, maxSqlBytes: 32_000 },
    },
  );
  const { statements } = compiler.compile(
    {
      name: "authorize",
      terms: [
        { kind: "identity", type: "User", id: "alice" },
        { kind: "constant", value: "read" },
        { kind: "variable", qualifier: "Document", name: "value" },
      ],
    },
    { result: "bindings" },
  );
  expect(statements).toHaveLength(1);
  expect(statements[0].parameters.length).toBeLessThanOrEqual(3);
  expect(statements[0].parameters).toEqual(["alice"]);
  expect(statements[0].sql).not.toContain("'read' = 'read'");
});

it("reuses typed context SQL for empty and populated multi-column inputs", async () => {
  const compiler = createPostgresCompiler(
    { rules: [] },
    {
      sources: [],
      contextDeclarations: [
        {
          predicate: "membership",
          terms: [
            { kind: "identity", type: "User" },
            { kind: "constant", valueType: "number" },
          ],
        },
      ],
    },
  );
  const query = {
    name: "membership",
    terms: [
      { kind: "identity" as const, type: "User", id: "alice" },
      { kind: "constant" as const, value: 9223372036854775807n },
    ],
  };
  const [empty] = compiler.compile(query, { result: "check" }).statements;
  const [full] = compiler.compile(query, { result: "check", contextFacts: [query] }).statements;
  expect(empty.sql).toBe(full.sql);
  expect(full.sql).toContain("::bigint[]");
  const db = new PGlite();
  try {
    expect((await db.query(full.sql, [...full.parameters])).rows).toEqual([{ result: true }]);
    expect((await db.query(empty.sql, [...empty.parameters])).rows).toEqual([{ result: false }]);
  } finally {
    await db.close();
  }
});

it("preserves helper restrictions and request producers during membership planning", async () => {
  const db = new PGlite();
  try {
    await db.exec(
      "CREATE TABLE members(id text); INSERT INTO members VALUES ('guest'); CREATE TABLE edges(src text,dst text)",
    );
    const policy = parseAndCompileProgram(`@database("postgres")
    @table("members",id:"text") declare member(string);
    @table("edges",src:"text",dst:"text") declare edge(string,string);
    role("admin");
    eligible(x) if member(x) and role(x);
    path(x,y) if edge(x,y);
    path(x,y) if edge(x,z) and path(z,y);`);
    const variable = (name: string) => ({ kind: "variable" as const, name });
    const constant = (value: string) => ({ kind: "constant" as const, value });
    const predicate = (name: string, ...terms: ReturnType<typeof variable>[]) => ({
      kind: "predicate" as const,
      predicate: { name, terms },
    });
    const program = createPostgresProgramEvaluator(
      {
        rules: [
          ...policy.clauses,
          {
            head: { name: "permitted", terms: [variable("x"), variable("y")] },
            body: {
              kind: "predicate",
              predicate: { name: "eq", terms: [variable("x"), constant("admin")] },
            },
          },
          {
            head: { name: "ok", terms: [variable("x")] },
            body: {
              kind: "and",
              conditions: [
                predicate("member", variable("x")),
                predicate("permitted", variable("x"), variable("x")),
              ],
            },
          },
        ],
      },
      {
        adapter: testPostgresAdapter(db),
        sources: createFactSources(policy, "postgres"),
      },
    );
    const guest = constant("guest");
    expect(await program.check({ name: "ok", terms: [guest] })).toBe(false);
    expect(
      await program.check(
        { name: "eligible", terms: [guest] },
        { contextFacts: [{ name: "role", terms: [guest] }] },
      ),
    ).toBe(true);
    const path = { name: "path", terms: [constant("a"), constant("b")] };
    expect(await program.check(path, { contextFacts: [path] })).toBe(true);
    expect(await program.check(path)).toBe(false);
  } finally {
    await db.close();
  }
});

it.each(['"other"."documents"."id"', '"public"."other"."id"'])(
  "rejects an outer column %s that contradicts its table assertion",
  (column) => {
    const capabilities = createPostgresCapabilities({
      sources: [
        {
          predicate: "document",
          schema: "public",
          table: "documents",
          primaryKey: "id",
          terms: [
            { column: "id", type: { kind: "identity", type: "Document" }, physicalType: "text" },
          ],
        },
      ],
    });
    const compiler = createPostgresCompiler(
      { rules: [] },
      {
        getCapabilities: () => ({
          ...capabilities,
          composition: {
            kind: "exists",
            position: 0,
            physicalType: "text",
            column,
            withTable: "public.documents",
          },
        }),
      },
    );
    expect(() =>
      compiler.compile(
        {
          name: "document",
          terms: [{ kind: "identity", type: "Document", id: "leaf" }],
        },
        { result: "check" },
      ),
    ).toThrow(/matching @table and @primary_key/);
  },
);
