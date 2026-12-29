import { sqlitePreparationBackend } from "../../store/sqlite-preparation.js";
import { afterEach, expect, it, vi } from "vitest";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { SqliteFactStore } from "../../store/sqlite.js";
import { SqliteSplitFactStore } from "../../store/sqlite-split.js";
import { NodeSqliteAdapter } from "../../store/node-adapter.js";
import { compileProgram, specialize, deriveSemanticCacheIdentity } from "../query.js";
import { createSqliteLowering } from "../sqlite-lowering.js";
import * as execution from "./execute.js";
import type { Fact, Rule } from "../../types.js";

const constant = (value: string | number | boolean) => ({ kind: "constant" as const, value });
const x = { kind: "variable" as const, name: "x" };
const rules: Rule[] = [
  {
    head: { name: "p", terms: [x] },
    body: { kind: "predicate", predicate: { name: "source", terms: [x, constant("fixed")] } },
  },
];
const { lower, deriveSqlCacheIdentity } = createSqliteLowering({ rules });
const dependencies = {
  backend: sqlitePreparationBackend,
  compileProgram,
  specialize,
  deriveSemanticCacheIdentity,
  lower,
  deriveSqlCacheIdentity,
  cacheMode: "both" as const,
};
const policy = compileProgram({ rules, programId: "runtime-store" });
const input = (value: Fact["terms"][number]) => ({
  policy,
  query: { name: "p", terms: [value] },
  result: "check" as const,
});
const directories: string[] = [];
afterEach(() => {
  for (const path of directories.splice(0)) rmSync(path, { recursive: true, force: true });
});

it.each([
  ["unified", SqliteFactStore],
  ["split", SqliteSplitFactStore],
] as const)("%s reopens persisted layouts and executes typed rebound SQL once", (_name, Store) => {
  const path = mkdtempSync(join(tmpdir(), "verdict-runtime-"));
  directories.push(path);
  const filename = join(path, "facts.sqlite");
  const original = new Store(new NodeSqliteAdapter(filename));
  for (const value of [
    constant("fixed"),
    constant(1),
    constant(true),
    { kind: "identity" as const, type: "User", id: "fixed" },
  ]) {
    original.insert({ name: "source", terms: [value, constant("fixed")] });
  }
  const adapter = new NodeSqliteAdapter(filename);
  const store = new Store(adapter);
  expect(typeof store.getCapabilities).toBe("function");
  const capabilities = store.getCapabilities();
  expect(capabilities.sqlite.version).toMatch(/^3\./);
  expect(capabilities.sqlite.sourceId.length).toBeGreaterThan(10);
  expect(capabilities.schemaRevision).toMatch(/^\d+$/);
  expect(store.getCapabilities()).toBe(capabilities);
  const query = vi.spyOn(adapter, "query");
  const specializeSpy = vi.fn(specialize);
  const lowerSpy = vi.fn(lower);
  const runtime = execution.createSqlRuntime({
    ...dependencies,
    specialize: specializeSpy,
    lower: lowerSpy,
    adapter,
  });
  for (const value of [
    constant("fixed"),
    constant("absent"),
    constant(1),
    constant(true),
    { kind: "identity" as const, type: "User", id: "fixed" },
  ]) {
    query.mockClear();
    expect(runtime.evaluate({ ...input(value), capabilities })).toMatchObject({
      kind: "success",
      answer: { kind: "boolean", value: value.kind !== "constant" || value.value !== "absent" },
    });
    expect(query).toHaveBeenCalledTimes(1);
  }
  expect(specializeSpy).toHaveBeenCalledTimes(4);
  expect(lowerSpy).toHaveBeenCalledTimes(4);
});

it("split readiness changes after table creation but not fact mutation, and survives rollback", () => {
  const adapter = new NodeSqliteAdapter();
  const store = new SqliteSplitFactStore(adapter);
  expect(typeof store.getCapabilities).toBe("function");
  const absent = store.getCapabilities();
  const runtime = execution.createSqlRuntime({ ...dependencies, adapter });
  expect(runtime.evaluate({ ...input(constant("a")), capabilities: absent })).toMatchObject({
    answer: { value: false },
  });
  store.insert({ name: "source", terms: [constant("a"), constant("fixed")] });
  const present = store.getCapabilities();
  expect(present.key).not.toBe(absent.key);
  expect(present.schemaRevision).not.toBe(absent.schemaRevision);
  expect(runtime.evaluate({ ...input(constant("a")), capabilities: present })).toMatchObject({
    answer: { value: true },
  });
  store.delete({ name: "source", terms: [constant("a"), constant("fixed")] });
  expect(store.getCapabilities()).toBe(present);
  expect(runtime.evaluate({ ...input(constant("a")), capabilities: present })).toMatchObject({
    answer: { value: false },
  });
  expect(() =>
    store.batch(
      [
        { name: "new_table", terms: [constant("a")] },
        { name: "Invalid", terms: [constant("a")] },
      ],
      [],
    ),
  ).toThrow();
  expect(store.getCapabilities().key).toBe(present.key);
  store.insert({ name: "new_table", terms: [constant("a")] });
  expect(store.getCapabilities().key).not.toBe(present.key);
});

it("adapter restrictions reject an oversized executable before query execution", () => {
  const adapter = Object.assign(new NodeSqliteAdapter(), {
    sqliteLimits: { maxParameters: 1, maxCompoundTerms: 500, maxSqlBytes: 100_000 },
  });
  const store = new SqliteFactStore(adapter);
  const capabilities = store.getCapabilities();
  expect(capabilities.limits.maxParameters).toBe(1);
  expect(capabilities.limits.maxSqlBytes).toBe(100_000);
  const query = vi.spyOn(adapter, "query");
  const parameterized = createSqliteLowering({ rules: [] });
  const runtime = execution.createSqlRuntime({ ...dependencies, ...parameterized, adapter });
  expect(
    runtime.evaluate({
      ...input(constant("a")),
      query: { name: "source", terms: [constant("a"), constant("b")] },
      capabilities,
    }),
  ).toMatchObject({
    kind: "unsupported",
    code: "parameter-limit",
  });
  expect(query).not.toHaveBeenCalled();
});
