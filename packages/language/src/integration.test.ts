import { describe, it, expect } from "vitest";
import { isBoundQuery, SqliteFactStore } from "@useverdict/engine";
import { createSqliteProgramEvaluation } from "@useverdict/engine/internal";
import type { Fact, Query, QueryResult, Rule } from "@useverdict/engine";
import { NodeSqliteAdapter } from "@useverdict/engine/sqlite";
import { parseAndCompile, parseAndCompileProgramRules, ParseError } from "./index.js";

type SqliteHarness = ReturnType<typeof storeOf>;

function storeOf(...facts: Fact[]) {
  const adapter = new NodeSqliteAdapter();
  const store = new SqliteFactStore(adapter);
  for (const fact of facts) store.insert(fact);
  return { adapter, store };
}

function evaluateWithSqlite(rules: Rule[], source: SqliteHarness, query: Query): QueryResult {
  const evaluation = createSqliteProgramEvaluation(
    { rules },
    {
      adapter: source.adapter,
      getCapabilities: () => source.store.getCapabilities(),
    },
  );
  return isBoundQuery(query)
    ? { kind: "boolean", result: evaluation.check(query) }
    : { kind: "bindings", bindings: evaluation.query(query) };
}

/**
 * End-to-end: policy text → parse → compile → captured SQLite evaluation.
 * These tests verify that language output executes through the supported runtime.
 */
