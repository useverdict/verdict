import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import {
  createSqliteBackend,
  createSqliteBackendAsync,
  createSqliteSource,
  createSqliteSourceAsync,
} from "@useverdict/sqlite";
import { createNodeSqliteAdapter } from "@useverdict/sqlite/node";
import { formatSqlForSnapshot } from "../../sql-target.js";
import { openPostgresComposition } from "../../composition-fixture.js";
import { createClient, column, identity, wildcard } from "@useverdict/verdict";
import { createPostgresSqlCompiler } from "@useverdict/postgres";
import { expect, test } from "vitest";

const program = readFileSync(new URL("policy.vd", import.meta.url), "utf8");
const policy = (dialect: string) =>
  program.replace('@database("postgres")', `@database("${dialect}")`);
const schema = `
CREATE TABLE grants(actor text, resource text);
CREATE TABLE parents(child text, parent text);
CREATE TABLE documents(id text, rank integer);
INSERT INTO grants VALUES ('alice', 'root'), ('alice', 'leaf');
INSERT INTO parents VALUES ('leaf', 'root'), ('blocked', 'root');
INSERT INTO documents VALUES ('root', 1), ('leaf', 2), ('blocked', 3), ('missing', 4);
`;
const sources = [
  {
    predicate: "grant",
    table: "grants",
    terms: [
      { column: "actor", type: { kind: "identity", type: "User" }, physicalType: "text" },
      { column: "resource", type: { kind: "identity", type: "Document" }, physicalType: "text" },
    ],
  },
  {
    predicate: "parent",
    table: "parents",
    terms: [
      { column: "child", type: { kind: "identity", type: "Document" }, physicalType: "text" },
      { column: "parent", type: { kind: "identity", type: "Document" }, physicalType: "text" },
    ],
  },
] as const;

test("postgres-enumerate joins distinct inherited grants with an outer bind offset", async () => {
  const db = await openPostgresComposition();
  try {
    await db.exec(schema);
    const client = await db.createClient({
      program: policy("postgres"),
      backend: createPostgresSqlCompiler({
        sources: sources.map((source) => ({ ...source, schema: "public" })),
      }),
    });
    const fragment = await client.sql.authorizedIds(
      identity("User", "alice"),
      "read",
      wildcard("Document"),
      {
        startParameter: 2,
        column: "document_id",
      },
    );
    const result = await db.query(
      `SELECT d.id FROM documents d JOIN (${fragment.sql}) allowed ON allowed.document_id = d.id
       WHERE d.rank >= $1 ORDER BY d.rank DESC LIMIT $${fragment.nextParameter}`,
      [1, ...fragment.parameters, 3],
    );
    expect(result.rows).toEqual([{ id: "leaf" }, { id: "root" }]);
    await expect(formatSqlForSnapshot("embedded-postgres", [fragment])).toMatchFileSnapshot(
      `sql/embedded-postgres/enumerate.sql`,
    );
  } finally {
    await db.close();
  }
}, 30_000);

test("postgres-exists correlates recursive authorization before the outer limit", async () => {
  const db = await openPostgresComposition();
  try {
    await db.exec(schema);
    const client = await db.createClient({
      program: policy("postgres"),
      backend: createPostgresSqlCompiler({
        sources: sources.map((source) => ({ ...source, schema: "public" })),
      }),
    });
    const fragment = await client.sql.isAuthorized(
      identity("User", "alice"),
      "read",
      column("d.id", "Document"),
      { startParameter: 2, correlated: true },
    );
    expect(fragment.sql).toContain("EXISTS (WITH RECURSIVE");
    const result = await db.query(
      `SELECT d.id FROM documents d WHERE d.rank >= $1 AND ${fragment.sql}
       ORDER BY d.rank DESC LIMIT $${fragment.nextParameter}`,
      [1, ...fragment.parameters, 1],
    );
    expect(result.rows).toEqual([{ id: "leaf" }]);
    await expect(formatSqlForSnapshot("embedded-postgres", [fragment])).toMatchFileSnapshot(
      `sql/embedded-postgres/exists.sql`,
    );
  } finally {
    await db.close();
  }
}, 30_000);

