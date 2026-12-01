import { describe, expect, it } from "vitest";
import { constant } from "../../types.js";
import type { BoundQuery, Condition, Fact, Query, Rule, Variable } from "../../types.js";
import { compileProgram, deriveSemanticCacheIdentity, specialize, verify } from "./index.js";
import { createSqliteProgramEvaluation } from "../../sql-engine.js";
import { NodeSqliteAdapter } from "../../store/node-adapter.js";
import { SqliteFactStore } from "../../store/sqlite.js";
import { createSqlRuntime } from "../experiments/execute.js";
import { createRelationalLowering } from "../experiments/relational.js";
import {
  evaluateReference,
  normalizeBindings,
} from "../../../../../test/test-fixtures/src/compiler/reference-evaluator.js";
import { validateSuccessfulEvidence } from "../../../../../test/test-fixtures/src/compiler/successful-evidence.js";
import { specializeSource } from "./specialize.js";

const v = (name: string, qualifier?: string): Variable => ({
  kind: "variable",
  name,
  ...(qualifier ? { qualifier } : {}),
});
const atom = (name: string, ...terms: Query["terms"]): Condition => ({
  kind: "predicate",
  predicate: { name, terms },
});
const and = (...conditions: Condition[]): Condition => ({ kind: "and", conditions });
const identity = (type: string, id = type.toLowerCase()) => ({
  kind: "identity" as const,
  type,
  id,
});
const source = (rules: Rule[], query: Query) => {
  const result = specializeSource(compileProgram({ rules, programId: "typed-recursion" }), {
    query,
    result: "proof",
  });
  expect(result.kind, JSON.stringify(result)).toBe("ok");
  if (result.kind !== "ok") throw Error(result.reason);
  expect(verify(result.plan)).toEqual([]);
  return result.plan;
};
const inheritance = (from: string, to: string): Rule => {
  const actor = v("actor", "User"),
    child = v("child", from),
    parent = v("parent", to),
    action = v("action");
  return {
    head: { name: "permission", terms: [actor, action, child] },
    body: and(atom("parent", child, parent), atom("permission", actor, action, parent)),
  };
};
const permissionQuery = (type: string): Query => ({
  name: "permission",
  terms: [identity("User", "alice"), v("action"), identity(type)],
});

describe("typed recursion source selection", () => {
  it("plans typed permission inheritance without a fixedpoint and retains both actions", () => {
    const actor = v("actor", "User"),
      organisation = v("organisation", "Organisation");
    const rules: Rule[] = [
      inheritance("Document", "Folder"),
      inheritance("Folder", "Organisation"),
      ...["read", "write"].map(
        (action): Rule => ({
          head: { name: "permission", terms: [actor, constant(action), organisation] },
          body: atom("role", actor, constant("member"), organisation),
        }),
      ),
    ];
    const plan = source(rules, permissionQuery("Document"));
    expect(plan.regions).toEqual([]);
    expect(new Set(plan.provenance.map((p) => p.ruleIndex).filter((i) => i !== null))).toEqual(
      new Set([0, 1, 2, 3]),
    );
    expect(
      plan.definitions
        .filter((d) => d.predicate.name === "permission")
        .every((d) => d.edb === "include"),
    ).toBe(true);
  });
});

it("separates a mutual-name dependency when its return type cannot invoke the entry rule", () => {
  const document = v("document", "Document"),
    folder = v("folder", "Folder"),
    organisation = v("organisation", "Organisation");
  const rules: Rule[] = [
    {
      head: { name: "first", terms: [document] },
      body: and(atom("parent", document, folder), atom("second", folder)),
    },
    {
      head: { name: "second", terms: [folder] },
      body: and(atom("parent", folder, organisation), atom("first", organisation)),
    },
    { head: { name: "first", terms: [organisation] }, body: atom("anchor", organisation) },
  ];
  expect(source(rules, { name: "first", terms: [identity("Document")] }).regions).toEqual([]);
});

it.each([
  ["same-type", [inheritance("Folder", "Folder")], "Folder"],
  ["cross-type", [inheritance("TypeA", "TypeB"), inheritance("TypeB", "TypeA")], "TypeA"],
  [
    "unknown bridge",
    [
      inheritance("Document", "Folder"),
      {
        head: {
          name: "permission",
          terms: [v("actor", "User"), v("action"), v("resource", "Folder")],
        },
        body: and(
          atom("parent", v("resource", "Folder"), v("next")),
          atom("permission", v("actor", "User"), v("action"), v("next")),
        ),
      },
    ],
    "Document",
  ],
] as const)("retains %s recursive dependencies", (_label, rules, type) => {
  expect(source([...rules] as Rule[], permissionQuery(type)).regions.length).toBeGreaterThan(0);
});