describe("parseAndCompile + captured SQLite evaluation", () => {
  it("does not publish test fixture facts as policy rules", () => {
    const rules = parseAndCompileProgramRules(`
      declare role(User);
      allow(actor) if role(actor);
      test "editor" { role(User:alice); assert allow(User:alice); }
    `);
    expect(rules).toHaveLength(1);
    expect(
      evaluateWithSqlite(rules, storeOf(), {
        name: "allow",
        terms: [{ kind: "identity", type: "User", id: "alice" }],
      }),
    ).toEqual({ kind: "boolean", result: false });
  });

  it("matches different values in independent rule-body wildcard positions", () => {
    const rules = parseAndCompileProgramRules(`
      declare membership(User, string, string);
      allow(actor) if membership(actor, _, _);
    `);
    const actor = { kind: "identity", type: "User", id: "alice" } as const;
    const store = storeOf({
      name: "membership",
      terms: [actor, { kind: "constant", value: "editor" }, { kind: "constant", value: "core" }],
    });

    expect(evaluateWithSqlite(rules, store, { name: "allow", terms: [actor] })).toEqual({
      kind: "boolean",
      result: true,
    });
  });

  it("matches a wildcard locally within a negated predicate", () => {
    const rules = parseAndCompileProgramRules(`
      declare blocked(User, string);
      allowed(actor) if not blocked(actor, _);
    `);
    const alice = { kind: "identity", type: "User", id: "alice" } as const;
    const bob = { kind: "identity", type: "User", id: "bob" } as const;
    const store = storeOf({
      name: "blocked",
      terms: [alice, { kind: "constant", value: "suspended" }],
    });

    expect(evaluateWithSqlite(rules, store, { name: "allowed", terms: [alice] })).toEqual({
      kind: "boolean",
      result: false,
    });
    expect(evaluateWithSqlite(rules, store, { name: "allowed", terms: [bob] })).toEqual({
      kind: "boolean",
      result: true,
    });
  });

  it("evaluates a boolean query against a single-rule policy", () => {
    const rules = parseAndCompile(
      'allow(actor, "view", resource) if has_role(actor, "viewer", resource)',
    );

    const store = storeOf({
      name: "has_role",
      terms: [
        { kind: "identity", type: "User", id: "alice" },
        { kind: "constant", value: "viewer" },
        { kind: "identity", type: "Document", id: "doc1" },
      ],
    });

    const result = evaluateWithSqlite(rules, store, {
      name: "allow",
      terms: [
        { kind: "identity", type: "User", id: "alice" },
        { kind: "constant", value: "view" },
        { kind: "identity", type: "Document", id: "doc1" },
      ],
    });

    expect(result).toEqual({ kind: "boolean", result: true });
  });

  it("returns false when no facts match", () => {
    const rules = parseAndCompile(
      'allow(actor, "view", resource) if has_role(actor, "viewer", resource)',
    );

    const result = evaluateWithSqlite(rules, storeOf(), {
      name: "allow",
      terms: [
        { kind: "identity", type: "User", id: "alice" },
        { kind: "constant", value: "view" },
        { kind: "identity", type: "Document", id: "doc1" },
      ],
    });

    expect(result).toEqual({ kind: "boolean", result: false });
  });

  it("evaluates a static-declare rule (no body)", () => {
    const rules = parseAndCompile("admin(User:alice)");

    const result = evaluateWithSqlite(rules, storeOf(), {
      name: "admin",
      terms: [{ kind: "identity", type: "User", id: "alice" }],
    });

    expect(result).toEqual({ kind: "boolean", result: true });
  });

  it("returns bindings for a variable query", () => {
    // Keep the query variable unqualified so this test isolates language-to-runtime wiring.
    const rules = parseAndCompile(
      'allow(actor, "view", resource) if has_role(actor, "viewer", resource)',
    );

    const store = storeOf({
      name: "has_role",
      terms: [
        { kind: "identity", type: "User", id: "alice" },
        { kind: "constant", value: "viewer" },
        { kind: "identity", type: "Document", id: "doc1" },
      ],
    });

    const result = evaluateWithSqlite(rules, store, {
      name: "allow",
      terms: [
        { kind: "variable", name: "who" },
        { kind: "constant", value: "view" },
        { kind: "identity", type: "Document", id: "doc1" },
      ],
    });

    expect(result.kind).toBe("bindings");
    if (result.kind === "bindings") {
      expect(result.bindings).toHaveLength(1);
      expect(result.bindings[0].who).toEqual({ kind: "identity", type: "User", id: "alice" });
    }
  });

  it("evaluates a rule with an and body — true when both conditions hold", () => {
    const rules = parseAndCompile("allow(actor) if has_role(actor) and is_active(actor)");

    const store = storeOf(
      { name: "has_role", terms: [{ kind: "identity", type: "User", id: "alice" }] },
      { name: "is_active", terms: [{ kind: "identity", type: "User", id: "alice" }] },
    );

    const result = evaluateWithSqlite(rules, store, {
      name: "allow",
      terms: [{ kind: "identity", type: "User", id: "alice" }],
    });

    expect(result).toEqual({ kind: "boolean", result: true });
  });

  it("evaluates a rule with an and body — false when one condition is missing", () => {
    const rules = parseAndCompile("allow(actor) if has_role(actor) and is_active(actor)");

    const store = storeOf({
      name: "has_role",
      terms: [{ kind: "identity", type: "User", id: "alice" }],
    });

    const result = evaluateWithSqlite(rules, store, {
      name: "allow",
      terms: [{ kind: "identity", type: "User", id: "alice" }],
    });

    expect(result).toEqual({ kind: "boolean", result: false });
  });

  it("evaluates a rule with an or body — true when either condition holds", () => {
    const rules = parseAndCompile("allow(actor) if is_admin(actor) or has_role(actor)");

    const store = storeOf({
      name: "has_role",
      terms: [{ kind: "identity", type: "User", id: "alice" }],
    });

    const result = evaluateWithSqlite(rules, store, {
      name: "allow",
      terms: [{ kind: "identity", type: "User", id: "alice" }],
    });

    expect(result).toEqual({ kind: "boolean", result: true });
  });

  it("evaluates a rule with an or body — false when neither condition holds", () => {
    const rules = parseAndCompile("allow(actor) if is_admin(actor) or has_role(actor)");

    const result = evaluateWithSqlite(rules, storeOf(), {
      name: "allow",
      terms: [{ kind: "identity", type: "User", id: "alice" }],
    });

    expect(result).toEqual({ kind: "boolean", result: false });
  });
});

// ---------------------------------------------------------------------------
// Cycle 12: Comparisons end-to-end
// ---------------------------------------------------------------------------

