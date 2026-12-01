import { describe, expect, it } from "vitest";
import type { Fact, GroundTerm } from "../types.js";
import type { BoundDependencySelection, BoundFactDependency } from "./dependency-template-cache.js";
import { PatternAuthorizationCache } from "./pattern-authorization-cache.js";

const constant = (value: string | number | boolean): GroundTerm => ({ kind: "constant", value });
const any = { kind: "any" } as const;
const fact = (name: string, ...terms: GroundTerm[]): Fact => ({ name, terms });
const dependency = (
  name: string,
  polarity: "positive" | "negative",
  ...terms: BoundFactDependency["terms"]
): BoundFactDependency => ({ predicate: { name, arity: terms.length }, polarity, terms });
const selection = (...dependencies: BoundFactDependency[]): BoundDependencySelection => ({
  kind: "ok",
  runtimeDependencies: [],
  dependencies,
});

describe.each([false, true] as const)("pattern dependency cache (%s)", (result) => {
  const evict = (
    cache: PatternAuthorizationCache<boolean>,
    delta: { inserted: Fact[]; deleted: Fact[] },
  ) => cache.evict(result ? { inserted: delta.deleted, deleted: delta.inserted } : delta);
  it("selects signed wildcard, partial and full dependencies by predicate and arity", () => {
    const cache = new PatternAuthorizationCache(result, { maxEntries: 20 });
    cache.admit("wildcard", selection(dependency("member", "positive", any, any)));
    cache.admit("partial", selection(dependency("member", "positive", constant("alice"), any)));
    cache.admit(
      "full",
      selection(dependency("member", "positive", constant("alice"), constant("team"))),
    );
    cache.admit("negative", selection(dependency("member", "negative", constant("alice"), any)));
    cache.admit("other-arity", selection(dependency("member", "positive", constant("alice"))));
    cache.admit("other-predicate", selection(dependency("blocked", "positive", any, any)));
    evict(cache, { inserted: [fact("member", constant("bob"), constant("team"))], deleted: [] });
    expect(cache.get("wildcard")).toBeUndefined();
    for (const key of ["partial", "full", "negative", "other-arity", "other-predicate"])
      expect(cache.get(key)).toBe(result);
    evict(cache, { inserted: [fact("member", constant("alice"), constant("other"))], deleted: [] });
    expect(cache.get("partial")).toBeUndefined();
    expect(cache.get("full")).toBe(result);
    expect(cache.get("negative")).toBe(result);
    evict(cache, { inserted: [], deleted: [fact("member", constant("alice"), constant("team"))] });
    expect(cache.get("negative")).toBeUndefined();
    expect(cache.get("full")).toBe(result);
    evict(cache, { inserted: [fact("member", constant("alice"), constant("team"))], deleted: [] });
    expect(cache.get("full")).toBeUndefined();
    expect(cache.get("other-arity")).toBe(result);
    expect(cache.get("other-predicate")).toBe(result);
  });

  it("keeps structural typed projections distinct", () => {
    const cache = new PatternAuthorizationCache(result, { maxEntries: 20 });
    const cases: [string, GroundTerm[]][] = [
      ["number", [constant(1), constant("x")]],
      ["string", [constant("1"), constant("x")]],
      ["boolean", [constant(true), constant("x")]],
      ["identity", [{ kind: "identity", type: "User", id: "1" }, constant("x")]],
      ["other-type", [{ kind: "identity", type: "Team", id: "1" }, constant("x")]],
      ["left-delimiter", [constant("a,b"), constant("c")]],
      ["right-delimiter", [constant("a"), constant("b,c")]],
    ];
    for (const [key, terms] of cases)
      cache.admit(key, selection(dependency("member", "positive", ...terms)));
    evict(cache, {
      inserted: [fact("member", { value: 1, kind: "constant" }, constant("x"))],
      deleted: [],
    });
    expect(cache.get("number")).toBeUndefined();
    for (const [key] of cases.slice(1)) expect(cache.get(key)).toBe(result);
    evict(cache, {
      inserted: [
        fact("member", { id: "1", type: "User", kind: "identity" }, constant("x")),
        fact("member", constant("a,b"), constant("c")),
      ],
      deleted: [],
    });
    expect(cache.get("identity")).toBeUndefined();
    expect(cache.get("other-type")).toBe(result);
    expect(cache.get("left-delimiter")).toBeUndefined();
    expect(cache.get("right-delimiter")).toBe(result);
  });

  it("unions mixed deltas and deduplicates dependency links", () => {
    const cache = new PatternAuthorizationCache(result, { maxEntries: 10 });
    const grant = dependency("member", "positive", constant("alice"));
    const block = dependency("blocked", "negative", constant("alice"));
    cache.admit("both", selection(grant, grant, block));
    cache.admit("block", selection(block));
    cache.admit("independent", selection());
    expect(cache.stats()).toMatchObject({
      dependencyLinks: 3,
      dependencyPatterns: 2,
      dependencyMasks: 2,
    });
    evict(cache, {
      inserted: [fact("member", constant("alice")), fact("member", constant("alice"))],
      deleted: [fact("blocked", constant("alice"))],
    });
    expect(cache.stats()).toMatchObject({
      entries: 1,
      mutationEvictions: 2,
      mutationCandidates: 2,
      dependencyLinks: 0,
      dependencyPatterns: 0,
      dependencyMasks: 0,
    });
    expect(cache.get("independent")).toBe(result);
  });

  it("cleans replacement, capacity, mutation and clear links", () => {
    const cache = new PatternAuthorizationCache(result, { maxEntries: 2 });
    cache.admit("alice", selection(dependency("old", "positive", any)));
    cache.admit("alice", selection(dependency("member", "positive", constant("alice"))));
    cache.admit("bob", selection(dependency("member", "positive", constant("bob"))));
    expect(cache.stats()).toMatchObject({
      dependencyLinks: 2,
      dependencyPatterns: 2,
      dependencyMasks: 1,
    });
    evict(cache, { inserted: [fact("old", constant("x"))], deleted: [] });
    expect(cache.get("alice")).toBe(result);
    cache.admit("charlie", selection(dependency("member", "positive", constant("alice"))));
    expect(cache.get("bob")).toBeUndefined();
    expect(cache.stats()).toMatchObject({
      dependencyLinks: 2,
      dependencyPatterns: 1,
      dependencyMasks: 1,
      capacityEvictions: 1,
    });
    evict(cache, { inserted: [fact("member", constant("bob"))], deleted: [] });
    expect(cache.stats().mutationCandidates).toBe(0);
    evict(cache, { inserted: [fact("member", constant("alice"))], deleted: [] });
    expect(cache.stats()).toMatchObject({
      entries: 0,
      dependencyLinks: 0,
      dependencyPatterns: 0,
      dependencyMasks: 0,
      mutationEvictions: 2,
    });
    cache.admit("clear", selection(dependency("member", "negative", any)));
    cache.clear();
    expect(cache.stats()).toMatchObject({
      entries: 0,
      dependencyLinks: 0,
      dependencyPatterns: 0,
      dependencyMasks: 0,
      estimatedBytes: 0,
    });
  });

  it("falls back for the whole entry when metadata is unsupported or too large", () => {
    const cache = new PatternAuthorizationCache(result, { maxEntries: 20, maxEntryBytes: 1_000 });
    cache.admit("unsupported", { kind: "unsupported", reason: "recursive negation" });
    cache.admit(
      "oversized",
      selection(
        dependency("member", "positive", constant("first")),
        dependency("member", "positive", constant("x".repeat(2_000))),
      ),
    );
    cache.admit("selective", selection(dependency("member", "positive", constant("alice"))));
    expect(cache.stats()).toMatchObject({ coarseEntries: 2, dependencyLinks: 1 });
    expect(cache.stats().estimatedBytes).toBeLessThanOrEqual(20 * 1_000);
    evict(cache, { inserted: [], deleted: [] });
    expect(cache.size).toBe(3);
    evict(cache, { inserted: [fact("unrelated", constant("value"))], deleted: [] });
    for (const key of ["unsupported", "oversized"]) expect(cache.get(key)).toBeUndefined();
    expect(cache.get("selective")).toBe(result);
    expect(cache.stats()).toMatchObject({
      coarseEntries: 0,
      mutationEvictions: 2,
      dependencyLinks: 1,
    });
    cache.admit("too-large-key".repeat(100), selection());
    expect(cache.stats().skippedSize).toBe(1);
  });

  it("excludes temporal and request-context-dependent answers", () => {
    const cache = new PatternAuthorizationCache(result);
    cache.admit("time", {
      kind: "ok",
      dependencies: [],
      runtimeDependencies: ["current_unix_time"],
    });
    cache.admit("context", { kind: "context" });
    expect(cache.size).toBe(0);
  });

  it("charges index metadata to the total budget", () => {
    const measured = new PatternAuthorizationCache(result, { maxEntries: 10 });
    const deps = selection(dependency("member", "positive", constant("alice")));
    measured.admit("one", deps);
    const entryBytes = measured.stats().estimatedBytes;
    const cache = new PatternAuthorizationCache(result, {
      maxEntries: 10,
      maxBytes: entryBytes * 2 - 1,
    });
    cache.admit("one", deps);
    cache.admit("two", deps);
    expect(cache.get("one")).toBeUndefined();
    expect(cache.get("two")).toBe(result);
    expect(cache.stats()).toMatchObject({
      entries: 1,
      dependencyLinks: 1,
      dependencyPatterns: 1,
      dependencyMasks: 1,
      capacityEvictions: 1,
    });
    expect(cache.stats().estimatedBytes).toBeLessThanOrEqual(entryBytes * 2 - 1);
  });

  it("keeps bound positions beyond machine-word masks distinct", () => {
    const cache = new PatternAuthorizationCache(result, { maxEntries: 10 });
    const terms = Array.from({ length: 40 }, () => any as GroundTerm | typeof any);
    terms[0] = constant("start");
    terms[39] = constant("end");
    cache.admit("long", selection(dependency("tuple", "positive", ...terms)));
    const changed = Array.from({ length: 40 }, () => constant("start"));
    evict(cache, { inserted: [fact("tuple", ...changed)], deleted: [] });
    expect(cache.get("long")).toBe(result);
    changed[39] = constant("end");
    evict(cache, { inserted: [fact("tuple", ...changed)], deleted: [] });
    expect(cache.get("long")).toBeUndefined();
  });

  it("probes used masks without visiting unrelated same-predicate entries", () => {
    const cache = new PatternAuthorizationCache(result, { maxEntries: 1_000, maxBytes: 2_000_000 });
    for (let i = 0; i < 1_000; i++)
      cache.admit(String(i), selection(dependency("member", "positive", constant(i), any)));
    evict(cache, { inserted: [fact("member", constant(-1), constant("team"))], deleted: [] });
    expect(cache.stats()).toMatchObject({
      entries: 1_000,
      indexLookups: 1,
      candidateLinks: 0,
      mutationCandidates: 0,
      dependencyMasks: 1,
    });
    evict(cache, { inserted: [fact("member", constant(500), constant("team"))], deleted: [] });
    expect(cache.stats()).toMatchObject({
      entries: 999,
      indexLookups: 2,
      candidateLinks: 1,
      mutationCandidates: 1,
    });
    expect(cache.get("500")).toBeUndefined();
    expect(cache.get("501")).toBe(result);
  });
});
