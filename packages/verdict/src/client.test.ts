import { testPostgresAdapter } from "../../postgres/src/testing/adapter.js";
import { DatabaseSync } from "node:sqlite";
import { PGlite } from "@electric-sql/pglite";
import { expect, it } from "vitest";
import { createPostgresBackend } from "@useverdict/postgres";
import {
  createSqliteBackend,
  createSqliteSource,
  createSqliteBackendAsync,
  createSqliteSourceAsync,
} from "@useverdict/sqlite";
import { createNodeSqliteAdapter } from "@useverdict/sqlite/node";
import { createClient } from "./index.js";
import type { VerdictProgram } from "./index.js";
import type { Backend, RuntimeOptions } from "@useverdict/engine";

const actor = { kind: "identity" as const, type: "User", id: "alice" };
const resource = { kind: "identity" as const, type: "Document", id: "doc" };
const program =
  '@database("sqlite") declare owns(User, Document); allow(actor, "read", resource) if owns(actor, resource)';
const terms = [
  { column: "actor", type: { kind: "identity" as const, type: "User" } },
  { column: "resource", type: { kind: "identity" as const, type: "Document" } },
];

it("evaluates .vd policies on an existing SQLite application database", () => {
  const db = new DatabaseSync(":memory:");
  db.exec(
    "CREATE TABLE ownership(actor TEXT, resource TEXT); INSERT INTO ownership VALUES('alice','doc')",
  );
  const client = createClient({
    profile: "authorization",
    program: `@profile("authorization")\n// @verdict:validate mode=script\n// @verdict:unknown\n${program}`,
    backend: createSqliteBackend(
      createSqliteSource({
        adapter: createNodeSqliteAdapter(db),
        sources: [{ predicate: "owns", table: "ownership", terms }],
      }),
    ),
  });
  try {
    expect(client.authorize(actor, "read", resource)).toBe(true);
    expect(client.authorize(actor, "write", resource)).toBe(false);
    expect(
      client.prove({ name: "allow", terms: [actor, { kind: "constant", value: "read" }, resource] })
        .evidence,
    ).not.toBeNull();
  } finally {
    db.close();
  }
});

it.each([
  ["authorization", "general"],
  ["general", "authorization"],
] as const)("requires the %s client to agree with an explicit file profile", (profile, other) => {
  const db = new DatabaseSync(":memory:");
  try {
    db.exec("CREATE TABLE ownership(actor TEXT, resource TEXT)");
    const backend = createSqliteBackend(
      createSqliteSource({
        adapter: createNodeSqliteAdapter(db),
        sources: [{ predicate: "owns", table: "ownership", terms }],
      }),
    );
    expect(() =>
      createClient({
        profile,
        backend,
        program: `@profile("${other}") ${program}`,
      }),
    ).toThrow(
      expect.objectContaining({
        name: "ProgramValidationError",
        errors: [expect.objectContaining({ code: "profile-mismatch" })],
      }),
    );
    for (const header of ["", `@profile("${profile}") `]) {
      expect(() => createClient({ profile, backend, program: header + program })).not.toThrow();
    }
  } finally {
    db.close();
  }
});

it("retains PostgreSQL per-request transaction selection and transaction visibility", async () => {
  const db = new PGlite();
  await db.exec("CREATE TABLE ownership(actor TEXT, resource TEXT)");
  const conn = {
    query: async (sql: string, values: unknown[]) => db.query<Record<string, unknown>>(sql, values),
  };
  const client = createClient({
    profile: "authorization",
    program: program.replace('"sqlite"', '"postgres"'),
    backend: createPostgresBackend({
      adapter: testPostgresAdapter<typeof conn>(),
      sources: [
        {
          predicate: "owns",
          schema: "public",
          table: "ownership",
          terms: terms.map((term) => ({ ...term, physicalType: "text" as const })),
        },
      ],
    }),
  });
  try {
    await db.exec("BEGIN; INSERT INTO ownership VALUES('alice','doc')");
    expect(await client.authorize(actor, "read", resource, { tx: conn })).toBe(true);
    await db.exec("ROLLBACK");
    expect(await client.authorize(actor, "read", resource, { conn })).toBe(false);
  } finally {
    await db.close();
  }
});