test("postgres-exists binds an unqualified outer column to each candidate row", async () => {
  const db = await openPostgresComposition();
  try {
    await db.exec(schema);
    const client = await db.createClient({
      program: policy("postgres"),
      backend: createPostgresSqlCompiler({
        sources: sources.map((source) => ({ ...source, schema: "public" })),
      }),
    });
    const fragment = await client.sql.isAuthorized(
      identity("User", "alice"),
      "read",
      await db.column("value", "Document"),
    );
    const { rows } = await db.query(
      `SELECT value FROM (SELECT id AS value FROM documents) AS candidates
         WHERE ${fragment.sql} ORDER BY value`,
      [...fragment.parameters],
    );
    expect(rows).toEqual([{ value: "leaf" }, { value: "root" }]);
  } finally {
    await db.close();
  }
}, 30_000);

test("sqlite-enumerate composes a deduplicated join with numbered SQLite parameters", async () => {
  using db = new DatabaseSync(":memory:");
  db.exec(schema);
  const adapter = createNodeSqliteAdapter(db);
  const client = createClient({
    program: policy("sqlite"),
    profile: "authorization",
    backend: createSqliteBackend(createSqliteSource({ adapter, sources })),
  });
  const fragment = client.sql.authorizedIds(
    identity("User", "alice"),
    "read",
    wildcard("Document"),
    {
      startParameter: 2,
      column: "document_id",
    },
  );
  const result = db
    .prepare(
      `SELECT d.id FROM documents d JOIN (${fragment.sql}) allowed ON allowed.document_id = d.id
     WHERE d.rank >= ?1 ORDER BY d.rank DESC LIMIT ?${fragment.nextParameter}`,
    )
    .all(sqliteParameters([1, ...fragment.parameters, 3]));
  expect(result).toEqual([{ id: "leaf" }, { id: "root" }]);
  await expect(formatSqlForSnapshot("sqlite-split", [fragment])).toMatchFileSnapshot(
    "sql/embedded-sqlite/enumerate.sql",
  );
});

test("sqlite-exists compiles synchronously on an async Direct source and correlates before pagination", async () => {
  using db = new DatabaseSync(":memory:");
  db.exec(schema);
  const sync = createNodeSqliteAdapter(db);
  let reads = 0;
  const source = await createSqliteSourceAsync({
    sources,
    adapter: {
      async query(sql, ...parameters) {
        reads++;
        return sync.query(sql, ...parameters);
      },
    },
  });
  const client = createClient({
    program: policy("sqlite"),
    profile: "authorization",
    backend: createSqliteBackendAsync(source),
  });
  reads = 0;
  const fragment = client.sql.isAuthorized(
    identity("User", "alice"),
    "read",
    column("d.id", "Document"),
    {
      startParameter: 2,
    },
  );
  expect(reads).toBe(0);
  const result = db
    .prepare(
      `SELECT d.id FROM documents d WHERE d.rank >= ?1 AND ${fragment.sql}
     ORDER BY d.rank DESC LIMIT ?${fragment.nextParameter}`,
    )
    .all(sqliteParameters([1, ...fragment.parameters, 1]));
  expect(result).toEqual([{ id: "leaf" }]);
  await expect(formatSqlForSnapshot("sqlite-split", [fragment])).toMatchFileSnapshot(
    "sql/embedded-sqlite/exists.sql",
  );
});

function sqliteParameters(values: readonly import("node:sqlite").SQLInputValue[]) {
  return Object.fromEntries(values.map((value, index) => [String(index + 1), value]));
}

