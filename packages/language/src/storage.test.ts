import { DatabaseSync } from "node:sqlite";
import { renderWhere } from "@useverdict/engine/internal";
import { expect, it } from "vitest";
import { createFactSources, parseAndCompileProgram } from "./index.js";

it("accepts script declarations and compiles alternative table signatures into a stable catalog", () => {
  expect(parseAndCompileProgram("declare member(User, Team);").database).toBeUndefined();
  const document = parseAndCompileProgram(`
    @database("postgres")
    @table("teams", user_id: "uuid", team_id: "uuid")
    declare member(user: User, team: Team);
    @table("orgs", user_id: "uuid", org_id: "uuid")
    declare member(user: User, organization: Organization);
    @context
    declare authenticated(User);
  `);
  expect(document.sources).toHaveLength(2);
  expect(document.contextDeclarations).toHaveLength(1);
  expect(document.database).toBe("postgres");
});

it("requires source coverage and validates each mapping against its declaration", () => {
  expect(() => parseAndCompileProgram(`@database("sqlite") declare missing(User);`)).toThrow(
    /source|mapping/i,
  );
  expect(() =>
    parseAndCompileProgram(`@database("sqlite") @table("users", id: "uuid") declare user(User);`),
  ).toThrow(/physical|uuid/i);
  expect(() =>
    parseAndCompileProgram(
      `@database("postgres") @table("users", id: "integer") declare user(User);`,
    ),
  ).toThrow(/compatible|type/i);
});

it("uses dollar runtime bindings while reserving at identifiers for metadata", () => {
  expect(
    parseAndCompileProgram('declare $now: int; allow(User:"a", "read", Document:"d") if $now > 0;')
      .clauses,
  ).toHaveLength(1);
});

it.each(["sqlite", "postgres"] as const)(
  "compiles quoted column identifiers for %s without changing their spelling",
  (dialect) => {
    const document = parseAndCompileProgram(
      `@database("${dialect}") @table("audit_log", "user-id":"text", "select":"text", "createdAt":"text") declare audit(User,string,string);`,
    );
    expect(document.database).toBe(dialect);
    expect(document.sources[0].terms.map((term) => term.column)).toEqual([
      "user-id",
      "select",
      "createdAt",
    ]);
  },
);
it.each(['@database("mysql")', '@storage("open")', '@storage("mapped", dialect: "sqlite")'])(
  "rejects unsupported directives: %s",
  (source) => {
    expect(() => parseAndCompileProgram(source)).toThrow(/dialect|unknown directive/i);
  },
);

it.each([
  ["@context declare member(User);", "@context"],
  ['@table("users", id: "text") declare member(User);', "@table"],
])("rejects a source annotation in a script: %s", (source, annotation) => {
  expect(() => parseAndCompileProgram(source)).toThrow(`${annotation} requires @database`);
});

it.each(["", '@database("sqlite")'])(
  "rejects an undefined rule-body predicate: %s",
  (directive) => {
    expect(() =>
      parseAndCompileProgram(`${directive} result(true) if missing(true);`, {
        profile: "general",
      }),
    ).toThrow(/missing\/1/);
  },
);

it("recognizes functional comparisons at their built-in arity", () => {
  expect(() =>
    parseAndCompileProgram("result(x) if eq(x, 1);", { profile: "general" }),
  ).not.toThrow();
  expect(() => parseAndCompileProgram("result(x) if eq(x);", { profile: "general" })).toThrow(
    /eq\/1/,
  );
});

it("compiles row filters with scalar constants and lossless integers", () => {
  const policy = parseAndCompileProgram(`@database("postgres")
@table("documents", id: "varchar", title: "varchar")
@where("deleted-at" == null or role != $excluded and rank == -9223372036854775808)
declare document(Document,string);
const $excluded = "client";`);
  expect(policy.sources[0].terms.map((t) => t.physicalType)).toEqual(["text", "text"]);
  expect(policy.sources[0].where).toEqual({
    kind: "or",
    left: { kind: "cmp", column: "deleted-at", op: "==", null: true },
    right: {
      kind: "and",
      left: { kind: "cmp", column: "role", op: "!=", value: "client" },
      right: { kind: "cmp", column: "rank", op: "==", value: { integer: "-9223372036854775808" } },
    },
  });
});

it.each([
  ["declare $role: string;", "unsupported-where-runtime"],
  ["", "undeclared-runtime-variable"],
  ["const $role = User:alice;", "invalid-constant"],
])("rejects a nonscalar or unavailable filter operand with %s", (definition, code) => {
  expect(() =>
    parseAndCompileProgram(
      `@database("postgres") ${definition} @table("documents",id:"text") @where(role == $role) declare document(Document);`,
    ),
  ).toThrow(
    expect.objectContaining({
      errors: expect.arrayContaining([expect.objectContaining({ code })]),
    }),
  );
});

it.each([
  "@context @where(id == null)",
  "@where(id == null)",
  '@table("docs",id:"text") @where(id == null) @where(id != null)',
  '@table("docs",id:"text") @where(id = null)',
  '@table("docs",id:"text") @where(id > null)',
  '@table("docs",id:"text") @where(id == other)',
  '@table("docs",id:"text") @where("" == null)',
  '@table("docs",id:"varchar")',
])("rejects invalid SQLite mappings %s", (annotation) => {
  expect(() =>
    parseAndCompileProgram(`@database("sqlite") ${annotation} declare document(Document);`),
  ).toThrow();
});

