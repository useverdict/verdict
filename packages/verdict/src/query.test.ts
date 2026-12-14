import { testPostgresAdapter } from "../../postgres/src/testing/adapter.js";
import { DatabaseSync } from "node:sqlite";
import { expect, it } from "vitest";
import {
  createSqliteBackend,
  createSqliteSource,
  createSqliteBackendAsync,
  createSqliteSourceAsync,
} from "@useverdict/sqlite";
import { createNodeSqliteAdapter } from "@useverdict/sqlite/node";
import { createClient, identity, constant, fact } from "./index.js";
import type { Query, ResultBoundOptions } from "./index.js";

it("applies explicit distinct query tripwires before materialization", () => {
  const db = new DatabaseSync(":memory:");
  const native = createNodeSqliteAdapter(db);
  let sql = "";
  let count = 0;
  const adapter = {
    ...native,
    query(text: string, ...params: unknown[]) {
      const rows = native.query(text, ...params);
      sql = text;
      count = rows.length;
      return rows;
    },
  };
  const client = createClient({
    profile: "general",
    program: `@database("sqlite") @context declare first(string,int); @context declare second(string,int); result(x,y) if first(x,y); result(x,y) if second(x,y); unbounded(value) if 1 = 1;`,
    backend: createSqliteBackend(createSqliteSource({ adapter, sources: [] })),
  });
  const query: Query = {
    name: "result",
    terms: [
      { kind: "variable", name: "x" },
      { kind: "variable", name: "y" },
    ],
  };
  const contextFacts = ["first", "second"].flatMap((name) => [
    fact(name, constant("a"), constant(1)),
    fact(name, constant("a"), constant(2)),
    fact(name, constant("b"), constant(1)),
  ]);
  const expected = [
    { x: constant("a"), y: constant(1) },
    { x: constant("a"), y: constant(2) },
    { x: constant("b"), y: constant(1) },
  ];
  try {
    expect(client.query(query, { contextFacts })).toHaveLength(3);
    expect(client.query(query, { contextFacts, limit: 2 })).toHaveLength(2);
    expect(() => client.query(query, { contextFacts, limit: 2, overflow: "throw" })).toThrow(
      expect.objectContaining({ code: "query-limit-exceeded", query, limit: 2 }),
    );
    expect(count).toBe(3);
    expect(sql).toMatch(/SELECT DISTINCT[\s\S]*LIMIT 3/);
    const sample = client.query(query, { contextFacts, limit: 2, overflow: "truncate" });
    expect(sample.bindings).toHaveLength(2);
    expect(sample.truncated).toBe(true);
    expect(client.query(query, { contextFacts, limit: 3, overflow: "truncate" })).toEqual({
      bindings: expect.arrayContaining(expected),
      truncated: false,
    });
    expect(client.query(query, { contextFacts, limit: 3 })).toEqual(
      expect.arrayContaining(expected),
    );
    // @ts-expect-error Raw engine truncation must not silently limit client results.
    expect(client.query(query, { contextFacts, distinctLimit: 1 })).toHaveLength(3);
    for (const options of [
      { limit: NaN },
      { limit: Infinity },
      { limit: 1.5 },
      { limit: Number.MAX_SAFE_INTEGER },
    ])
      expect(() => client.query(query, options)).toThrow(/limit/i);
    expect(() => client.query(query, { contextFacts, overflow: "truncate" })).toThrow(/limit/i);
    expect(() =>
      client.query(
        { name: "unbounded", terms: [{ kind: "variable", name: "value" }] },
        { limit: 2, overflow: "truncate" },
      ),
    ).toThrow(expect.objectContaining({ code: "unbound-output" }));
  } finally {
    db.close();
  }
});