it("uses equality aliases to propagate the invocation type into body calls", () => {
  const resource = v("resource"),
    alias = v("alias"),
    organisation = v("organisation", "Organisation");
  const rules: Rule[] = [
    {
      head: { name: "access", terms: [resource] },
      body: and(atom("eq", resource, alias), atom("lookup", alias)),
    },
    {
      head: { name: "lookup", terms: [v("document", "Document")] },
      body: atom("anchor", v("document", "Document")),
    },
    { head: { name: "lookup", terms: [organisation] }, body: atom("access", organisation) },
  ];
  expect(source(rules, { name: "access", terms: [identity("Document")] }).regions).toEqual([]);
});

it("does not infer helper output restrictions from derived alternatives alone", () => {
  const actor = v("actor", "User"),
    action = v("action"),
    document = v("document", "Document"),
    next = v("next"),
    organisation = v("organisation", "Organisation");
  const rules: Rule[] = [
    {
      head: { name: "permission", terms: [actor, action, document] },
      body: and(atom("helper", document, next), atom("permission", actor, action, next)),
    },
    {
      head: { name: "helper", terms: [document, organisation] },
      body: atom("parent", document, organisation),
    },
  ];
  expect(source(rules, permissionQuery("Document")).regions.length).toBeGreaterThan(0);
});

it("preserves repeated-head variable compatibility without creating a return edge", () => {
  const x = v("x"),
    organisation = v("organisation", "Organisation");
  const rules: Rule[] = [
    { head: { name: "same", terms: [x, x] }, body: atom("next", x) },
    {
      head: { name: "next", terms: [v("document", "Document")] },
      body: atom("anchor", v("document", "Document")),
    },
    {
      head: { name: "next", terms: [organisation] },
      body: atom("same", organisation, organisation),
    },
  ];
  expect(
    source(rules, { name: "same", terms: [identity("Document"), v("other")] }).regions,
  ).toEqual([]);
});

const fact = (name: string, ...terms: Fact["terms"]): Fact => ({ name, terms });
const actor = identity("User", "alice"),
  document = identity("Document"),
  folder = identity("Folder"),
  organisation = identity("Organisation");
const terminal: Rule = {
  head: {
    name: "permission",
    terms: [v("actor", "User"), v("action"), v("organisation", "Organisation")],
  },
  body: atom("grant", v("actor", "User"), v("action"), v("organisation", "Organisation")),
};
const chainRules = [
  inheritance("Document", "Folder"),
  inheritance("Folder", "Organisation"),
  terminal,
];
const chainFacts = [
  fact("parent", document, folder),
  fact("parent", folder, organisation),
  fact("grant", actor, constant("read"), organisation),
  fact("grant", actor, constant("write"), organisation),
];
const limits = { maxIterations: 100, maxTuples: 5000 };

