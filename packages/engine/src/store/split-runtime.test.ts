import { afterEach, describe, expect, it } from "vitest";
import { NodeSqliteAdapter } from "./node-adapter.js";
import { SqliteSplitFactStore } from "./sqlite-split.js";
import type { Fact } from "../types.js";
import type { SQLiteAdapter } from "./adapter.js";

let adapter: NodeSqliteAdapter;
afterEach(() => adapter?.close());
const fact = (name: string, value: string | number | bigint | boolean): Fact => ({
  name,
  terms: [{ kind: "constant", value }],
});

describe("split runtime storage", () => {
  it("returns typed net deltas without duplicate inserts or delete-reinsert changes", () => {
    adapter = new NodeSqliteAdapter();
    const store = new SqliteSplitFactStore(adapter);
    const retained = fact("value", true),
      removed = fact("value", 1),
      added = fact("other", 9223372036854775807n);
    store.batch([retained, removed], []);
    expect(
      store.batchWithDelta([retained, added, added], [{ name: "value", terms: [null] }]),
    ).toEqual({
      inserted: 2,
      deleted: 2,
      delta: { inserted: [added], deleted: [removed] },
    });
  });

  it("chunks arity-three mutations within the adapter parameter limit", () => {
    adapter = new NodeSqliteAdapter();
    const limited: SQLiteAdapter = {
      sqliteLimits: { maxParameters: 100, maxCompoundTerms: 5, maxSqlBytes: 100_000 },
      query: (sql, ...params) => {
        if (params.length > 100) throw Error("parameter limit");
        return adapter.query(sql, ...params);
      },
      exec: (sql, ...params) => {
        if (params.length > 100) throw Error("parameter limit");
        return adapter.exec(sql, ...params);
      },
      execMulti: (sql) => adapter.execMulti(sql),
      transaction: (fn) => adapter.transaction(fn),
    };
    const store = new SqliteSplitFactStore(limited);
    const wide = Array.from(
      { length: 60 },
      (_, i): Fact => ({
        name: "triple",
        terms: [
          { kind: "constant", value: i },
          { kind: "constant", value: true },
          { kind: "identity", type: "User", id: "alice" },
        ],
      }),
    );
    expect(store.batch(wide, [])).toEqual({ inserted: 60, deleted: 0 });
    expect(
      store.batch(
        [],
        wide.map((f) => ({ name: f.name, terms: f.terms })),
      ),
    ).toEqual({ inserted: 0, deleted: 60 });
  });

  it("paginates across predicate tables without reusing deleted cursor IDs", () => {
    adapter = new NodeSqliteAdapter();
    const store = new SqliteSplitFactStore({
      sqliteLimits: { maxParameters: 100, maxCompoundTerms: 5, maxSqlBytes: 100_000 },
      query: (sql, ...params) => adapter.query(sql, ...params),
      exec: (sql, ...params) => adapter.exec(sql, ...params),
      execMulti: (sql) => adapter.execMulti(sql),
      transaction: (fn) => adapter.transaction(fn),
    });
    const rows = Array.from({ length: 40 }, (_, i) => fact(`p${i}`, i));
    store.batch(rows, []);
    const listed = adapter.query("SELECT rowid FROM facts ORDER BY rowid");
    expect(new Set(listed.map((r) => r.rowid)).size).toBe(40);
    const page = adapter.query("SELECT rowid FROM facts ORDER BY rowid LIMIT 5");
    const remainder = adapter.query(
      "SELECT rowid FROM facts WHERE rowid > ? ORDER BY rowid",
      page.at(-1)!.rowid,
    );
    expect([...page, ...remainder]).toEqual(listed);
    const lastCursor = listed.at(-1)!.rowid;
    store.delete(rows.at(-1)!);
    store.insert(fact("after", "later"));
    expect(adapter.query("SELECT name FROM facts WHERE rowid > ?", lastCursor)).toEqual([
      { name: "after" },
    ]);
  });

  it("restores cached capabilities after caller-owned rollback", () => {
    adapter = new NodeSqliteAdapter();
    const store = new SqliteSplitFactStore(adapter);
    const before = store.getCapabilities();
    expect(() =>
      store.transaction(() => {
        store.batchWithinTransaction([fact("new", "rolled back")], []);
        store.getCapabilities();
        throw Error("abort");
      }),
    ).toThrow("abort");
    expect(store.getCapabilities().key).toBe(before.key);
    store.insert(fact("new", "committed"));
    expect(store.getCapabilities().layout).toMatchObject({
      tables: [expect.objectContaining({ predicate: { name: "new", arity: 1 } })],
    });
  });
});