it.each(["sync", "async"] as const)(
  "guards generic authorization evaluation without restricting general context (%s)",
  async (execution) => {
    const db = new DatabaseSync(":memory:");
    const native = createNodeSqliteAdapter(db);
    const program = '@database("sqlite")';
    const { auth, general } = await (async () => {
      if (execution === "sync") {
        const backend = createSqliteBackend(createSqliteSource({ adapter: native, sources: [] }));
        return {
          auth: createClient({ profile: "authorization", program, backend }),
          general: createClient({ profile: "general", program, backend }),
        };
      }
      const backend = createSqliteBackendAsync(
        await createSqliteSourceAsync({
          adapter: { query: async (sql, ...params) => native.query(sql, ...params) },
          sources: [],
        }),
      );
      return {
        auth: createClient({ profile: "authorization", program, backend }),
        general: createClient({ profile: "general", program, backend }),
      };
    })();
    const actor = identity("User", "a");
    const resource = identity("Document", "d");
    const query = { name: "authorize", terms: [actor, constant("read"), resource] };
    const options = { contextFacts: [fact("authorize", ...query.terms)] };
    try {
      await expect(async () => await auth.check(query, options)).rejects.toThrow(/reserved/);
      await expect(async () => await auth.query(query, options)).rejects.toThrow(/reserved/);
      await expect(async () => await auth.prove(query, options)).rejects.toThrow(/reserved/);
      expect(await general.check(query, options)).toBe(true);
      expect(await general.query(query, options)).toEqual([{}]);
      expect((await general.prove(query, options)).result).toBe(true);
    } finally {
      db.close();
    }
  },
);

it("preserves async PostgreSQL connection, context and runtime options with query metadata", async () => {
  const { PGlite } = await import("@electric-sql/pglite");
  const { createPostgresBackend } = await import("@useverdict/postgres");
  const db = new PGlite();
  const conn = {
    query: (sql: string, values: unknown[]) => db.query<Record<string, unknown>>(sql, values),
  };
  const client = createClient({
    profile: "general",
    program:
      '@database("postgres") @context declare tuple(string,int); declare $now: int; result(x,y) if tuple(x,y) and $now > 0;',
    backend: createPostgresBackend({ sources: [], adapter: testPostgresAdapter<typeof conn>() }),
  });
  const query: Query = {
    name: "result",
    terms: [
      { kind: "variable", name: "x" },
      { kind: "variable", name: "y" },
    ],
  };
  const original = structuredClone(query);
  const options = {
    conn,
    contextFacts: [
      fact("tuple", constant("a"), constant(1)),
      fact("tuple", constant("a"), constant(2)),
      fact("tuple", constant("b"), constant(1)),
    ],
    runtimeBindings: { now: constant(1) },
  };
  try {
    const pending = client.query(query, { ...options, limit: 1, overflow: "throw" });
    query.terms[0] = constant("changed after capture");
    await expect(pending).rejects.toMatchObject({
      code: "query-limit-exceeded",
      query: original,
      limit: 1,
    });
    const sample = await client.query(original, { ...options, limit: 1, overflow: "truncate" });
    expect(sample.bindings).toHaveLength(1);
    expect(sample.truncated).toBe(true);
    const complete = await client.query(original, { ...options, limit: 3, overflow: "truncate" });
    expect(complete.bindings).toHaveLength(3);
    expect(complete.truncated).toBe(false);
    expect(await client.query(original, { ...options, limit: 0 })).toHaveLength(3);
  } finally {
    await db.close();
  }
});

