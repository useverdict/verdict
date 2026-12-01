import { describe, expect, it } from "vitest";
import { compileProgram } from "../planning/goal-ir/compile-program.js";
import type { StoreCapabilities } from "../planning/experiments/contracts.js";
import type { Condition, Query, Rule } from "../types.js";
import { constant } from "../types.js";
import { DependencyTemplateCache } from "./dependency-template-cache.js";

const capabilities: StoreCapabilities = {
  identityCodec: { encoding: "compact-v1", allocationVersion: 1, nextCode: 16, entries: [] },
  key: "test",
  sqlite: { version: "3.50", sourceId: "test" },
  schemaRevision: "1",
  layout: { kind: "split-table", tables: [] },
  recursiveCte: {
    supported: true,
    maxRecursiveReferences: 1,
    recursiveReferenceInSubquery: false,
    mutualRecursion: false,
    compoundRecursiveTerms: true,
  },
  limits: { maxParameters: 999, maxCompoundTerms: 500, maxSqlBytes: 1_000_000 },
};
const who = { kind: "variable" as const, name: "who" };
const doc = { kind: "variable" as const, name: "doc" };
const action = { kind: "variable" as const, name: "action" };
const atom = (name: string): Condition => ({
  kind: "predicate",
  predicate: { name, terms: [who, doc] },
});
const query = (id = "alice", type = "User", verb = "read"): Query => ({
  name: "allow",
  terms: [
    { kind: "identity", type, id },
    constant(verb),
    { kind: "identity", type: "Document", id: "doc" },
  ],
});
const policy = (body: Condition = atom("grant")) =>
  compileProgram({
    programId: "test",
    rules: [{ head: { name: "allow", terms: [who, action, doc] }, body }],
  });

