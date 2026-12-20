import { describe, expect, it } from "vitest";
import { constant } from "../../types.js";
import { generatePolicy, generateScenarios } from "../../../../../test/test-fixtures/seed.js";
import { compileRules } from "../../../../../test/test-fixtures/src/compiler/compile-rules.js";
import type { Condition, Identity, Query, Rule, Variable } from "../../types.js";
import type { StoreCapabilities } from "../experiments/contracts.js";
import { relationGoals } from "./compile-program.js";
import { verifyForLowering } from "./specialize.js";
import { createRelationalLowering } from "../experiments/relational.js";
import { compileProgram, deriveSemanticCacheIdentity, specialize, verify } from "./index.js";
import type { PlanOutcome, SemanticPlan } from "./types.js";

const capabilities: StoreCapabilities = {
  identityCodec: { encoding: "compact-v1", allocationVersion: 1, nextCode: 16, entries: [] },
  key: "test-store",
  sqlite: { version: "3.50.0", sourceId: "test" },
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
const atom = (name: string, ...terms: Query["terms"]): Condition => ({
  kind: "predicate",
  predicate: { name, terms },
});
const variable = (name: string, qualifier?: string): Variable => ({
  kind: "variable",
  name,
  ...(qualifier ? { qualifier } : {}),
});
const identity = (type: string, id: string): Identity => ({ kind: "identity", type, id });

function plan(
  rules: Rule[],
  query: Query,
  result: "check" | "bindings" | "proof" = "bindings",
): SemanticPlan {
  const outcome = specialize(
    compileProgram({ rules, programId: "test" }),
    { query, result },
    capabilities,
  );
  expect(outcome.kind, JSON.stringify(outcome)).toBe("ok");
  if (outcome.kind !== "ok") throw new Error(outcome.reason);
  expect(verify(outcome.plan)).toEqual([]);
  return outcome.plan;
}

describe("semantic producer", () => {
  it("does not capture unused surrounding variables in OR branches inside NOT", () => {
    plan(
      [
        {
          head: { name: "allowed", terms: [variable("x")] },
          body: {
            kind: "and",
            conditions: [
              atom("known", variable("x"), variable("unused")),
              {
                kind: "not",
                condition: {
                  kind: "or",
                  conditions: [
                    atom("blocked", variable("x")),
                    atom("other_blocked", variable("x")),
                  ],
                },
              },
            ],
          },
        },
      ],
      { name: "allowed", terms: [variable("x")] },
    );
  });
  it("retains qualifiers on captured and existential negation variables", () => {
    plan(
      [
        {
          head: { name: "p", terms: [variable("x")] },
          body: {
            kind: "not",
            condition: atom("blocked", variable("x", "User"), variable("local", "Group")),
          },
        },
      ],
      { name: "p", terms: [identity("User", "alice")] },
      "check",
    );
  });
  it("scopes existential negation locals and captures containing positive bindings", () => {
    const x = variable("x"),
      value = variable("value"),
      detail = variable("detail");
    const policy = compileProgram({
      programId: "local-negation",
      rules: [
        {
          head: { name: "p", terms: [x] },
          body: {
            kind: "and",
            conditions: [
              atom("known", x),
              {
                kind: "not",
                condition: {
                  kind: "and",
                  conditions: [
                    { kind: "or", conditions: [atom("first", x, value), atom("second", x, value)] },
                    atom("gt", value, constant(1)),
                    { kind: "not", condition: atom("detail", value, detail) },
                  ],
                },
              },
            ],
          },
        },
      ],
    });
    const outcome = specialize(
      policy,
      { query: { name: "p", terms: [x] }, result: "bindings" },
      capabilities,
    );
    expect(outcome.kind, JSON.stringify(outcome)).toBe("ok");
    if (outcome.kind !== "ok") return;
    expect(verify(outcome.plan)).toEqual([]);
    const nots = policy.goals.filter((g) => g.kind === "not");
    expect(nots).toHaveLength(2);
    for (const goal of nots) {
      if (goal.kind !== "not") continue;
      const scope = policy.scopes.find((s) => s.id === goal.innerScope)!;
      expect(scope.variables).toHaveLength(1);
      expect(goal.requiredBindings).toHaveLength(1);
      expect(goal.requiredBindings).toEqual(scope.captures);
    }
  });

  it("preserves reachability invocation origins through demand clones and rebinding", () => {
    const actor = variable("actor"),
      resource = variable("resource"),
      next = variable("next"),
      role = variable("role");
    const policy = compileProgram({
      programId: "reachability-origins",
      rules: [
        {
          head: { name: "can_read", terms: [actor, resource] },
          body: atom("permission", actor, constant("viewer"), resource),
        },
        {
          head: { name: "permission", terms: [actor, role, resource] },
          body: atom("grant", actor, role, resource),
        },
        {
          head: { name: "permission", terms: [actor, role, resource] },
          body: {
            kind: "and",
            conditions: [atom("parent", resource, next), atom("permission", actor, role, next)],
          },
        },
      ],
    });
    const get = (actorType: string, actorId: string, resourceId: string) => {
      const outcome = specialize(
        policy,
        {
          query: {
            name: "can_read",
            terms: [identity(actorType, actorId), identity("Document", resourceId)],
          },
          result: "proof",
        },
        capabilities,
      );
      if (outcome.kind !== "ok") throw Error(outcome.reason);
      expect(verify(outcome.plan)).toEqual([]);
      return outcome.plan;
    };
    const first = get("User", "alice", "doc"),
      rebound = get("User", "bob", "folder"),
      otherType = get("Group", "alice", "doc");
    const invocation = first.authorizationReachability!.invocations[0];
    expect(invocation.kind).toBe("bound");
    if (invocation.kind !== "bound") throw Error("Expected bound invocation");
    expect(invocation.inputs.map((input) => input.origin)).toEqual([
      { kind: "query-slot", slot: "query-slot:0" },
      { kind: "policy-literal", literal: expect.any(String) },
      { kind: "query-slot", slot: "query-slot:1" },
    ]);
    expect(rebound.authorizationReachability!.invocations).toEqual(
      first.authorizationReachability!.invocations,
    );
    expect(rebound.specializationKey).toBe(first.specializationKey);
    expect(otherType.specializationKey).not.toBe(first.specializationKey);
    expect(first.proofSource?.authorizationReachability).toBeUndefined();
  });
  it.each([
    ["int", "number"],
    ["string", "string"],
    ["boolean", "boolean"],
  ])(
    "preserves %s primitive qualifiers through policy and query presentation",
    (qualifier, valueType) => {
      const value = variable("value", qualifier);
      const result = plan(
        [{ head: { name: "typed", terms: [value] }, body: atom("source", value) }],
        { name: "typed", terms: [value] },
        "proof",
      );
      expect(
        result.variables.some((v) => v.type.kind === "constant" && v.type.valueType === valueType),
      ).toBe(true);
    },
  );

  it.each([1, 2, 4])(
    "specializes independent predicate roots of arity %s by their literal position",
    (arity) => {
      const terms = Array.from({ length: arity }, (_, i) => variable(`v${i}`));
      const position = arity - 1;
      const replace = (value: Query["terms"][number]) =>
        terms.map((term, i) => (i === position ? value : term));
      const rules: Rule[] = ["first", "second"].flatMap((name) => [
        { head: { name, terms }, body: atom(`${name}_variants`, ...terms) },
        ...[`${name}-a`, `${name}-b`].map((value) => ({
          head: { name: `${name}_variants`, terms: replace(constant(value)) },
          body: atom(`${name}_base`, ...replace(constant(value))),
        })),
        { head: { name: `${name}_variants`, terms }, body: atom(`${name}_fallback`, ...terms) },
      ]);
      const policy = compileProgram({ rules, programId: "independent-roots" });
      for (const name of ["first", "second"]) {
        for (const result of ["check", "proof"] as const) {
          const specializeValue = (value: string) => {
            const query = {
              name,
              terms: terms.map((_, i) => constant(i === position ? value : `arg${i}`)),
            };
            const outcome = specialize(policy, { query, result }, capabilities);
            if (outcome.kind !== "ok") throw Error(outcome.reason);
            expect(verify(outcome.plan)).toEqual([]);
            return outcome.plan;
          };
          const known = specializeValue(`${name}-a`);
          expect(known.specialization.assumptions).toEqual([
            { kind: "slot-value", slot: `query-slot:${position}`, value: constant(`${name}-a`) },
          ]);
          expect(
            known.definitions.find((d) => d.predicate.name === `${name}_variants`)?.clauses,
          ).toHaveLength(2);
          const other = specializeValue("unknown-a");
          expect(other.specialization.assumptions).toEqual([
            { kind: "slot-other-value", slot: `query-slot:${position}` },
          ]);
          expect(
            other.definitions.find((d) => d.predicate.name === `${name}_variants`)?.clauses,
          ).toHaveLength(1);
          expect(specializeValue("unknown-b").specializationKey).toBe(other.specializationKey);
        }
      }
    },
  );
  it("seeds bound demand for a direct recursive root", () => {
    const p = plan(
      [
        {
          head: { name: "path", terms: [variable("from"), variable("to")] },
          body: atom("edge", variable("from"), variable("to")),
        },
        {
          head: { name: "path", terms: [variable("from"), variable("to")] },
          body: {
            kind: "and",
            conditions: [
              atom("edge", variable("from"), variable("mid")),
              atom("path", variable("mid"), variable("to")),
            ],
          },
        },
      ],
      { name: "path", terms: [identity("Node", "n0"), identity("Node", "n128")] },
      "check",
    );
    const adorned = p.demandProgram?.adornments.find((entry) => entry.predicate === "path");
    expect(adorned?.pattern).toBe("bb");
    expect(adorned?.guardDefinition).toBeTruthy();
    const guard = p.definitions.find((entry) => entry.id === adorned?.guardDefinition)!;
    const goals = new Map(p.goals.map((goal) => [goal.id, goal]));
    const seed = guard.clauses.find((clause) => goals.get(clause.goal)?.kind === "true");
    expect(seed?.head).toEqual(
      (goals.get(p.root) as Extract<(typeof p.goals)[number], { kind: "relation" }>).arguments,
    );
    const definition = p.definitions.find((entry) => entry.id === adorned?.definition)!;
    for (const clause of definition.clauses)
      expect(
        relationGoals(goals, clause.goal).some((goal) => goal.reference.definition === guard.id),
      ).toBe(true);
  });
  it("partitions known typed actions while unknown actions and actor values reuse identity", () => {
    const rules = actionRules();
    const policy = compileProgram({ rules, programId: "actions" });
    const derive = (value: string | number | boolean, actor = "a") => {
      const input = {
        query: {
          name: "allow",
          terms: [identity("User", actor), constant(value), identity("File", "f")],
        },
        result: "check" as const,
      };
      const derived = deriveSemanticCacheIdentity(policy, input, capabilities);
      const specialized = specialize(policy, input, capabilities);
      if (derived.kind !== "ok" || specialized.kind !== "ok") throw Error("invalid action fixture");
      expect(specialized.plan.specialization).toEqual(derived.identity.specialization);
      return specialized.plan;
    };
    const read = derive("read");
    expect(derive("read", "b").specializationKey).toBe(read.specializationKey);
    expect(derive("write").specializationKey).not.toBe(read.specializationKey);
    expect(derive(1).specializationKey).not.toBe(derive("1").specializationKey);
    expect(derive(true).specialization.assumptions).toHaveLength(1);
    expect(derive("unknown-a").specializationKey).toBe(derive("unknown-b").specializationKey);
    expect(derive("unknown-a").specialization.assumptions).toEqual([
      { kind: "slot-other-value", slot: "query-slot:1" },
    ]);
    expect(derive("unknown-a").specializationKey).not.toBe(read.specializationKey);
    const raw = { kind: "constant" as const, value: "read" };
    const result = specialize(
      policy,
      {
        query: { name: "allow", terms: [identity("User", "a"), raw, identity("File", "f")] },
        result: "check",
      },
      capabilities,
    );
    if (result.kind !== "ok") throw Error(result.reason);
    const assumption = result.plan.specialization.assumptions[0];
    expect(assumption).toEqual({
      kind: "slot-value",
      slot: "query-slot:1",
      value: constant("read"),
    });
    if (assumption.kind !== "slot-value") throw Error("missing assumption");
    expect(assumption.value).not.toBe(raw);
    raw.value = "write";
    expect(assumption.value).toEqual(constant("read"));
    expect(verifyForLowering(result.plan).reused).toBe(true);
  });

  it("keeps known and other literal classes distinct through shared helpers", () => {
    const a = variable("actor"),
      x = variable("action"),
      r = variable("resource");
    const rules: Rule[] = [
      { head: { name: "allow", terms: [a, x, r] }, body: atom("permission", a, x, r) },
      {
        head: { name: "permission", terms: [a, constant("read"), r] },
        body: atom("helper", a, constant("reader"), r),
      },
      {
        head: { name: "permission", terms: [a, constant("write"), r] },
        body: atom("role", a, constant("writer"), r),
      },
      { head: { name: "role", terms: [a, x, r] }, body: atom("helper", a, x, r) },
      { head: { name: "helper", terms: [a, x, r] }, body: atom("base", a, x, r) },
    ];
    const known = plan(
      rules,
      { name: "allow", terms: [identity("User", "a"), constant("read"), identity("File", "f")] },
      "check",
    );
    const other = plan(
      rules,
      { name: "allow", terms: [identity("User", "a"), constant("other"), identity("File", "f")] },
      "check",
    );
    expect(known.specialization.assumptions).toEqual([
      { kind: "slot-value", slot: "query-slot:1", value: constant("read") },
    ]);
    expect(other.specialization.assumptions).toEqual([
      { kind: "slot-other-value", slot: "query-slot:1" },
    ]);
  });

  it.each([
    "another-caller",
    "root-cycle",
    "comparison",
    "equality",
    "negation",
    "no-removable-head",
  ])("uses generic specialization for %s without changing diagnostics", (shape) => {
    const rules = actionRules();
    const a = variable("actor"),
      x = variable("action"),
      r = variable("resource");
    if (shape === "another-caller")
      rules.push({ head: { name: "role", terms: [a, x, r] }, body: atom("permission", a, x, r) });
    if (shape === "root-cycle")
      rules.push({ head: { name: "role", terms: [a, x, r] }, body: atom("allow", a, x, r) });
    if (shape === "comparison") rules[2].body = atom("gt", variable("unbound"), constant(1));
    if (shape === "equality")
      rules[2].body = {
        kind: "and",
        conditions: [atom("role", a, constant("reader"), r), atom("eq", a, r)],
      };
    if (shape === "negation")
      rules[2].body = { kind: "not", condition: atom("role", a, constant("reader"), r) };
    if (shape === "no-removable-head")
      rules.splice(1, rules.length - 1, {
        head: { name: "permission", terms: [a, x, r] },
        body: atom("shared", a, x, r),
      });
    const policy = compileProgram({ rules, programId: shape });
    const input = {
      query: {
        name: "allow",
        terms: [identity("User", "a"), constant("read"), identity("File", "f")],
      },
      result: "check" as const,
    };
    for (const action of ["read", "unknown"]) {
      input.query.terms[1] = constant(action);
      const derived = deriveSemanticCacheIdentity(policy, input, capabilities);
      if (derived.kind === "ok") expect(derived.identity.specialization.assumptions).toEqual([]);
      expect(specialize(policy, input, capabilities)).toEqual(
        specialize({ ...policy }, input, capabilities),
      );
    }
  });

  it("prunes only proved incompatible action heads before demands and adornment", () => {
    const policy = compileProgram({
      rules: compileRules(generatePolicy(1)),
      programId: "fixed-action",
    });
    const query = generateScenarios(1).find((s) => s.name === "rebac_8_deep")!.query;
    const target = policy.definitions.find((d) => d.predicate.name === "has_permission")!;
    expect(target.clauses).toHaveLength(347);
    const generic = specialize({ ...policy }, { query, result: "check" }, capabilities);
    const result = specialize(policy, { query, result: "check" }, capabilities);
    expect(result.kind).toBe("ok");
    expect(generic.kind).toBe("ok");
    if (result.kind !== "ok" || generic.kind !== "ok") throw new Error("invalid fixture");
    const selected = result.plan.definitions.find((d) => d.predicate.name === "has_permission")!;
    expect(selected.clauses).toHaveLength(6);
    expect(result.plan.goals.length).toBeLessThan(generic.plan.goals.length);
    expect(result.plan.demands.length).toBeLessThan(generic.plan.demands.length);
    expect(result.plan.specialization.assumptions).toEqual([
      { kind: "slot-value", slot: "query-slot:1", value: constant("file.read") },
    ]);
    expect(target.clauses).toHaveLength(347);
    expect(verify(result.plan)).toEqual([]);
    expect(verifyForLowering(result.plan).reused).toBe(true);
  });

  it.each(["abandoned-unbound-head", "retained-idb-unsafe-caller"])(
    "preserves the binding diagnostic for %s",
    (shape) => {
      const a = variable("actor"),
        x = variable("action"),
        r = variable("resource"),
        k = variable("role"),
        z = variable("unbound");
      const retained = shape === "retained-idb-unsafe-caller";
      const rules: Rule[] = [
        { head: { name: "allow", terms: [a, x, r] }, body: atom("permission", a, x, r) },
        {
          head: { name: "permission", terms: [a, constant("read"), r] },
          body: atom(retained ? "helper" : "shared", a, constant("reader"), r),
        },
        {
          head: { name: "permission", terms: [a, constant("write"), r] },
          body: atom("role", a, constant("writer"), r),
        },
        {
          head: { name: "role", terms: [a, k, r] },
          body: {
            kind: "and",
            conditions: [
              atom("role_base", a, k, r),
              retained ? atom("helper", a, k, z) : atom("bad", a, z),
            ],
          },
        },
        retained
          ? { head: { name: "helper", terms: [a, k, z] }, body: atom("pair", a, k) }
          : { head: { name: "bad", terms: [a, z] }, body: atom("member", a) },
      ];
      const policy = compileProgram({ rules, programId: shape });
      expect(policy.diagnostics).toEqual([]);
      const input = {
        query: {
          name: "allow",
          terms: [identity("User", "u"), constant("read"), identity("File", "f")],
        },
        result: "check" as const,
      };
      for (const action of ["read", "unknown"]) {
        input.query.terms[1] = constant(action);
        const generic = specialize({ ...policy }, input, capabilities);
        expect(generic).toMatchObject({ kind: "invalid", code: "unbound-output" });
        expect(specialize(policy, input, capabilities)).toEqual(generic);
      }
    },
  );

  it("keeps generic selection when an abandoned recursive clause is nonlinear", () => {
    const a = variable("actor"),
      x = variable("action"),
      r = variable("resource");
    const rules: Rule[] = [
      { head: { name: "allow", terms: [a, x, r] }, body: atom("permission", a, x, r) },
      {
        head: { name: "permission", terms: [a, constant("read"), r] },
        body: atom("shared", a, constant("reader"), r),
      },
      {
        head: { name: "permission", terms: [a, constant("write"), r] },
        body: atom("role", a, constant("writer"), r),
      },
      {
        head: { name: "role", terms: [a, x, r] },
        body: { kind: "and", conditions: [atom("role", a, x, r), atom("role", a, x, r)] },
      },
    ];
    const selected = plan(
      rules,
      { name: "allow", terms: [identity("User", "u"), constant("read"), identity("File", "f")] },
      "check",
    );
    expect(selected.specialization.assumptions).toEqual([]);
  });

  it.each(["read", "unknown-action"])(
    "prunes the abandoned role closure for fixed %s",
    (action) => {
      const policy = compileProgram({
        rules: compileRules(generatePolicy(1)),
        programId: "fixed-shared-action",
      });
      const query = generateScenarios(1).find((s) => s.name === "shared_resource")!.query;
      query.terms[1] = constant(action);
      const outcome = specialize(policy, { query, result: "check" }, capabilities);
      if (outcome.kind !== "ok") throw Error(outcome.reason);
      const selected = outcome.plan;
      expect(
        selected.definitions.find((d) => d.predicate.name === "has_permission")!.clauses,
      ).toHaveLength(action === "read" ? 2 : 1);
      expect(selected.definitions.map((d) => d.predicate.name).sort()).toEqual(
        action === "read"
          ? ["allow", "has_permission", "is_public", "shared_with"]
          : ["allow", "has_permission", "shared_with"],
      );
      expect(selected.definitions.every((d) => d.edb === "include")).toBe(true);
      expect(selected.definitions.flatMap((d) => d.clauses)).toHaveLength(
        action === "read" ? 3 : 2,
      );
      expect(selected.regions).toEqual([]);
      expect(selected.specialization.assumptions).toEqual([
        action === "read"
          ? { kind: "slot-value", slot: "query-slot:1", value: constant("read") }
          : { kind: "slot-other-value", slot: "query-slot:1" },
      ]);
      expect(
        policy.definitions.find((d) => d.predicate.name === "has_permission")!.clauses,
      ).toHaveLength(347);
      expect(verify(selected)).toEqual([]);
    },
  );

  it("reuses only exact finalized plans and independently validates malformed copies at lowering", () => {
    const p = plan([], { name: "p", terms: [variable("x", "User")] });
    const first = verifyForLowering(p);
    expect(first).toEqual({ diagnostics: [], reused: true });
    expect(verifyForLowering(p)).toEqual({ diagnostics: [], reused: true });
    expect(verify(p)).toEqual([]);
    const clone = structuredClone(p);
    expect(verifyForLowering(clone).reused).toBe(false);
    const malformed = { ...clone, root: "missing" };
    const diagnostics = verify(malformed);
    expect(diagnostics.length).toBeGreaterThan(0);
    expect(verifyForLowering(malformed)).toEqual({ diagnostics, reused: false });
    expect(createRelationalLowering().lower(malformed, capabilities)).toMatchObject({
      kind: "invalid",
      diagnostics,
    });
    expect(verifyForLowering(malformed)).toEqual({ diagnostics, reused: false });
  });

  it("clause provenance recovers exact source binding names without original rules", () => {
    const p = plan(
      [
        {
          head: { name: "p", terms: [variable("folder"), variable("folder")] },
          body: atom(
            "edge",
            variable("folder"),
            variable("mid"),
            variable("_"),
            variable("__proto__"),
          ),
        },
        {
          head: { name: "p", terms: [variable("folder"), variable("folder")] },
          body: atom("member", variable("folder")),
        },
      ],
      { name: "p", terms: [variable("x"), variable("x")] },
      "proof",
    );
    const clauses = p.definitions.find((d) => d.predicate.name === "p")!.clauses;
    expect(clauses[0].sourceVariables).toEqual([
      {
        name: "folder",
        variable: clauses[0].head[0].kind === "variable" ? clauses[0].head[0].variable : "invalid",
      },
      ...["mid", "_", "__proto__"].map((name, index) => ({
        name,
        variable: p.scopes.find((s) => s.id === clauses[0].scope)!.variables[index + 1],
      })),
    ]);
    expect(clauses[0].head[0]).toEqual(clauses[0].head[1]);
    expect(clauses[1].sourceVariables[0].name).toBe("folder");
    expect(clauses[1].sourceVariables[0].variable).not.toBe(clauses[0].sourceVariables[0].variable);
    const goal = p.goals.find((g) => g.id === clauses[0].goal)!;
    if (goal.kind !== "relation") throw new Error("Expected relation");
    const row = new Map(
      goal.arguments.map((term, index) => [
        term.kind === "variable" ? term.variable : "invalid",
        constant(index),
      ]),
    );
    const bindings = Object.fromEntries(
      clauses[0].sourceVariables.flatMap(({ name, variable }) =>
        row.has(variable) ? [[name, row.get(variable)!]] : [],
      ),
    );
    expect(bindings).toEqual(
      Object.fromEntries([
        ["folder", constant(0)],
        ["mid", constant(1)],
        ["_", constant(2)],
        ["__proto__", constant(3)],
      ]),
    );
    expect(p.producerVersion).toBe("semantic-ir-v24-literal-demand-views");
  });

  it("OR output demands preserve every branch binder", () => {
    const p = plan(
      [
        {
          head: { name: "allow", terms: [variable("x")] },
          body: {
            kind: "and",
            conditions: [
              {
                kind: "or",
                conditions: [atom("left", variable("x")), atom("right", variable("x"))],
              },
              atom("accepted", variable("x")),
            ],
          },
        },
      ],
      { name: "allow", terms: [variable("x")] },
    );
    const named = (name: string) =>
      p.goals.find(
        (g) =>
          g.kind === "relation" &&
          p.definitions.find((d) => d.id === g.reference.definition)?.predicate.name === name,
      )!;
    const consumer = named("accepted");
    const demand = p.demands.find((d) => d.consumers.includes(consumer.id))!;
    expect([...demand.inputs[0].boundBy].sort()).toEqual(
      [named("left").id, named("right").id].sort(),
    );
    const mutated = {
      ...p,
      demands: p.demands.map((d) =>
        d.id === demand.id
          ? { ...d, inputs: [{ ...d.inputs[0], boundBy: [named("left").id] }] }
          : d,
      ),
    };
    expect(verify(mutated).map((d) => d.code)).toContain("unsafe-demand-input");
  });

  it("root comparisons retain false outcomes and reject invalid operands", () => {
    const mixed = plan([], { name: "gt", terms: [constant(1), constant("1")] }, "check");
    expect(mixed.goals.find((g) => g.id === mixed.root)).toMatchObject({
      kind: "compare",
      operator: "gt",
      semantics: "tagged-comparison-v2",
    });
    for (const [terms, code, originalCode] of [
      [
        [identity("User", "alice"), constant(1)],
        "identity-comparison",
        "invalid-comparison-operand",
      ],
      [[variable("x"), constant(1)], "unbound-comparison", "unsafe-comparison"],
      [[constant(1)], "comparison-arity", null],
    ] as const) {
      const outcome: PlanOutcome = specialize(
        compileProgram({ rules: [], programId: "test" }),
        { query: { name: "gt", terms }, result: "check" },
        capabilities,
      );
      expect(outcome).toMatchObject({ kind: "invalid", code });
      if (originalCode) {
        if (outcome.kind === "ok") throw new Error("Expected invalid comparison");
        expect(outcome.diagnostics?.[0]).toEqual({
          code: originalCode,
          reason: outcome.reason,
          nodeIds: outcome.nodeIds,
        });
      }
    }
  });

  it("rejects bodyless rules that define reserved comparison names", () => {
    const policy = compileProgram({
      rules: [{ head: { name: "eq", terms: [constant(1), constant(1)] } }],
      programId: "test",
    });
    expect(policy.diagnostics).toEqual([
      {
        code: "reserved-head",
        reason: "Comparison names cannot be defined by rules.",
        nodeIds: ["clause:0"],
      },
    ]);
    expect(
      specialize(policy, { query: { name: "p", terms: [] }, result: "check" }, capabilities),
    ).toMatchObject({
      kind: "invalid",
      code: "reserved-head",
      reason: "Comparison names cannot be defined by rules.",
    });
  });

  it("missing selected clause goals return invalid without throwing", () => {
    const p = compileProgram({
      rules: [{ head: { name: "p", terms: [] }, body: atom("q") }],
      programId: "test",
    });
    expect(
      specialize(
        { ...p, goals: [] },
        { query: { name: "p", terms: [] }, result: "check" },
        capabilities,
      ),
    ).toMatchObject({ kind: "invalid", code: "missing-goal" });
  });

  it("reports a missing selected goal before a cycle in the same goal graph", () => {
    const policy = compileProgram({
      rules: [{ head: { name: "p", terms: [] }, body: atom("q") }],
      programId: "test",
    });
    const root = policy.definitions[0].clauses[0].goal;
    const input = { query: { name: "p", terms: [] }, result: "check" as const };
    function specializeCycle(children: string[]) {
      const goals = policy.goals.map((goal) =>
        goal.id === root
          ? { kind: "and" as const, id: root, scope: goal.scope, goals: children }
          : goal,
      );
      return specialize({ ...policy, goals }, input, capabilities);
    }
    expect(specializeCycle([root, "missing"])).toMatchObject({
      kind: "invalid",
      code: "missing-goal",
      nodeIds: ["missing"],
    });
    expect(specializeCycle([root])).toMatchObject({
      kind: "invalid",
      code: "goal-cycle",
      nodeIds: [root],
    });
  });

  it("pre-cache identity separates result modes and repeated variables without baking in values", () => {
    const policy = compileProgram({ rules: [], programId: "test" });
    const input = {
      query: {
        name: "p",
        terms: [
          identity("User", "same"),
          identity("Document", "same"),
          variable("x"),
          variable("x"),
        ],
      },
      result: "bindings" as const,
    };
    const key = deriveSemanticCacheIdentity(policy, input, capabilities);
    const changed = deriveSemanticCacheIdentity(
      policy,
      {
        ...input,
        query: {
          ...input.query,
          terms: [
            identity("User", "other"),
            identity("Document", "different"),
            variable("x"),
            variable("x"),
          ],
        },
      },
      capabilities,
    );
    expect(changed).toEqual(key);
    const proofKey = (terms: Query["terms"]) =>
      deriveSemanticCacheIdentity(
        policy,
        { query: { name: "edge", terms }, result: "proof" },
        capabilities,
      );
    expect(proofKey([variable("x", "User"), variable("x")])).not.toEqual(
      proofKey([variable("x"), variable("x", "User")]),
    );
    expect(proofKey([variable("x"), variable("x")])).not.toEqual(
      proofKey([variable("renamed"), variable("renamed")]),
    );
    expect(proofKey([identity("User", "a"), variable("x")])).toEqual(
      proofKey([identity("User", "b"), variable("x")]),
    );
    const sourceLess = specialize(
      { ...policy, presentation: null },
      { ...input, result: "proof" },
      capabilities,
    );
    expect(sourceLess.kind).toBe("ok");
    if (sourceLess.kind === "ok") {
      expect(sourceLess.plan.presentation).toBeNull();
      expect(sourceLess.plan.specialization.presentation).toBeNull();
    }
    expect(
      deriveSemanticCacheIdentity(policy, { ...input, result: "proof" }, capabilities),
    ).not.toEqual(key);
    expect(
      deriveSemanticCacheIdentity(
        policy,
        {
          ...input,
          query: { ...input.query, terms: [...input.query.terms.slice(0, 3), variable("y")] },
        },
        capabilities,
      ),
    ).not.toEqual(key);
    const outcome = specialize(policy, input, capabilities);
    expect(outcome.kind).toBe("ok");
    if (outcome.kind === "ok" && key.kind === "ok")
      expect(outcome.plan.specialization).toEqual(key.identity.specialization);
  });

  it("nonlinear recursion stays complete despite SQLite recursive-reference limits", () => {
    const p = plan(
      [
        {
          head: { name: "path", terms: [variable("x"), variable("y")] },
          body: {
            kind: "and",
            conditions: [
              atom("path", variable("x"), variable("z")),
              atom("path", variable("z"), variable("y")),
            ],
          },
        },
      ],
      { name: "path", terms: [variable("a"), variable("b")] },
    );
    expect(p.regions[0].members[0].stepClauses).toHaveLength(1);
    expect(p.goals.filter((g) => g.kind === "relation" && g.id !== p.root)).toHaveLength(2);
  });

  it("adorns grounded positive hierarchy demand before recursive closure", () => {
    const rules: Rule[] = [
      {
        head: { name: "is_ancestor", terms: [variable("folder"), variable("descendant")] },
        body: atom("is_parent", variable("descendant"), variable("folder")),
      },
      {
        head: { name: "is_ancestor", terms: [variable("folder"), variable("descendant")] },
        body: {
          kind: "and",
          conditions: [
            atom("is_parent", variable("descendant"), variable("mid")),
            atom("is_ancestor", variable("folder"), variable("mid")),
          ],
        },
      },
      {
        head: {
          name: "has_role",
          terms: [variable("user"), variable("role"), variable("resource")],
        },
        body: {
          kind: "and",
          conditions: [
            atom("has_role", variable("user"), variable("role"), variable("folder")),
            atom("is_ancestor", variable("folder"), variable("resource")),
          ],
        },
      },
      {
        head: {
          name: "allow",
          terms: [variable("user"), variable("action"), variable("resource")],
        },
        body: atom("has_role", variable("user"), variable("action"), variable("resource")),
      },
    ];
    const hierarchy = plan(
      rules,
      {
        name: "allow",
        terms: [identity("User", "alice"), constant("viewer"), identity("Document", "doc")],
      },
      "check",
    ) as SemanticPlan & {
      demandProgram?: {
        strategy: string;
        adornments: {
          definition: string;
          predicate: string;
          pattern: string;
          guardDefinition: string | null;
        }[];
        propagations: {
          from: string;
          to: string;
          inputs: { position: number; origin: unknown }[];
        }[];
      };
    };
    const program = hierarchy.demandProgram;
    expect(program?.strategy).toBe("positive-magic-v1");
    expect(
      program?.adornments
        .filter((adornment) => adornment.predicate === "has_role")
        .map((adornment) => adornment.pattern)
        .sort(),
    ).toEqual(["bbb", "bbf"]);
    const ancestorPropagation = program?.propagations.find((propagation) => {
      const from = program.adornments.find(
        (adornment) => adornment.definition === propagation.from,
      );
      const to = program.adornments.find((adornment) => adornment.definition === propagation.to);
      return (
        from?.predicate === "has_role" &&
        from.pattern === "bbb" &&
        to?.predicate === "is_ancestor" &&
        to.pattern === "bb"
      );
    });
    expect(ancestorPropagation?.inputs).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          position: 1,
          origin: { kind: "query-slot", slot: "query-slot:2" },
        }),
      ]),
    );
    const recursiveRole = program?.adornments.find(
      (adornment) => adornment.predicate === "has_role" && adornment.pattern === "bbf",
    )!;
    const recursiveRoleDefinition = hierarchy.definitions.find(
      (definition) => definition.id === recursiveRole.definition,
    )!;
    const recursiveRoleRegion = hierarchy.regions.find((region) =>
      region.members.some((member) => member.definition === recursiveRole.definition),
    )!;
    const recursiveRoleSteps = new Set(
      recursiveRoleRegion.members.find((member) => member.definition === recursiveRole.definition)!
        .stepClauses,
    );
    const hierarchyGoals = new Map(hierarchy.goals.map((goal) => [goal.id, goal]));
    const recursiveRoleStepDefinitions = recursiveRoleDefinition.clauses
      .filter((clause) => recursiveRoleSteps.has(clause.id))
      .flatMap((clause) => relationGoals(hierarchyGoals, clause.goal))
      .map((goal) => goal.reference.definition);
    expect(
      recursiveRoleStepDefinitions.some((definition) =>
        hierarchy.definitions.some(
          (candidate) => candidate.id === definition && candidate.predicate.name === "has_role",
        ),
      ),
    ).toBe(true);
    expect(recursiveRoleStepDefinitions.some((definition) => definition.startsWith("seed:"))).toBe(
      true,
    );
    expect(
      recursiveRoleStepDefinitions.some(
        (definition) =>
          definition.startsWith("adorned:") &&
          hierarchy.definitions.find((candidate) => candidate.id === definition)?.predicate.name ===
            "is_ancestor",
      ),
    ).toBe(false);
    for (const region of hierarchy.regions) {
      const members = new Set(region.members.map((member) => member.definition));
      for (const member of region.members) {
        const definition = hierarchy.definitions.find(
          (candidate) => candidate.id === member.definition,
        )!;
        for (const clause of definition.clauses)
          expect(
            relationGoals(hierarchyGoals, clause.goal).filter((goal) =>
              members.has(goal.reference.definition),
            ),
          ).toHaveLength(member.stepClauses.includes(clause.id) ? 1 : 0);
      }
    }
    for (const adornment of program?.adornments ?? []) {
      if (adornment.guardDefinition === null) continue;
      const definition = hierarchy.definitions.find(
        (candidate) => candidate.id === adornment.definition,
      )!;
      for (const clause of definition.clauses) {
        const root = hierarchy.goals.find((goal) => goal.id === clause.goal)!;
        expect(root).toMatchObject({ kind: "and" });
        if (root.kind !== "and") continue;
        expect(hierarchy.goals.find((goal) => goal.id === root.goals[0])).toMatchObject({
          kind: "relation",
          reference: { definition: adornment.guardDefinition },
        });
      }
    }
  });

  it("keeps every recursively reachable source-bound position", () => {
    const recursiveRules: Rule[] = [
      {
        head: {
          name: "r1",
          terms: [variable("a"), variable("b"), variable("c")],
        },
        body: atom("r1_edge", variable("a"), variable("b"), variable("c")),
      },
      {
        head: {
          name: "r1",
          terms: [variable("a"), variable("b"), variable("c")],
        },
        body: {
          kind: "and",
          conditions: [
            atom("r1_edge", variable("a"), variable("mid"), variable("c")),
            atom("r1", variable("mid"), variable("b"), variable("c")),
          ],
        },
      },
      {
        head: { name: "r2", terms: [variable("a"), variable("b")] },
        body: atom("r2_edge", variable("a"), variable("b")),
      },
      {
        head: { name: "r2", terms: [variable("a"), variable("b")] },
        body: {
          kind: "and",
          conditions: [
            atom("r2_edge", variable("a"), variable("mid")),
            atom("r2", variable("mid"), variable("b")),
          ],
        },
      },
    ];
    const p = plan(
      [
        ...recursiveRules,
        {
          head: { name: "allow", terms: [variable("user"), variable("repo")] },
          body: {
            kind: "and",
            conditions: [
              atom("p0", variable("user"), variable("x")),
              atom("r1", variable("x"), variable("y"), variable("repo")),
              atom("r2", variable("z"), variable("repo")),
              atom("p1", variable("user"), variable("repo"), variable("y"), variable("z")),
            ],
          },
        },
      ],
      {
        name: "allow",
        terms: [identity("User", "alice"), identity("Repository", "repo-1")],
      },
      "check",
    );
    const r1Patterns = p.demandProgram?.adornments
      .filter((adornment) => adornment.predicate === "r1")
      .map((adornment) => adornment.pattern);
    expect(new Set(r1Patterns)).toEqual(new Set(["bfb"]));

    const allow = p.definitions.find((definition) => definition.predicate.name === "allow")!;
    expect(
      relationGoals(new Map(p.goals.map((goal) => [goal.id, goal])), allow.clauses[0].goal).map(
        (goal) =>
          p.definitions.find((definition) => definition.id === goal.reference.definition)?.predicate
            .name,
      ),
    ).toEqual(["p0", "r1", "r2", "p1"]);
  });

  it("does not add a recursively reachable binding pattern", () => {
    const p = plan(
      [
        {
          head: { name: "path", terms: [variable("from"), variable("to")] },
          body: atom("edge", variable("from"), variable("to")),
        },
        {
          head: { name: "path", terms: [variable("from"), variable("to")] },
          body: {
            kind: "and",
            conditions: [
              atom("edge", variable("from"), variable("mid")),
              atom("path", variable("mid"), variable("to")),
            ],
          },
        },
        {
          head: { name: "allow", terms: [variable("seed")] },
          body: {
            kind: "and",
            conditions: [
              atom("path", variable("seed"), variable("left")),
              atom("path", variable("seed"), variable("right")),
              atom("selected", variable("seed"), variable("right")),
            ],
          },
        },
      ],
      { name: "allow", terms: [identity("Node", "a")] },
      "check",
    );
    expect(
      p.demandProgram?.adornments
        .filter((adornment) => adornment.predicate === "path")
        .map((adornment) => adornment.pattern),
    ).toEqual(["bf"]);
    expect({
      definitions: p.definitions.length,
      clauses: p.definitions.reduce((total, definition) => total + definition.clauses.length, 0),
      goals: p.goals.length,
    }).toEqual({ definitions: 6, clauses: 7, goals: 21 });
  });

  it("does not add a recursive binding pattern across owner clauses", () => {
    const p = plan(
      [
        {
          head: { name: "path", terms: [variable("from"), variable("to")] },
          body: atom("edge", variable("from"), variable("to")),
        },
        {
          head: { name: "path", terms: [variable("from"), variable("to")] },
          body: {
            kind: "and",
            conditions: [
              atom("edge", variable("from"), variable("mid")),
              atom("path", variable("mid"), variable("to")),
            ],
          },
        },
        {
          head: { name: "allow", terms: [variable("seed")] },
          body: {
            kind: "and",
            conditions: [
              atom("path", variable("seed"), variable("selected")),
              atom("selected", variable("seed"), variable("selected")),
            ],
          },
        },
        {
          head: { name: "allow", terms: [variable("seed")] },
          body: atom("path", variable("seed"), variable("other")),
        },
      ],
      { name: "allow", terms: [identity("Node", "a")] },
      "check",
    );
    expect(
      p.demandProgram?.adornments
        .filter((adornment) => adornment.predicate === "path")
        .map((adornment) => adornment.pattern),
    ).toEqual(["bf"]);
    expect({
      definitions: p.definitions.length,
      clauses: p.definitions.reduce((total, definition) => total + definition.clauses.length, 0),
      goals: p.goals.length,
    }).toEqual({ definitions: 6, clauses: 8, goals: 21 });
  });

  it("maximizes positive conjunction bindings before recursive calls", () => {
    const rules: Rule[] = [
      {
        head: { name: "delegates", terms: [variable("from"), variable("to")] },
        body: atom("direct_delegation", variable("from"), variable("to")),
      },
      {
        head: { name: "delegates", terms: [variable("from"), variable("to")] },
        body: {
          kind: "and",
          conditions: [
            atom("direct_delegation", variable("mid"), variable("to")),
            atom("delegates", variable("from"), variable("mid")),
          ],
        },
      },
      {
        head: {
          name: "allow",
          terms: [variable("user"), constant("read"), variable("repo")],
        },
        body: {
          kind: "and",
          conditions: [
            atom("delegates", variable("fromTeam"), variable("toTeam")),
            atom("team_member", variable("user"), variable("fromTeam")),
            atom("team_owns", variable("toTeam"), variable("repo")),
          ],
        },
      },
    ];
    const p = plan(
      rules,
      {
        name: "allow",
        terms: [identity("User", "alice"), constant("read"), identity("Repository", "repo-1")],
      },
      "check",
    );
    const program = p.demandProgram!;
    const delegates = program.adornments.filter((adornment) => adornment.predicate === "delegates");
    expect(delegates.map((adornment) => adornment.pattern)).toEqual(["bb"]);

    const delegate = delegates[0];
    if (!delegate?.guardDefinition) throw new Error("Expected guarded delegates bb adornment");
    expect(
      p.definitions.find((definition) => definition.id === delegate.guardDefinition)?.formals,
    ).toHaveLength(2);

    const allowToDelegates = program.propagations.find((propagation) => {
      const from = program.adornments.find(
        (adornment) => adornment.definition === propagation.from,
      );
      const to = program.adornments.find((adornment) => adornment.definition === propagation.to);
      return from?.predicate === "allow" && to?.predicate === "delegates";
    });
    expect(allowToDelegates?.inputs.map((input) => input.position)).toEqual([0, 1]);

    const allow = p.definitions.find((definition) => definition.predicate.name === "allow")!;
    const goalsById = new Map(p.goals.map((goal) => [goal.id, goal]));
    const orderedPredicates = relationGoals(goalsById, allow.clauses[0].goal).map(
      (goal) =>
        p.definitions.find((definition) => definition.id === goal.reference.definition)?.predicate
          .name,
    );
    expect(orderedPredicates).toEqual(["team_member", "team_owns", "delegates"]);

    const delegateRegion = p.regions.find((region) =>
      region.members.some((member) => member.definition === delegate.definition),
    )!;
    const regionMembers = new Set(delegateRegion.members.map((member) => member.definition));
    const delegateDefinition = p.definitions.find(
      (definition) => definition.id === delegate.definition,
    )!;
    const delegateSteps = new Set(
      delegateRegion.members.find((member) => member.definition === delegate.definition)!
        .stepClauses,
    );
    for (const clause of delegateDefinition.clauses.filter((clause) =>
      delegateSteps.has(clause.id),
    )) {
      expect(
        relationGoals(goalsById, clause.goal).filter((goal) =>
          regionMembers.has(goal.reference.definition),
        ),
      ).toHaveLength(1);
    }
  });

  it.each(["literal", "qualified", "unknown"])(
    "keeps demand specialization for scalar ordering only when safe (%s)",
    (scalar) => {
      const operand =
        scalar === "literal"
          ? constant(2)
          : variable("value", scalar === "qualified" ? "int" : undefined);
      const p = plan(
        [
          {
            head: { name: "path", terms: [variable("from"), variable("to")] },
            body: atom("edge", variable("from"), variable("to")),
          },
          {
            head: { name: "path", terms: [variable("from"), variable("to")] },
            body: {
              kind: "and",
              conditions: [
                atom("edge", variable("from"), variable("mid")),
                ...(scalar !== "literal" ? [atom("threshold", operand)] : []),
                atom("gt", operand, constant(1)),
                atom("path", variable("mid"), variable("to")),
              ],
            },
          },
        ],
        { name: "path", terms: [constant("a"), constant("z")] },
        "check",
      );
      expect(Boolean(p.demandProgram)).toBe(scalar !== "unknown");
    },
  );

  it.each(["typed-scalar", "typed-identity", "untyped"] as const)(
    "keeps demand specialization for $runtime ordering comparisons only when statically scalar (%s)",
    (kind) => {
      const runtime =
        kind === "typed-scalar"
          ? { kind: "runtime" as const, name: "now", qualifier: "int" }
          : kind === "typed-identity"
            ? { kind: "runtime" as const, name: "now", qualifier: "User" }
            : { kind: "runtime" as const, name: "now" };
      const rules = [
        {
          head: { name: "path", terms: [variable("from"), variable("to")] },
          body: atom("edge", variable("from"), variable("to")),
        },
        {
          head: { name: "path", terms: [variable("from"), variable("to")] },
          body: {
            kind: "and" as const,
            conditions: [
              atom("edge", variable("from"), variable("mid")),
              atom("expires", variable("exp", "int")),
              atom("gt", variable("exp", "int"), runtime),
              atom("path", variable("mid"), variable("to")),
            ],
          },
        },
      ];
      const query = { name: "path", terms: [constant("a"), constant("z")] };
      if (kind === "typed-identity") {
        expect(
          specialize(
            compileProgram({ programId: "runtime-identity", rules }),
            { query, result: "check" },
            capabilities,
          ),
        ).toMatchObject({ kind: "invalid", code: "identity-comparison" });
        return;
      }
      const p = plan(rules, query, "check");
      expect(Boolean(p.demandProgram)).toBe(kind === "typed-scalar");
    },
  );

  it("keeps unsupported demand shapes on the unrestricted semantic plan", () => {
    const nonlinear = plan(
      [
        {
          head: { name: "path", terms: [variable("x"), variable("z")] },
          body: {
            kind: "and",
            conditions: [
              atom("path", variable("x"), variable("y")),
              atom("path", variable("y"), variable("z")),
            ],
          },
        },
      ],
      { name: "path", terms: [constant("a"), constant("z")] },
      "check",
    ) as SemanticPlan & { demandProgram?: unknown };
    const free = plan([], { name: "p", terms: [variable("x")] }, "check") as SemanticPlan & {
      demandProgram?: unknown;
    };
    expect(nonlinear.demandProgram).toBeUndefined();
    expect(free.demandProgram).toBeUndefined();
  });

  it.each([
    {
      name: "free variable head with failing body",
      terms: [variable("action")],
      succeeds: false,
      duplicates: false,
      variableHead: true,
    },
    {
      name: "ground with failing body",
      terms: [constant("read")],
      succeeds: false,
      duplicates: false,
    },
    {
      name: "free with failing body",
      terms: [variable("action")],
      succeeds: false,
      duplicates: false,
    },
    {
      name: "ground with successful body",
      terms: [constant("read")],
      succeeds: true,
      duplicates: false,
    },
    {
      name: "free with duplicate successful proofs",
      terms: [variable("action")],
      succeeds: true,
      duplicates: true,
    },
  ])("stored proofs remain additive: $name", ({ terms, succeeds, duplicates, variableHead }) => {
    const clause: Rule = {
      head: { name: "p", terms: [variableHead ? variable("x") : constant("read")] },
      body: { kind: succeeds ? "and" : "or", conditions: [] },
    };
    const p = plan(duplicates ? [clause, clause] : [clause], { name: "p", terms });
    const definition = p.definitions.find((d) => d.predicate.name === "p")!;
    expect(definition.edb).toBe("include");
    expect(definition.clauses).toHaveLength(duplicates ? 2 : 1);
    expect(definition.clauses.map((c) => p.goals.find((g) => g.id === c.goal)?.kind)).toEqual(
      duplicates ? ["and", "and"] : [succeeds ? "and" : "or"],
    );
    if (duplicates)
      expect(
        new Set(p.provenance.filter((v) => v.ruleIndex !== null).map((v) => v.ruleIndex)).size,
      ).toBe(2);
  });

  it("unreachable alternatives do not erase live branch bindings", () => {
    const dead: Condition = { kind: "or", conditions: [] };
    const p = plan(
      [
        {
          head: { name: "p", terms: [variable("x")] },
          body: {
            kind: "and",
            conditions: [
              { kind: "or", conditions: [dead, atom("member", variable("x"))] },
              atom("gt", variable("x"), constant(0)),
            ],
          },
        },
      ],
      { name: "p", terms: [variable("value")] },
    );
    expect(p.definitions.find((d) => d.predicate.name === "p")?.edb).toBe("include");
  });

  it("unreachable suffixes do not hide earlier unsafe comparisons", () => {
    const dead: Condition = { kind: "or", conditions: [] };
    const unsafe = atom("gt", variable("x"), constant(0));
    const rules = (conditions: Condition[]): Rule[] => [
      { head: { name: "p", terms: [variable("x")] }, body: { kind: "and", conditions } },
    ];
    const input = { query: { name: "p", terms: [variable("value")] }, result: "bindings" as const };
    expect(
      specialize(
        compileProgram({ rules: rules([unsafe, dead]), programId: "test" }),
        input,
        capabilities,
      ),
    ).toMatchObject({ kind: "invalid", code: "unbound-comparison" });
    expect(
      specialize(
        compileProgram({ rules: rules([dead, unsafe]), programId: "test" }),
        input,
        capabilities,
      ).kind,
    ).toBe("ok");
  });

  it.each(["dead-first", "dead-last", "dead-only"])(
    "%s calls do not affect reachable definition inputs or provenance",
    (shape) => {
      const dead: Condition = {
        kind: "and",
        conditions: [{ kind: "or", conditions: [] }, atom("q", variable("Dead"))],
      };
      const live = atom("q", constant(1));
      const p = plan(
        [
          {
            head: { name: "p", terms: [] },
            body:
              shape === "dead-only"
                ? dead
                : {
                    kind: "or",
                    conditions: shape === "dead-first" ? [dead, live] : [live, dead],
                  },
          },
          {
            head: { name: "q", terms: [variable("x")] },
            body: {
              kind: "and",
              conditions: [atom("gt", variable("x"), constant(0)), atom("r", variable("x"))],
            },
          },
          {
            head: { name: "r", terms: [variable("x")] },
            body: atom("gt", variable("x"), constant(0)),
          },
        ],
        { name: "p", terms: [] },
        "check",
      );
      const calls = p.goals.filter((g) => g.kind === "relation");
      const target = (name: string) => p.definitions.find((d) => d.predicate.name === name)!.id;
      const deadCall = calls.find(
        (g) => g.reference.definition === target("q") && g.arguments[0].kind === "variable",
      )!;
      const downstream = calls.find((g) => g.reference.definition === target("r"))!;
      const demand = p.demands.find((d) => d.consumers.includes(downstream.id))!;
      expect(p.demands.find((d) => d.consumers.includes(deadCall.id))?.propagation).toEqual([]);
      if (shape === "dead-only") {
        expect(demand.inputs).toEqual([]);
        expect(demand.propagation).toEqual([]);
      } else {
        const liveCall = calls.find(
          (g) => g.reference.definition === target("q") && g.arguments[0].kind === "policy-literal",
        )!;
        expect(demand.inputs[0].boundBy).toEqual([liveCall.id]);
        expect(demand.propagation.map((edge) => edge.from)).toEqual([`demand:${liveCall.id}`]);
        const forged = {
          ...p,
          demands: p.demands.map((d) =>
            d.id === demand.id
              ? { ...d, inputs: [{ ...d.inputs[0], boundBy: [liveCall.id, deadCall.id] }] }
              : d,
          ),
        };
        expect(verify(forged).map((d) => d.code)).toContain("unsafe-demand-input");
      }
    },
  );

  it("reachable unbound callers still invalidate derived comparisons", () => {
    const outcome = specialize(
      compileProgram({
        programId: "test",
        rules: [
          {
            head: { name: "p", terms: [] },
            body: { kind: "or", conditions: [atom("q", variable("x")), atom("q", constant(1))] },
          },
          {
            head: { name: "q", terms: [variable("x")] },
            body: atom("gt", variable("x"), constant(0)),
          },
        ],
      }),
      { query: { name: "p", terms: [] }, result: "check" },
      capabilities,
    );
    expect(outcome).toMatchObject({ kind: "invalid", code: "unbound-comparison" });
  });

  it("free heads preserve projected bindings", () => {
    const p = plan(
      [
        {
          head: { name: "allow", terms: [variable("user", "User"), constant("read")] },
          body: atom("member", variable("user")),
        },
      ],
      { name: "allow", terms: [variable("user"), variable("action")] },
    );
    expect(p.result.kind).toBe("bindings");
    if (p.result.kind === "check") throw new Error("Expected bindings");
    expect(p.result.outputs.map((output) => output.name)).toEqual(["user", "action"]);
    const definition = p.definitions.find((d) => d.predicate.name === "allow")!;
    expect(definition.clauses).toHaveLength(1);
    const head = definition.clauses[0].head;
    expect(head[1].kind).toBe("policy-literal");
    expect(
      p.variables.find((v) => head[0].kind === "variable" && v.id === head[0].variable)?.type,
    ).toEqual({ kind: "identity", type: "User" });
  });

  it("OR demands remain separate and order independent", () => {
    const rules: Rule[] = [
      {
        head: { name: "role", terms: [variable("u"), variable("r"), variable("x")] },
        body: {
          kind: "and",
          conditions: [
            atom("parent", variable("x"), variable("p")),
            atom("role", variable("u"), variable("r"), variable("p")),
          ],
        },
      },
      {
        head: { name: "allow", terms: [variable("u"), variable("x")] },
        body: {
          kind: "or",
          conditions: [
            atom("role", variable("u"), constant("viewer"), variable("x")),
            atom("role", variable("u"), constant("editor"), variable("x")),
          ],
        },
      },
    ];
    const query = { name: "allow", terms: [identity("User", "alice"), identity("Folder", "leaf")] };
    const a = plan(rules, query, "check");
    const body = rules[1].body!;
    if (body.kind !== "or") throw new Error("Expected OR");
    const b = plan(
      [rules[0], { ...rules[1], body: { kind: "or", conditions: [...body.conditions].reverse() } }],
      query,
      "check",
    );
    const roleInputs = (p: SemanticPlan) =>
      p.demands
        .filter((d) => p.definitions.find((r) => r.id === d.definition)?.predicate.name === "role")
        .flatMap((d) =>
          d.inputs
            .filter((i) => i.position === 1 && i.source.kind === "policy-literal")
            .map((i) => {
              const source = i.source;
              return source.kind === "policy-literal"
                ? p.literals.find((l) => l.id === source.literal)?.value
                : null;
            }),
        )
        .map((v) => JSON.stringify(v))
        .sort();
    expect(roleInputs(a)).toEqual([
      JSON.stringify(constant("editor")),
      JSON.stringify(constant("viewer")),
    ]);
    expect(roleInputs(b)).toEqual(roleInputs(a));
  });

  it("cross-SCC definitions remain complete", () => {
    const rules: Rule[] = [
      {
        head: { name: "ancestor", terms: [variable("x"), variable("y")] },
        body: atom("parent", variable("x"), variable("y")),
      },
      {
        head: { name: "ancestor", terms: [variable("x"), variable("y")] },
        body: {
          kind: "and",
          conditions: [
            atom("parent", variable("x"), variable("z")),
            atom("ancestor", variable("z"), variable("y")),
          ],
        },
      },
      {
        head: { name: "role", terms: [variable("u"), variable("y")] },
        body: {
          kind: "and",
          conditions: [
            atom("role", variable("u"), variable("x")),
            atom("ancestor", variable("y"), variable("x")),
          ],
        },
      },
    ];
    const p = plan(rules, {
      name: "role",
      terms: [identity("User", "alice"), identity("Folder", "leaf")],
    });
    expect(p.regions).toHaveLength(2);
    const ancestor = p.definitions.find((d) => d.predicate.name === "ancestor")!;
    expect(ancestor.clauses).toHaveLength(2);
    expect(
      p.regions
        .flatMap((r) => r.externalDependencies)
        .some((d) => d.reference.definition === ancestor.id),
    ).toBe(true);
    expect(p.demands.some((d) => d.definition === ancestor.id && d.propagation.length > 0)).toBe(
      true,
    );
  });

  it("query slots cannot rebind policy literals", () => {
    const rules: Rule[] = [
      {
        head: { name: "pair", terms: [variable("u"), variable("d")] },
        body: atom(
          "tagged",
          constant("same"),
          variable("u"),
          identity("Document", "same"),
          variable("d"),
        ),
      },
    ];
    const a = plan(rules, {
      name: "pair",
      terms: [identity("User", "same"), identity("Document", "same")],
    });
    const b = plan(rules, {
      name: "pair",
      terms: [identity("User", "bob"), identity("Document", "other")],
    });
    expect(a.parameters.map((s) => [s.argumentPosition, s.type])).toEqual([
      [0, { kind: "identity", type: "User" }],
      [1, { kind: "identity", type: "Document" }],
    ]);
    expect(a.literals).toEqual(b.literals);
    expect(a.literals.map((l) => l.value)).toEqual([
      constant("same"),
      identity("Document", "same"),
    ]);
    const querySlots = a.specialization.arguments;
    expect(querySlots[0]).not.toEqual(querySlots[1]);
  });
});

/** Minimal finite action inventory shares one bound role body across typed action constants. */
function actionRules(): Rule[] {
  const a = variable("actor"),
    x = variable("action"),
    r = variable("resource");
  return [
    { head: { name: "allow", terms: [a, x, r] }, body: atom("permission", a, x, r) },
    ...["read", "write", 1, "1", true].map(
      (action): Rule => ({
        head: { name: "permission", terms: [a, constant(action), r] },
        body: atom("role", a, constant("reader"), r),
      }),
    ),
  ];
}
