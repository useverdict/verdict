import { randomUUID } from "node:crypto";
import { unlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { beforeEach, describe, expect, it } from "vitest";
import type { Fact } from "../types.js";
import { NodeSqliteAdapter } from "./node-adapter.js";
import { SqliteSplitFactStore } from "./sqlite-split.js";

function constant(value: string | number | boolean): Fact["terms"][number] {
  return { kind: "constant", value };
}

function identity(type: string, id: string): Fact["terms"][number] {
  return { kind: "identity", type, id };
}

function fact(name: string, ...terms: Fact["terms"]): Fact {
  return { name, terms };
}

function count(adapter: NodeSqliteAdapter, table: string): number {
  return Number(adapter.query("SELECT COUNT(*) AS count FROM " + table)[0].count);
}

describe("SqliteSplitFactStore fact lifecycle", () => {
  let adapter: NodeSqliteAdapter;
  let store: SqliteSplitFactStore;

  beforeEach(() => {
    adapter = new NodeSqliteAdapter();
    store = new SqliteSplitFactStore(adapter);
  });

  it("initializes the registry and invalidates capabilities when predicates are added", () => {
    expect(
      adapter.query(
        "SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'fact_predicates'",
      ),
    ).toEqual([{ name: "fact_predicates" }]);
    const empty = store.getCapabilities();
    expect(empty.layout).toEqual({ kind: "split-table", tables: [] });

    store.insert(fact("role", identity("User", "alice"), constant("admin")));
    const withRole = store.getCapabilities();
    expect(withRole.key).not.toBe(empty.key);
    expect(withRole.layout).toMatchObject({
      kind: "split-table",
      tables: [{ predicate: { name: "role", arity: 2 }, table: "fact_role_2" }],
    });

    store.insert(fact("member", identity("User", "alice")));
    const withMember = store.getCapabilities();
    expect(withMember.key).not.toBe(withRole.key);
    expect(withMember.layout.kind === "split-table" && withMember.layout.tables).toHaveLength(2);
  });

  it("encodes typed values and set identity without conflation", () => {
    const values = [
      fact("value", constant(true)),
      fact("value", constant(1)),
      fact("value", constant("alice")),
      fact("value", identity("User", "alice")),
      fact("value", identity("Server", "alice")),
    ];
    for (const value of values) store.insert(value);
    store.insert(values[0]);

    expect(count(adapter, "fact_value_1")).toBe(values.length);
    expect(
      adapter.query("SELECT t1_type_code, t1_val FROM fact_value_1 ORDER BY t1_type_code"),
    ).toEqual([
      { t1_type_code: 1, t1_val: "alice" },
      { t1_type_code: 2, t1_val: 1 },
      { t1_type_code: 3, t1_val: 1 },
      { t1_type_code: 16, t1_val: "alice" },
      { t1_type_code: 17, t1_val: "alice" },
    ]);
  });

  it("deletes only matching facts and ignores unknown predicates", () => {
    const alice = fact("role", identity("User", "alice"), constant("admin"));
    const bob = fact("role", identity("User", "bob"), constant("viewer"));
    store.insert(alice);
    store.insert(bob);
    store.delete(fact("missing", constant("value")));
    store.delete(alice);

    expect(adapter.query("SELECT t1_val, t2_val FROM fact_role_2")).toEqual([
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
    expect(adapter.query("SELECT t1_val, t2_val FROM fact_role_2 ORDER BY t1_val")).toEqual([
      { t1_val: "alice", t2_val: "member" },
      { t1_val: "charlie", t2_val: "editor" },
    ]);
  });

  it("chunks inserts above SQLite's parameter limit without losing set semantics", () => {
    const facts = Array.from({ length: 260 }, (_, index) => fact("item", constant("v" + index)));
    const result = store.batch([...facts, facts[0]], []);

    expect(result).toEqual({ inserted: 260, deleted: 0 });
    expect(count(adapter, "fact_item_1")).toBe(260);
  });

  it("reloads the durable predicate registry and data on reconstruction", () => {
    const dbPath = join(tmpdir(), "verdict-split-test-" + randomUUID() + ".db");
    try {
      const firstAdapter = new NodeSqliteAdapter(dbPath);
      const first = new SqliteSplitFactStore(firstAdapter);
      first.insert(fact("alpha", constant("x")));
      first.insert(fact("beta", constant("y"), constant("z")));
      firstAdapter.clearStatementCache();

      const secondAdapter = new NodeSqliteAdapter(dbPath);
      const second = new SqliteSplitFactStore(secondAdapter);
      expect(secondAdapter.query("SELECT t1_val FROM fact_alpha_1")).toEqual([{ t1_val: "x" }]);
      expect(secondAdapter.query("SELECT t1_val, t2_val FROM fact_beta_2")).toEqual([
        { t1_val: "y", t2_val: "z" },
      ]);
      expect(second.getCapabilities().layout).toMatchObject({
        kind: "split-table",
        tables: [
          { predicate: { name: "alpha", arity: 1 } },
          { predicate: { name: "beta", arity: 2 } },
        ],
      });
      secondAdapter.clearStatementCache();
    } finally {
      try {
        unlinkSync(dbPath);
      } catch {
        // The assertion result remains authoritative if cleanup is unavailable.
      }
    }
  });
});