describe("captured dependency templates", () => {
  it("reuses source definitions for Proof-to-Check fallback with distinct execution contracts", () => {
    const compiled = policy();
    const cache = new DependencyTemplateCache(compiled);
    const proof = cache.specialize(compiled, { query: query(), result: "proof" }, capabilities);
    const check = cache.specialize(compiled, { query: query(), result: "check" }, capabilities);
    expect(proof.kind).toBe("ok");
    expect(check.kind).toBe("ok");
    if (proof.kind !== "ok" || check.kind !== "ok") return;
    expect(proof.plan.result.kind).toBe("proof");
    expect(check.plan.result.kind).toBe("check");
    expect(proof.plan.specializationKey).not.toBe(check.plan.specializationKey);
    expect(proof.plan.definitions).toBe(check.plan.definitions);
    cache.select(query("bob"), capabilities);
    expect(cache.stats()).toMatchObject({ sourceBuilds: 1, sourceHits: 2, analyses: 1 });
  });
  it("reuses templates across values and deduplicates source occurrences", () => {
    const cache = new DependencyTemplateCache(
      policy({ kind: "or", conditions: [atom("grant"), atom("grant")] }),
    );
    cache.select(query(), capabilities);
    const result = cache.select(query("bob"), capabilities);
    expect(result.kind).toBe("ok");
    if (result.kind !== "ok") return;
    const grants = result.dependencies.filter(
      (dependency) => dependency.predicate.name === "grant",
    );
    expect(grants).toEqual([
      {
        predicate: { name: "grant", arity: 2 },
        polarity: "positive",
        terms: [query("bob").terms[0], query().terms[2]],
      },
    ]);
    expect(JSON.stringify(result)).not.toContain("sourcePath");
    expect(cache.stats()).toMatchObject({ sourceBuilds: 1, analyses: 1, templateHits: 1 });
    (grants[0].terms[0] as { id: string }).id = "changed";
    expect(cache.select(query(), capabilities)).toMatchObject({
      dependencies: expect.arrayContaining([
        expect.objectContaining({ terms: [query().terms[0], query().terms[2]] }),
      ]),
    });
  });

  it("reuses unsupported outcomes instead of admitting an empty dependency set", () => {
    const cache = new DependencyTemplateCache(
      policy({
        kind: "not",
        condition: { kind: "and", conditions: [atom("blocked"), atom("suspended")] },
      }),
    );
    expect(cache.select(query(), capabilities)).toEqual({
      kind: "unsupported",
      reason: "negated-compound-expression",
    });
    expect(cache.select(query("bob"), capabilities)).toEqual({
      kind: "unsupported",
      reason: "negated-compound-expression",
    });
    expect(cache.stats()).toMatchObject({ analyses: 1, templateHits: 1 });
  });

  it("isolates typed and literal classes while sharing unknown action values", () => {
    const rules: Rule[] = [
      {
        head: { name: "allow", terms: [who, action, doc] },
        body: { kind: "predicate", predicate: { name: "permission", terms: [who, action, doc] } },
      },
      ...["read", "write"].map(
        (verb): Rule => ({
          head: { name: "permission", terms: [who, constant(verb), doc] },
          body: atom(verb),
        }),
      ),
    ];
    const compiled = compileProgram({ programId: "actions", rules });
    const cache = new DependencyTemplateCache(compiled);
    expect(cache.select(query(), capabilities)).toMatchObject({
      dependencies: expect.arrayContaining([
        expect.objectContaining({ predicate: { name: "read", arity: 2 } }),
      ]),
    });
    expect(cache.select(query("alice", "User", "write"), capabilities)).toMatchObject({
      dependencies: expect.arrayContaining([
        expect.objectContaining({ predicate: { name: "write", arity: 2 } }),
      ]),
    });
    expect(cache.select(query("alice", "Team"), capabilities)).toMatchObject({ kind: "ok" });
    cache.select(query("alice", "User", "unknown1"), capabilities);
    cache.select(query("bob", "User", "unknown2"), capabilities);
    expect(cache.stats()).toMatchObject({ analyses: 4, templateHits: 1 });
  });

  it("classifies time per bound action through helpers and static constraints", () => {
    const time = { kind: "runtime" as const, name: "current_unix_time" as const };
    const compiled = compileProgram({
      programId: "time",
      rules: [
        {
          head: { name: "allow", terms: [who, action, doc] },
          body: {
            kind: "predicate",
            predicate: { name: "permission", terms: [who, action, doc] },
          },
        },
        { head: { name: "permission", terms: [who, constant("write"), doc] }, body: atom("grant") },
        {
          head: { name: "permission", terms: [who, action, doc] },
          body: {
            kind: "and",
            conditions: [
              { kind: "predicate", predicate: { name: "lt", terms: [time, constant(200)] } },
              { kind: "predicate", predicate: { name: "eq", terms: [action, constant("read")] } },
            ],
          },
        },
      ],
    });
    const cache = new DependencyTemplateCache(compiled);
    expect(cache.runtimeDependencies(query())).toEqual(["current_unix_time"]);
    expect(cache.runtimeDependencies(query("alice", "User", "write"))).toEqual([]);
    expect(cache.select(query("alice", "User", "write"), capabilities).kind).toBe("ok");
    expect(cache.runtimeDependencies(query("bob", "User", "read"))).toEqual(["current_unix_time"]);
    expect(cache.stats()).toMatchObject({ sourceBuilds: 1, analyses: 1, templateHits: 3 });
  });

  it("excludes context dependencies guarded by a different bound action", () => {
    const compiled = policy({
      kind: "or",
      conditions: [
        atom("grant"),
        {
          kind: "and",
          conditions: [
            atom("request_grant"),
            { kind: "predicate", predicate: { name: "eq", terms: [action, constant("read")] } },
          ],
        },
      ],
    });
    const cache = new DependencyTemplateCache(compiled);
    const context = {
      ...capabilities,
      contextFacts: [{ name: "request_grant", terms: [query().terms[0], query().terms[2]] }],
    } as StoreCapabilities;
    const write = cache.select(query("alice", "User", "write"), context);
    expect(write.kind).toBe("ok");
    if (write.kind !== "ok") return;
    expect(write.dependencies.some((d) => d.predicate.name === "request_grant")).toBe(false);
    expect(cache.select(query(), context)).toEqual({ kind: "context" });
  });

  it("prunes incompatible temporal heads without losing recursive dependencies", () => {
    const time = { kind: "runtime" as const, name: "current_unix_time" as const };
    const compiled = compileProgram({
      programId: "time",
      rules: [
        {
          head: { name: "allow", terms: [who, constant("read"), doc] },
          body: {
            kind: "predicate",
            predicate: { name: "helper", terms: [who, doc] },
          },
        },
        { head: { name: "allow", terms: [who, constant("write"), doc] }, body: atom("grant") },
        { head: { name: "helper", terms: [who, doc] }, body: atom("helper") },
        {
          head: { name: "helper", terms: [who, doc] },
          body: {
            kind: "predicate",
            predicate: { name: "lt", terms: [time, constant(200)] },
          },
        },
      ],
    });
    const cache = new DependencyTemplateCache(compiled);
    expect(cache.runtimeDependencies(query("alice", "User", "write"))).toEqual([]);
    expect(cache.runtimeDependencies(query())).toEqual(["current_unix_time"]);
  });

  it("retains time dependencies when recursive hops change argument types", () => {
    const time = { kind: "runtime" as const, name: "current_unix_time" as const };
    const call = (name: string, terms: Query["terms"]): Condition => ({
      kind: "predicate",
      predicate: { name, terms },
    });
    const hop = (phase: string, nextType: string): Rule => ({
      head: { name: "walk", terms: [{ ...who, qualifier: "User" }, constant(phase), doc] },
      body: {
        kind: "and",
        conditions: [
          call("edge", [who, { kind: "variable", name: "next", qualifier: nextType }]),
          call("walk", [{ kind: "variable", name: "next" }, constant("later"), doc]),
        ],
      },
    });
    const compiled = compileProgram({
      programId: "typed-recursion",
      rules: [
        {
          head: { name: "allow", terms: [who, action, doc] },
          body: call("walk", [who, constant("initial"), doc]),
        },
        hop("initial", "User"),
        hop("later", "Document"),
        {
          head: {
            name: "walk",
            terms: [{ ...who, qualifier: "Document" }, constant("later"), doc],
          },
          body: call("lt", [time, constant(200)]),
        },
      ],
    });
    expect(new DependencyTemplateCache(compiled).runtimeDependencies(query())).toEqual([
      "current_unix_time",
    ]);
  });

  it("matches actor, resource type, and repeated head bindings before admitting time", () => {
    const time = { kind: "runtime" as const, name: "current_unix_time" as const };
    const actor = query().terms[0];
    const other = { kind: "identity" as const, type: "User", id: "other" };
    const typed = { ...doc, qualifier: "Document" };
    const compiled = compileProgram({
      programId: "patterns",
      rules: [
        {
          head: { name: "allow", terms: [actor, constant("read"), typed] },
          body: {
            kind: "predicate",
            predicate: { name: "lt", terms: [time, constant(200)] },
          },
        },
        {
          head: { name: "allow", terms: [who, constant("self"), who] },
          body: {
            kind: "predicate",
            predicate: { name: "lt", terms: [time, constant(200)] },
          },
        },
      ],
    });
    const cache = new DependencyTemplateCache(compiled);
    expect(cache.runtimeDependencies(query())).toEqual(["current_unix_time"]);
    expect(
      cache.runtimeDependencies({ ...query(), terms: [other, constant("read"), query().terms[2]] }),
    ).toEqual([]);
    expect(
      cache.runtimeDependencies({ ...query(), terms: [actor, constant("read"), other] }),
    ).toEqual([]);
    expect(
      cache.runtimeDependencies({ name: "allow", terms: [actor, constant("self"), other] }),
    ).toEqual([]);
    expect(
      cache.runtimeDependencies({ name: "allow", terms: [actor, constant("self"), actor] }),
    ).toEqual(["current_unix_time"]);
    expect(
      new DependencyTemplateCache(compiled, { maxVisits: 0 }).runtimeDependencies(query()),
    ).toEqual(["current_unix_time"]);
  });

  it("preserves temporal branches when integer comparisons mix number and bigint", () => {
    const time = { kind: "runtime" as const, name: "current_unix_time" as const };
    const compiled = compileProgram({
      programId: "integers",
      rules: [
        {
          head: { name: "allow", terms: [who, action, doc] },
          body: {
            kind: "and",
            conditions: [
              {
                kind: "predicate",
                predicate: { name: "lt", terms: [constant(1), constant(9223372036854775807n)] },
              },
              { kind: "predicate", predicate: { name: "lt", terms: [time, constant(200)] } },
            ],
          },
        },
      ],
    });
    expect(new DependencyTemplateCache(compiled).runtimeDependencies(query())).toEqual([
      "current_unix_time",
    ]);
  });

  it("evicts bounded entries and declines overweight retention", () => {
    const cache = new DependencyTemplateCache(policy(), { maxEntries: 1 });
    cache.select(query(), capabilities);
    cache.select(query("alice", "Team"), capabilities);
    cache.select(query(), capabilities);
    expect(cache.stats()).toMatchObject({
      sourceEntries: 1,
      templateEntries: 1,
      analyses: 3,
      sourceBuilds: 3,
    });
    const tiny = new DependencyTemplateCache(policy(), { maxBytes: 1 });
    expect(tiny.select(query(), capabilities).kind).toBe("ok");
    tiny.select(query(), capabilities);
    expect(tiny.stats()).toMatchObject({
      sourceEntries: 0,
      templateEntries: 0,
      sourceBytes: 0,
      templateBytes: 0,
      analyses: 2,
    });
  });

  it("returns cached conservative fallback when traversal exceeds its budget", () => {
    const cache = new DependencyTemplateCache(policy(), { maxVisits: 1 });
    expect(cache.select(query(), capabilities)).toEqual({
      kind: "unsupported",
      reason: "dependency-budget",
    });
    expect(cache.select(query("bob"), capabilities)).toEqual({
      kind: "unsupported",
      reason: "dependency-budget",
    });
    expect(cache.stats()).toMatchObject({ analyses: 1, templateHits: 1 });
  });
});