it.each(["timestamptz:s", "timestamptz:ms"])(
  "preserves %s epoch mappings in the catalog",
  (physicalType) => {
    const mapping = `@table("events", occurred_at: "${physicalType}")`;
    const policy = parseAndCompileProgram(
      `@database("postgres") ${mapping} @where(occurred_at != null) declare event(int);`,
    );
    expect(createFactSources(policy, "postgres")[0]).toMatchObject({
      terms: [
        { column: "occurred_at", physicalType, type: { kind: "constant", valueType: "number" } },
      ],
      where: { kind: "cmp", column: "occurred_at", op: "!=", null: true },
    });
    expect(() =>
      parseAndCompileProgram(`@database("sqlite") ${mapping} declare event(int);`),
    ).toThrow();
    expect(() =>
      parseAndCompileProgram(`@database("postgres") ${mapping} declare event(string);`),
    ).toThrow();
  },
);

it("rejects timezone-naive timestamp mappings", () => {
  expect(() =>
    parseAndCompileProgram(
      '@database("postgres") @table("events", occurred_at: "timestamp") declare event(int);',
    ),
  ).toThrow();
});

it("propagates declared $runtime types into compiled rule terms", () => {
  const compiled = parseAndCompileProgram(`
    declare $now: int;
    declare $org: Org;
    declare grant(User, Document, int);
    declare org_member(User, Org);
    allow(u, "read", d) if org_member(u, $org) and grant(u, d, exp: int) and exp > $now;
  `);
  const body = compiled.clauses[0].body;
  expect(body?.kind).toBe("and");
  if (body?.kind !== "and") return;
  const [member, , cmp] = body.conditions;
  expect(member).toMatchObject({
    kind: "predicate",
    predicate: { terms: [{}, { kind: "runtime", name: "org", qualifier: "Org" }] },
  });
  expect(cmp).toMatchObject({
    kind: "predicate",
    predicate: { name: "gt", terms: [{}, { kind: "runtime", name: "now", qualifier: "int" }] },
  });
});

it.each([
  '@primary_key("task-id") @where(active == true)',
  '@where(active == true) @primary_key("task-id")',
])("preserves the declared key with %s", (annotations) => {
  const program = parseAndCompileProgram(`@database("postgres")
    @table("tasks", "task-id": "uuid") ${annotations} declare task(Task);`);
  expect(createFactSources(program, "postgres")[0].primaryKey).toBe("task-id");
});

it.each([
  '@primary_key("id")',
  '@context @primary_key("id")',
  '@table("tasks", id: "uuid") @primary_key("id") @primary_key("id")',
  '@table("tasks", id: "uuid") @primary_key("other")',
  '@table("tasks", id: "uuid") @primary_key(id)',
  '@table("tasks", id: "uuid") @primary_key("id", "other")',
])("rejects invalid key declarations %s", (annotations) => {
  expect(() =>
    parseAndCompileProgram(`@database("postgres") ${annotations} declare task(Task);`),
  ).toThrow();
});

it.each([
  ["<", [-1]],
  ["<=", [-1, 0]],
  [">", [1]],
  [">=", [0, 1]],
] as const)("compiles and executes mapped %s filters", (op, expected) => {
  const db = new DatabaseSync(":memory:");
  try {
    db.exec("CREATE TABLE items(id INTEGER); INSERT INTO items VALUES (NULL),(-1),(0),(1)");
    const program = parseAndCompileProgram(
      `@database("sqlite") @table("items",id:"integer") @where(id ${op} $limit) declare p(int); const $limit = 0;`,
      { hostMode: "mapped" },
    );
    const sql = renderWhere(program.sources[0].where!, "sqlite", "i");
    expect(sql).toContain(" " + op + " ");
    expect(
      db
        .prepare("SELECT id FROM items i WHERE " + sql + " ORDER BY id")
        .all()
        .map((row) => row.id),
    ).toEqual(expected);
    const strings = parseAndCompileProgram(
      `@database("postgres") @table("items",name:"text") @where(name ${op} "b") declare p(string);`,
    );
    expect(renderWhere(strings.sources[0].where!, "postgres", "i")).toContain(" " + op + " ");
    for (const literal of ["null", "true", "$flag"])
      expect(() =>
        parseAndCompileProgram(
          `@database("sqlite") @table("items",id:"integer") @where(id ${op} ${literal}) declare p(int); const $flag = false;`,
          { hostMode: "mapped" },
        ),
      ).toThrow();
  } finally {
    db.close();
  }
});

it.each(["managed", "test"] as const)(
  "keeps context but skips physical metadata in %s mode",
  (hostMode) => {
    const program = parseAndCompileProgram(
      `@database("sqlite") @table("items",id:"integer") @where(id > 0) declare p(int); @context declare actor(User);`,
      { hostMode, ignoreDatabaseDirectives: true },
    );
    expect(program.database).toBeUndefined();
    expect(program.sources).toEqual([]);
    expect(program.contextDeclarations).toEqual([
      { predicate: "actor", terms: [{ kind: "identity", type: "User" }] },
    ]);
  },
);

it("requires explicit permission to ignore database directives in managed mode", () => {
  const source = '@database("sqlite") @table("items",id:"integer") declare p(int);';
  expect(() => parseAndCompileProgram(source, { hostMode: "managed" })).toThrow(
    /ignoreDatabaseDirectives/,
  );
});