it.each([
  {
    name: "typed inheritance with both action bindings",
    rules: chainRules,
    facts: chainFacts,
    query: permissionQuery("Document"),
  },
  {
    name: "direct facts outside derived rule types",
    rules: chainRules,
    facts: [fact("permission", actor, constant("read"), identity("Other"))],
    query: { name: "permission", terms: [actor, v("action"), v("resource")] },
  },
  {
    name: "duplicate derived alternatives and a stored answer",
    rules: [...chainRules, chainRules[0]],
    facts: [...chainFacts, fact("permission", actor, constant("read"), document)],
    query: permissionQuery("Document"),
  },
  {
    name: "stored helper output outside its derived output type",
    proof: false,
    rules: [
      {
        head: {
          name: "permission",
          terms: [v("actor", "User"), v("action"), v("document", "Document")],
        },
        body: and(
          atom("helper", v("document", "Document"), v("next")),
          atom("permission", v("actor", "User"), v("action"), v("next")),
        ),
      },
      {
        head: {
          name: "helper",
          terms: [v("document", "Document"), v("organisation", "Organisation")],
        },
        body: atom("parent", v("document", "Document"), v("organisation", "Organisation")),
      },
    ],
    facts: [
      fact("helper", document, identity("Other")),
      fact("permission", actor, constant("read"), identity("Other")),
    ],
    query: permissionQuery("Document"),
  },
  {
    name: "true cross-type recursive cycle",
    rules: [inheritance("TypeA", "TypeB"), inheritance("TypeB", "TypeA")],
    facts: [
      fact("parent", identity("TypeA"), identity("TypeB")),
      fact("parent", identity("TypeB"), identity("TypeA")),
      fact("permission", actor, constant("read"), identity("TypeB")),
    ],
    query: permissionQuery("TypeA"),
  },
  {
    name: "unrestricted bridge with a stored terminal permission",
    rules: [
      inheritance("Document", "Folder"),
      {
        head: {
          name: "permission",
          terms: [v("actor", "User"), v("action"), v("resource", "Folder")],
        },
        body: and(
          atom("parent", v("resource", "Folder"), v("next")),
          atom("permission", v("actor", "User"), v("action"), v("next")),
        ),
      },
    ],
    facts: [
      fact("parent", document, folder),
      fact("parent", folder, identity("Other")),
      fact("permission", actor, constant("read"), identity("Other")),
    ],
    query: permissionQuery("Document"),
  },
  {
    name: "true recursive folder cycle",
    rules: [inheritance("Folder", "Folder")],
    facts: [
      fact("parent", folder, identity("Folder", "root")),
      fact("parent", identity("Folder", "root"), folder),
      fact("permission", actor, constant("read"), identity("Folder", "root")),
    ],
    query: permissionQuery("Folder"),
  },
])(
  "matches original-rule answers and successful evidence for $name",
  ({ rules, facts, query, proof: checkProof = true }) => {
    const adapter = new NodeSqliteAdapter();
    try {
      const store = new SqliteFactStore(adapter);
      store.batch(facts, []);
      const capabilities = store.getCapabilities();
      const runtime = createSqlRuntime({
        compileProgram,
        specialize,
        deriveSemanticCacheIdentity,
        ...createRelationalLowering(),
        cacheMode: "both",
        adapter,
      });
      const policy = compileProgram({ rules, programId: "typed-runtime" });
      const reference = evaluateReference({ rules, facts, query, result: "bindings", limits });
      expect(reference.kind).toBe("success");
      if (reference.kind !== "success" || reference.answer.kind !== "bindings")
        throw Error("Expected reference bindings");
      const actual = runtime.evaluate({ policy, query, result: "bindings", capabilities });
      expect(actual.kind, JSON.stringify(actual)).toBe("success");
      if (actual.kind !== "success" || actual.answer.kind !== "bindings")
        throw Error("Expected bindings");
      expect(normalizeBindings(actual.answer.bindings)).toEqual(
        normalizeBindings(reference.answer.bindings),
      );
      if (!checkProof) return;
      expect(actual.answer.bindings.length).toBeGreaterThan(0);
      for (const bindings of actual.answer.bindings) {
        const boundQuery: Query = {
          ...query,
          terms: query.terms.map((term) => (term.kind === "variable" ? bindings[term.name] : term)),
        };
        const proof = runtime.evaluate({
          policy,
          query: boundQuery,
          result: "proof",
          capabilities,
        });
        expect(proof, JSON.stringify(proof)).toMatchObject({
          kind: "success",
          answer: { kind: "proof", value: true },
        });
        if (proof.kind !== "success" || proof.answer.kind !== "proof")
          throw Error("Expected proof");
        expect(proof.answer.incompleteReason).toBeUndefined();
        expect(proof.answer.evidence).not.toBeNull();
        expect(
          validateSuccessfulEvidence({
            rules,
            facts,
            query: boundQuery,
            evidence: proof.answer.evidence!,
            limits,
          }),
        ).toEqual({ kind: "valid", valid: true, issues: [] });
      }
    } finally {
      adapter.close();
    }
  },
);

it("separates cached invocation types, rebinds identities and observes changed policy and facts", () => {
  const adapter = new NodeSqliteAdapter();
  try {
    const store = new SqliteFactStore(adapter);
    store.batch(chainFacts, []);
    const capabilities = store.getCapabilities();
    const runtime = createSqlRuntime({
      compileProgram,
      specialize,
      deriveSemanticCacheIdentity,
      ...createRelationalLowering(),
      cacheMode: "both",
      adapter,
    });
    const policy = compileProgram({ rules: chainRules, programId: "typed-cache" });
    const check = (
      selectedPolicy: typeof policy,
      selectedActor: Fact["terms"][number],
      resource: Fact["terms"][number],
      expected: boolean,
    ) => {
      const query: Query = {
        name: "permission",
        terms: [selectedActor, constant("read"), resource],
      };
      expect(
        runtime.evaluate({ policy: selectedPolicy, query, result: "check", capabilities }),
      ).toMatchObject({ kind: "success", answer: { kind: "boolean", value: expected } });
    };
    check(policy, actor, document, true);
    check(policy, actor, folder, true);
    check(policy, identity("User", "bob"), document, false);
    check(policy, identity("Group", "alice"), document, false);
    const grant = chainFacts[2];
    store.delete(grant);
    check(policy, actor, document, false);
    store.insert(grant);
    check(policy, actor, document, true);
    const revised = compileProgram({
      rules: chainRules.slice(0, 2),
      programId: "typed-cache-revised",
    });
    check(revised, actor, document, false);
  } finally {
    adapter.close();
  }
});

