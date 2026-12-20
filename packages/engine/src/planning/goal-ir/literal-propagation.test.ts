import { boundedAuthorizationRules } from "../../bounded-authorization.js";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { composeAuthorizationRules } from "@useverdict/language";
import { compileRules } from "../../../../../test/test-fixtures/src/compiler/compile-rules.js";
import { compileProgram, specialize, verify } from "./index.js";
import { specializeSource } from "./specialize.js";
import type { SemanticPlan } from "./types.js";
import { createSqliteProgramEvaluation } from "../../sql-engine.js";
import { NodeSqliteAdapter } from "../../store/node-adapter.js";
import { SqliteFactStore } from "../../store/sqlite.js";
import { validateSuccessfulEvidence } from "../../../../../test/test-fixtures/src/compiler/successful-evidence.js";

import type { BoundQuery, Fact } from "../../types.js";

const REFERENCE_LIMITS = { maxIterations: 200, maxTuples: 20_000 };

const discovery = `
has_permission(user: User, "read", organisation: Organisation) if has_role(user, "member", organisation);
has_permission(user: User, "write", organisation: Organisation) if has_role(user, "member", organisation);
has_permission(user: User, "read", instance: Instance) if has_relation(instance, "organisation", organisation: Organisation) and has_permission(user, "read", organisation);
has_permission(user: User, "write", instance: Instance) if has_relation(instance, "organisation", organisation: Organisation) and has_permission(user, "write", organisation);
allow(user: User, action, resource) if has_permission(user, action, resource);
`;
const query = (action: string, type = "Instance") => ({
  name: "allow",
  terms: [
    { kind: "identity" as const, type: "User", id: "u" },
    { kind: "constant" as const, value: action },
    { kind: "identity" as const, type, id: type === "Instance" ? "i" : "o" },
  ],
});

