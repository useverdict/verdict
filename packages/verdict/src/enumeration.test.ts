import { testPostgresAdapter } from "../../postgres/src/testing/adapter.js";
import { DatabaseSync } from "node:sqlite";
import { expect, it } from "vitest";
import { createSqliteBackend, createSqliteSource } from "@useverdict/sqlite";
import { createNodeSqliteAdapter } from "@useverdict/sqlite/node";
import { createClient, identity, constant, fact, wildcard } from "./index.js";

it("bounds distinct enumeration in SQL, throws by default and reports explicit truncation", () => {
  const db = new DatabaseSync(":memory:");
  const native = createNodeSqliteAdapter(db);
  let lastSql = "";
  let returnedRows = 0;
  const adapter = {
    ...native,
    query(sql: string, ...params: unknown[]) {
      const rows = native.query(sql, ...params);
      lastSql = sql;
      returnedRows = rows.length;
      return rows;
    },
  };
  const actor = identity("User", "a");
  const client = createClient({
    profile: "authorization",
    program: `@database("sqlite")
 @context declare grant(User, Document); @context declare other(User, Document); @context declare blocked(Document);
 allow(a, "read", r) if grant(a,r); allow(a, "read", r) if other(a,r); deny(a, "read", r) if blocked(r);`,
    backend: createSqliteBackend(createSqliteSource({ adapter, sources: [] })),
  });
  const contextFacts = ["grant", "other"].flatMap((name) =>
    ["a", "b", "c", "d"].map((id) => fact(name, actor, identity("Document", id))),
  );
  contextFacts.push(fact("blocked", identity("Document", "d")));
  try {
    expect(
      client.enumerate(actor, "read", { type: "Document" }, { contextFacts, limit: 2 }).size,
    ).toBe(2);
    expect(() =>
      client.enumerate(
        actor,
        "read",
        { type: "Document" },
        { contextFacts, limit: 2, overflow: "throw" },
      ),
    ).toThrow(
      expect.objectContaining({
        code: "enumeration-limit-exceeded",
        position: "resource",
        query: {
          name: "authorize",
          terms: [
            actor,
            constant("read"),
            { kind: "variable", name: "value", qualifier: "Document" },
          ],
        },
        limit: 2,
      }),
    );
    expect(returnedRows).toBe(3);
    expect(lastSql).toMatch(/SELECT DISTINCT[\s\S]*LIMIT 3/);
    const partial = client.enumerate(
      actor,
      "read",
      { type: "Document" },
      {
        contextFacts,
        limit: 2,
        overflow: "truncate",
      },
    );
    expect(partial.values.size).toBe(2);
    expect(partial.truncated).toBe(true);
    const complete = client.enumerate(
      actor,
      "read",
      { type: "Document" },
      {
        contextFacts,
        limit: 3,
        overflow: "truncate",
      },
    );
    expect(complete).toEqual({
      values: new Set(["a", "b", "c"].map((id) => identity("Document", id))),
      truncated: false,
    });
    expect(returnedRows).toBe(3);
    expect(
      client.enumerate(actor, "read", { type: "Document" }, { contextFacts, limit: 3 }),
    ).toEqual(new Set(["a", "b", "c"].map((id) => identity("Document", id))));
    expect(client.enumerate(actor, "read", { type: "Document" }, { contextFacts })).toEqual(
      new Set(["a", "b", "c"].map((id) => identity("Document", id))),
    );
    expect(lastSql).not.toMatch(/LIMIT /);
    for (const options of [
      { limit: NaN },
      { limit: Infinity },
      { limit: 1.5 },
      { limit: Number.MAX_SAFE_INTEGER },
    ])
      expect(() => client.enumerate(actor, "read", { type: "Document" }, options)).toThrow(
        /limit/i,
      );
    expect(() =>
      client.enumerate(actor, "read", { type: "Document" }, { contextFacts, overflow: "truncate" }),
    ).toThrow(/limit/i);
  } finally {
    db.close();
  }
});

it("resolves error instances and factories with per-call precedence", () => {
  const db = new DatabaseSync(":memory:");
  const actor = identity("User", "a");
  const resource = identity("Document", "a");
  const global = new Error("global denial");
  const local = new Error("local denial");
  const client = createClient({
    profile: "authorization",
    program: '@database("sqlite") allow(User:a,"read",Document:a);',
    backend: createSqliteBackend(
      createSqliteSource({ adapter: createNodeSqliteAdapter(db), sources: [] }),
    ),
    error: () => global,
  });
  try {
    expect(() => client.enforce(actor, "write", resource)).toThrow(global);
    expect(() => client.enforce(actor, "write", resource, { error: () => local })).toThrow(local);
    expect(() => client.enforce(actor, "write", resource, { error: local })).toThrow(local);
    const instanceClient = createClient({
      profile: "authorization",
      program: '@database("sqlite")',
      backend: createSqliteBackend(
        createSqliteSource({ adapter: createNodeSqliteAdapter(db), sources: [] }),
      ),
      error: global,
    });
    expect(() => instanceClient.enforce(actor, "write", resource)).toThrow(global);
    let received: unknown[] = [];
    expect(() =>
      instanceClient.enforce(actor, "write", resource, {
        error: (...args) => {
          received = args;
          return local;
        },
      }),
    ).toThrow(local);
    expect(received).toEqual([actor, "write", resource]);
    expect(client.enforce(actor, "read", resource)).toBeUndefined();
  } finally {
    db.close();
  }
});