it.each(["sync", "async"] as const)(
  "%s authorization applies deny precedence and never treats can as a grant",
  async (execution) => {
    const db = new DatabaseSync(":memory:");
    const adapter = createNodeSqliteAdapter(db);
    const backend: Backend<VerdictProgram, unknown, RuntimeOptions, "read-only"> =
      execution === "sync"
        ? createSqliteBackend(createSqliteSource({ adapter, sources: [] }))
        : createSqliteBackendAsync(
            await createSqliteSourceAsync({
              adapter: { query: async (sql, ...params) => adapter.query(sql, ...params) },
              sources: [],
            }),
          );
    const allow = 'allow(User:alice, "read", Document:doc);';
    const deny = 'deny(User:alice, "read", Document:doc);';
    try {
      for (const [source, expected] of [
        [allow, true],
        [allow + deny, false],
        [deny, false],
        ['can(User:alice, "read", Document:doc);', false],
      ] as const) {
        const client = createClient({
          profile: "authorization",
          program: `@database("sqlite") ${source}`,
          backend,
        });
        expect(await client.authorize(actor, "read", resource), source).toBe(expected);
        if (source === allow + deny) {
          await expect(
            async () =>
              await client.authorize(actor, "read", resource, {
                contextFacts: [
                  {
                    name: "authorize",
                    terms: [actor, { kind: "constant", value: "read" }, resource],
                  },
                ],
              }),
          ).rejects.toThrow("reserved");
          expect(
            await client.check({
              name: "allow",
              terms: [actor, { kind: "constant", value: "read" }, resource],
            }),
          ).toBe(true);
        }
      }
      const client = createClient({
        profile: "authorization",
        program: `@database("sqlite") ${allow}`,
        backend,
      });
      expect(
        await client.authorize(actor, "read", resource, {
          contextFacts: [
            { name: "deny", terms: [actor, { kind: "constant", value: "read" }, resource] },
          ],
        }),
      ).toBe(false);
      expect(await client.authorize(actor, "read", resource)).toBe(true);
    } finally {
      db.close();
    }
  },
);

it("applies mapped deny facts without requiring an authored deny rule", () => {
  const db = new DatabaseSync(":memory:");
  db.exec(
    "CREATE TABLE blocks(actor TEXT, action TEXT, resource TEXT); INSERT INTO blocks VALUES('alice','read','doc')",
  );
  const client = createClient({
    profile: "authorization",
    program: '@database("sqlite") allow(User:alice, "read", Document:doc);',
    backend: createSqliteBackend(
      createSqliteSource({
        adapter: createNodeSqliteAdapter(db),
        sources: [
          {
            predicate: "deny",
            table: "blocks",
            terms: [
              terms[0],
              { column: "action", type: { kind: "constant", valueType: "string" } },
              terms[1],
            ],
          },
        ],
      }),
    ),
  });
  try {
    expect(client.authorize(actor, "read", resource)).toBe(false);
  } finally {
    db.close();
  }
});

it("reserves the generated authorization root with an authorization header", () => {
  const db = new DatabaseSync(":memory:");
  try {
    expect(() =>
      createClient({
        profile: "authorization",
        program: '@profile("authorization")\nauthorize(User:alice, "read", Document:doc);',
        backend: createSqliteBackend(
          createSqliteSource({ adapter: createNodeSqliteAdapter(db), sources: [] }),
        ),
      }),
    ).toThrow("reserved");
  } finally {
    db.close();
  }
});

it.each(["PostgreSQL", "SQLite"] as const)(
  "%s source catalogs are neutral while authorization construction protects its root",
  (database) => {
    const db = new DatabaseSync(":memory:");
    const columns = [
      terms[0],
      { column: "action", type: { kind: "constant" as const, valueType: "string" as const } },
      terms[1],
    ];
    const backend: Backend<VerdictProgram, unknown, RuntimeOptions, "read-only"> =
      database === "PostgreSQL"
        ? createPostgresBackend({
            sources: [
              {
                predicate: "authorize",
                schema: "public",
                table: "overrides",
                terms: columns.map((term) => ({ ...term, physicalType: "text" as const })),
              },
            ],
          })
        : createSqliteBackend(
            createSqliteSource({
              adapter: createNodeSqliteAdapter(db),
              sources: [{ predicate: "authorize", table: "overrides", terms: columns }],
            }),
          );
    try {
      expect(() =>
        createClient({
          profile: "authorization",
          program: `@database("${database === "PostgreSQL" ? "postgres" : "sqlite"}") allow(User:alice, "read", Document:doc);`,
          backend,
        }),
      ).toThrow("reserved");
      const general = createClient({
        profile: "general",
        program: `@database("${database === "PostgreSQL" ? "postgres" : "sqlite"}") authorize("authored");`,
        backend,
      });
      expect("authorize" in general).toBe(false);
    } finally {
      db.close();
    }
  },
);

it("uses the construction general profile without injecting authorization behavior", () => {
  const db = new DatabaseSync(":memory:");
  const source =
    '@profile("general")\nauthorize("custom"); allow(User:alice, "read", Document:doc);';
  const construction = {
    profile: "general" as const,
    program: `@database("sqlite") ${source}`,
    backend: createSqliteBackend(
      createSqliteSource({ adapter: createNodeSqliteAdapter(db), sources: [] }),
    ),
  };
  try {
    const client = createClient(construction);
    expect("authorize" in client).toBe(false);
    expect(
      client.check({ name: "authorize", terms: [{ kind: "constant", value: "custom" }] }),
    ).toBe(true);
    expect(
      client.check({
        name: "authorize",
        terms: [actor, { kind: "constant", value: "read" }, resource],
      }),
    ).toBe(false);
    expect(
      client.check({
        name: "allow",
        terms: [actor, { kind: "constant", value: "read" }, resource],
      }),
    ).toBe(true);
  } finally {
    db.close();
  }
});
