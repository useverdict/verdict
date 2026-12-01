import { COMPACT_FACT_ROW_PROJECTION } from "./compact-operations.js";
import { describe, expect, it } from "vitest";
import { stringifyValues } from "@useverdict/values";
import { NodeSqliteAdapter } from "./node-adapter.js";
import type { SqliteMaintenancePolicy } from "./sqlite-maintenance.js";
import { SqliteFactStore } from "./sqlite.js";
import { SqliteSplitFactStore } from "./sqlite-split.js";
import { createEvaluationTermCodec } from "./identity-codec.js";
import type { MaintainedClosureGraph } from "../planning/goal-ir/maintained-closure.js";
import type { Fact, GroundTerm } from "../types.js";
const descriptor: MaintainedClosureGraph["descriptor"] = {
  version: "structural-closure-graph-v1",
  edge: { name: "edge", arity: 2 },
  direction: "argument-0-to-1",
  filters: [],
  equality: "complete-tagged-term",
  paths: "positive-length",
};
const graph = { key: stringifyValues(descriptor), descriptor };
const c = (value: string | number | bigint | boolean): GroundTerm => ({ kind: "constant", value });
const termKey = (term: GroundTerm) => stringifyValues(term);

describe.each([
  ["unified", SqliteFactStore],
  ["split", SqliteSplitFactStore],
] as const)("maintained closure %s", (_layout, Store) => {
  it("keeps statistics cardinality aligned through repair, restore, rollback and disablement", () => {
    const adapter = new NodeSqliteAdapter();
    try {
      const store = new Store(adapter);
      const statistics = (adapter as unknown as { statistics: SqliteMaintenancePolicy }).statistics;
      const edge = (source: string, target: string): Fact => ({
        name: "edge",
        terms: [c(source), c(target)],
      });
      store.batch([edge("a", "b"), edge("b", "c")], []);
      const built = store.buildMaintainedClosure(graph, { maxPairs: 3 });
      const aligned = () =>
        expect(statistics.rowCount(built.table)).toBe(
          Number(adapter.query(`SELECT COUNT(*) n FROM ${built.table}`)[0].n),
        );
      aligned();
      store.delete(edge("b", "c"));
      aligned();
      expect(() =>
        store.transaction(() => {
          store.batchWithinTransaction([], [edge("a", "b")]);
          aligned();
          throw Error("abort");
        }),
      ).toThrow("abort");
      aligned();
      store.transaction(() =>
        store.restoreWithinTransaction(() => {
          store.clearWithinTransaction();
          store.batchWithinTransaction([edge("x", "y"), edge("y", "z")], []);
        }),
      );
      aligned();
      store.insert(edge("z", "end"));
      expect(store.getCapabilities().maintainedClosures).toEqual([]);
      aligned();
      store.buildMaintainedClosure(graph);
      store.transaction(() => store.clearWithinTransaction());
      for (const entry of store.getMaintainedClosureEntries()) {
        expect(statistics.rowCount(entry.table)).toBe(0);
      }
    } finally {
      adapter.close();
    }
  });

  it("completes requested retirement cleanup only after the last lease releases", () => {
    const adapter = new NodeSqliteAdapter();
    try {
      const store = new Store(adapter);
      const first = store.buildMaintainedClosure(graph);
      const one = store.acquireOperationLease(),
        two = store.acquireOperationLease();
      store.buildMaintainedClosure(graph);
      expect(store.reclaimMaintainedClosures()).toBe(0);
      one.release();
      expect(
        store.getMaintainedClosureEntries().find((entry) => entry.id === first.id)?.state,
      ).toBe("retired");
      two.release();
      expect(store.getMaintainedClosureEntries()).toHaveLength(1);
      expect(adapter.query("SELECT name FROM sqlite_master WHERE name=?", first.table)).toEqual([]);
    } finally {
      adapter.close();
    }
  });

  it("stores exactly finite positive reachability with source-rooted edge witnesses and typed endpoints", () => {
    const adapter = new NodeSqliteAdapter();
    const store = new Store(adapter);
    const a = c("a"),
      b = c("b"),
      d = c("d");
    const edges: GroundTerm[][] = [
      [a, b],
      [b, a],
      [a, d],
      [b, d],
      [d, d],
      [c(true), c(1)],
      [c(1), c("1")],
      [c(9007199254740992n), c(9007199254740993n)],
      [{ kind: "identity", type: "User", id: "1" }, a],
    ];
    const facts: Fact[] = edges.map((terms) => ({ name: "edge", terms }));
    store.batch(facts, []);
    const before = adapter.query(
      `SELECT rowid, fixed, ${COMPACT_FACT_ROW_PROJECTION} FROM facts ORDER BY rowid`,
    );
    const codecBefore = store.getIdentityCodecSnapshot();
    const built = store.buildMaintainedClosure(graph);
    expect(built.state).toBe("ready");
    expect(store.getCapabilities().maintainedClosures).toEqual([built]);
    const codec = createEvaluationTermCodec(codecBefore);
    const rows = adapter.query(
      `SELECT source_type, CASE WHEN source_type=3 THEN CAST(source_val AS TEXT) ELSE source_val END source_val, target_type, CASE WHEN target_type=3 THEN CAST(target_val AS TEXT) ELSE target_val END target_val, predecessor_type, CASE WHEN predecessor_type=3 THEN CAST(predecessor_val AS TEXT) ELSE predecessor_val END predecessor_val, depth FROM ${built.table}`,
    );
    const pairs = rows.map((row) => ({
      source: codec.decode(Number(row.source_type), row.source_val),
      target: codec.decode(Number(row.target_type), row.target_val),
      predecessor: codec.decode(Number(row.predecessor_type), row.predecessor_val),
      depth: Number(row.depth),
    }));
    const edgeKeys = new Set(edges.map(([s, t]) => stringifyValues([s, t])));
    const expected = new Set<string>();
    for (const source of edges.map((e) => e[0])) {
      const pending = edges.filter((e) => termKey(e[0]) === termKey(source)).map((e) => e[1]);
      const visited = new Set<string>();
      while (pending.length) {
        const t = pending.pop()!;
        if (visited.has(termKey(t))) continue;
        visited.add(termKey(t));
        expected.add(stringifyValues([source, t]));
        pending.push(...edges.filter((e) => termKey(e[0]) === termKey(t)).map((e) => e[1]));
      }
    }
    expect(new Set(pairs.map((p) => stringifyValues([p.source, p.target])))).toEqual(expected);
    for (const pair of pairs) {
      let current = pair,
        length = 0;
      do {
        expect(edgeKeys.has(stringifyValues([current.predecessor, current.target]))).toBe(true);
        length++;
        if (termKey(current.predecessor) === termKey(pair.source)) break;
        const previous = pairs.find(
          (p) =>
            termKey(p.source) === termKey(pair.source) &&
            termKey(p.target) === termKey(current.predecessor),
        )!;
        expect(previous.depth).toBe(current.depth - 1);
        current = previous;
        expect(length).toBeLessThanOrEqual(pairs.length);
      } while (length <= pairs.length);
      expect(length).toBe(pair.depth);
    }
    expect(
      adapter.query(
        `SELECT rowid, fixed, ${COMPACT_FACT_ROW_PROJECTION} FROM facts ORDER BY rowid`,
      ),
    ).toEqual(before);
    expect(store.getIdentityCodecSnapshot()).toBe(codecBefore);
    expect(new Store(adapter).getCapabilities().maintainedClosures).toEqual([built]);
    adapter.close();
  });
  it("disables an over-budget build atomically and rolls back catalog publication", () => {
    const adapter = new NodeSqliteAdapter();
    const store = new Store(adapter);
    store.batch(
      [
        { name: "edge", terms: [c("a"), c("b")] },
        { name: "edge", terms: [c("b"), c("c")] },
      ],
      [],
    );
    const disabled = store.buildMaintainedClosure(graph, { maxPairs: 1 });
    expect(disabled.state).toBe("disabled");
    expect(store.getCapabilities().maintainedClosures).toEqual([]);
    expect(adapter.query(`SELECT * FROM ${disabled.table}`)).toEqual([]);
    const before = store.getCapabilities();
    expect(() =>
      store.transaction(() => {
        store.buildMaintainedClosureWithinTransaction(graph);
        throw Error("abort");
      }),
    ).toThrow("abort");
    expect(store.getCapabilities()).toBe(before);
    expect(adapter.query("SELECT state FROM verdict_closure_catalog")).toEqual([
      { state: "disabled" },
    ]);
    adapter.close();
  });
  it("preserves readiness and net deltas through no-op, unrelated writes and rollback", () => {
    const adapter = new NodeSqliteAdapter();
    const store = new Store(adapter);
    const edge: Fact = { name: "edge", terms: [c("a"), c("b")] };
    store.insert(edge);
    const ready = store.buildMaintainedClosure(graph);
    store.insert(edge);
    store.insert({ name: "unrelated", terms: [c("x")] });
    expect(store.getCapabilities().maintainedClosures).toEqual([ready]);
    expect(() =>
      store.transaction(() => {
        store.batchWithinTransaction([], [edge]);
        expect(store.getCapabilities().maintainedClosures).toEqual([ready]);
        expect(adapter.query(`SELECT * FROM ${ready.table}`)).toEqual([]);
        throw Error("abort");
      }),
    ).toThrow("abort");
    expect(store.getCapabilities().maintainedClosures).toEqual([ready]);
    expect(store.batchWithDelta([edge], [edge]).delta).toEqual({ inserted: [], deleted: [] });
    store.delete(edge);
    expect(store.getCapabilities().maintainedClosures).toEqual([ready]);
    expect(adapter.query(`SELECT * FROM ${ready.table}`)).toEqual([]);
    expect(new Store(adapter).getCapabilities().maintainedClosures).toEqual([ready]);
    adapter.close();
  });

  it("repairs shortest witnesses through mixed mutations, wildcard deletion, fixed facts and clear", () => {
    const adapter = new NodeSqliteAdapter();
    try {
      const store = new Store(adapter);
      const edge = (s: string, t: string): Fact => ({ name: "edge", terms: [c(s), c(t)] });
      store.batch(
        [
          edge("a", "b"),
          edge("b", "c"),
          edge("c", "d"),
          edge("a", "x"),
          edge("x", "c"),
          edge("d", "a"),
          edge("z", "q"),
        ],
        [],
      );
      const built = store.buildMaintainedClosure(graph);
      const assertClosure = () => {
        const facts = adapter.query(
          "SELECT t1_val s, t2_val t FROM facts WHERE name='edge' AND arity=2",
        );
        const expected = new Map<string, number>();
        for (const source of new Set(facts.map((f) => String(f.s)))) {
          const queue: [string, number][] = [[source, 0]],
            seen = new Set([source]);
          for (let i = 0; i < queue.length; i++) {
            const [previous, depth] = queue[i];
            for (const f of facts.filter((f) => f.s === previous)) {
              const target = String(f.t),
                pair = JSON.stringify([source, target]);
              if (!expected.has(pair)) expected.set(pair, depth + 1);
              if (!seen.has(target)) {
                seen.add(target);
                queue.push([target, depth + 1]);
              }
            }
          }
        }
        const rows = adapter.query(
          `SELECT source_val s, target_val t, predecessor_val p, depth FROM ${built.table}`,
        );
        expect(new Map(rows.map((r) => [JSON.stringify([r.s, r.t]), Number(r.depth)]))).toEqual(
          expected,
        );
        for (const row of rows) {
          expect(facts.some((f) => f.s === row.p && f.t === row.t)).toBe(true);
          if (row.p !== row.s)
            expect(expected.get(JSON.stringify([row.s, row.p]))).toBe(Number(row.depth) - 1);
        }
        expect(store.getCapabilities().maintainedClosures).toEqual([built]);
      };
      assertClosure();
      store.batch([edge("a", "d"), edge("q", "a")], [edge("b", "c")]);
      assertClosure();
      store.batch([], [{ name: "edge", terms: [c("x"), null] }]);
      assertClosure();
      store.replaceStaticFacts([edge("a", "d"), edge("d", "q")]);
      assertClosure();
      store.batch([], [{ name: "edge", terms: [null, null] }]);
      assertClosure();
      store.replaceStaticFacts([edge("q", "z")]);
      assertClosure();
      store.transaction(() => store.clearWithinTransaction());
      assertClosure();
    } finally {
      adapter.close();
    }
  });

  it("captures old ancestors for wildcard deletion with reordered ground-term properties", () => {
    const adapter = new NodeSqliteAdapter();
    try {
      const store = new Store(adapter);
      store.batch(
        [
          { name: "edge", terms: [c("a"), c("b")] },
          { name: "edge", terms: [c("b"), c("c")] },
        ],
        [],
      );
      const built = store.buildMaintainedClosure(graph);
      const result = store.batchWithDelta(
        [],
        [{ name: "edge", terms: [{ value: "b", kind: "constant" }, null] }],
      );
      expect(result.delta.deleted).toEqual([{ name: "edge", terms: [c("b"), c("c")] }]);
      expect(adapter.query(`SELECT source_val,target_val,depth FROM ${built.table}`)).toEqual([
        { source_val: "a", target_val: "b", depth: 1 },
      ]);
      expect(store.getCapabilities().maintainedClosures).toEqual([built]);
    } finally {
      adapter.close();
    }
  });

  it("commits facts while atomically disabling an exhausted maintenance budget", () => {
    const adapter = new NodeSqliteAdapter();
    try {
      const store = new Store(adapter);
      store.insert({ name: "edge", terms: [c("a"), c("b")] });
      const built = store.buildMaintainedClosure(graph, { maxPairs: 1 });
      store.insert({ name: "edge", terms: [c("b"), c("c")] });
      expect(adapter.query("SELECT COUNT(*) n FROM facts")[0].n).toBe(2);
      expect(store.getCapabilities().maintainedClosures).toEqual([]);
      expect(adapter.query("SELECT state FROM verdict_closure_catalog")).toEqual([
        { state: "disabled" },
      ]);
      expect(adapter.query(`SELECT * FROM ${built.table}`)).toEqual([]);
    } finally {
      adapter.close();
    }
  });

  it("restores complete inputs once inside the owning transaction and maintains retired generations", () => {
    const adapter = new NodeSqliteAdapter();
    try {
      const store = new Store(adapter);
      const edge = (source: string, target: string): Fact => ({
        name: "edge",
        terms: [c(source), c(target)],
      });
      store.insert(edge("old", "end"));
      const retired = store.buildMaintainedClosure(graph);
      const ready = store.buildMaintainedClosure(graph);
      expect(store.getMaintainedClosureEntries().map((e) => e.state)).toEqual(["retired", "ready"]);
      expect(() => store.restoreWithinTransaction(() => {})).toThrow(/owning store transaction/);
      store.transaction(() =>
        store.restoreWithinTransaction(() => {
          store.clearWithinTransaction();
          store.batchWithinTransaction([edge("a", "b")], []);
          expect(store.getCapabilities().maintainedClosures).toEqual([]);
          store.batchWithinTransaction([edge("b", "c")], []);
          expect(adapter.query(`SELECT * FROM ${ready.table}`)).toEqual([]);
        }),
      );
      for (const table of [ready.table, retired.table])
        expect(
          adapter.query(`SELECT source_val s,target_val t,depth FROM ${table} ORDER BY s,t`),
        ).toEqual([
          { s: "a", t: "b", depth: 1 },
          { s: "a", t: "c", depth: 2 },
          { s: "b", t: "c", depth: 1 },
        ]);
      store.delete(edge("b", "c"));
      expect(adapter.query(`SELECT * FROM ${retired.table}`)).toEqual(
        adapter.query(`SELECT * FROM ${ready.table}`),
      );
      const capabilities = store.getCapabilities();
      expect(() =>
        store.transaction(() =>
          store.restoreWithinTransaction(() => {
            store.clearWithinTransaction();
            store.batchWithinTransaction([edge("new", "input")], []);
            throw Error("restore abort");
          }),
        ),
      ).toThrow("restore abort");
      expect(store.getCapabilities()).toBe(capabilities);
      expect(adapter.query(`SELECT target_val FROM ${ready.table}`)).toEqual([{ target_val: "b" }]);
    } finally {
      adapter.close();
    }
  });

  it("propagates unexpected repair failures and rolls back facts and retained capabilities", () => {
    const adapter = new NodeSqliteAdapter();
    try {
      const store = new Store(adapter);
      store.insert({ name: "edge", terms: [c("a"), c("b")] });
      const built = store.buildMaintainedClosure(graph),
        capabilities = store.getCapabilities();
      adapter.execMulti(
        `CREATE TRIGGER fail_closure BEFORE INSERT ON ${built.table} BEGIN SELECT RAISE(ABORT,'repair failure'); END;`,
      );
      expect(() => store.insert({ name: "edge", terms: [c("b"), c("c")] })).toThrow(
        "repair failure",
      );
      expect(store.getCapabilities()).toBe(capabilities);
      expect(adapter.query("SELECT COUNT(*) n FROM facts")).toEqual([{ n: 1 }]);
      expect(adapter.query(`SELECT source_val,target_val,depth FROM ${built.table}`)).toEqual([
        { source_val: "a", target_val: "b", depth: 1 },
      ]);
    } finally {
      adapter.close();
    }
  });

  it("rejects an empty catalog with incompatible allocation and metadata constraints", () => {
    const adapter = new NodeSqliteAdapter();
    try {
      const store = new Store(adapter);
      adapter.execMulti(`DROP TABLE verdict_closure_catalog;
CREATE TABLE verdict_closure_catalog (
closure_id INTEGER PRIMARY KEY, table_name TEXT, definition_key TEXT, definition_json TEXT,
format_version INTEGER, generation INTEGER, state TEXT, codec_json TEXT);`);
      expect(() => new Store(adapter)).toThrow(/closure.*catalog/i);
      expect(() => store.buildMaintainedClosure(graph)).toThrow(/closure.*catalog/i);
      expect(adapter.query("SELECT * FROM verdict_closure_catalog")).toEqual([]);
    } finally {
      adapter.close();
    }
  });

  it("rejects incompatible persisted graph descriptors on reopen", () => {
    const adapter = new NodeSqliteAdapter();
    const store = new Store(adapter);
    store.buildMaintainedClosure(graph);
    const ready = store.getCapabilities().maintainedClosures![0];
    adapter.execMulti(`DROP TABLE ${ready.table}`);
    expect(() => new Store(adapter)).toThrow(/closure/i);
    adapter.exec("UPDATE verdict_closure_catalog SET format_version=99");
    expect(() => new Store(adapter)).toThrow(/closure/i);
    adapter.close();
  });
});