it.each(["query", "enumerate"] as const)(
  "leaves %s uncapped unless a tripwire or explicit truncation is requested",
  (method) => {
    const db = new DatabaseSync(":memory:");
    db.exec(
      "CREATE TABLE items(id TEXT); WITH RECURSIVE seq(n) AS (VALUES(1) UNION ALL SELECT n+1 FROM seq WHERE n<1025) INSERT INTO items SELECT CAST(n AS TEXT) FROM seq",
    );
    const native = createNodeSqliteAdapter(db);
    let sql = "";
    const client = createClient({
      profile: "authorization",
      program:
        '@database("sqlite") declare item(Document); allow(actor,"read",resource) if item(resource);',
      backend: createSqliteBackend(
        createSqliteSource({
          adapter: {
            ...native,
            query(text: string, ...params: unknown[]) {
              sql = text;
              return native.query(text, ...params);
            },
          },
          sources: [
            {
              predicate: "item",
              table: "items",
              terms: [{ column: "id", type: { kind: "identity", type: "Document" } }],
            },
          ],
        }),
      ),
    });
    const query: Query = { name: "item", terms: [{ kind: "variable", name: "value" }] };
    const run = (options: ResultBoundOptions = {}) =>
      method === "query"
        ? client.query(query, options)
        : client.enumerate(identity("User", "a"), "read", null, options);
    const size = (result: ReturnType<typeof run>): number =>
      Array.isArray(result)
        ? result.length
        : result instanceof Set
          ? result.size
          : "bindings" in result
            ? result.bindings.length
            : result.values.size;
    try {
      expect(size(run())).toBe(1025);
      expect(sql).not.toMatch(/LIMIT /);
      expect(() => run({ limit: 1024, overflow: "throw" })).toThrow(
        expect.objectContaining({
          code: method === "query" ? "query-limit-exceeded" : "enumeration-limit-exceeded",
          limit: 1024,
        }),
      );
      expect(sql).toMatch(/SELECT DISTINCT[\s\S]*LIMIT 1025/);
      expect(size(run({ limit: 1024 }))).toBe(1024);
      const sample = run({ limit: 1024, overflow: "truncate" });
      expect(size(sample)).toBe(1024);
      expect(sample).toMatchObject({ truncated: true });
      expect(size(run({ limit: 1025 }))).toBe(1025);
      for (const limit of [0, -1]) {
        expect(size(run({ limit }))).toBe(1025);
        expect(sql).toContain("verdict_distinct_bindings");
        expect(sql).not.toMatch(/LIMIT /);
        for (const overflow of ["truncate", "throw"] as const)
          expect(() => run({ limit, overflow })).toThrow(/overflow/i);
      }
      for (const overflow of ["truncate", "throw"] as const)
        expect(() => run({ overflow })).toThrow(/overflow/i);
      for (const overflow of ["ignore", null, true]) {
        // @ts-expect-error Runtime validation also protects JavaScript callers.
        expect(() => run({ limit: 1, overflow })).toThrow(/overflow/i);
      }
      db.exec("INSERT INTO items VALUES ('1')");
      expect(size(run({ limit: 0 }))).toBe(1025);
      db.exec("DELETE FROM items WHERE id='1025'");
      expect(size(run())).toBe(1024);
      expect(run({ limit: 1024, overflow: "truncate" })).toMatchObject({ truncated: false });
    } finally {
      db.close();
    }
  },
);

it("compiles SQLite constants without a runtime relation and rejects explicit overrides", () => {
  const db = new DatabaseSync(":memory:");
  try {
    const native = createNodeSqliteAdapter(db);
    const statements: string[] = [];
    const adapter = {
      ...native,
      query(sql: string, ...parameters: unknown[]) {
        statements.push(sql);
        return native.query(sql, ...parameters);
      },
    };
    const client = createClient({
      profile: "general",
      program: '@database("sqlite"); result($answer); const $answer = 42;',
      backend: createSqliteBackend(createSqliteSource({ adapter, sources: [] })),
    });
    const query: Query = { name: "result", terms: [{ kind: "variable", name: "value" }] };
    expect(client.query(query)).toEqual([{ value: constant(42) }]);
    expect(statements.some((sql) => /SELECT/i.test(sql))).toBe(true);
    expect(statements.join("\n")).not.toContain("verdict_runtime_");
    expect(() => client.query(query, { runtimeBindings: { answer: constant(7) } })).toThrow(
      expect.objectContaining({ category: "invalid_input", code: "runtime-constant-override" }),
    );
  } finally {
    db.close();
  }
});
