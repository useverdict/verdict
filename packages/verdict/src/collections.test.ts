import { testPostgresAdapter } from "../../postgres/src/testing/adapter.js";
import { DatabaseSync } from "node:sqlite";
import { expect, it } from "vitest";
import { createSqliteBackend, createSqliteSource } from "@useverdict/sqlite";
import { createNodeSqliteAdapter } from "@useverdict/sqlite/node";
import { createClient } from "./index.js";
import type { GroundTerm } from "./index.js";

it("filters finite candidates with deny precedence, duplicates and request options across chunks", () => {
  const db = new DatabaseSync(":memory:");
  const client = createClient({
    profile: "authorization",
    program: `
 @database("sqlite")
 @context declare authenticated(User);
 @context declare blocked(Document);
 declare $now: int;
 allow(actor, "read", resource) if authenticated(actor) and $now > 0;
 deny(actor, "read", resource) if blocked(resource);
 `,
    backend: createSqliteBackend(
      createSqliteSource({ adapter: createNodeSqliteAdapter(db), sources: [] }),
    ),
  });
  const actor = { kind: "identity" as const, type: "User", id: "a" };
  const resource = (id: string) => ({ kind: "identity" as const, type: "Document", id });
  const items: GroundTerm[] = [
    resource("a"),
    resource("b"),
    resource("a"),
    resource("c"),
    { kind: "identity", type: "Folder", id: "b" },
    { kind: "constant", value: "b" },
  ];
  const options = {
    chunkSize: 1,
    runtimeBindings: { now: { kind: "constant" as const, value: 1 } },
    contextFacts: [
      { name: "authenticated", terms: [actor] },
      { name: "blocked", terms: [resource("b")] },
    ],
  };
  try {
    expect(client.filter(actor, "read", items, options)).toEqual([
      items[0],
      items[2],
      items[3],
      items[4],
      items[5],
    ]);
    expect(client.enumerate(actor, "read", { type: "Document" }, options)).toEqual(new Set());
    expect(() => client.enforce(actor, "read", resource("b"), options)).toThrow(/denied/i);
  } finally {
    db.close();
  }
});

it("reduces parameter-budget chunks inside one SQLite snapshot without partial results", () => {
  const db = new DatabaseSync(":memory:");
  const native = createNodeSqliteAdapter(db);
  let snapshots = 0;
  const adapter = {
    ...native,
    sqliteLimits: { maxParameters: 12, maxSqlBytes: 100_000, maxCompoundTerms: 500 },
    transaction<T>(operation: () => T): T {
      snapshots++;
      return native.transaction(operation);
    },
  };
  const client = createClient({
    profile: "authorization",
    program: `@database("sqlite") allow(actor, "read", resource) if 1 = 1;`,
    backend: createSqliteBackend(createSqliteSource({ adapter, sources: [] })),
  });
  const actor = { kind: "identity" as const, type: "User", id: "a" };
  const items = Array.from({ length: 20 }, (_, i) => ({
    kind: "identity" as const,
    type: "Document",
    id: String(i),
  }));
  try {
    expect(client.filter(actor, "read", items)).toEqual(items);
    expect(snapshots).toBe(1);
  } finally {
    db.close();
  }
});

it("filters PostgreSQL candidates in one snapshot transaction with per-call request facts", async () => {
  const { PGlite } = await import("@electric-sql/pglite");
  const { createPostgresBackend } = await import("@useverdict/postgres");
  const db = new PGlite();
  let snapshots = 0;
  const adapter = testPostgresAdapter(db);
  const transaction: typeof adapter.transaction = (selection, operation) => {
    snapshots++;
    return adapter.transaction(selection, operation);
  };
  const client = createClient({
    profile: "authorization",
    program: `@database("postgres") @context declare authenticated(User); allow(actor, "read", resource) if authenticated(actor);`,
    backend: createPostgresBackend({ sources: [], adapter: { ...adapter, transaction } }),
  });
  const actor = { kind: "identity" as const, type: "User", id: "a" };
  const items = ["a", "b", "c"].map((id) => ({ kind: "identity" as const, type: "Document", id }));
  try {
    expect(
      await client.filter(actor, "read", items, {
        chunkSize: 1,
        contextFacts: [{ name: "authenticated", terms: [actor] }],
      }),
    ).toEqual(items);
    expect(snapshots).toBe(1);
  } finally {
    await db.close();
  }
});

