import { DatabaseSync } from "node:sqlite";
import { expect, it } from "vitest";
import { parseAndCompileProgramRules } from "@useverdict/language";
import {
  createSqliteBackend,
  createSqliteBackendAsync,
  createSqliteSource,
  createSqliteSourceAsync,
  SqliteSourceError,
} from "./index.js";
import type { SqliteFactSource } from "./index.js";
import { createNodeSqliteAdapter } from "./node.js";

const user = (id: string) => ({ kind: "identity" as const, type: "User", id });
const text = (value: string | boolean | number | bigint) => ({ kind: "constant" as const, value });
const sources: SqliteFactSource[] = [
  {
    predicate: "role",
    table: "roles",
    terms: [
      { column: "actor", type: { kind: "identity", type: "User" } },
      { column: "role", type: { kind: "constant", valueType: "string" } },
    ],
  },
];

it("maps application relations with typed evidence, set-valued sources and bag-valued derivations", () => {
  const db = new DatabaseSync(":memory:");
  db.exec(
    "CREATE TABLE roles(actor TEXT, role TEXT); INSERT INTO roles VALUES('alice','reader'),('alice','reader'),(NULL,'reader');",
  );
  const adapter = createNodeSqliteAdapter(db);
  const input = sources.map((source) => ({
    ...source,
    terms: source.terms.map((term) => ({ ...term })),
  }));
  const source = createSqliteSource({ adapter, sources: input });
  input[0].terms[0].column = "changed";
  const program = createSqliteBackend(source).evaluator.createProgram({
    rules: parseAndCompileProgramRules(
      'declare role(User, string); allowed(actor) if role(actor, "reader")\nallowed(actor) if role(actor, "reader")',
    ),
  });
  try {
    const query = { name: "allowed", terms: [user("alice")] };
    expect(program.check(query)).toBe(true);
    expect(
      program.query({ name: "allowed", terms: [{ kind: "variable", name: "actor" }] }),
    ).toEqual([{ actor: user("alice") }, { actor: user("alice") }]);
    const proof = program.prove(query);
    expect(proof.result).toBe(true);
    expect(proof.evidence).not.toBeNull();
    expect(
      program.query(
        { name: "allowed", terms: [{ kind: "variable", name: "actor" }] },
        { contextFacts: [{ name: "role", terms: [user("alice"), text("reader")] }] },
      ),
    ).toEqual([{ actor: user("alice") }, { actor: user("alice") }]);
    expect(
      program.check(
        { name: "allowed", terms: [user("bob")] },
        {
          contextFacts: [{ name: "role", terms: [user("bob"), text("reader")] }],
        },
      ),
    ).toBe(true);
    expect(program.check({ name: "allowed", terms: [user("bob")] })).toBe(false);
    const mixed = createSqliteBackend(source).evaluator.createProgram({
      rules: parseAndCompileProgramRules(
        'declare role(User, string); role(User:bob, "reader"); allowed(actor) if role(actor, "reader"); allowed(actor) if role(actor, "reader");',
      ),
    });
    const bag = mixed.query({ name: "allowed", terms: [{ kind: "variable", name: "actor" }] });
    expect(
      bag.filter((row) => row.actor.kind === "identity" && row.actor.id === "alice"),
    ).toHaveLength(2);
    expect(bag).toHaveLength(4);
    expect(db.prepare("SELECT name FROM sqlite_schema WHERE type='table'").all()).toEqual([
      { name: "roles" },
    ]);
  } finally {
    db.close();
  }
});

it("certifies a negated comparison in a successful proof", () => {
  const db = new DatabaseSync(":memory:");
  try {
    const program = createSqliteBackend(
      createSqliteSource({ adapter: createNodeSqliteAdapter(db), sources: [] }),
    ).evaluator.createProgram({
      rules: [
        { head: { name: "n", terms: [text(2)] } },
        {
          head: { name: "ok", terms: [{ kind: "variable", name: "x" }] },
          body: {
            kind: "and",
            conditions: [
              {
                kind: "predicate",
                predicate: { name: "n", terms: [{ kind: "variable", name: "x" }] },
              },
              {
                kind: "not",
                condition: {
                  kind: "predicate",
                  predicate: { name: "lt", terms: [{ kind: "variable", name: "x" }, text(1)] },
                },
              },
            ],
          },
        },
      ],
    });
    const proof = program.prove({ name: "ok", terms: [text(2)] });
    expect(proof.result).toBe(true);
    expect(proof.evidence?.trace.nodes.map((node) => node.claim.kind)).toEqual(
      expect.arrayContaining(["not", "no-match"]),
    );
  } finally {
    db.close();
  }
});