describe("bound literal propagation", () => {
  it("specializes separate literal calls through forwarding helpers while retaining asserted tuples", () => {
    const rules = compileRules(`
      allowed(actor, doc) if forward(actor, "read", doc) and forward(actor, "write", doc);
      forward(actor, action, doc) if permission(actor, action, doc);
      permission(actor, "read", doc) if reader(actor, doc);
      permission(actor, "write", doc) if writer(actor, doc);
    `);
    const c = (value: string) => ({ kind: "constant" as const, value });
    const query: BoundQuery = { name: "allowed", terms: [c("u"), c("d")] };
    const source = specializeSource(compileProgram({ rules, programId: "literal-calls" }), {
      query,
      result: "check",
    });
    if (source.kind !== "ok") throw Error(source.reason);
    const permissions = source.plan.definitions.filter(
      (definition) => definition.predicate.name === "permission",
    );
    expect(permissions.map((definition) => definition.clauses.length)).toEqual([1, 1]);
    expect(verify(source.plan)).toEqual([]);
    const adapter = new NodeSqliteAdapter(":memory:");
    try {
      const store = new SqliteFactStore(adapter);
      store.insert({ name: "reader", terms: [c("u"), c("d")] });
      const runtime = createSqliteProgramEvaluation(
        { rules },
        { adapter, getCapabilities: () => store.getCapabilities() },
      );
      expect(runtime.check(query)).toBe(false);
      store.insert({ name: "permission", terms: [c("u"), c("write"), c("d")] });
      expect(runtime.check(query)).toBe(true);
    } finally {
      adapter.close();
    }
  });

  it("specializes non-recursive literal calls even when an unrelated recursive region exists", () => {
    const rules = compileRules(`
      in_hierarchy(actor, doc) if direct(actor, doc);
      in_hierarchy(actor, doc) if parent(doc, folder) and in_hierarchy(actor, folder);
      allowed(actor, doc) if in_hierarchy(actor, doc) and forward(actor, "read", doc) and forward(actor, "write", doc);
      forward(actor, action, doc) if permission(actor, action, doc);
      permission(actor, "read", doc) if reader(actor, doc);
      permission(actor, "write", doc) if writer(actor, doc);
    `);
    const c = (value: string) => ({ kind: "constant" as const, value });
    const query: BoundQuery = { name: "allowed", terms: [c("u"), c("d")] };
    const source = specializeSource(
      compileProgram({ rules, programId: "literal-calls-recursive" }),
      {
        query,
        result: "check",
      },
    );
    if (source.kind !== "ok") throw Error(source.reason);
    expect(source.plan.regions.length).toBeGreaterThan(0);
    const permissions = source.plan.definitions.filter(
      (definition) => definition.predicate.name === "permission",
    );
    expect(permissions.map((definition) => definition.clauses.length)).toEqual([1, 1]);
    expect(verify(source.plan)).toEqual([]);
  });

  it("reconsiders helper literals after an incompatible typed caller is removed", () => {
    const rules = compileRules(`
      allowed(actor, action, doc) if permission(actor, action, doc);
      permission(user: User, "read", doc: Document) if helper(user, "read", doc);
      permission(key: ApiKey, "read", doc: Document) if key_user(key, user: User) and helper(user, "write", doc);
      helper(user: User, "read", doc: Document) if reader(user, doc);
      helper(user: User, "write", doc: Document) if writer(user, doc);
    `);
    const user = { kind: "identity" as const, type: "User", id: "u" };
    const doc = { kind: "identity" as const, type: "Document", id: "d" };
    const query = (actor: typeof user) => ({
      name: "allowed",
      terms: [
        actor,
        { kind: "constant" as const, value: "read" },
        { kind: "variable" as const, name: "doc", qualifier: "Document" },
      ],
    });
    const source = specializeSource(compileProgram({ rules, programId: "typed-literals" }), {
      query: query(user),
      result: "bindings",
    });
    if (source.kind !== "ok") throw Error(source.reason);
    const literals = new Map(source.plan.literals.map((l) => [l.id, l.value]));
    const helper = source.plan.definitions.find((d) => d.predicate.name === "helper")!;
    expect(
      helper.clauses
        .map((c) => c.head[1])
        .map((t) => (t.kind === "policy-literal" ? literals.get(t.literal) : t)),
    ).toEqual([{ kind: "constant", value: "read" }]);
    expect(verify(source.plan)).toEqual([]);
    const adapter = new NodeSqliteAdapter(":memory:");
    try {
      const store = new SqliteFactStore(adapter);
      store.batch(
        [
          { name: "reader", terms: [user, doc] },
          { name: "helper", terms: [user, { kind: "constant", value: "write" }, doc] },
          { name: "key_user", terms: [{ kind: "identity", type: "ApiKey", id: "k" }, user] },
        ],
        [],
      );
      const runtime = createSqliteProgramEvaluation(
        { rules },
        { adapter, getCapabilities: () => store.getCapabilities() },
      );
      expect(runtime.query(query(user))).toEqual([{ doc }]);
      expect(runtime.query(query({ ...user, type: "ApiKey", id: "k" }))).toEqual([{ doc }]);
    } finally {
      adapter.close();
    }
  });
  it("specializes forwarded authorization actions while preserving deny and context decisions", () => {
    const rules = composeAuthorizationRules(
      compileRules(`
      allow(user, action, resource) if permission(user, action, resource);
      permission(user, "read", resource) if member(user, resource);
      permission(user, "write", resource) if editor(user, resource);
      permission(user, "audit", resource) if auditor(user, resource);
      deny(user, "read", resource) if blocked(user, resource);
      deny(user, "write", resource) if write_blocked(user, resource);
    `),
      "authorize",
    );
    const policy = compileProgram({ rules, programId: "authorization-actions" });
    const c = (value: string) => ({ kind: "constant" as const, value });
    const q = (action: string): BoundQuery => ({
      name: "authorize",
      terms: [c("u"), c(action), c("r")],
    });
    const adapter = new NodeSqliteAdapter(":memory:");
    try {
      const store = new SqliteFactStore(adapter);
      store.insert({ name: "member", terms: [c("u"), c("r")] });
      const runtime = createSqliteProgramEvaluation(
        { rules },
        { adapter, getCapabilities: () => store.getCapabilities() },
      );
      for (const result of ["check", "proof"] as const) {
        const source = specializeSource(policy, { query: q("read"), result });
        if (source.kind !== "ok") throw Error(source.reason);
        expect(
          source.plan.definitions
            .find((d) => d.predicate.name === "permission")!
            .clauses.map((c) => c.id),
        ).toEqual(["clause:1"]);
        expect(
          source.plan.definitions
            .find((d) => d.predicate.name === "deny")!
            .clauses.map((c) => c.id),
        ).toEqual(["clause:4"]);
      }
      expect(runtime.check(q("read"))).toBe(true);
      expect(runtime.check(q("write"))).toBe(false);
      expect(
        runtime.check(q("read"), { contextFacts: [{ name: "blocked", terms: [c("u"), c("r")] }] }),
      ).toBe(false);
      expect(runtime.prove(q("read")).result).toBe(true);
      expect(runtime.check(q("other"))).toBe(false);
    } finally {
      adapter.close();
    }
  });

  it("specializes the mapped module policy through ownership and role recursion", () => {
    const source = readFileSync(
      new URL("./fixtures/module-authorization.vd", import.meta.url),
      "utf8",
    );
    const rules = composeAuthorizationRules(compileRules(source), "authorize");
    const policy = compileProgram({ rules, programId: "module-authorization" });
    const identity = (type: string, id: string) => ({ kind: "identity" as const, type, id });
    const q: BoundQuery = {
      name: "authorize",
      terms: [
        identity("Anonymous", "anonymous"),
        { kind: "constant", value: "pull" },
        identity("Module", "gateway"),
      ],
    };
    const selected = specializeSource(policy, { query: q, result: "check" });
    if (selected.kind !== "ok") throw Error(selected.reason);
    const literals = new Map(selected.plan.literals.map((l) => [l.id, l.value]));
    const actions = selected.plan.definitions
      .find((d) => d.predicate.name === "has_permission")!
      .clauses.map((clause) => {
        const term = clause.head[1];
        return term.kind === "policy-literal" ? literals.get(term.literal) : term;
      });
    expect(actions).toEqual([
      { kind: "constant", value: "pull" },
      { kind: "constant", value: "pull" },
    ]);
    expect(
      selected.plan.definitions.find((d) => d.predicate.name === "has_role")!.clauses.length,
    ).toBeGreaterThan(0);
    expect(verify(selected.plan)).toEqual([]);
  });

  it("specializes finite recursive actions with shared bodies and duplicate alternatives", () => {
    const source = [
      `allow(user, action, resource) if permission(user, action, resource);`,
      ...["read", "write", "audit"].flatMap((action) => [
        `permission(user, "${action}", resource) if member(user, resource);`,
        `permission(user, "${action}", resource) if link(resource, parent) and permission(user, "${action}", parent);`,
      ]),
      `permission(user, "read", resource) if member(user, resource);`,
    ].join("\n");
    const rules = compileRules(source);
    const policy = compileProgram({ rules, programId: "finite-actions" });
    const c = (value: string) => ({ kind: "constant" as const, value });
    for (const [action, selectedClauses] of [
      ["read", ["clause:1", "clause:2", "clause:7"]],
      ["write", ["clause:3", "clause:4"]],
      ["audit", ["clause:5", "clause:6"]],
      ["other", []],
    ] as const) {
      const query: BoundQuery = { name: "allow", terms: [c("u"), c(action), c("i")] };
      const selected = specializeSource(policy, { query, result: "proof" });
      if (selected.kind !== "ok") throw Error(selected.reason);
      const permission = selected.plan.definitions.find((d) => d.predicate.name === "permission");
      expect(
        permission?.clauses.map((clause) => clause.id),
        action,
      ).toEqual(selectedClauses);
    }
  });

  it.each(["Instance", "Organisation"])(
    "excludes incompatible action routes from %s source and Proof views",
    (type) => {
      const policy = compileProgram({
        rules: compileRules(discovery),
        programId: "discovery",
      });
      const permissionRules = (plan: SemanticPlan) => {
        const clauses = new Set(
          plan.definitions
            .filter((definition) => definition.predicate.name === "has_permission")
            .flatMap((definition) => definition.clauses.map((clause) => clause.id)),
        );
        return new Set(
          plan.provenance
            .filter((origin) => origin.clause !== null && clauses.has(origin.clause))
            .map((origin) => origin.ruleIndex)
            .filter((index) => index !== null),
        );
      };
      const expectedRules = new Set(type === "Instance" ? [0, 2] : [0]);
      for (const result of ["check", "proof"] as const) {
        const input = { query: query("read", type), result };
        const source = specializeSource(policy, input);
        const execution = specialize(policy, input);
        if (source.kind !== "ok" || execution.kind !== "ok") throw Error("Invalid discovery");
        expect(permissionRules(source.plan)).toEqual(expectedRules);
        expect(verify(execution.plan)).toEqual([]);
        expect(execution.plan.specialization.assumptions).toEqual([
          { kind: "slot-value", slot: "query-slot:1", value: { kind: "constant", value: "read" } },
        ]);
        if (result === "proof")
          expect(permissionRules(execution.plan.proofSource ?? execution.plan)).toEqual(
            expectedRules,
          );
      }
    },
  );

  it("propagates a numeric literal through two helpers for every result mode", () => {
    const rules = compileRules(`
      lookup(user, level, resource) if helper(user, level, resource);
      helper(user, level, resource) if permission(user, level, resource);
      permission(user, 1, resource) if member(user, resource);
      permission(user, 2, resource) if member(user, resource);
      permission(user, level, resource) if stored(user, level, resource);
    `);
    const policy = compileProgram({ rules, programId: "helpers" });
    const q = {
      ...query("read"),
      name: "lookup",
      terms: [
        { kind: "constant" as const, value: "u" },
        { kind: "constant" as const, value: 1 },
        { kind: "constant" as const, value: "r" },
      ],
    };
    for (const result of ["check", "proof", "bindings"] as const) {
      const source = specializeSource(policy, { query: q, result });
      if (source.kind !== "ok") throw Error(source.reason);
      const ids = source.plan.definitions
        .find((d) => d.predicate.name === "permission")!
        .clauses.map((c) => c.id);
      expect(ids).toEqual(["clause:2", "clause:4"]);
    }
  });

  it("retains cross-action dependencies instead of globally filtering a shared predicate", () => {
    const policy = compileProgram({
      rules: compileRules(`
      permission(user, "read", resource) if permission(user, "write", resource);
      permission(user, "write", resource) if grant(user, resource);
      permission(user, "audit", resource) if auditor(user, resource);
    `),
      programId: "cross-action",
    });
    const input = {
      query: {
        name: "permission",
        terms: [
          { kind: "constant" as const, value: "u" },
          { kind: "constant" as const, value: "read" },
          { kind: "constant" as const, value: "r" },
        ],
      },
      result: "proof" as const,
    };
    const source = specializeSource(policy, input);
    if (source.kind !== "ok") throw Error(source.reason);
    expect(
      source.plan.definitions
        .find((d) => d.predicate.name === "permission")!
        .clauses.map((c) => c.id),
    ).toEqual(["clause:0", "clause:1"]);
    expect(verify(source.plan)).toEqual([]);
  });

  it("preserves generic rules, stored alternatives and context facts across value-class reuse and policy replacement", () => {
    const rules = compileRules(`
      lookup(user, action, resource) if helper(user, action, resource);
      helper(user, action, resource) if permission(user, action, resource);
      permission(user, "read", resource) if permission(user, "write", resource);
      permission(user, "write", resource) if grant(user, resource);
      permission(user, "audit", resource) if auditor(user, resource);
      permission(user, action, resource) if contextual(user, action, resource);
    `);
    const c = (value: string) => ({ kind: "constant" as const, value });
    const q = (value: string, actor = "u"): BoundQuery => ({
      name: "lookup",
      terms: [c(actor), c(value), c("r")],
    });
    const facts: Fact[] = [
      { name: "grant", terms: [c("u"), c("r")] },
      { name: "permission", terms: [c("u"), c("stored"), c("r")] },
      { name: "lookup", terms: [c("u"), c("root-stored"), c("r")] },
      { name: "permission", terms: [c("u"), c("audit"), c("r")] },
    ];
    const context: Fact[] = [{ name: "contextual", terms: [c("u"), c("context"), c("r")] }];
    const adapter = new NodeSqliteAdapter(":memory:");
    try {
      const store = new SqliteFactStore(adapter);
      store.batch(facts, []);
      const source = { adapter, getCapabilities: () => store.getCapabilities() };
      const runtime = createSqliteProgramEvaluation({ rules, key: "reused" }, source);
      const queries = [
        [q("read"), true],
        [q("write"), true],
        [q("unknown-one"), false],
        [q("unknown-two"), false],
        [q("audit"), true],
        [q("stored"), true],
        [q("root-stored"), true],
        [q("context"), true],
        [q("read", "denied"), false],
        [q("read"), true],
      ] as const;
      for (const [query, expected] of queries) {
        expect(runtime.check(query, { contextFacts: context })).toBe(expected);
        const proof = runtime.prove(query, { contextFacts: context });
        expect(proof.result).toBe(expected);
        if (proof.result) {
          expect(proof.evidence).not.toBeNull();
          if (proof.evidence === null) throw Error("Incomplete proof");
          expect(
            validateSuccessfulEvidence({
              rules,
              facts: [...facts, ...context],
              query,
              evidence: proof.evidence.trace,
              limits: REFERENCE_LIMITS,
            }).kind,
          ).toBe("valid");
        }
      }
      expect(runtime.check(q("context"))).toBe(false);
      const replacementRules = compileRules(
        `lookup(user, "unknown-one", resource) if grant(user, resource);`,
      );
      const replacement = createSqliteProgramEvaluation(
        { rules: replacementRules, key: "reused" },
        source,
      );
      expect(replacement.check(q("unknown-one"))).toBe(true);
      expect(replacement.check(q("read"))).toBe(false);
      const policy = compileProgram({ rules, programId: "classes" });
      const selected = (action: string) => {
        const result = specializeSource(policy, { query: q(action), result: "proof" });
        if (result.kind !== "ok") throw Error(result.reason);
        return result.plan;
      };
      expect(selected("unknown-one").specializationKey).toBe(
        selected("unknown-two").specializationKey,
      );
      expect(selected("unknown-one").specializationKey).not.toBe(
        selected("read").specializationKey,
      );
      expect(
        selected("read")
          .definitions.find((d) => d.predicate.name === "permission")!
          .clauses.map((c) => c.id),
      ).toEqual(["clause:2", "clause:3", "clause:5"]);
    } finally {
      adapter.close();
    }
  });
});

