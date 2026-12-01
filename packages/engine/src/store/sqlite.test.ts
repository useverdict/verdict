import { beforeEach, describe, expect, it } from "vitest";
import type { Fact } from "../types.js";
import { NodeSqliteAdapter } from "./node-adapter.js";
import { createEvaluationTermCodec } from "./identity-codec.js";
import { COMPACT_FACT_ROW_PROJECTION, decodeCompactFact } from "./compact-operations.js";
import { SqliteFactStore } from "./sqlite.js";
import { SqliteSplitFactStore } from "./sqlite-split.js";

function constant(value: string | number | bigint | boolean): Fact["terms"][number] {
  return { kind: "constant", value };
}

function identity(type: string, id: string): Fact["terms"][number] {
  return { kind: "identity", type, id };
}

function fact(name: string, ...terms: Fact["terms"]): Fact {
  return { name, terms };
}

function count(adapter: NodeSqliteAdapter, where = "", ...params: unknown[]): number {
  return Number(adapter.query("SELECT COUNT(*) AS count FROM facts " + where, ...params)[0].count);
}

describe("SqliteFactStore fact lifecycle", () => {
  let adapter: NodeSqliteAdapter;
  let store: SqliteFactStore;

  beforeEach(() => {
    adapter = new NodeSqliteAdapter();
    store = new SqliteFactStore(adapter);
  });

  it("preserves adjacent large integers and canonicalizes mutation deltas", () => {
    const values = [-(2n ** 63n), 9007199254740992n, 9007199254740993n, 2n ** 63n - 1n, 42n];
    const facts = values.map((value) => fact("integer", constant(value)));
    const inserted = store.batchWithDelta(facts, []);
    expect(inserted.inserted).toBe(values.length);
    expect(inserted.delta.inserted).toEqual([...facts.slice(0, -1), fact("integer", constant(42))]);
    expect(store.batchWithDelta([fact("integer", constant(42))], []).inserted).toBe(0);
    expect(adapter.query("SELECT DISTINCT typeof(t1_val) AS storage FROM facts")).toEqual([
      { storage: "integer" },
    ]);
    const deleted = store.batchWithDelta([], [facts[2]]);
    expect(deleted.delta.deleted).toEqual([facts[2]]);
    expect(count(adapter)).toBe(values.length - 1);
  });

  it("initializes the unified schema and treats deletion of a missing fact as a no-op", () => {
    expect(
      adapter.query("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'facts'"),
    ).toEqual([{ name: "facts" }]);
    expect(store.getCapabilities().layout).toMatchObject({ kind: "single-table", table: "facts" });

    store.delete(fact("has_role", identity("User", "alice"), constant("admin")));
    expect(count(adapter)).toBe(0);
  });

  it("encodes typed values, arities, and set identity without conflation", () => {
    const facts = [
      fact("flag", constant(true)),
      fact("flag", constant(1)),
      fact("subject", constant("alice")),
      fact("subject", identity("User", "alice")),
      fact("subject", identity("Server", "alice")),
      fact("pair", constant("a"), constant(false)),
      fact("triple", identity("User", "alice"), constant(-7), identity("Org", "acme")),
    ];
    for (const value of facts) store.insert(value);
    store.insert(facts[0]);

    expect(count(adapter)).toBe(facts.length);
    const codec = createEvaluationTermCodec(store.getIdentityCodecSnapshot());
    expect(
      adapter
        .query(`SELECT ${COMPACT_FACT_ROW_PROJECTION} FROM facts ORDER BY rowid`)
        .map((row) => decodeCompactFact(row, codec)),
    ).toEqual(facts);
  });

  it.each([
    ["floating-point", 1.5, /only integers allowed/],
    ["unsafe-integer", Number.MAX_SAFE_INTEGER + 1, /out of safe range/],
  ])("rejects %s constants before storage", (_description, value, message) => {
    expect(() => store.insert(fact("value", constant(value)))).toThrow(message);
    expect(count(adapter)).toBe(0);
  });

  it("deletes only the structurally matching fact", () => {
    const alice = fact("role", identity("User", "alice"), constant("admin"));
    const bob = fact("role", identity("User", "bob"), constant("viewer"));
    store.insert(alice);
    store.insert(bob);
    store.delete(fact("role", identity("User", "alice"), constant("admin")));

    expect(count(adapter, "WHERE name = ?", "role")).toBe(1);
    expect(adapter.query("SELECT t1_val, t2_val FROM facts WHERE name = ?", "role")).toEqual([
      { t1_val: "bob", t2_val: "viewer" },
    ]);
  });

  it("batches wildcard deletes before inserts and reports exact changes", () => {
    store.batch(
      [
        fact("role", identity("User", "alice"), constant("admin")),
        fact("role", identity("User", "bob"), constant("viewer")),
        fact("role", identity("User", "charlie"), constant("editor")),
      ],
      [],
    );
    const result = store.batch(
      [fact("role", identity("User", "alice"), constant("member"))],
      [
        { name: "role", terms: [identity("User", "alice"), null] },
        { name: "role", terms: [identity("User", "bob"), null] },
      ],
    );

    expect(result).toEqual({ inserted: 1, deleted: 2 });
    expect(adapter.query("SELECT t1_val, t2_val FROM facts ORDER BY t1_val")).toEqual([
      { t1_val: "alice", t2_val: "member" },
      { t1_val: "charlie", t2_val: "editor" },
    ]);
  });

  it("lets a caller own the transaction for a batch and related write", () => {
    adapter.execMulti("CREATE TABLE batch_receipts (inserted INTEGER NOT NULL)");
    const item = fact("item", constant("one"));
    expect(() =>
      store.transaction(() => {
        const result = store.batchWithinTransaction([item], []);
        adapter.exec("INSERT INTO batch_receipts (inserted) VALUES (?)", result.inserted);
        throw new Error("abort receipt");
      }),
    ).toThrow("abort receipt");
    expect(count(adapter)).toBe(0);
    expect(adapter.query("SELECT inserted FROM batch_receipts")).toEqual([]);
  });

  it("returns typed net deltas for wildcard deletions and ignores restored or unchanged facts", () => {
    const retained = fact("value", constant(true));
    const removed = [
      fact("value", constant(false)),
      fact("value", constant(1)),
      fact("value", constant("1")),
      fact("value", identity("User", "1")),
      fact("value", identity("Server", "1")),
      fact("triple", identity("User", "alice"), constant(-7), constant("text")),
    ];
    const added = fact("pair", identity("User", "alice"), constant(false));
    store.batch([retained, ...removed], []);
    store.transaction(() => {
      const result = store.batchWithinTransaction(
        [retained, added, added],
        [
          { name: "value", terms: [null] },
          { name: "value", terms: [constant(true)] },
          { name: "triple", terms: [null, null, null] },
        ],
      );
      expect(result).toMatchObject({
        inserted: 2,
        deleted: removed.length + 1,
        delta: { inserted: [added], deleted: expect.arrayContaining(removed) },
      });
      expect(result.delta.deleted).toHaveLength(removed.length);
    });
    expect(store.batchWithDelta([added], [{ name: "missing", terms: [null] }])).toEqual({
      inserted: 0,
      deleted: 0,
      delta: { inserted: [], deleted: [] },
    });
  });

  it("preserves set semantics across a large batch", () => {
    const facts = Array.from({ length: 80 }, (_, index) => fact("item", constant("v" + index)));
    const result = store.batch([...facts, facts[0]], []);

    expect(result).toEqual({ inserted: 80, deleted: 0 });
    expect(count(adapter, "WHERE name = ?", "item")).toBe(80);
  });
});