it("uses the caller transaction and observes rollback without cached answers", () => {
  const db = new DatabaseSync(":memory:");
  db.exec(
    "CREATE TABLE roles(actor TEXT, role TEXT); BEGIN; INSERT INTO roles VALUES('alice','reader');",
  );
  const adapter = createNodeSqliteAdapter(db);
  const program = createSqliteBackend(
    createSqliteSource({ adapter, sources }),
  ).evaluator.createProgram({ rules: [] });
  const query = { name: "role", terms: [user("alice"), text("reader")] };
  try {
    expect(program.check(query)).toBe(true);
    adapter.transaction(() => expect(program.prove(query).result).toBe(true));
    expect(db.isTransaction).toBe(true);
    db.exec("ROLLBACK");
    expect(program.check(query)).toBe(false);
  } finally {
    db.close();
  }
});

it("preserves correlated type alternatives, BINARY text equality, booleans and int64 values", () => {
  const db = new DatabaseSync(":memory:");
  db.exec(`CREATE TABLE values_table(txt TEXT COLLATE NOCASE, num INTEGER, yes INTEGER);
    INSERT INTO values_table VALUES('A',9223372036854775807,1);`);
  const mappings: SqliteFactSource[] = [
    {
      predicate: "value",
      table: "values_table",
      terms: [{ column: "txt", type: { kind: "constant", valueType: "string" } }],
    },
    {
      predicate: "value",
      table: "values_table",
      terms: [{ column: "num", type: { kind: "constant", valueType: "number" } }],
    },
    {
      predicate: "value",
      table: "values_table",
      terms: [{ column: "yes", type: { kind: "constant", valueType: "boolean" } }],
    },
  ];
  const program = createSqliteBackend(
    createSqliteSource({ adapter: createNodeSqliteAdapter(db), sources: mappings }),
  ).evaluator.createProgram({ rules: [] });
  try {
    const rows = program.query({ name: "value", terms: [{ kind: "variable", name: "value" }] });
    expect(rows).toHaveLength(3);
    expect(rows).toEqual(
      expect.arrayContaining([
        { value: text("A") },
        { value: text(true) },
        { value: text(9223372036854775807n) },
      ]),
    );
    expect(program.check({ name: "value", terms: [text("a")] })).toBe(false);
    expect(program.check({ name: "value", terms: [text(9223372036854775807n)] })).toBe(true);
    expect(program.prove({ name: "value", terms: [text(9223372036854775807n)] }).result).toBe(true);
    expect(program.check({ name: "value", terms: [text(1)] })).toBe(false);
    const context = { contextFacts: [{ name: "value", terms: [text("01")] }] };
    expect(program.check({ name: "value", terms: [text("01")] }, context)).toBe(true);
    expect(program.check({ name: "value", terms: [text("1")] }, context)).toBe(false);
  } finally {
    db.close();
  }
});

it("rejects incompatible application values instead of coercing them to facts or denying", () => {
  const db = new DatabaseSync(":memory:");
  db.exec("CREATE TABLE roles(actor, role); INSERT INTO roles VALUES(12,'reader');");
  const program = createSqliteBackend(
    createSqliteSource({ adapter: createNodeSqliteAdapter(db), sources }),
  ).evaluator.createProgram({ rules: [] });
  try {
    expect(() =>
      program.query({
        name: "role",
        terms: [
          { kind: "variable", name: "a" },
          { kind: "variable", name: "r" },
        ],
      }),
    ).toThrow();
  } finally {
    db.close();
  }
});

it("quotes attached schema, relation and column names without interpreting them as SQL", () => {
  const db = new DatabaseSync(":memory:");
  db.exec(
    `ATTACH ':memory:' AS "other.schema"; CREATE TABLE "other.schema"."strange.table"("a""b" TEXT); INSERT INTO "other.schema"."strange.table" VALUES('alice');`,
  );
  const program = createSqliteBackend(
    createSqliteSource({
      adapter: createNodeSqliteAdapter(db),
      sources: [
        {
          predicate: "person",
          schema: "other.schema",
          table: "strange.table",
          terms: [{ column: 'a"b', type: { kind: "identity", type: "User" } }],
        },
      ],
    }),
  ).evaluator.createProgram({ rules: [] });
  try {
    expect(program.check({ name: "person", terms: [user("alice")] })).toBe(true);
  } finally {
    db.close();
  }
});

it("rejects invalid source catalogs before any database access", () => {
  const adapter = {
    query() {
      throw new Error("must not read database");
    },
  };
  expect(() => createSqliteSource({ adapter, sources: [{ ...sources[0], table: "" }] })).toThrow(
    SqliteSourceError,
  );
  expect(() =>
    createSqliteSource({
      adapter,
      sources: [sources[0], { ...sources[0], terms: [sources[0].terms[0]] }],
    }),
  ).toThrow(SqliteSourceError);
});