it("preserves bounded binding bags, deny decisions, and stored alternatives across rebinding", () => {
  const candidate = "__verdict_filter_candidate";
  const root = "__verdict_filter_authorize";
  const rules = boundedAuthorizationRules(
    composeAuthorizationRules(
      compileRules(`
    allow(actor, action, resource) if permission(actor, action, resource);
    permission(actor: User, "read", resource: Module) if member(actor, resource);
    permission(actor: ApiKey, "read", resource: Module) if token(actor, resource);
    permission(actor: User, "write", resource: Module) if editor(actor, resource);
    permission(actor: User, "linked", resource: Module) if nested(actor, resource) and nested(actor, parent) and child(parent, resource);
    nested(actor: User, resource: Module) if member(actor, resource);
    deny(actor, "read", resource) if blocked(actor, resource);
  `),
      "authorize",
    ),
    candidate,
    root,
  );
  const id = (type: string, id: string) => ({ kind: "identity" as const, type, id });
  const action = (value: string) => ({ kind: "constant" as const, value });
  const actor = id("User", "u");
  const a = id("Module", "a"),
    b = id("Module", "b"),
    outside = id("Module", "outside");
  const adapter = new NodeSqliteAdapter(":memory:");
  try {
    const store = new SqliteFactStore(adapter);
    store.batch(
      [
        { name: "member", terms: [actor, a] },
        { name: "editor", terms: [actor, b] },
        { name: "member", terms: [actor, outside] },
        { name: "child", terms: [outside, a] },
        { name: "permission", terms: [actor, action("read"), b] },
        { name: "authorize", terms: [actor, action("read"), outside] },
      ],
      [],
    );
    const runtime = createSqliteProgramEvaluation(
      { rules },
      { adapter, getCapabilities: () => store.getCapabilities() },
    );
    const query = (verb: string, user = actor) => ({
      name: root,
      terms: [user, action(verb), { kind: "variable" as const, name: "resource" }],
    });
    const contextFacts = [a, b].map((resource) => ({ name: candidate, terms: [resource] }));
    const result = (verb: string, user = actor, blocked = false) =>
      runtime
        .query(query(verb, user), {
          contextFacts: [
            ...contextFacts,
            ...(blocked ? [{ name: "blocked", terms: [actor, b] }] : []),
          ],
        })
        .map((row) => row.resource)
        .sort((x, y) => JSON.stringify(x).localeCompare(JSON.stringify(y)));
    expect(result("read")).toEqual([a, b]);
    expect(result("write")).toEqual([b]);
    expect(result("linked")).toEqual([a]);
    expect(result("read", id("User", "other"))).toEqual([]);
    expect(result("read", actor, true)).toEqual([a]);
    expect(result("read")).toEqual([a, b]);
    expect(runtime.query(query("read"), { contextFacts: [] })).toEqual([]);
  } finally {
    adapter.close();
  }
});