describe.each([
  ["unified", SqliteFactStore],
  ["split", SqliteSplitFactStore],
] as const)("compact storage %s", (_layout, Store) => {
  it("serves compiler capabilities and the codec from memory between mutations", () => {
    const adapter = new NodeSqliteAdapter();
    const store = new Store(adapter);
    store.insert(fact("item", identity("User", "a")));
    const capabilities = store.getCapabilities();
    const snapshot = store.getIdentityCodecSnapshot();
    const query = adapter.query.bind(adapter);
    adapter.query = () => {
      throw new Error("unexpected SQLite read during preparation");
    };
    try {
      expect(store.getCapabilities()).toBe(capabilities);
      expect(store.getIdentityCodecSnapshot()).toBe(snapshot);
    } finally {
      adapter.query = query;
      adapter.close();
    }
  });

  it("allocates sorted durable identities and rolls back with caller-owned transactions", () => {
    const adapter = new NodeSqliteAdapter();
    const store = new Store(adapter);
    expect(adapter.query("PRAGMA table_info(facts)").map((r) => r.name)).toContain("t1_type_code");
    store.batch([fact("item", identity("Zebra", "z")), fact("item", identity("Actor", "a"))], []);
    const before = store.getIdentityCodecSnapshot();
    expect(before.entries).toEqual([
      { code: 16, type: "Actor" },
      { code: 17, type: "Zebra" },
    ]);
    expect(() =>
      store.transaction(() => {
        store.batchWithinTransaction([fact("item", identity("Transient", "t"))], []);
        expect(store.getIdentityCodecSnapshot().entries).toHaveLength(3);
        throw new Error("rollback");
      }),
    ).toThrow("rollback");
    expect(store.getIdentityCodecSnapshot()).toEqual(before);
    store.delete(fact("item", identity("Unknown", "x")));
    store.batch([], [{ name: "item", terms: [null] }]);
    expect(new Store(adapter).getIdentityCodecSnapshot()).toEqual(before);
  });

  it("round-trips primitive distinctions and int64 extremes through mutation deltas", () => {
    const adapter = new NodeSqliteAdapter();
    const store = new Store(adapter);
    const facts = [true, 1, "1", -(2n ** 63n), 2n ** 63n - 1n].map((v) =>
      fact("value", constant(v)),
    );
    facts.push(fact("value", identity("User", "1")));
    const result = store.batchWithDelta(facts, []);
    expect(result.delta.inserted).toEqual(facts);
    expect(store.batchWithDelta(facts, []).inserted).toBe(0);
    expect(store.batchWithDelta([], [{ name: "value", terms: [null] }]).delta.deleted).toEqual(
      expect.arrayContaining(facts),
    );
  });

  it("replaces exact codec assignments only after clearing facts and requires imported types", () => {
    const adapter = new NodeSqliteAdapter();
    const store = new Store(adapter);
    store.insert(fact("item", identity("Old", "a")));
    const replacement = {
      encoding: "compact-v1",
      allocationVersion: 1,
      nextCode: 18,
      entries: [
        { code: 16, type: "Unused" },
        { code: 17, type: "User" },
      ],
    } as const;
    expect(() => store.replaceIdentityCodecWithinTransaction(replacement)).toThrow(/cleared/);
    store.transaction(() => {
      store.clearWithinTransaction();
      store.replaceIdentityCodecWithinTransaction(replacement);
      store.batchWithinTransaction([fact("item", identity("User", "b"))], [], "require-existing");
    });
    expect(store.getIdentityCodecSnapshot()).toEqual(replacement);
    expect(() =>
      store.transaction(() =>
        store.batchWithinTransaction(
          [fact("item", identity("Missing", "c"))],
          [],
          "require-existing",
        ),
      ),
    ).toThrow(/Missing required/);
    expect(store.getIdentityCodecSnapshot()).toEqual(replacement);
  });

  it("preserves fixed ownership and rejects unsupported storage versions", () => {
    const adapter = new NodeSqliteAdapter();
    const store = new Store(adapter);
    const owned = fact("item", identity("User", "a"));
    store.insert(owned);
    store.replaceStaticFacts([owned]);
    expect(store.batch([], [owned]).deleted).toBe(0);
    expect(
      store.batch(
        [],
        [{ name: "item", terms: [{ kind: "variable", name: "x", qualifier: "User" }] }],
      ).deleted,
    ).toBe(0);
    store.replaceStaticFacts([]);
    expect(count(adapter)).toBe(0);
    expect(new Store(adapter).getIdentityCodecSnapshot()).toEqual(store.getIdentityCodecSnapshot());
    adapter.exec("UPDATE verdict_term_encoding SET allocation_version = 99");
    expect(() => new Store(adapter)).toThrow(/encoding|layout/i);
  });
});

describe.each([
  ["unified", SqliteFactStore],
  ["split", SqliteSplitFactStore],
] as const)("qualified deletion in %s", (_layout, Store) => {
  it("matches primitive qualifiers and repeated names", () => {
    const adapter = new NodeSqliteAdapter();
    const store = new Store(adapter);
    const values = [
      constant(1),
      constant("1"),
      constant(true),
      identity("Document", "1"),
      identity("User", "1"),
    ];
    store.batch(
      values.map((value) => fact("pair", value, value)),
      [],
    );
    store.batch([fact("pair", values[3], values[4])], []);
    for (const qualifier of ["int", "string", "boolean", "Document"]) {
      const variable = { kind: "variable" as const, name: "same", qualifier };
      const result = store.batchWithDelta(
        [],
        [{ name: "pair", terms: [variable, { kind: "variable", name: "same" }] }],
      );
      expect(result.deleted).toBe(1);
      expect(result.delta.deleted).toHaveLength(1);
    }
    expect(count(adapter)).toBe(2);
    expect(
      store.batch(
        [],
        [{ name: "pair", terms: [{ kind: "variable", name: "x", qualifier: "Missing" }, null] }],
      ).deleted,
    ).toBe(0);
  });
});
