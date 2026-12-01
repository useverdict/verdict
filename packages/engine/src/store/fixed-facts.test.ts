import { afterEach, describe, expect, it } from "vitest";
import { NodeSqliteAdapter } from "./node-adapter.js";
import { SqliteFactStore } from "./sqlite.js";

const f = (value: string | bigint) => ({
  name: "role",
  terms: [{ kind: "constant" as const, value }],
});
const cleanup: (() => unknown)[] = [];
afterEach(async () => {
  for (const close of cleanup.splice(0)) await close();
});

describe("fixed facts", () => {
  it.each(["fixed", 9223372036854775807n])(
    "promotes %s, ignores colliding mutations, and removes retired fixed facts",
    async (fixed) => {
      const adapter = new NodeSqliteAdapter();
      cleanup.push(() => adapter.close());
      const store = new SqliteFactStore(adapter);
      await store.insert(f(fixed));
      await store.insert(f("runtime"));
      const rowid = (
        await adapter.query(
          "SELECT rowid FROM facts WHERE t1_val IS CASE WHEN ? = 'int' THEN CAST(? AS INTEGER) ELSE ? END",
          typeof fixed === "bigint" ? "int" : "str",
          String(fixed),
          String(fixed),
        )
      )[0].rowid;
      expect(typeof store.replaceStaticFacts).toBe("function");
      await store.replaceStaticFacts([f(fixed)]);
      expect(await store.batchWithDelta([f(fixed)], [{ name: "role", terms: [null] }])).toEqual({
        inserted: 0,
        deleted: 1,
        delta: { inserted: [], deleted: [f("runtime")] },
      });
      await store.delete(f(fixed));
      expect(await adapter.query("SELECT rowid, fixed FROM facts")).toEqual([{ rowid, fixed: 1 }]);
      await store.replaceStaticFacts([f(fixed), f("new")]);
      expect(
        (
          await adapter.query(
            "SELECT rowid FROM facts WHERE t1_val IS CASE WHEN ? = 'int' THEN CAST(? AS INTEGER) ELSE ? END",
            typeof fixed === "bigint" ? "int" : "str",
            String(fixed),
            String(fixed),
          )
        )[0].rowid,
      ).toBe(rowid);
      await store.replaceStaticFacts([]);
      expect(await adapter.query("SELECT * FROM facts")).toEqual([]);
    },
  );
});