it("captures async mappings and request facts before awaits and preserves native execution errors", async () => {
  const db = new DatabaseSync(":memory:");
  db.exec("CREATE TABLE roles(actor TEXT, role TEXT)");
  const native = createNodeSqliteAdapter(db);
  const mappings = sources.map((source) => ({
    ...source,
    terms: source.terms.map((term) => ({ ...term })),
  }));
  const pending = createSqliteSourceAsync({
    adapter: { query: async (sql, ...params) => native.query(sql, ...params) },
    sources: mappings,
  });
  mappings[0].table = "changed";
  const source = await pending;
  const program = createSqliteBackendAsync(source).evaluator.createProgram({ rules: [] });
  const alice = user("alice");
  const facts = [{ name: "role", terms: [alice, text("reader")] }];
  try {
    const result = program.check(
      { name: "role", terms: [user("alice"), text("reader")] },
      { contextFacts: facts },
    );
    alice.id = "changed";
    expect(await result).toBe(true);
    db.exec("DROP TABLE roles");
    await expect(
      program.check({ name: "role", terms: [user("alice"), text("reader")] }),
    ).rejects.toThrow("no such table");
  } finally {
    db.close();
  }
});

it("rejects a missing mapped column instead of creating a fact from its quoted name", () => {
  const db = new DatabaseSync(":memory:", { enableDoubleQuotedStringLiterals: true });
  db.exec("CREATE TABLE roles(actor TEXT, role TEXT); INSERT INTO roles VALUES('alice','reader')");
  const program = createSqliteBackend(
    createSqliteSource({
      adapter: createNodeSqliteAdapter(db),
      sources: [
        {
          ...sources[0],
          terms: [{ ...sources[0].terms[0], column: "missing_actor" }, sources[0].terms[1]],
        },
      ],
    }),
  ).evaluator.createProgram({ rules: [] });
  try {
    expect(() =>
      program.check({ name: "role", terms: [user("missing_actor"), text("reader")] }),
    ).toThrow("no such column");
  } finally {
    db.close();
  }
});

it("seeks mapped rows for checks, bindings and evidence", () => {
  using db = new DatabaseSync(":memory:");
  db.exec(`CREATE TABLE roles(actor TEXT, role TEXT);
    CREATE INDEX roles_actor ON roles(actor);
    INSERT INTO roles VALUES ('alice', 'reader'), ('alice', 'reader'), ('broken', X'0C'), ('missing', NULL);
    CREATE TABLE enabled(role TEXT, status TEXT);
    CREATE INDEX enabled_role ON enabled(role);
    INSERT INTO enabled VALUES ('reader', 'yes');`);
  const native = createNodeSqliteAdapter(db);
  const details: string[] = [];
  const source = createSqliteSource({
    adapter: {
      query(sql, ...params) {
        if (sql.includes('"roles"')) {
          for (const row of native.query(`EXPLAIN QUERY PLAN ${sql}`, ...params))
            details.push(String(row.detail));
        }
        return native.query(sql, ...params);
      },
    },
    sources: [
      ...sources,
      {
        predicate: "enabled",
        table: "enabled",
        terms: [
          sources[0].terms[1],
          { column: "status", type: { kind: "constant", valueType: "string" } },
        ],
      },
    ],
  });
  const program = createSqliteBackend(source).evaluator.createProgram({
    rules: parseAndCompileProgramRules(
      'declare role(User, string); declare enabled(string, string); allowed(a) if role(a, r) and enabled(r, "yes")',
    ),
  });
  const actorSeek = expect.stringMatching(
    /SEARCH .*USING (?:COVERING )?INDEX roles_actor \(actor=\?\)/,
  );
  expect(
    program.check(
      { name: "allowed", terms: [user("alice")] },
      { contextFacts: [{ name: "enabled", terms: [text("writer"), text("no")] }] },
    ),
  ).toBe(true);
  expect(details).toEqual(
    expect.arrayContaining([
      actorSeek,
      expect.stringMatching(/SEARCH .*USING (?:COVERING )?INDEX enabled_role \(role=\?\)/),
    ]),
  );
  expect(details.join("\n")).not.toContain("TEMP B-TREE FOR DISTINCT");

  const lookup = { name: "role", terms: [user("alice"), { kind: "variable" as const, name: "r" }] };
  details.length = 0;
  expect(program.query(lookup)).toEqual([{ r: text("reader") }]);
  expect(details).toEqual(expect.arrayContaining([actorSeek]));

  details.length = 0;
  expect(program.prove({ name: "role", terms: [user("alice"), text("reader")] }).result).toBe(true);
  expect(details).toEqual(expect.arrayContaining([actorSeek]));

  expect(program.query({ ...lookup, terms: [user("missing"), lookup.terms[1]] })).toEqual([]);
  expect(() => program.query({ ...lookup, terms: [user("broken"), lookup.terms[1]] })).toThrow(
    "malformed JSON",
  );
});