test("composition validates requests and emits parameter-free empty fragments", async () => {
  const db = await openPostgresComposition();
  try {
    const backend = createPostgresSqlCompiler({
      sources: sources.map((source) => ({ ...source, schema: "public" })),
    });
    const general = await db.general({ program, backend });
    const client = await db.createClient({ program, backend });
    const actor = identity("User", "alice");
    const target = wildcard("Document");
    expect(general).not.toHaveProperty("sql");
    await expect(db.column("d.id; DROP TABLE documents", "Document")).rejects.toThrow(TypeError);
    // @ts-expect-error JavaScript callers can supply two placeholders.
    await expect(client.sql.authorizedIds(null, "read", target)).rejects.toThrow(TypeError);
    await expect(
      client.sql.authorizedIds(actor, "read", null, { physicalType: "text" }),
    ).rejects.toThrow(/logical type qualifier/);
    await expect(
      client.sql.authorizedIds(actor, "read", target, { physicalType: "uuid" }),
    ).rejects.toThrow(TypeError);
    await expect(
      client.sql.authorizedIds(actor, "read", target, { startParameter: 65536 }),
    ).rejects.toThrow(expect.objectContaining({ code: "parameter-limit-exceeded" }));
    await expect(
      client.sql.authorizedIds(actor, "read", target, {
        contextFacts: [{ name: "authorize", terms: [] }],
      }),
    ).rejects.toThrow(TypeError);
    expect(
      await client.sql.authorizedIds(actor, "unknown", target, { startParameter: 19 }),
    ).toMatchObject({
      sql: 'SELECT NULL::text AS "value" WHERE FALSE',
      parameters: [],
      nextParameter: 19,
    });
    expect(
      await client.sql.isAuthorized(actor, "unknown", column("d.id", "Document"), {
        startParameter: 19,
      }),
    ).toMatchObject({
      sql: "FALSE",
      parameters: [],
      nextParameter: 19,
    });
  } finally {
    await db.close();
  }
}, 30_000);

test("postgres composition binds context and runtime values without shifting quoted dollar text", async () => {
  const db = await openPostgresComposition();
  try {
    await db.exec(`CREATE TABLE "grants$1" ("actor$1" text, resource text);
      INSERT INTO "grants$1" VALUES ('$1', 'visible'), ('$1', 'hidden');`);
    const client = await db.createClient({
      program: `
        @database("postgres")
        @table("grants$1", "actor$1": "text", resource: "text")
        declare grant(User, Document);
        @context
        declare selected(Document);
        declare $resource: Document;
        allow(u, "read", d) if grant(u, d) and selected(d) and d = $resource;
      `,
      backend: createPostgresSqlCompiler({
        sources: [
          {
            ...sources[0],
            schema: "public",
            table: "grants$1",
            terms: [
              {
                ...sources[0].terms[0],
                column: "actor$1",
                type: { ...sources[0].terms[0].type, literal: "$1" },
              },
              sources[0].terms[1],
            ],
          },
        ],
      }),
    });
    const actor = identity("User", "$1");
    const visible = identity("Document", "visible");
    const args = [actor, "read", wildcard("Document")] as const;
    const contextFacts = [{ name: "selected", terms: [visible] }];
    await expect(client.sql.authorizedIds(...args, { contextFacts })).rejects.toThrow(
      expect.objectContaining({ code: "missing-runtime-bindings" }),
    );
    const fragment = await client.sql.authorizedIds(...args, {
      startParameter: 2,
      contextFacts,
      runtimeBindings: { resource: visible },
    });
    expect(fragment.sql).toContain('"grants$1"');
    expect(fragment.sql).toContain("'$1'");
    expect(fragment.parameterOrigins).toHaveLength(fragment.parameters.length);
    const { rows } = await db.query(
      `SELECT value FROM (${fragment.sql}) allowed WHERE value = $1`,
      ["visible", ...fragment.parameters],
    );
    expect(rows).toEqual([{ value: "visible" }]);
  } finally {
    await db.close();
  }
}, 30_000);