it("falls back to complete coarse source when invocation shape growth exceeds its budget", () => {
  const rules = Array.from({ length: 257 }, (_, i) => inheritance(`Type${i}`, `Type${i + 1}`));
  const plan = source(rules, permissionQuery("Type0"));
  expect(plan.typeSpecialization).toBeUndefined();
  expect(plan.regions).toHaveLength(1);
  expect(
    plan.definitions.find((definition) => definition.predicate.name === "permission")?.clauses,
  ).toHaveLength(rules.length);
  expect(
    new Set(plan.provenance.map((origin) => origin.ruleIndex).filter((index) => index !== null)),
  ).toEqual(new Set(rules.map((_, index) => index)));
}, 60_000);

it("preserves public binding alternatives and source evidence through captured proof and request fact changes", () => {
  const adapter = new NodeSqliteAdapter();
  try {
    const store = new SqliteFactStore(adapter);
    const stored = [...chainFacts, fact("permission", actor, constant("read"), document)];
    store.batch(stored, []);
    const evaluation = createSqliteProgramEvaluation(
      { key: "typed-public", rules: chainRules },
      { adapter, getCapabilities: () => store.getCapabilities() },
    );
    const query = permissionQuery("Document");
    const bindings = evaluation.query(query);
    expect(bindings).toEqual(
      expect.arrayContaining([{ action: constant("read") }, { action: constant("write") }]),
    );
    expect(bindings).toHaveLength(2);
    const boundQuery: BoundQuery = {
      name: "permission",
      terms: [actor, constant("write"), document],
    };
    const captured = evaluation.captureBoundQuery(boundQuery);
    expect(captured.check()).toBe(true);
    const proof = captured.proof();
    expect(proof.evidence).not.toBeNull();
    if (proof.evidence === null) throw Error("Expected complete proof");
    expect(
      validateSuccessfulEvidence({
        rules: chainRules,
        facts: stored,
        query: boundQuery,
        evidence: proof.evidence.trace,
        limits,
      }),
    ).toEqual({ kind: "valid", valid: true, issues: [] });

    const writeGrant = chainFacts[3];
    store.delete(writeGrant);

    const options = { contextFacts: [writeGrant] };

    expect(evaluation.prove(boundQuery, options).evidence).toMatchObject({
      scope: "request",
    });
  } finally {
    adapter.close();
  }
}, 60_000);

it("preserves valid queries when unrelated maintained closure metadata cannot map to typed views", () => {
  const x = v("x"),
    y = v("y"),
    z = v("z");
  const rules: Rule[] = [
    ...chainRules,
    { head: { name: "reach", terms: [x, y] }, body: atom("edge", x, y) },
    { head: { name: "reach", terms: [x, y] }, body: and(atom("edge", x, z), atom("reach", z, y)) },
  ];
  const query = permissionQuery("Document");
  const plan = source(rules, query);
  expect(plan.recursionAnalysis).toBeDefined();
  expect(plan.typeSpecialization).toBeUndefined();
  const adapter = new NodeSqliteAdapter();
  try {
    const store = new SqliteFactStore(adapter);
    store.batch(chainFacts, []);
    const evaluation = createSqliteProgramEvaluation(
      { rules },
      { adapter, getCapabilities: () => store.getCapabilities() },
    );
    expect(evaluation.query(query)).toEqual(
      expect.arrayContaining([{ action: constant("read") }, { action: constant("write") }]),
    );
    const boundQuery = { name: "permission", terms: [actor, constant("read"), document] };
    const result = evaluation.prove(boundQuery);
    expect(result.evidence).not.toBeNull();
    if (result.evidence === null) throw Error("Expected complete proof");
    expect(
      validateSuccessfulEvidence({
        rules,
        facts: chainFacts,
        query: boundQuery,
        evidence: result.evidence.trace,
        limits,
      }).kind,
    ).toBe("valid");
  } finally {
    adapter.close();
  }
});

it("preserves negative dependency polarity when refining recursive invocation views", () => {
  const user = v("user", "User"),
    folder = v("folder", "Folder"),
    parent = v("parent", "Folder");
  const plan = source(
    [
      {
        head: { name: "permission", terms: [user, constant("read"), folder] },
        body: and(atom("seed", user, folder), {
          kind: "not",
          condition: atom("blocked", user, folder),
        }),
      },
      {
        head: { name: "permission", terms: [user, constant("read"), folder] },
        body: and(
          atom("parent", folder, parent),
          atom("permission", user, constant("read"), parent),
        ),
      },
      {
        head: { name: "permission", terms: [v("key", "ApiKey"), constant("read"), folder] },
        body: atom("token", v("key", "ApiKey"), folder),
      },
    ],
    { name: "permission", terms: [identity("User"), constant("read"), identity("Folder")] },
  );
  expect(
    plan.regions
      .flatMap((region) => region.externalDependencies)
      .some((dependency) => dependency.polarity === "negative"),
  ).toBe(true);
});