it("uses the same int64 representation for mapped and context facts", () => {
  using db = new DatabaseSync(":memory:");
  db.exec("CREATE TABLE ids(id INTEGER); INSERT INTO ids VALUES(9223372036854775807);");
  const source = createSqliteSource({
    adapter: createNodeSqliteAdapter(db),
    sources: [
      {
        predicate: "id",
        table: "ids",
        terms: [{ column: "id", type: { kind: "constant", valueType: "number" } }],
      },
    ],
  });
  const program = createSqliteBackend(source).evaluator.createProgram({
    rules: parseAndCompileProgramRules(
      "declare request(User, int); declare id(int); allowed(a) if request(a, x) and id(x)",
    ),
  });
  const query = { name: "allowed", terms: [user("alice")] };
  const options = {
    contextFacts: [{ name: "request", terms: [user("alice"), text(9223372036854775807n)] }],
  };
  expect(program.check(query, options)).toBe(true);
  expect(program.prove(query, options).result).toBe(true);
  expect(
    program.query({ name: "allowed", terms: [{ kind: "variable", name: "a" }] }, options),
  ).toEqual([{ a: user("alice") }]);
  expect(
    program.check(query, {
      contextFacts: [{ name: "request", terms: [user("alice"), text("9223372036854775807")] }],
    }),
  ).toBe(false);

  const contextLookup = {
    name: "request",
    terms: [user("alice"), { kind: "variable" as const, name: "value" }],
  };
  expect(program.query(contextLookup, options)).toEqual([{ value: text(9223372036854775807n) }]);
  expect(
    program.query(contextLookup, {
      contextFacts: [{ name: "request", terms: [user("alice"), text("0001")] }],
    }),
  ).toEqual([{ value: text("0001") }]);
});

it("reuses an asserted outer row only at its mapped primary key", () => {
  using db = new DatabaseSync(":memory:");
  db.exec(
    "CREATE TABLE tasks(id TEXT PRIMARY KEY, owner TEXT); INSERT INTO tasks VALUES ('a','alice'),('b','bob');",
  );
  const source = createSqliteSource({
    adapter: createNodeSqliteAdapter(db),
    sources: [
      {
        predicate: "owns",
        table: "tasks",
        primaryKey: "id",
        terms: [
          { column: "id", type: { kind: "identity", type: "Task" } },
          { column: "owner", type: { kind: "identity", type: "User" } },
        ],
      },
    ],
  });
  const program = createSqliteBackend(source).evaluator.createProgram({
    rules: parseAndCompileProgramRules(
      'declare owns(Task, User); allow(u, "read", d) if owns(d,u);',
    ),
  });
  const request = {
    kind: "exists" as const,
    position: 2,
    column: "t.id",
    query: {
      name: "allow",
      terms: [
        user("alice"),
        text("read"),
        { kind: "variable" as const, name: "d", qualifier: "Task" },
      ],
    },
  };
  const ordinary = program.compileSql(request);
  const semiJoin = program.compileSql({ ...request, options: { strategy: "semi-join" } });
  expect(semiJoin.sql).toContain('"t"."id" IN (');
  expect(
    db.prepare(`SELECT id FROM tasks t WHERE ${semiJoin.sql}`).all(...semiJoin.parameters),
  ).toEqual([{ id: "a" }]);
  expect(ordinary.sql).toContain('"tasks"');
  const fragment = program.compileSql({ ...request, withTable: "tasks" });
  expect(fragment.sql).not.toContain('"tasks"');
  expect(fragment.sql).toContain('"t"."owner"');
  expect(
    db.prepare(`SELECT id FROM tasks t WHERE ${fragment.sql}`).all(...fragment.parameters),
  ).toEqual([{ id: "a" }]);
  expect(() => program.compileSql({ ...request, withTable: "tasks", column: "t.owner" })).toThrow(
    /primary_key/,
  );
});

it("evaluates ground comparisons and records their proof", () => {
  using db = new DatabaseSync(":memory:");
  const program = createSqliteBackend(
    createSqliteSource({ adapter: createNodeSqliteAdapter(db), sources: [] }),
  ).evaluator.createProgram({ rules: [] });
  expect(program.check({ name: "lt", terms: [text(1), text(2)] })).toBe(true);
  expect(program.check({ name: "neq", terms: [text("a"), text("b")] })).toBe(true);
  expect(
    program.prove({ name: "eq", terms: [text(1), text(1)] }).evidence?.trace.nodes[0].claim,
  ).toMatchObject({ kind: "comparison", operator: "eq" });
});