test("postgres-enumerate joins only exact Verdict identities to UUID columns", async () => {
  const db = await openPostgresComposition();
  try {
    const stored = "ac082de2-238e-4dce-a740-61dcef9bdc40";
    const fromContext = "ac082de2-238e-4dce-a740-61dcef9bdc41";
    const uppercase = "AC082DE2-238E-4DCE-A740-61DCEF9BDC42";
    const malformed = "external-id";
    await db.exec(`
      CREATE TABLE grants(actor text, resource uuid);
      CREATE TABLE documents(id uuid);
      INSERT INTO grants VALUES ('alice', '${stored}');
      INSERT INTO documents VALUES ('${stored}'), ('${fromContext}'), ('${uppercase}');
    `);
    const client = await db.createClient({
      program: `
        @database("postgres")
        @table("grants", actor: "text", resource: "uuid")
        declare grant(User, Document);
        @context
        declare extra(User, Document);
        allow(u, "read", d) if grant(u, d);
        allow(u, "read", d) if extra(u, d);
      `,
      backend: createPostgresSqlCompiler({
        sources: [
          {
            ...sources[0],
            schema: "public",
            terms: [sources[0].terms[0], { ...sources[0].terms[1], physicalType: "uuid" }],
          },
        ],
      }),
    });
    const actor = identity("User", "alice");
    const args = [actor, "read", wildcard("Document")] as const;
    const contextOptions = (ids: readonly string[]) => ({
      contextFacts: ids.map((id) => ({ name: "extra", terms: [actor, identity("Document", id)] })),
    });
    for (const ids of [
      [fromContext, uppercase],
      [fromContext, uppercase, malformed],
    ]) {
      const options = contextOptions(ids);
      expect(await client.enumerate(...args, options)).toEqual(
        new Set([stored, ...ids].map((id) => identity("Document", id))),
      );
      const fragment = await client.sql.authorizedIds(...args, options);
      const { rows } = await db.query(
        `SELECT d.id::text AS id FROM documents d JOIN (${fragment.sql}) allowed ON d.id = allowed.value ORDER BY d.id`,
        [...fragment.parameters],
      );
      expect(rows).toEqual([{ id: stored }, { id: fromContext }]);
    }
  } finally {
    await db.close();
  }
}, 30_000);

test("postgres-enumerate limits integer projection to the target column range", async () => {
  const db = await openPostgresComposition();
  try {
    await db.exec(`
      CREATE TABLE grants(resource integer);
      CREATE TABLE documents(id integer);
      INSERT INTO grants VALUES (2147483647);
      INSERT INTO documents VALUES (2147483647), (-2147483648), (0);
    `);
    const client = await db.createClient({
      program: `
        @database("postgres")
        @table("grants", resource: "integer")
        declare grant(int);
        allow(User:alice, "read", r) if grant(r);
        allow(User:alice, "read", -2147483648);
        allow(User:alice, "read", -2147483649);
        allow(User:alice, "read", 2147483648);
      `,
      backend: createPostgresSqlCompiler({
        sources: [
          {
            predicate: "grant",
            table: "grants",
            schema: "public",
            terms: [
              {
                column: "resource",
                type: { kind: "constant", valueType: "number" },
                physicalType: "integer",
              },
            ],
          },
        ],
      }),
    });
    const fragment = await client.sql.authorizedIds(
      identity("User", "alice"),
      "read",
      wildcard("int"),
    );
    const { rows } = await db.query(
      `SELECT id FROM documents WHERE id IN (${fragment.sql}) ORDER BY id`,
      [...fragment.parameters],
    );
    expect(rows).toEqual([{ id: -2147483648 }, { id: 2147483647 }]);
  } finally {
    await db.close();
  }
}, 30_000);

