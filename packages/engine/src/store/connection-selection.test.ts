import { DatabaseSync } from "node:sqlite";
import { describe, expect, it, vi } from "vitest";
import { SqliteFactStore } from "./sqlite.js";
import { SqliteSplitFactStore } from "./sqlite-split.js";
import { SqliteFactStoreAsync } from "./sqlite-async.js";
import { SqliteSplitFactStoreAsync } from "./sqlite-split-async.js";
import { NodeSqliteAdapter, createNodeAdapter } from "./node-adapter.js";
import { createAsyncTestAdapter } from "../testing/async-sqlite.js";

const syncStores = [
  { name: "single sync", Store: SqliteFactStore },
  { name: "split sync", Store: SqliteSplitFactStore },
];
const asyncStores = [
  { name: "single async", Store: SqliteFactStoreAsync },
  { name: "split async", Store: SqliteSplitFactStoreAsync },
];

describe.each(syncStores)("$name connection selection", ({ Store }) => {
  it("rejects asynchronous callbacks at the synchronous boundary", () => {
    const adapter = new NodeSqliteAdapter();
    try {
      const store = new Store(adapter);
      expect(() => store.transaction((() => Promise.resolve(1)) as never)).toThrow(/synchronous/i);
      expect(adapter.isTransactionActive()).toBe(false);
    } finally {
      adapter.close();
    }
  });

  it("supplies the native handle on the same transaction", () => {
    const database = new DatabaseSync(":memory:");
    const adapter = createNodeAdapter(database);
    try {
      const store = new Store(adapter);
      store.transaction(({ tx, sql }) => {
        expect(tx === database).toBe(true);
        expect(tx.isTransaction).toBe(true);
        tx.exec("CREATE TABLE application_state(value INTEGER)");
        sql.exec("INSERT INTO application_state VALUES (?)", 11);
        expect(tx.prepare("SELECT value FROM application_state").get()?.value).toBe(11);
      });
      expect(database.isTransaction).toBe(false);
    } finally {
      database.close();
    }
  });

  it("supplies bound SQL and preserves callback results", () => {
    const adapter = new NodeSqliteAdapter();
    try {
      const store = new Store(adapter);
      const result = store.transaction(({ sql }) => {
        sql.execMulti("CREATE TABLE application_state(value INTEGER)");
        sql.exec("INSERT INTO application_state VALUES (?)", 7);
        expect("transaction" in sql).toBe(false);
        expect("close" in sql).toBe(false);
        return sql.query("SELECT value FROM application_state")[0].value;
      });
      expect(result).toBe(7);
    } finally {
      adapter.close();
    }
  });

  it("rejects tx selection before database work", () => {
    const adapter = new NodeSqliteAdapter();
    const transaction = vi.spyOn(adapter, "transaction");
    const query = vi.spyOn(adapter, "query");
    try {
      expect(() => new Store(adapter, { tx: adapter } as never)).toThrow(
        /transaction.*not supported/i,
      );
      expect(transaction).not.toHaveBeenCalled();
      expect(query).not.toHaveBeenCalled();
    } finally {
      adapter.close();
    }
  });

  it("binds the supplied conn and restores its store state after failed mutations", () => {
    const defaults = new NodeSqliteAdapter();
    const conn = new NodeSqliteAdapter();
    try {
      const store = new Store(defaults, { conn });
      const before = store.getCapabilities();
      const fact = {
        name: "selected",
        terms: [{ kind: "identity" as const, type: "User", id: "u" }],
      };
      expect(() =>
        store.transaction(() => {
          store.batchWithinTransaction([fact], []);
          store.getCapabilities();
          throw Error("abort");
        }),
      ).toThrow("abort");
      expect(store.getCapabilities()).toBe(before);
      expect(conn.query("SELECT * FROM facts")).toEqual([]);
      expect(defaults.query("SELECT name FROM sqlite_schema WHERE name='facts'")).toEqual([]);
      store.insert(fact);
      expect(conn.query("SELECT * FROM facts")).toHaveLength(1);
    } finally {
      defaults.close();
      conn.close();
    }
  });
});