describe("parseAndCompile + captured SQLite comparisons", () => {
  it("allows when a comparison holds: amount > threshold", () => {
    // allow(actor, item) if budget_of(item, amount) and amount > 1000
    const rules = parseAndCompile(
      "allow(actor, item) if budget_of(item, amount) and amount > 1000",
    );

    const store = storeOf({
      name: "budget_of",
      terms: [
        { kind: "identity", type: "Item", id: "item1" },
        { kind: "constant", value: 1500 },
      ],
    });

    const result = evaluateWithSqlite(rules, store, {
      name: "allow",
      terms: [
        { kind: "identity", type: "User", id: "alice" },
        { kind: "identity", type: "Item", id: "item1" },
      ],
    });

    expect(result).toEqual({ kind: "boolean", result: true });
  });

  it("denies when the comparison does not hold: amount below threshold", () => {
    const rules = parseAndCompile(
      "allow(actor, item) if budget_of(item, amount) and amount > 1000",
    );

    const store = storeOf({
      name: "budget_of",
      terms: [
        { kind: "identity", type: "Item", id: "item1" },
        { kind: "constant", value: 500 },
      ],
    });

    const result = evaluateWithSqlite(rules, store, {
      name: "allow",
      terms: [
        { kind: "identity", type: "User", id: "alice" },
        { kind: "identity", type: "Item", id: "item1" },
      ],
    });

    expect(result).toEqual({ kind: "boolean", result: false });
  });

  it("equality check on a string attribute", () => {
    const rules = parseAndCompile('allow(actor) if status_of(actor, s) and s = "active"');

    const store = storeOf({
      name: "status_of",
      terms: [
        { kind: "identity", type: "User", id: "alice" },
        { kind: "constant", value: "active" },
      ],
    });

    const result = evaluateWithSqlite(rules, store, {
      name: "allow",
      terms: [{ kind: "identity", type: "User", id: "alice" }],
    });

    expect(result).toEqual({ kind: "boolean", result: true });
  });

  it("inequality check excludes banned users", () => {
    const rules = parseAndCompile('allow(actor) if status_of(actor, s) and s != "banned"');

    const store = storeOf({
      name: "status_of",
      terms: [
        { kind: "identity", type: "User", id: "alice" },
        { kind: "constant", value: "banned" },
      ],
    });

    const result = evaluateWithSqlite(rules, store, {
      name: "allow",
      terms: [{ kind: "identity", type: "User", id: "alice" }],
    });

    expect(result).toEqual({ kind: "boolean", result: false });
  });
});

// ---------------------------------------------------------------------------
// Cycle 13: parseAndCompileProgramRules — multi-rule policies end-to-end
// ---------------------------------------------------------------------------

describe("parseAndCompileProgramRules + captured SQLite evaluation", () => {
  it("compiles a two-rule policy and returns both rules", () => {
    const rules = parseAndCompileProgramRules(`
      declare has_role(User, string, Document);
      allow(user:User, "view", doc:Document) if has_role(user, "viewer", doc)
      allow(user:User, "view", doc:Document) if has_role(user, "admin", doc)
    `);
    expect(rules).toHaveLength(2);
  });

  it("evaluates a multi-rule policy — first rule matches", () => {
    const rules = parseAndCompileProgramRules(`
      declare has_role(User, string, Document);
      allow(user:User, "view", doc:Document) if has_role(user, "viewer", doc)
      allow(user:User, "edit", doc:Document) if has_role(user, "editor", doc)
    `);

    const store = storeOf({
      name: "has_role",
      terms: [
        { kind: "identity", type: "User", id: "alice" },
        { kind: "constant", value: "viewer" },
        { kind: "identity", type: "Document", id: "doc1" },
      ],
    });

    const result = evaluateWithSqlite(rules, store, {
      name: "allow",
      terms: [
        { kind: "identity", type: "User", id: "alice" },
        { kind: "constant", value: "view" },
        { kind: "identity", type: "Document", id: "doc1" },
      ],
    });

    expect(result).toEqual({ kind: "boolean", result: true });
  });

  it("evaluates a multi-rule policy — second rule matches when first does not", () => {
    const rules = parseAndCompileProgramRules(`
      declare has_role(User, string, Document);
      allow(user:User, "view", doc:Document) if has_role(user, "viewer", doc)
      allow(user:User, "view", doc:Document) if has_role(user, "admin", doc)
    `);

    const store = storeOf({
      name: "has_role",
      terms: [
        { kind: "identity", type: "User", id: "alice" },
        { kind: "constant", value: "admin" },
        { kind: "identity", type: "Document", id: "doc1" },
      ],
    });

    const result = evaluateWithSqlite(rules, store, {
      name: "allow",
      terms: [
        { kind: "identity", type: "User", id: "alice" },
        { kind: "constant", value: "view" },
        { kind: "identity", type: "Document", id: "doc1" },
      ],
    });

    expect(result).toEqual({ kind: "boolean", result: true });
  });

  it("evaluates a multi-rule policy — false when neither rule matches", () => {
    const rules = parseAndCompileProgramRules(`
      declare has_role(User, string, Document);
      allow(user:User, "view", doc:Document) if has_role(user, "viewer", doc)
      allow(user:User, "view", doc:Document) if has_role(user, "admin", doc)
    `);

    const result = evaluateWithSqlite(rules, storeOf(), {
      name: "allow",
      terms: [
        { kind: "identity", type: "User", id: "alice" },
        { kind: "constant", value: "view" },
        { kind: "identity", type: "Document", id: "doc1" },
      ],
    });

    expect(result).toEqual({ kind: "boolean", result: false });
  });

  it("throws ParseError on invalid policy text", () => {
    expect(() => parseAndCompileProgramRules("allow(actor if")).toThrow(ParseError);
  });
});