it("preserves asynchronous options and distinct bounds on PostgreSQL", async () => {
  const { PGlite } = await import("@electric-sql/pglite");
  const { createPostgresBackend } = await import("@useverdict/postgres");
  const db = new PGlite();
  let sql = "";
  let returnedRows = 0;
  const executor = {
    async query(text: string, values: unknown[]) {
      const result = await db.query<Record<string, unknown>>(text, values);
      sql = text;
      returnedRows = result.rows.length;
      return result;
    },
  };
  const actor = identity("User", "a");
  const client = createClient({
    profile: "authorization",
    program: `@database("postgres") @context declare grant(User,Document); @context declare other(User,Document); declare $now: int; allow(a,"read",r) if grant(a,r) and $now > 0; allow(a,"read",r) if other(a,r) and $now > 0;`,
    backend: createPostgresBackend({ sources: [], adapter: testPostgresAdapter(executor) }),
  });
  const options = {
    contextFacts: ["grant", "other"].flatMap((name) =>
      ["a", "b", "c"].map((id) => fact(name, actor, identity("Document", id))),
    ),
    runtimeBindings: { now: { kind: "constant" as const, value: 1 } },
  };
  try {
    await expect(
      client.enumerate(
        actor,
        "read",
        { type: "Document" },
        { ...options, limit: 2, overflow: "throw" },
      ),
    ).rejects.toMatchObject({ code: "enumeration-limit-exceeded" });
    expect(returnedRows).toBe(3);
    expect(sql).toMatch(/SELECT DISTINCT[\s\S]*LIMIT 3/);
    const partial = await client.enumerate(
      actor,
      "read",
      { type: "Document" },
      {
        ...options,
        limit: 2,
        overflow: "truncate",
      },
    );
    expect(partial.values.size).toBe(2);
    expect(partial.truncated).toBe(true);
    expect(
      await client.enumerate(
        actor,
        "read",
        { type: "Document" },
        { ...options, limit: 3, overflow: "truncate" },
      ),
    ).toEqual({
      values: new Set(["a", "b", "c"].map((id) => identity("Document", id))),
      truncated: false,
    });
    expect(await client.enumerate(null, "read", identity("Document", "a"), options)).toEqual(
      new Set([actor]),
    );
    expect(
      await client.enumerate(actor, { type: "string" }, identity("Document", "a"), options),
    ).toEqual(new Set([constant("read")]));
  } finally {
    await db.close();
  }
});

it("enumerates one position with typed and mixed values, counting logical terms before limiting", () => {
  const db = new DatabaseSync(":memory:");
  const actor = identity("User", "alice");
  const resource = identity("Document", "shared");
  const mixed = [
    identity("Document", "same"),
    identity("Folder", "same"),
    constant("same"),
    constant(7),
    constant(true),
  ];
  const grants = [
    ...mixed.flatMap((value) => [
      fact("grant", actor, constant("read"), value),
      fact("other", actor, constant("read"), value),
    ]),
    fact("grant", identity("User", "bob"), constant("read"), resource),
    fact("grant", actor, constant("write"), resource),
    fact("grant", actor, constant("read"), resource),
    fact("grant", constant("alice"), constant("read"), resource),
    fact("grant", identity("Service", "alice"), constant("read"), resource),
    fact("grant", actor, constant(7), resource),
  ];
  const client = createClient({
    profile: "authorization",
    program: `@database("sqlite")
   @context declare grant(*,string,*); @context declare other(*,string,*);
   allow(a,action,r) if grant(a,action,r); allow(a,action,r) if other(a,action,r);`,
    backend: createSqliteBackend(
      createSqliteSource({ adapter: createNodeSqliteAdapter(db), sources: [] }),
    ),
  });
  const options = { contextFacts: grants };
  try {
    expect(client.enumerate(actor, "read", wildcard(), options)).toEqual(
      new Set([...mixed, resource]),
    );
    expect(client.enumerate(actor, "read", { type: "string" }, { ...options, limit: 1 })).toEqual(
      new Set([constant("same")]),
    );
    expect(client.enumerate(actor, "read", { type: "int" }, options)).toEqual(
      new Set([constant(7)]),
    );
    expect(client.enumerate(actor, "read", { type: "boolean" }, options)).toEqual(
      new Set([constant(true)]),
    );
    expect(client.enumerate(wildcard("User"), "read", resource, { ...options, limit: 2 })).toEqual(
      new Set([actor, identity("User", "bob")]),
    );
    expect(client.enumerate(actor, null, resource, options)).toEqual(
      new Set([constant("read"), constant("write"), constant(7)]),
    );
    expect(() =>
      client.enumerate(null, "read", resource, { ...options, limit: 1, overflow: "throw" }),
    ).toThrow(
      expect.objectContaining({
        position: "actor",
        query: {
          name: "authorize",
          terms: [{ kind: "variable", name: "value" }, constant("read"), resource],
        },
        limit: 1,
      }),
    );
    expect(client.enumerate(actor, { type: "string" }, resource, { ...options, limit: 2 })).toEqual(
      new Set([constant("read"), constant("write")]),
    );
    expect(client.enumerate(actor, { type: "int" }, resource, { ...options, limit: 1 })).toEqual(
      new Set([constant(7)]),
    );
    const sample = client.enumerate(actor, "read", null, {
      ...options,
      limit: 5,
      overflow: "truncate",
    });
    expect(sample.values.size).toBe(5);
    expect(sample.truncated).toBe(true);
    for (const args of [
      [actor, "read", resource],
      [null, "read", null],
      [actor, {}, null],
      [actor, "read", { type: "" }],
      [actor, "read", { type: "User", id: "accidental" }],
      [actor, constant("read"), null],
    ]) {
      // @ts-expect-error Runtime validation protects JavaScript and otherwise untyped callers.
      expect(() => client.enumerate(...args)).toThrow(/unbound|placeholder|bound action/i);
    }
  } finally {
    db.close();
  }
});