describe.each(asyncStores)("$name connection selection", ({ Store }) => {
  it("awaits bound SQL and preserves callback results", async () => {
    const adapter = createAsyncTestAdapter();
    try {
      const store = await Store.create(adapter);
      const result = await store.transaction(async ({ sql }) => {
        await sql.execMulti("CREATE TABLE application_state(value INTEGER)");
        await sql.exec("INSERT INTO application_state VALUES (?)", 9);
        expect("transaction" in sql).toBe(false);
        return (await sql.query("SELECT value FROM application_state"))[0].value;
      });
      expect(result).toBe(9);
    } finally {
      await adapter.close();
    }
  });

  it("rejects tx selection before asynchronous database work", async () => {
    const adapter = createAsyncTestAdapter();
    const transaction = vi.spyOn(adapter, "transaction");
    const query = vi.spyOn(adapter, "query");
    try {
      await expect(Store.create(adapter, { tx: adapter } as never)).rejects.toThrow(
        /transaction.*not supported/i,
      );
      expect(transaction).not.toHaveBeenCalled();
      expect(query).not.toHaveBeenCalled();
    } finally {
      await adapter.close();
    }
  });

  it("binds the supplied conn and restores asynchronous store state after failed mutations", async () => {
    const defaults = createAsyncTestAdapter();
    const conn = createAsyncTestAdapter();
    try {
      const store = await Store.create(defaults, { conn });
      const before = await store.getCapabilities();
      const fact = {
        name: "selected",
        terms: [{ kind: "identity" as const, type: "User", id: "u" }],
      };
      await expect(
        store.transaction(async () => {
          await store.batchWithinTransaction([fact], []);
          await store.getCapabilities();
          throw Error("abort");
        }),
      ).rejects.toThrow("abort");
      expect(await store.getCapabilities()).toBe(before);
      expect(await conn.query("SELECT * FROM facts")).toEqual([]);
      expect(await defaults.query("SELECT name FROM sqlite_schema WHERE name='facts'")).toEqual([]);
      await store.insert(fact);
      expect(await conn.query("SELECT * FROM facts")).toHaveLength(1);
    } finally {
      await defaults.close();
      await conn.close();
    }
  });
});

it("rejects an externally active native connection before reads or mutations", () => {
  const database = new DatabaseSync(":memory:");
  try {
    const adapter = createNodeAdapter(database);
    database.exec("BEGIN");
    expect(() => new SqliteFactStore(adapter)).toThrow(/active.*transaction/i);
    database.exec("ROLLBACK");
    const store = new SqliteFactStore(adapter);
    database.exec("BEGIN");
    expect(() => adapter.query("SELECT * FROM facts")).toThrow(/active.*transaction/i);
    expect(() => store.insert({ name: "blocked", terms: [] })).toThrow(/active.*transaction/i);
    database.exec("ROLLBACK");
    expect(adapter.query("SELECT * FROM facts")).toEqual([]);
  } finally {
    database.close();
  }
});

it.each(["accounting", "maintenance", "bulk-load"] as const)(
  "rejects external transactions before Node %s state or callbacks change",
  (operation) => {
    const database = new DatabaseSync(":memory:");
    try {
      database.exec("CREATE TABLE host_data (value TEXT)");
      const adapter = createNodeAdapter(database);
      database.exec("BEGIN; INSERT INTO host_data VALUES ('pending')");
      const callback = vi.fn();
      expect(() => {
        if (operation === "accounting")
          adapter.recordTableChange?.({ table: "host_data", inserted: 1 });
        else if (operation === "maintenance") adapter.maintenance?.("ready");
        else adapter.withBulkLoad?.(callback);
      }).toThrow(/active.*transaction/i);
      expect(callback).not.toHaveBeenCalled();
      database.exec("ROLLBACK");
      expect(adapter.query("SELECT * FROM host_data")).toEqual([]);
    } finally {
      database.close();
    }
  },
);