import { createAsyncTestAdapter } from "../testing/async-sqlite.js";
import { SqliteFactStoreAsync } from "./sqlite-async.js";
import { SqliteSplitFactStoreAsync } from "./sqlite-split-async.js";

describe.each([
  ["unified", SqliteFactStoreAsync],
  ["split", SqliteSplitFactStoreAsync],
] as const)("async closure publication %s", (_layout, Store) => {
  it("awaits mutation repair and restoration before publishing readiness", async () => {
    const adapter = createAsyncTestAdapter();
    try {
      const store = await Store.create(adapter);
      await store.batch([{ name: "edge", terms: [c("a"), c("b")] }], []);
      const built = await store.buildMaintainedClosure(graph);
      await store.batch([{ name: "edge", terms: [c("b"), c("c")] }], []);
      expect(
        await adapter.query(
          `SELECT depth FROM ${built.table} WHERE source_val='a' AND target_val='c'`,
        ),
      ).toEqual([{ depth: 2 }]);
      await store.transaction(async () =>
        store.restoreWithinTransaction(async () => {
          await store.clearWithinTransaction();
          await store.batchWithinTransaction([{ name: "edge", terms: [c("x"), c("y")] }], []);
          expect((await store.getCapabilities()).maintainedClosures).toEqual([]);
        }),
      );
      expect((await store.getCapabilities()).maintainedClosures).toEqual([built]);
      expect(await adapter.query(`SELECT source_val,target_val,depth FROM ${built.table}`)).toEqual(
        [{ source_val: "x", target_val: "y", depth: 1 }],
      );
    } finally {
      await adapter.close();
    }
  });

  it("awaits catalog publication and restores capabilities when the owning transaction aborts", async () => {
    const adapter = createAsyncTestAdapter();
    try {
      const store = await Store.create(adapter);
      await store.batch([{ name: "edge", terms: [c("a"), c("b")] }], []);
      const before = await store.getCapabilities();
      await expect(
        store.transaction(async () => {
          const built = await store.buildMaintainedClosureWithinTransaction(graph);
          expect(built.state).toBe("ready");
          expect((await store.getCapabilities()).maintainedClosures).toEqual([built]);
          throw Error("abort");
        }),
      ).rejects.toThrow("abort");
      expect(await store.getCapabilities()).toBe(before);
      expect(await adapter.query("SELECT * FROM verdict_closure_catalog")).toEqual([]);
      const built = await store.buildMaintainedClosure(graph);
      expect(await adapter.query(`SELECT depth FROM ${built.table}`)).toEqual([{ depth: 1 }]);
      expect((await (await Store.create(adapter)).getCapabilities()).maintainedClosures).toEqual([
        built,
      ]);
    } finally {
      await adapter.close();
    }
  });
});