it("pins adapter-backed filters to one snapshot and reuses a caller transaction", async () => {
  const { PGlite } = await import("@electric-sql/pglite");
  const { createPostgresBackend } = await import("@useverdict/postgres");
  const { createNodePostgresAdapter } = await import("@useverdict/postgres/adapters/node-postgres");
  const db = new PGlite();
  const statements: string[] = [];
  let acquired = 0;
  let released = 0;
  const conn = {
    query: (request: string | { text: string; values: unknown[] }) => {
      const { text, values } =
        typeof request === "string" ? { text: request, values: [] } : request;
      statements.push(text);
      return db.query(text, values);
    },
    release: () => {
      released++;
    },
  };
  const pool = {
    connect: async () => {
      acquired++;
      return conn;
    },
  };
  const adapter = createNodePostgresAdapter(
    pool as unknown as Parameters<typeof createNodePostgresAdapter>[0],
  );
  const handle = conn as unknown as NonNullable<
    Parameters<typeof adapter.withConnection>[0]["conn"]
  >;
  const client = createClient({
    profile: "authorization",
    program: `@database("postgres")
      @table("grants", actor: "text", resource: "text") declare grant(User, Document);
      allow(actor, "read", resource) if grant(actor, resource);`,
    backend: createPostgresBackend({
      adapter,
      sources: [
        {
          predicate: "grant",
          schema: "public",
          table: "grants",
          terms: [
            { column: "actor", type: { kind: "identity", type: "User" }, physicalType: "text" },
            {
              column: "resource",
              type: { kind: "identity", type: "Document" },
              physicalType: "text",
            },
          ],
        },
      ],
    }),
  });
  const actor = { kind: "identity" as const, type: "User", id: "a" };
  const items = ["a", "b"].map((id) => ({ kind: "identity" as const, type: "Document", id }));
  try {
    await db.exec(
      `CREATE TABLE grants(actor text, resource text); INSERT INTO grants VALUES ('a', 'a'), ('a', 'b');`,
    );
    await client.verifyTables();
    await client.enforce(actor, "read", items[0]);
    expect([acquired, released]).toEqual([2, 2]);
    await expect(
      client.filter(actor, "read", items, { conn: handle, chunkSize: 1 }),
    ).resolves.toEqual(items);
    expect(statements.filter((sql) => sql.startsWith("SET TRANSACTION"))).toEqual([
      "SET TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY",
    ]);
    expect(statements.filter((sql) => sql === "BEGIN" || sql === "COMMIT")).toEqual([
      "BEGIN",
      "COMMIT",
    ]);
    expect([acquired, released]).toEqual([2, 2]);
    expect(client).not.toHaveProperty("withSnapshot");
    await expect(client.filter(actor, "read", items)).resolves.toEqual(items);
    expect([acquired, released]).toEqual([3, 3]);

    statements.length = 0;
    await db.exec("BEGIN; DELETE FROM grants WHERE resource = 'b';");
    await expect(
      client.filter(actor, "read", items, { tx: handle, chunkSize: 1 }),
    ).resolves.toEqual([items[0]]);
    expect(statements.some((sql) => /^(BEGIN|COMMIT|ROLLBACK|SET TRANSACTION)/.test(sql))).toBe(
      false,
    );
    expect([acquired, released]).toEqual([3, 3]);
  } finally {
    await db.close();
  }
});

it("propagates a later chunk failure and rolls back its owned snapshot", () => {
  const db = new DatabaseSync(":memory:");
  const native = createNodeSqliteAdapter(db);
  let fail = false;
  let reads = 0;
  const adapter = {
    ...native,
    query(sql: string, ...values: unknown[]) {
      if (fail && ++reads === 2) throw new Error("database unavailable");
      return native.query(sql, ...values);
    },
  };
  const client = createClient({
    profile: "authorization",
    program: '@database("sqlite") allow(actor, "read", resource) if 1 = 1;',
    backend: createSqliteBackend(createSqliteSource({ adapter, sources: [] })),
  });
  fail = true;
  try {
    expect(() =>
      client.filter(
        { kind: "identity", type: "User", id: "a" },
        "read",
        ["a", "b"].map((id) => ({ kind: "identity" as const, type: "Document", id })),
        { chunkSize: 1 },
      ),
    ).toThrow("database unavailable");
    expect(db.isTransaction).toBe(false);
    expect(reads).toBe(2);
  } finally {
    db.close();
  }
});

