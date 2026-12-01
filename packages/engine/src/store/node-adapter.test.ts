import { describe, it, expect } from "vitest";
import { DatabaseSync } from "node:sqlite";
import { NodeSqliteAdapter, createNodeAdapter } from "./node-adapter.js";

describe("NodeSqliteAdapter", () => {
  describe("statement caching", () => {
    it("clearStatementCache is callable", () => {
      const adapter = new NodeSqliteAdapter();
      expect(() => adapter.clearStatementCache()).not.toThrow();
    });

    it("adapter works correctly after clearing cache", () => {
      const adapter = new NodeSqliteAdapter();
      adapter.execMulti("CREATE TABLE t (id INTEGER, name TEXT)");
      adapter.exec("INSERT INTO t VALUES (?, ?)", 1, "alice");

      const before = adapter.query("SELECT * FROM t WHERE id = ?", 1);
      expect(before).toEqual([{ id: 1, name: "alice" }]);

      adapter.clearStatementCache();

      // Same queries must still work after cache is cleared.
      adapter.exec("INSERT INTO t VALUES (?, ?)", 2, "bob");
      const after = adapter.query("SELECT * FROM t WHERE id = ?", 2);
      expect(after).toEqual([{ id: 2, name: "bob" }]);

      const all = adapter.query("SELECT * FROM t ORDER BY id");
      expect(all).toEqual([
        { id: 1, name: "alice" },
        { id: 2, name: "bob" },
      ]);
    });
  });

  describe("correctness with reused statements", () => {
    it("exec returns correct change counts for repeated SQL", () => {
      const adapter = new NodeSqliteAdapter();
      adapter.execMulti("CREATE TABLE t (val TEXT)");

      expect(adapter.exec("INSERT INTO t VALUES (?)", "a")).toBe(1);
      expect(adapter.exec("INSERT INTO t VALUES (?)", "b")).toBe(1);
      expect(adapter.exec("DELETE FROM t WHERE val = ?", "a")).toBe(1);
      expect(adapter.exec("DELETE FROM t WHERE val = ?", "nonexistent")).toBe(0);
    });

    it("query returns correct results for same SQL with different params", () => {
      const adapter = new NodeSqliteAdapter();
      adapter.execMulti("CREATE TABLE t (id INTEGER, name TEXT)");
      adapter.exec("INSERT INTO t VALUES (?, ?)", 1, "alice");
      adapter.exec("INSERT INTO t VALUES (?, ?)", 2, "bob");

      expect(adapter.query("SELECT name FROM t WHERE id = ?", 1)).toEqual([{ name: "alice" }]);
      expect(adapter.query("SELECT name FROM t WHERE id = ?", 2)).toEqual([{ name: "bob" }]);
    });
  });
});

it("borrows a host connection without changing connection configuration", () => {
  const database = new DatabaseSync(":memory:");
  try {
    database.exec("PRAGMA busy_timeout=73; CREATE TABLE host_data (value TEXT)");
    const adapter = createNodeAdapter(database);
    adapter.exec("INSERT INTO host_data VALUES (?)", "shared");
    expect(database.prepare("SELECT value FROM host_data").get()).toEqual({ value: "shared" });
    expect(database.prepare("PRAGMA busy_timeout").get()).toEqual({ timeout: 73 });
    expect("close" in adapter).toBe(false);
    database.exec("INSERT INTO host_data VALUES ('host')");
    expect(adapter.query("SELECT value FROM host_data ORDER BY value")).toEqual([
      { value: "host" },
      { value: "shared" },
    ]);
  } finally {
    database.close();
  }
});