test("postgres fragments evaluate ordering over a typed integer column", async () => {
  const db = await openPostgresComposition();
  try {
    await db.exec(`
      CREATE TABLE grants(actor text, resource text, rank integer);
      CREATE TABLE documents(id text);
      INSERT INTO grants VALUES ('alice', 'positive', 1), ('alice', 'negative', -1);
      INSERT INTO documents VALUES ('positive'), ('negative');
    `);
    const client = await db.createClient({
      program: `
        @database("postgres")
        @table("grants", actor: "text", resource: "text", rank: "integer")
        declare grant(User, Document, int);
        allow(u, "read", d) if grant(u, d, rank) and rank > 0;
      `,
      backend: createPostgresSqlCompiler({
        sources: [
          {
            ...sources[0],
            schema: "public",
            terms: [
              ...sources[0].terms,
              {
                column: "rank",
                type: { kind: "constant", valueType: "number" },
                physicalType: "integer",
              },
            ],
          },
        ],
      }),
    });
    const actor = identity("User", "alice");
    const set = await client.sql.authorizedIds(actor, "read", wildcard("Document"));
    expect((await db.query(set.sql, [...set.parameters])).rows).toEqual([{ value: "positive" }]);

    const predicate = await client.sql.isAuthorized(actor, "read", column("d.id", "Document"));
    expect(
      (
        await db.query(`SELECT d.id FROM documents d WHERE ${predicate.sql}`, [
          ...predicate.parameters,
        ])
      ).rows,
    ).toEqual([{ id: "positive" }]);
  } finally {
    await db.close();
  }
}, 30_000);

for (const scalar of [
  {
    physical: "uuid",
    qualifier: "Document",
    type: { kind: "identity", type: "Document" },
    ids: ["ac082de2-238e-4dce-a740-61dcef9bdc40", "ac082de2-238e-4dce-a740-61dcef9bdc41"],
  },
  {
    physical: "bigint",
    qualifier: "int",
    type: { kind: "constant", valueType: "number" },
    ids: ["9223372036854775806", "9223372036854775807"],
  },
] as const) {
  test(`postgres-native-${scalar.physical} composes both fragments over native columns`, async () => {
    const db = await openPostgresComposition();
    try {
      await db.exec(`
        CREATE TABLE grants(actor text, resource ${scalar.physical});
        CREATE TABLE parents(child ${scalar.physical}, parent ${scalar.physical});
        CREATE TABLE documents(id ${scalar.physical});
        CREATE INDEX ON parents(child);
        CREATE INDEX ON grants(resource);
        INSERT INTO grants VALUES ('alice', '${scalar.ids[0]}');
        INSERT INTO parents VALUES ('${scalar.ids[1]}', '${scalar.ids[0]}');
        INSERT INTO documents VALUES ('${scalar.ids[0]}'), ('${scalar.ids[1]}'), (NULL);
      `);
      const nativePolicy = program
        .replace(/^deny.*$/m, "")
        .replaceAll("Document", scalar.qualifier)
        .replaceAll(/(resource|child|parent): "text"/g, `$1: "${scalar.physical}"`);
      const client = await db.createClient({
        program: nativePolicy,
        backend: createPostgresSqlCompiler({
          sources: sources.map((source) => ({
            ...source,
            schema: "public",
            terms: source.terms.map((term) =>
              term.type.type === "Document"
                ? { ...term, type: scalar.type, physicalType: scalar.physical }
                : term,
            ),
          })),
        }),
      });
      const actor = identity("User", "alice");
      const set = await client.sql.authorizedIds(actor, "read", wildcard(scalar.qualifier));
      const subset = await client.sql.isAuthorized(
        actor,
        "read",
        column("s.id", scalar.qualifier),
        {
          startParameter: set.nextParameter,
          correlated: true,
        },
      );
      const sql = `SELECT s.id::text AS id FROM documents s JOIN (${set.sql}) AS allowed ON s.id = allowed.value
         WHERE ${subset.sql} ORDER BY s.id`;
      const parameters = [...set.parameters, ...subset.parameters];
      const { rows } = await db.query(sql, parameters);
      await db.exec("SET enable_seqscan = off");
      const plan = await db.query(`EXPLAIN (FORMAT JSON, COSTS OFF) ${sql}`, parameters);
      const explained = JSON.stringify(plan.rows);
      expect(explained).toMatch(/"Index Cond":"[^"]*child =/);
      expect(explained).toMatch(
        /"Index Cond":"[^"]*resource =|"Hash Cond":"[^"]* = (?:grants|grants_row(?:_\d+)?)\.resource\)|"Join Filter":"\(rel_grant_\d+\.resource = w\d+\.node\)/,
      );
      expect(rows).toEqual(scalar.ids.map((id) => ({ id })));
    } finally {
      await db.close();
    }
  }, 30_000);
}