it.each(["owned", "caller"] as const)(
  "retries a rejected Postgres.js filter chunk in a %s transaction",
  async (ownership) => {
    const { PGlite } = await import("@electric-sql/pglite");
    const { createPostgresBackend } = await import("@useverdict/postgres");
    const { createPostgresJsAdapter } = await import("@useverdict/postgres/adapters/postgres-js");
    const db = new PGlite();
    const failureMessage =
      ownership === "owned" ? "Max number of parameters (65534) exceeded" : "too many parameters";
    let attempts = 0;
    let released = 0;
    let committed = false;
    let savepoint = 0;
    function scope() {
      let rejected: unknown;
      return {
        get rejected() {
          return rejected;
        },
        unsafe(text: string, parameters: unknown[]) {
          return {
            async raw() {
              try {
                if (/^SELECT|^WITH/i.test(text) && ++attempts === 1) {
                  await db.exec(`DO $$ BEGIN RAISE EXCEPTION '${failureMessage}'; END $$`);
                }
                const result = await db.query<unknown[]>(text, parameters, { rowMode: "array" });
                if (text === "COMMIT") committed = true;
                return Object.assign(
                  result.rows.map((row) =>
                    row.map((value) => (value === null ? null : Buffer.from(String(value)))),
                  ),
                  {
                    columns: result.fields.map(({ name, dataTypeID }) => ({
                      name,
                      type: dataTypeID,
                    })),
                  },
                );
              } catch (error) {
                rejected ??= error;
                throw error;
              }
            },
          };
        },
        async savepoint<T>(operation: (tx: ReturnType<typeof scope>) => Promise<T>) {
          const name = `native_${++savepoint}`;
          await db.exec(`SAVEPOINT ${name}`);
          const child = scope();
          try {
            return await operation(child);
          } catch (error) {
            await db.exec(`ROLLBACK TO SAVEPOINT ${name}`);
            throw error;
          }
        },
      };
    }
    const pool = {
      reserve: async () => ({
        unsafe: scope().unsafe,
        release: async () => {
          released++;
        },
      }),
      async begin<T>(operation: (tx: ReturnType<typeof scope>) => Promise<T>) {
        await db.exec("BEGIN");
        const tx = scope();
        try {
          const result = await operation(tx);
          if (tx.rejected) throw tx.rejected;
          await db.exec("COMMIT");
          committed = true;
          return result;
        } catch (error) {
          await db.exec("ROLLBACK");
          throw error;
        }
      },
    };
    const adapter = createPostgresJsAdapter(
      pool as unknown as Parameters<typeof createPostgresJsAdapter>[0],
    );
    const client = createClient({
      profile: "authorization",
      program: `@database("postgres") @context declare authenticated(User); allow(actor, "read", resource) if authenticated(actor);`,
      backend: createPostgresBackend({ adapter, sources: [] }),
    });
    const actor = { kind: "identity" as const, type: "User", id: "a" };
    const items = ["a", "b"].map((id) => ({ kind: "identity" as const, type: "Document", id }));
    const options = { contextFacts: [{ name: "authenticated", terms: [actor] }] };
    try {
      if (ownership === "owned") {
        await expect(client.filter(actor, "read", items, options)).resolves.toEqual(items);
        expect(released).toBe(1);
      } else {
        await pool.begin(async (native) => {
          const tx = native as unknown as NonNullable<
            Parameters<typeof adapter.withConnection>[0]["tx"]
          >;
          await expect(client.filter(actor, "read", items, { ...options, tx })).resolves.toEqual(
            items,
          );
        });
        expect(released).toBe(0);
      }
      expect(committed).toBe(true);
      expect(attempts).toBe(3);
    } finally {
      await db.close();
    }
  },
);
