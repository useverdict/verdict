import { afterEach, expect, it } from "vitest";
import { NodeSqliteAdapter } from "./node-adapter.js";
import { SqliteSplitFactStore } from "./sqlite-split.js";
import { partitionStaticFacts } from "../static-facts.js";
import { createSqliteProgramEvaluation } from "../sql-engine.js";
import type { Fact } from "../types.js";

let adapter: NodeSqliteAdapter;
afterEach(() => adapter?.close());
const fact = (name: string, value: string | number | bigint | boolean): Fact => ({
  name,
  terms: [{ kind: "constant", value }],
});

it.each([true, 9223372036854775807n])(
  "protects fixed %s across typed collisions and policy replacement",
  (value) => {
    adapter = new NodeSqliteAdapter();
    const store = new SqliteSplitFactStore(adapter);
    const fixed = fact("role", value);
    store.insert(fixed);
    const rowid = adapter.query("SELECT rowid FROM fact_role_1")[0].rowid;
    store.replaceStaticFacts([fixed, fact("other", "retired")]);
    const distinct = fact("role", String(value));
    store.insert(distinct);
    expect(
      store.batch(
        [fixed],
        [
          { name: "role", terms: distinct.terms },
          { name: "role", terms: fixed.terms },
        ],
      ),
    ).toEqual({ inserted: 0, deleted: 1 });
    store.delete(fixed);
    store.insert(distinct);
    expect(store.batch([], [{ name: "role", terms: [null] }])).toEqual({ inserted: 0, deleted: 1 });
    expect(adapter.query("SELECT rowid, fixed FROM fact_role_1")).toEqual([{ rowid, fixed: 1 }]);
    store.replaceStaticFacts([fixed, fact("new", "added")]);
    expect(adapter.query("SELECT rowid, fixed FROM fact_role_1")).toEqual([{ rowid, fixed: 1 }]);
    expect(adapter.query("SELECT * FROM fact_other_1")).toEqual([]);
    expect(store.getCapabilities().layout).toMatchObject({
      tables: expect.arrayContaining([
        expect.objectContaining({ predicate: { name: "new", arity: 1 } }),
      ]),
    });
    store.replaceStaticFacts([]);
    expect(adapter.query("SELECT * FROM fact_role_1")).toEqual([]);
    expect(adapter.query("SELECT * FROM fact_new_1")).toEqual([]);
  },
);

it("restores registry capabilities and ownership after publication persistence fails", () => {
  adapter = new NodeSqliteAdapter();
  const store = new SqliteSplitFactStore(adapter);
  store.replaceStaticFacts([fact("old", "fixed")]);
  const before = store.getCapabilities();
  expect(() =>
    store.replaceStaticFacts([fact("new", "fixed")], () => {
      expect(store.getCapabilities().layout).toMatchObject({
        tables: expect.arrayContaining([
          expect.objectContaining({ predicate: { name: "new", arity: 1 } }),
        ]),
      });
      throw new Error("persist failed");
    }),
  ).toThrow("persist failed");
  expect(store.getCapabilities().key).toBe(before.key);
  expect(adapter.query("SELECT fixed FROM fact_old_1")).toEqual([{ fixed: 1 }]);
  store.insert(fact("new", "runtime"));
  expect(adapter.query("SELECT fixed, t1_val FROM fact_new_1")).toEqual([
    { fixed: 0, t1_val: "runtime" },
  ]);
});

it("evaluates extracted policy facts through split tables and updates capabilities after publication", () => {
  adapter = new NodeSqliteAdapter();
  const store = new SqliteSplitFactStore(adapter);
  const prepared = partitionStaticFacts({ rules: [{ head: fact("allow", "alice") }] });
  const evaluation = createSqliteProgramEvaluation(prepared.program, {
    adapter,
    getCapabilities: () => store.getCapabilities(),
  });
  const query = fact("allow", "alice");
  expect(evaluation.check(query)).toBe(false);
  store.replaceStaticFacts(prepared.facts);
  expect(evaluation.check(query)).toBe(true);
  store.replaceStaticFacts([]);
  expect(evaluation.check(query)).toBe(false);
});
