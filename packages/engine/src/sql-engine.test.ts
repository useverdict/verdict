import { afterEach, describe, expect, it, vi } from "vitest";
import {
  createSqliteProgramEvaluation,
  createSqliteProgramEvaluationAsync,
  type RuntimeOptions,
} from "./sql-engine.js";
import { createQueryCompiler, createSqliteProgramPreparation } from "./internal.js";
import { withCompilerObserver } from "./planning/compiler-stages.js";
import type { SqlPlan } from "./planning/sql-plan.js";
import type { ProgramDefinition } from "./public-contract.js";
import type { Condition, Fact, Rule, Term } from "./types.js";
import { NodeSqliteAdapter } from "./store/node-adapter.js";
import { SqliteFactStore } from "./store/sqlite.js";
import { SqliteSplitFactStore } from "./store/sqlite-split.js";

import { validateSuccessfulEvidence } from "../../../test/test-fixtures/src/compiler/successful-evidence.js";

const REFERENCE_LIMITS = { maxIterations: 200, maxTuples: 20_000 };

const constant = (value: string | number | bigint | boolean) => ({
  kind: "constant" as const,
  value,
});
const x = { kind: "variable" as const, name: "x" };
const p = { name: "p", terms: [x] };
const rule = (name: string): Rule => ({
  head: p,
  body: { kind: "predicate", predicate: { name, terms: [x] } },
});
const cleanup: (() => void | Promise<void>)[] = [];
afterEach(async () => {
  for (const close of cleanup.splice(0)) await close();
  vi.restoreAllMocks();
});

const atom = (name: string, terms: Term[]): Condition => ({
  kind: "predicate",
  predicate: { name, terms },
});
const and = (...conditions: Condition[]): Condition => ({ kind: "and", conditions });
const actor = { kind: "variable" as const, name: "actor" };
const resource = { kind: "variable" as const, name: "resource" };
const action = { kind: "variable" as const, name: "action" };
const read = constant("read");

it("prunes forwarded literal actions in a wide policy while retaining the requested witness", async () => {
  const { store, capture, querySpy } = await fixture("split");
  const alice = constant("alice"),
    doc = constant("doc"),
    unknown = constant("unknown-action");
  const terms = [actor, action, resource];
  store.insert({ name: "shared_with", terms: [doc, alice, unknown] });
  store.insert({ name: "admin", terms: [alice] });
  const evaluation = capture({
    rules: [
      { head: { name: "allow", terms }, body: atom("permission", terms) },
      { head: { name: "permission", terms }, body: atom("shared_with", [resource, actor, action]) },
      ...Array.from({ length: 120 }, (_, i) => ({
        head: {
          name: "permission",
          terms: [actor, constant(i ? "action-" + i : "document.read"), resource],
        },
        body: and(atom("admin", [actor]), atom("document", [resource])),
      })),
    ],
  });
  store.insert({ name: "document", terms: [doc] });
  const query = { name: "allow", terms: [alice, unknown, doc] };
  for (const run of [
    () => expect(evaluation.check(query)).toBe(true),
    () => expect(evaluation.query(query)).toEqual([{}]),
    () => expect(evaluation.prove(query).result).toBe(true),
  ]) {
    querySpy.mockClear();
    run();
    expect(querySpy.mock.calls.map(([sql]) => sql).join("")).not.toMatch(
      /document\.read|action-\d+/,
    );
  }
  expect(evaluation.check({ ...query, terms: [alice, constant("document.read"), doc] })).toBe(true);
});

it("keeps a negated literal denial when another action supplies a literal class", async () => {
  const { store, capture } = await fixture("split");
  const alice = constant("alice"),
    doc = constant("doc"),
    destroy = constant("destroy");
  store.insert({ name: "admin", terms: [alice] });
  store.insert({ name: "protected", terms: [doc] });
  const terms = [actor, action, resource];
  const evaluation = capture({
    rules: [
      { head: { name: "allow", terms }, body: atom("admin", [actor]) },
      {
        head: { name: "allow", terms: [actor, read, resource] },
        body: atom("member", [actor, resource]),
      },
      {
        head: { name: "deny", terms: [actor, destroy, resource] },
        body: atom("protected", [resource]),
      },
      {
        head: { name: "authorize", terms },
        body: and(atom("allow", terms), { kind: "not", condition: atom("deny", terms) }),
      },
      { head: { name: "decision", terms }, body: atom("authorize", terms) },
    ],
  });
  for (const name of ["authorize", "decision"]) {
    const query = { name, terms: [alice, destroy, doc] };
    expect(evaluation.check(query)).toBe(false);
    expect(evaluation.prove(query).result).toBe(false);
  }
});

it("groups a wide policy with 130 live actions over a recursive CTE", async () => {
  const { store, capture } = await fixture("split");
  const alice = constant("alice"),
    doc = constant("doc");
  store.insert({ name: "member", terms: [alice, doc] });
  const actions = Array.from({ length: 130 }, (_, i) => constant("action-" + i));
  const policy = {
    rules: [
      {
        head: { name: "reach", terms: [actor, resource] },
        body: atom("member", [actor, resource]),
      },
      {
        head: { name: "reach", terms: [actor, resource] },
        body: and(atom("reach", [actor, x]), atom("edge", [x, resource])),
      },
      ...actions.map((value) => ({
        head: { name: "allow", terms: [actor, value, resource] },
        body: atom("reach", [actor, resource]),
      })),
    ],
  };
  const query = { name: "allow", terms: [alice, action, doc] };
  const compiler = createQueryCompiler(createSqliteProgramPreparation(policy), () =>
    store.getCapabilities(),
  );
  const [{ sql }] = compiler.compile(query, { parameterizedPositions: [1] }).statements;
  expect(sql).toContain("WITH RECURSIVE");
  expect(sql.match(/SELECT \* FROM \(\n/g)).toHaveLength(3);
  expect(() => capture(policy, undefined, 129).query(query)).toThrow(/compound limit/i);
  const rows = capture(policy).query(query);
  expect(rows).toHaveLength(130);
  expect(rows).toEqual(expect.arrayContaining(actions.map((action) => ({ action }))));
});

it("checks stored denials alongside rules with unbound action and resource", async () => {
  const { store, capture } = await fixture("split");
  const doc = constant("doc");
  const alice = constant("alice");
  const bob = constant("bob");
  for (const user of [alice, bob]) store.insert({ name: "member", terms: [user, doc] });
  store.insert({ name: "allow", terms: [alice, read, doc] });
  store.insert({ name: "deny", terms: [bob, read, doc] });
  const terms = [actor, action, resource];
  const evaluation = capture({
    rules: [
      {
        head: { name: "allow", terms: [actor, read, resource] },
        body: atom("member", [actor, resource]),
      },
      { head: { name: "deny", terms }, body: atom("suspended", [actor]) },
      {
        head: { name: "authorize", terms },
        body: and(atom("allow", terms), { kind: "not", condition: atom("deny", terms) }),
      },
    ],
  });
  for (const user of [alice, bob]) {
    const query = { name: "authorize", terms: [user, read, doc] };
    expect(evaluation.check(query)).toBe(user === alice);
    expect(evaluation.prove(query).result).toBe(user === alice);
  }
});

describe.each(["unified", "split"] as const)("%s public SQL bridge", (layout) => {
  it("applies mixed-type context denials to stored and request grants", async () => {
    const { store, capture } = await fixture(layout);
    const user = { kind: "identity" as const, type: "User", id: "alice" };
    const doc = { kind: "identity" as const, type: "Document", id: "same" };
    const stored = { ...doc, id: "stored" };
    const text = constant("same");
    const integer = constant(9223372036854775807n);
    for (const value of [doc, text, integer]) {
      store.insert({ name: "grant", terms: [user, value] });
      store.insert({ name: "active", terms: [value] });
    }
    store.insert({ name: "visible", terms: [user, stored] });
    store.insert({ name: "blocked", terms: [{ ...user, id: "other" }, doc] });
    const options = {
      contextFacts: [
        { name: "grant", terms: [user, doc] },
        { name: "blocked", terms: [user, text] },
      ],
    };
    const terms = [actor, resource];
    const visible = {
      head: { name: "visible", terms },
      body: and(atom("grant", terms), atom("active", [resource]), {
        kind: "not",
        condition: atom("blocked", terms),
      }),
    };
    const evaluation = capture({ rules: [visible, visible] });
    const queryAll = { name: "visible", terms: [user, resource] };
    expect(evaluation.query(queryAll)).toHaveLength(7);
    const rows = evaluation.query(queryAll, options);
    expect(rows).toHaveLength(5);
    expect(
      rows.filter((row) => row.resource.kind === "identity" && row.resource.id === "same"),
    ).toHaveLength(2);
    expect(
      rows.filter(
        (row) => row.resource.kind === "constant" && row.resource.value === integer.value,
      ),
    ).toHaveLength(2);
    expect(rows).toContainEqual({ resource: stored });
    expect(
      evaluation.query(queryAll, { contextFacts: [{ name: "blocked", terms: [user, doc] }] }),
    ).toEqual(
      expect.arrayContaining([{ resource: text }, { resource: integer }, { resource: stored }]),
    );
    expect(evaluation.query(queryAll, options)).toEqual(rows);
    for (const value of [doc, text, integer]) {
      const query = { name: "visible", terms: [user, value] };
      expect(evaluation.check(query, options)).toBe(value !== text);
      expect(evaluation.prove(query, options).result).toBe(value !== text);
    }
  });

  it("inherits permissions from context-only relations through specialized actions", async () => {
    const { capture } = await fixture(layout);
    const user = { kind: "identity" as const, type: "User", id: "u" };
    const org = { kind: "identity" as const, type: "Organisation", id: "o" };
    const instance = { kind: "identity" as const, type: "Instance", id: "i" };
    const member = constant("member");
    const parent = constant("organisation");
    const options = {
      contextFacts: [
        { name: "has_role", terms: [user, member, org] },
        { name: "has_relation", terms: [instance, parent, org] },
      ],
    };
    const who = { ...actor, qualifier: "User" };
    const organisation = { ...x, qualifier: "Organisation" };
    const item = { ...resource, qualifier: "Instance" };
    const evaluation = capture({
      rules: [
        ...[read, constant("write")].flatMap((verb) => [
          {
            head: { name: "permission", terms: [who, verb, organisation] },
            body: atom("has_role", [who, member, organisation]),
          },
          {
            head: { name: "permission", terms: [who, verb, item] },
            body: and(
              atom("has_relation", [item, parent, organisation]),
              atom("permission", [who, verb, organisation]),
            ),
          },
        ]),
        {
          head: { name: "allow", terms: [who, action, resource] },
          body: atom("permission", [who, action, resource]),
        },
      ],
    });
    for (const verb of [read, constant("write")]) {
      expect(evaluation.query({ name: "allow", terms: [user, verb, resource] }, options)).toEqual(
        expect.arrayContaining([{ resource: org }, { resource: instance }]),
      );
      const query = { name: "allow", terms: [user, verb, instance] };
      expect(evaluation.check(query, options)).toBe(true);
      expect(evaluation.prove(query, options).evidence).not.toBeNull();
      expect(
        evaluation.check({ ...query, terms: [{ ...user, id: "other" }, verb, instance] }, options),
      ).toBe(false);
    }
  });

  it("decodes local context identities and qualifier certificates without registry writes", async () => {
    const ephemeral = { kind: "identity" as const, type: "Ephemeral", id: "same" };
    const other = { kind: "identity" as const, type: "Other", id: "same" };
    const { store, capture } = await fixture(layout, [
      { name: "context", terms: [ephemeral] },
      { name: "context", terms: [other] },
    ]);
    const before = await store.getIdentityCodecSnapshot();
    const qualified = { kind: "variable" as const, name: "x", qualifier: "Ephemeral" };
    const evaluation = capture({
      rules: [
        {
          head: { name: "local", terms: [qualified] },
          body: { kind: "predicate", predicate: { name: "context", terms: [qualified] } },
        },
      ],
    });
    expect(await evaluation.query({ name: "local", terms: [qualified] })).toEqual([
      { x: ephemeral },
    ]);

    expect((await evaluation.prove({ name: "local", terms: [ephemeral] })).evidence).not.toBeNull();
    expect(await evaluation.check({ name: "local", terms: [other] })).toBe(false);
    expect(await store.getIdentityCodecSnapshot()).toEqual(before);
  });

  it("recompiles absent identity qualifiers after first persistence without schema changes", async () => {
    const { store, capture, querySpy } = await fixture(layout);
    await store.insert({ name: "source", terms: [constant("same")] });
    const qualified = { kind: "variable" as const, name: "x", qualifier: "NewType" };
    const identity = { kind: "identity" as const, type: "NewType", id: "same" };
    const evaluation = capture({
      rules: [
        {
          head: { name: "typed", terms: [qualified] },
          body: { kind: "predicate", predicate: { name: "source", terms: [qualified] } },
        },
      ],
    });
    const query = { name: "typed", terms: [identity] };
    const before = await store.getCapabilities();
    expect(await evaluation.check(query)).toBe(false);
    const absentSql = querySpy.mock.calls.at(-1)![0];
    await store.insert({ name: "source", terms: [identity] });
    expect((await store.getCapabilities()).schemaRevision).toBe(before.schemaRevision);
    expect(await evaluation.check(query)).toBe(true);
    expect(querySpy.mock.calls.at(-1)![0]).not.toBe(absentSql);
    expect(await evaluation.query({ name: "typed", terms: [qualified] })).toEqual([
      { x: identity },
    ]);
  });

  it("discards transaction-local code assumptions after caller rollback", async () => {
    const { store, capture } = await fixture(layout);
    await store.insert({ name: "source", terms: [constant("same")] });
    const qualified = { kind: "variable" as const, name: "x", qualifier: "Transient" };
    const identity = { kind: "identity" as const, type: "Transient", id: "same" };
    const evaluation = capture({
      rules: [
        {
          head: { name: "typed", terms: [qualified] },
          body: { kind: "predicate", predicate: { name: "source", terms: [qualified] } },
        },
      ],
    });
    const query = { name: "typed", terms: [identity] };
    const before = await store.getIdentityCodecSnapshot();
    expect(() =>
      (store as SqliteFactStore | SqliteSplitFactStore).transaction(() => {
        (store as SqliteFactStore | SqliteSplitFactStore).batchWithinTransaction(
          [{ name: "source", terms: [identity] }],
          [],
        );
        expect(evaluation.check(query)).toBe(true);
        throw Error("caller rollback");
      }),
    ).toThrow("caller rollback");
    expect(await store.getIdentityCodecSnapshot()).toEqual(before);
    await store.insert({ name: "source", terms: [{ ...identity, type: "Replacement" }] });
    expect(await evaluation.check(query)).toBe(false);
    await store.insert({ name: "source", terms: [identity] });
    expect(await evaluation.check(query)).toBe(true);
  });

  it("uses resource-first for recursive checks and complete source proofs", async () => {
    const { store, capture, querySpy } = await fixture(layout);
    const actor = { kind: "variable" as const, name: "actor" };
    const node = { kind: "variable" as const, name: "node" };
    const next = { kind: "variable" as const, name: "next" };
    const permission = { name: "permission", terms: [actor, node] };
    const rules: Rule[] = [
      {
        head: permission,
        body: { kind: "predicate", predicate: { name: "grant", terms: [actor, node] } },
      },
      {
        head: permission,
        body: {
          kind: "and",
          conditions: [
            { kind: "predicate", predicate: { name: "parent", terms: [node, next] } },
            { kind: "predicate", predicate: { name: "permission", terms: [actor, next] } },
          ],
        },
      },
    ];
    await store.insert({ name: "parent", terms: [constant("doc"), constant("folder")] });
    await store.insert({ name: "grant", terms: [constant("alice"), constant("folder")] });
    await store.getCapabilities();
    const evaluation = capture({ rules });
    const query = { name: "permission", terms: [constant("alice"), constant("doc")] };
    querySpy.mockClear();
    expect(await evaluation.check(query)).toBe(true);
    expect(querySpy.mock.calls).toHaveLength(1);
    expect(querySpy.mock.calls[0][0]).toContain("WITH RECURSIVE");
    expect(querySpy.mock.calls[0][0]).toContain("verdict_walk_0");
    querySpy.mockClear();
    const proof = await evaluation.prove(query);
    expect(proof.result).toBe(true);
    expect(proof.evidence).not.toBeNull();
    expect(querySpy.mock.calls).toHaveLength(1);
    expect(querySpy.mock.calls[0][0]).toContain("verdict_walk_0");
    if (proof.evidence === null) throw Error("Expected complete source proof");
    expect(
      validateSuccessfulEvidence({
        rules,
        facts: [
          { name: "parent", terms: [constant("doc"), constant("folder")] },
          { name: "grant", terms: [constant("alice"), constant("folder")] },
        ],
        query,
        evidence: proof.evidence.trace,
        limits: REFERENCE_LIMITS,
      }).kind,
    ).toBe("valid");
  });
  it("evaluates temporal grants and enumeration against the current clock", async () => {
    const { store, capture } = await fixture(layout);
    let now = 100;
    const actor = { kind: "identity" as const, type: "User", id: "alice" };
    const resource = { kind: "identity" as const, type: "Document", id: "doc" };
    const r = { kind: "variable" as const, name: "resource" };
    const end = { kind: "variable" as const, name: "end" };
    const time = { kind: "runtime" as const, name: "current_unix_time" as const };
    await store.insert({ name: "expires_at", terms: [resource, constant(102)] });
    const evaluation = capture({
      rules: [
        {
          head: { name: "allow", terms: [actor, constant("read"), r] },
          body: {
            kind: "and",
            conditions: [
              { kind: "predicate", predicate: { name: "expires_at", terms: [r, end] } },
              { kind: "predicate", predicate: { name: "lt", terms: [time, end] } },
            ],
          },
        },
      ],
    });
    const query = { name: "allow", terms: [actor, constant("read"), resource] };
    for (now of [100, 102, 103, 101]) {
      const options = { runtimeBindings: { current_unix_time: constant(now) } };
      expect(await evaluation.check(query, options)).toBe(now < 102);
      expect(await evaluation.check(query, options)).toBe(now < 102);
      expect(
        await evaluation.query({ ...query, terms: [actor, constant("read"), r] }, options),
      ).toEqual(now < 102 ? [{ resource }] : []);
      expect(evaluation.runtimeDependencies(query)).toEqual(["current_unix_time"]);
      expect((await evaluation.prove(query, options)).result).toBe(now < 102);
    }
  });

  it("uses one supplied value for repeated runtime terms", async () => {
    const { store, capture } = await fixture(layout);
    // Stored clock-shaped data must not add another timestamp to engine context.
    await store.insert({ name: "verdict_runtime_current_unix_time", terms: [constant(999)] });
    const time = { kind: "runtime" as const, name: "current_unix_time" as const };
    const evaluation = capture({
      rules: [
        {
          head: { name: "same_time", terms: [x] },
          body: {
            kind: "and",
            conditions: [
              { kind: "predicate", predicate: { name: "eq", terms: [x, time] } },
              { kind: "predicate", predicate: { name: "eq", terms: [time, time] } },
            ],
          },
        },
      ],
    });
    expect(
      await evaluation.query(
        { name: "same_time", terms: [x] },
        { runtimeBindings: { current_unix_time: constant(100) } },
      ),
    ).toEqual([{ x: constant(100) }]);
  });

  it("binds current query values when reusing equality plans", async () => {
    const { capture } = await fixture(layout);
    const evaluation = capture({ rules: [] });
    for (const value of [
      constant("read"),
      constant("write"),
      constant(9223372036854775807n),
      constant(9223372036854775806n),
      { kind: "identity" as const, type: "User", id: "a" },
      { kind: "identity" as const, type: "User", id: "b" },
    ]) {
      expect(await evaluation.query({ name: "eq", terms: [x, value] })).toEqual([{ x: value }]);
    }
  });

  it("applies primitive policy and query qualifiers to values", async () => {
    const { store, capture } = await fixture(layout);
    const qualified = { kind: "variable" as const, name: "x", qualifier: "int" };
    const evaluation = capture({
      rules: [
        {
          head: { name: "typed", terms: [qualified] },
          body: { kind: "predicate", predicate: { name: "source", terms: [qualified] } },
        },
      ],
    });
    for (const term of [
      constant(7),
      constant(9223372036854775807n),
      constant("7"),
      constant(true),
      { kind: "identity" as const, type: "User", id: "7" },
    ]) {
      await store.insert({ name: "source", terms: [term] });
      expect(await evaluation.check({ name: "typed", terms: [term] })).toBe(
        term.kind === "constant" &&
          (typeof term.value === "number" || typeof term.value === "bigint"),
      );
    }
    const queried = await evaluation.query({ name: "source", terms: [qualified] });
    expect(queried).toMatchObject(
      expect.arrayContaining([{ x: constant(7) }, { x: constant(9223372036854775807n) }]),
    );
    expect(queried).toHaveLength(2);
  });

  it("certifies delayed aliases through recursive equality rules", async () => {
    const { store, capture } = await fixture(layout);
    const y = { kind: "variable" as const, name: "y" };
    const atom = (name: string, terms: typeof p.terms) => ({
      kind: "predicate" as const,
      predicate: { name, terms },
    });
    const rules: Rule[] = [
      { head: { name: "recursive", terms: [x] }, body: atom("seed", [x]) },
      {
        head: { name: "recursive", terms: [x] },
        body: { kind: "and", conditions: [atom("eq", [x, y]), atom("recursive", [y])] },
      },
      { head: p, body: { kind: "and", conditions: [atom("eq", [x, y]), atom("recursive", [y])] } },
    ];
    const fact = { name: "seed", terms: [constant("read")] };
    await store.insert(fact);
    const query = { name: "p", terms: [constant("read")] };
    const proof = await capture({ rules }).prove(query);
    expect(proof).toMatchObject({ result: true, evidence: {} });
    if (proof.evidence === null) throw Error("Expected complete proof");
    expect(
      validateSuccessfulEvidence({
        rules,
        facts: [fact],
        query,
        evidence: proof.evidence.trace,
        limits: REFERENCE_LIMITS,
      }),
    ).toEqual({ kind: "valid", valid: true, issues: [] });
  });

  it("keeps adjacent large int64 facts distinct through query and proof JSON", async () => {
    const { store, capture } = await fixture(layout);
    const high = 9223372036854775807n;
    const evaluation = capture({
      rules: [
        rule("stored"),
        {
          head: { name: "below", terms: [x] },
          body: {
            kind: "and",
            conditions: [
              { kind: "predicate", predicate: { name: "stored", terms: [x] } },
              { kind: "predicate", predicate: { name: "lt", terms: [x, constant(high)] } },
            ],
          },
        },
      ],
    });
    await store.insert({ name: "stored", terms: [constant(high)] });
    await store.insert({ name: "stored", terms: [constant(high - 1n)] });
    const answer = await evaluation.query({ name: "p", terms: [x] });
    expect(answer).toMatchObject(
      expect.arrayContaining([{ x: constant(high) }, { x: constant(high - 1n) }]),
    );
    expect(await evaluation.query({ name: "below", terms: [x] })).toEqual([
      { x: constant(high - 1n) },
    ]);

    const proof = await evaluation.prove({ name: "p", terms: [constant(high)] });
    expect(proof.result).toBe(true);
    expect(proof.evidence).not.toBeNull();
    if (proof.evidence !== null)
      expect(proof.evidence.trace.nodes.map((node) => node.claim)).toContainEqual({
        kind: "fact",
        factId: null,
        fact: { name: "stored", terms: [constant(high)] },
      });
  });
  it.each(layout === "split" ? [0, 1, 2, 3, 4] : [0, 1, 2, 3])(
    "checks a bound predicate of arity %s with proof from one statement",
    async (arity) => {
      const { store, capture, querySpy } = await fixture(layout);
      const actor = { kind: "identity" as const, type: "User", id: "alice" };
      const resource = { kind: "identity" as const, type: "Document", id: "report" };
      const action = constant("read");
      const fact = { name: "member", terms: [actor] };
      const terms = [actor, action, resource, constant(true)].slice(0, arity);
      const query = { name: "selected", terms };
      const rules: Rule[] = [
        {
          head: {
            name: "selected",
            terms: arity === 0 ? [] : [{ kind: "variable", name: "who" }, ...terms.slice(1)],
          },
          body: {
            kind: "predicate",
            predicate: {
              name: "member",
              terms: [arity === 0 ? actor : { kind: "variable", name: "who" }],
            },
          },
        },
      ];
      await store.insert(fact);
      const evaluation = capture({ rules, key: "policy-1" });
      await store.getCapabilities();
      expect(await evaluation.check(query)).toBe(true);
      querySpy.mockClear();

      const result = await evaluation.prove(query);
      expect(result).toMatchObject({
        result: true,
        evidence: {
          trace: {
            nodes: expect.arrayContaining([
              expect.objectContaining({
                claim: expect.objectContaining({ kind: "fact", fact: fact }),
              }),
            ]),
          },
        },
        context: { programId: "policy-1", query: query },
      });
      expect(querySpy).toHaveBeenCalledTimes(1);
      expect(querySpy.mock.calls[0][0]).toContain("proof_steps");
      expect(querySpy.mock.calls[0][0]).not.toMatch(/support_(?:pool|batch|reach)/);
      if (result.evidence === null) throw Error("Expected complete proof");
      expect(
        validateSuccessfulEvidence({
          rules,
          facts: [fact],
          query,
          evidence: result.evidence.trace,
          limits: REFERENCE_LIMITS,
        }),
      ).toEqual({ kind: "valid", valid: true, issues: [] });
      query.terms[0] = constant("changed");
      expect(result.context.query.terms).toEqual(arity === 0 ? [] : [actor, ...terms.slice(1)]);
    },
  );

  it.each(["read", "write"])(
    "retains the %s source rule and bindings in a shared permission join",
    async (actionName) => {
      const { store, capture, querySpy } = await fixture(layout);
      const actor = { kind: "identity" as const, type: "User", id: "alice" };
      const resource = { kind: "identity" as const, type: "Document", id: "doc" };
      const fact = { name: "has_role", terms: [actor, constant("viewer"), resource] };
      const rules: Rule[] = ["read", "write"].map((action, index) => {
        const who = { kind: "variable" as const, name: `who${index}` };
        const doc = { kind: "variable" as const, name: `doc${index}` };
        return {
          head: { name: "allow", terms: [who, constant(action), doc] },
          body: {
            kind: "predicate",
            predicate: { name: "has_role", terms: [who, constant("viewer"), doc] },
          },
        };
      });
      await store.insert(fact);
      await store.getCapabilities();
      querySpy.mockClear();
      const query = { name: "allow", terms: [actor, constant(actionName), resource] };
      const result = await capture({ rules }).prove(query);
      expect(result).toMatchObject({
        result: true,
        evidence: {
          trace: {
            nodes: expect.arrayContaining([
              expect.objectContaining({
                claim: expect.objectContaining({ kind: "fact", fact: fact }),
              }),
            ]),
          },
        },
      });
      expect(querySpy).toHaveBeenCalledTimes(1);
      if (result.evidence === null) throw Error("Expected grouped proof");
      const ruleIndex = actionName === "read" ? 0 : 1;
      expect(
        result.evidence.trace.nodes.find((node) => node.claim.kind === "rule")?.claim,
      ).toMatchObject({
        ruleIndex,
        bindings: { [`who${ruleIndex}`]: actor, [`doc${ruleIndex}`]: resource },
      });
      expect(
        validateSuccessfulEvidence({
          rules,
          facts: [fact],
          query,
          evidence: result.evidence.trace,
          limits: REFERENCE_LIMITS,
        }),
      ).toEqual({ kind: "valid", valid: true, issues: [] });
    },
  );

  it("selects a finite recursive proof and returns no evidence for a non-match", async () => {
    const { store, capture, querySpy } = await fixture(layout);
    const x = { kind: "variable" as const, name: "x" };
    const y = { kind: "variable" as const, name: "y" };
    const z = { kind: "variable" as const, name: "z" };
    const a = constant("a"),
      b = constant("b"),
      c = constant("c"),
      missing = constant("missing");
    const rules: Rule[] = [
      {
        head: { name: "path", terms: [x, y] },
        body: { kind: "predicate", predicate: { name: "edge", terms: [x, y] } },
      },
      {
        head: { name: "path", terms: [x, z] },
        body: {
          kind: "and",
          conditions: [
            { kind: "predicate", predicate: { name: "edge", terms: [x, y] } },
            { kind: "predicate", predicate: { name: "path", terms: [y, z] } },
          ],
        },
      },
    ];
    const facts = [
      { name: "edge", terms: [a, b] },
      { name: "edge", terms: [b, c] },
      { name: "edge", terms: [c, a] },
    ];
    for (const fact of facts) await store.insert(fact);
    const evaluation = capture({ rules });
    const query = { name: "path", terms: [a, c] };
    await store.getCapabilities();
    querySpy.mockClear();
    const result = await evaluation.prove(query);
    expect(querySpy).toHaveBeenCalledTimes(1);
    expect(result).toMatchObject({
      result: true,
      context: { query, executionScope: { kind: "statement" } },
      evidence: { trace: expect.any(Object) },
    });
    if (result.evidence === null) throw Error("Expected complete proof");
    expect(
      validateSuccessfulEvidence({
        rules,
        facts,
        query,
        evidence: result.evidence.trace,
        limits: REFERENCE_LIMITS,
      }),
    ).toEqual({ kind: "valid", valid: true, issues: [] });

    querySpy.mockClear();
    const denied = await evaluation.prove({
      name: "path",
      terms: [a, missing],
    });
    expect(querySpy).toHaveBeenCalledTimes(1);
    expect(denied).toMatchObject({
      result: false,
      evidence: null,
      reason: "The query has no matching derivation.",
    });
  });

  it("records a grounded direct absence needed by a successful negated rule", async () => {
    const { store, capture } = await fixture(layout);
    const who = { kind: "variable" as const, name: "who" };
    const actor = { kind: "identity" as const, type: "User", id: "alice" };
    const resource = { kind: "identity" as const, type: "Document", id: "report" };
    const action = constant("read");
    const member = { name: "member", terms: [actor] };
    const blocked = { name: "blocked", terms: [actor] };
    const rules: Rule[] = [
      {
        head: { name: "allow", terms: [who, action, resource] },
        body: {
          kind: "and",
          conditions: [
            { kind: "predicate", predicate: { name: "member", terms: [who] } },
            {
              kind: "not",
              condition: { kind: "predicate", predicate: { name: "blocked", terms: [who] } },
            },
          ],
        },
      },
    ];
    await store.insert(member);
    const evaluation = capture({ rules });
    const result = await evaluation.prove({
      name: "allow",
      terms: [actor, action, resource],
    });
    expect(result).toMatchObject({
      result: true,
      evidence: {
        trace: {
          nodes: expect.arrayContaining([
            expect.objectContaining({
              claim: expect.objectContaining({ kind: "fact", fact: member }),
            }),
            expect.objectContaining({
              claim: expect.objectContaining({ kind: "absence", query: blocked }),
            }),
          ]),
        },
      },
    });
    if (result.evidence === null) throw Error("Expected complete proof");
    expect(
      result.evidence.trace.nodes.find((node) => node.claim.kind === "rule")?.sourceId,
    ).toMatch(/^source:/);
    expect(result.evidence.trace.nodes.find((node) => node.claim.kind === "not")?.sourceId).toMatch(
      /^source:/,
    );
  });

  it("certifies a bodyless rule without inventing fact claims", async () => {
    const { capture } = await fixture(layout);
    const query = { name: "allow", terms: [constant("alice"), constant("read"), constant("doc")] };
    const rules: Rule[] = [{ head: query }];
    const result = await capture({ rules }).prove(query);
    expect(result).toMatchObject({ result: true, evidence: { trace: expect.any(Object) } });
    if (result.evidence === null) throw Error("Expected complete proof");
    expect(
      validateSuccessfulEvidence({
        rules,
        facts: [],
        query,
        evidence: result.evidence.trace,
        limits: REFERENCE_LIMITS,
      }),
    ).toEqual({ kind: "valid", valid: true, issues: [] });
  });

  it("selects a finite proof through mutually recursive rules", async () => {
    const { store, capture } = await fixture(layout);
    const x = { kind: "variable" as const, name: "x" };
    const actor = constant("alice"),
      action = constant("read"),
      resource = constant("doc");
    const facts = [{ name: "seed", terms: [actor] }];
    const rules: Rule[] = [
      {
        head: { name: "a", terms: [x] },
        body: { kind: "predicate", predicate: { name: "seed", terms: [x] } },
      },
      {
        head: { name: "a", terms: [x] },
        body: { kind: "predicate", predicate: { name: "b", terms: [x] } },
      },
      {
        head: { name: "b", terms: [x] },
        body: { kind: "predicate", predicate: { name: "a", terms: [x] } },
      },
      {
        head: { name: "allow", terms: [x, action, resource] },
        body: { kind: "predicate", predicate: { name: "b", terms: [x] } },
      },
    ];
    await store.insert(facts[0]);
    const query = { name: "allow", terms: [actor, action, resource] };
    const result = await capture({ rules }).prove(query);
    expect(result).toMatchObject({
      result: true,
      evidence: {
        trace: {
          nodes: expect.arrayContaining(
            facts.map((fact) =>
              expect.objectContaining({ claim: expect.objectContaining({ kind: "fact", fact }) }),
            ),
          ),
        },
      },
    });
    if (result.evidence === null) throw Error("Expected complete proof");
    expect(
      validateSuccessfulEvidence({
        rules,
        facts,
        query,
        evidence: result.evidence.trace,
        limits: REFERENCE_LIMITS,
      }),
    ).toEqual({ kind: "valid", valid: true, issues: [] });
  });

  it.each(["derived", "compound", "existential"] as const)(
    "certifies %s negation with a coarse no-match claim",
    async (shape) => {
      const { store, capture } = await fixture(layout);
      const x = { kind: "variable" as const, name: "x" };
      const actor = constant("alice"),
        action = constant("read"),
        resource = constant("doc");
      const rules: Rule[] = [
        {
          head: { name: "blocked", terms: [x] },
          body: { kind: "predicate", predicate: { name: "ban", terms: [x] } },
        },
        {
          head: { name: "allow", terms: [x, action, resource] },
          body: {
            kind: "and",
            conditions: [
              { kind: "predicate", predicate: { name: "member", terms: [x] } },
              {
                kind: "not",
                condition:
                  shape === "derived"
                    ? { kind: "predicate", predicate: { name: "blocked", terms: [x] } }
                    : shape === "existential"
                      ? {
                          kind: "predicate",
                          predicate: {
                            name: "ban",
                            terms: [x, { kind: "variable", name: "reason" }],
                          },
                        }
                      : {
                          kind: "and",
                          conditions: [
                            { kind: "predicate", predicate: { name: "member", terms: [x] } },
                            { kind: "predicate", predicate: { name: "ban", terms: [x] } },
                          ],
                        },
              },
            ],
          },
        },
      ];
      await store.insert({ name: "member", terms: [actor] });
      const result = await capture({ rules }).prove({
        name: "allow",
        terms: [actor, action, resource],
      });
      expect(result).toMatchObject({
        result: true,
        evidence: { trace: expect.any(Object) },
      });
      if (result.evidence === null) throw Error("Expected complete proof");
      const claim = result.evidence.trace.nodes.find((node) => node.claim.kind === "no-match");
      expect(claim?.claim).toEqual({ kind: "no-match", bindings: { x: actor } });
      expect(claim?.supports).toEqual([]);
      expect(claim?.sourceId).toMatch(/^source:/);
    },
  );

  it("certifies a joined OR route against the independent proof checker", async () => {
    const { store, capture } = await fixture(layout);
    const who = { kind: "variable" as const, name: "who" };
    const team = { kind: "variable" as const, name: "team" };
    const resource = { kind: "variable" as const, name: "resource" };
    const alice = { kind: "identity" as const, type: "User", id: "alice" };
    const doc = { kind: "identity" as const, type: "Document", id: "report" };
    const group = { kind: "identity" as const, type: "Team", id: "editors" };
    const action = constant("read");
    const facts = [
      { name: "member", terms: [alice, group] },
      { name: "team_resource", terms: [group, doc] },
    ];
    const rules: Rule[] = [
      {
        head: { name: "allow", terms: [who, action, resource] },
        body: {
          kind: "or",
          conditions: [
            {
              kind: "and",
              conditions: [
                { kind: "predicate", predicate: { name: "member", terms: [who, team] } },
                {
                  kind: "predicate",
                  predicate: { name: "team_resource", terms: [team, resource] },
                },
              ],
            },
            { kind: "predicate", predicate: { name: "owner", terms: [who, resource] } },
          ],
        },
      },
    ];
    for (const fact of facts) await store.insert(fact);
    const query = { name: "allow", terms: [alice, action, doc] };
    const result = await capture({ rules }).prove(query);
    expect(result).toMatchObject({
      result: true,
      evidence: {
        trace: {
          nodes: expect.arrayContaining(
            facts.map((fact) =>
              expect.objectContaining({ claim: expect.objectContaining({ kind: "fact", fact }) }),
            ),
          ),
        },
      },
    });
    if (result.evidence === null) throw Error("Expected complete proof");
    expect(
      validateSuccessfulEvidence({
        rules,
        facts,
        query,
        evidence: result.evidence.trace,
        limits: REFERENCE_LIMITS,
      }),
    ).toEqual({ kind: "valid", valid: true, issues: [] });
  });

  it("distinguishes stored allow facts, derived allows, and typed identity values", async () => {
    const { store, capture } = await fixture(layout);
    const who = { kind: "variable" as const, name: "who" };
    const alice = { kind: "identity" as const, type: "User", id: "alice" };
    const action = constant("read"),
      resource = constant("doc");
    const stored = { name: "allow", terms: [alice, action, resource] };
    const source = { name: "member", terms: [alice] };
    const query = { name: "allow", terms: [alice, action, resource] };
    const rules: Rule[] = [
      {
        head: { name: "allow", terms: [who, action, resource] },
        body: { kind: "predicate", predicate: { name: "member", terms: [who] } },
      },
    ];
    await store.insert(stored);
    await store.insert(source);
    const evaluation = capture({ rules });
    const direct = await evaluation.prove(query);
    expect(direct).toMatchObject({
      result: true,
      evidence: {
        trace: {
          nodes: expect.arrayContaining([
            expect.objectContaining({
              claim: expect.objectContaining({ kind: "fact", fact: stored }),
            }),
          ]),
        },
      },
    });
    if (direct.evidence === null) throw Error("Expected stored proof");
    expect(
      validateSuccessfulEvidence({
        rules,
        facts: [stored, source],
        query,
        evidence: direct.evidence.trace,
        limits: REFERENCE_LIMITS,
      }),
    ).toEqual({ kind: "valid", valid: true, issues: [] });
    await store.delete(stored);
    const derived = await evaluation.prove(query);
    expect(derived).toMatchObject({
      result: true,
      evidence: {
        trace: {
          nodes: expect.arrayContaining([
            expect.objectContaining({
              claim: expect.objectContaining({ kind: "fact", fact: source }),
            }),
          ]),
        },
      },
    });
    if (derived.evidence === null) throw Error("Expected derived proof");
    expect(
      validateSuccessfulEvidence({
        rules,
        facts: [source],
        query,
        evidence: derived.evidence.trace,
        limits: REFERENCE_LIMITS,
      }),
    ).toEqual({ kind: "valid", valid: true, issues: [] });
    expect(
      await evaluation.prove({
        name: "allow",
        terms: [constant("alice"), action, resource],
      }),
    ).toMatchObject({ result: false, evidence: null });
  });

  it("returns a direct stored proof with a one-term compound limit", async () => {
    const { capture, querySpy, store } = await fixture(layout);
    const query = { name: "allow", terms: [constant("alice"), constant("read"), constant("doc")] };
    await store.insert(query);
    const evaluation = capture({ rules: [] }, undefined, 1);
    await store.getCapabilities();
    querySpy.mockClear();
    const result = await evaluation.prove(query);
    expect(result).toMatchObject({
      result: true,
      evidence: {
        trace: {
          nodes: expect.arrayContaining([
            expect.objectContaining({
              claim: expect.objectContaining({ kind: "fact", fact: query }),
            }),
          ]),
        },
      },
    });
    expect(querySpy).toHaveBeenCalledTimes(1);
  });
  it("keeps the Boolean decision when proof decoding fails", async () => {
    const { capture, querySpy, store } = await fixture(layout);
    const query = { name: "allow", terms: [constant("alice"), constant("read"), constant("doc")] };
    await store.insert(query);
    const evaluation = capture({ rules: [] });
    await store.getCapabilities();
    querySpy.mockClear();
    querySpy.mockImplementationOnce((() => [{ proof_steps: "invalid" }]) as never);
    const result = await evaluation.prove(query);
    expect(result).toMatchObject({
      result: true,
      evidence: null,
      reason: expect.stringContaining("proof"),
    });
    expect(querySpy).toHaveBeenCalledTimes(1);
  });
  it("keeps stored facts additive and raw derived rows tagged through public query modes", async () => {
    const { store, capture, querySpy } = await fixture(layout);
    const direct = constant("direct");
    const derived = { kind: "identity" as const, type: "User", id: "same" };
    await store.insert({ name: "p", terms: [direct] });
    await store.insert({ name: "source", terms: [derived] });
    const evaluation = capture({ rules: [rule("source"), rule("source")] });
    await store.getCapabilities();
    querySpy.mockClear();
    expect(await evaluation.check({ name: "p", terms: [direct] })).toBe(true);
    expect(querySpy).toHaveBeenCalledTimes(1);
    querySpy.mockClear();
    expect(await evaluation.query(p)).toEqual(
      expect.arrayContaining([{ x: direct }, { x: derived }]),
    );
    expect(querySpy).toHaveBeenCalledTimes(1);
    const derivedOnly = capture({ rules: [rule("source"), rule("source")] });
    await store.delete({ name: "p", terms: [direct] });
    expect(await derivedOnly.query(p)).toEqual([{ x: derived }, { x: derived }]);
  });

  it("captures independent policy snapshots even when keys and mutable inputs are reused", async () => {
    const { store, capture } = await fixture(layout);
    await store.insert({ name: "source", terms: [constant("yes")] });
    const sourceRule = rule("source");
    const input = { rules: [sourceRule], key: "reused" };
    const original = capture(input);
    if (sourceRule.body?.kind !== "predicate") throw Error("Expected predicate");
    sourceRule.body.predicate.name = "missing";
    const replacement = capture(input);
    input.rules.splice(0);
    const query = { name: "p", terms: [constant("yes")] };
    expect(await original.check(query)).toBe(true);
    expect(await replacement.check(query)).toBe(false);
    expect(await capture({ rules: [rule("source")] }).check(query)).toBe(true);
    expect(await capture({ rules: [] }).check(query)).toBe(false);
  });

  it("refreshes layout capabilities and observes fact changes without replacing the policy", async () => {
    const { store, capture } = await fixture(layout);
    const evaluation = capture({ rules: [rule("source")] });
    const fact = { name: "source", terms: [constant("yes")] };
    const query = { name: "p", terms: fact.terms };
    expect(await evaluation.check(query)).toBe(false);
    await store.insert(fact);
    expect(await evaluation.check(query)).toBe(true);
    await store.delete(fact);
    expect(await evaluation.check(query)).toBe(false);
  });

  it("preserves execution failure classification instead of returning denial", async () => {
    const { store, capture, querySpy } = await fixture(layout);
    const evaluation = capture({ rules: [] });
    await store.getCapabilities();
    const cause = Error("adapter unavailable");
    querySpy.mockImplementationOnce(() => {
      throw cause;
    });
    await expect(
      Promise.resolve().then(() => evaluation.query({ name: "p", terms: [constant("no")] })),
    ).rejects.toMatchObject({
      kind: "execution-error",
      code: "sql-query-failed",
      reason: "adapter unavailable",
      message: "adapter unavailable",
      cause,
    });
  });
});

it.each(["sync", "async"] as const)(
  "classifies %s capability discovery failures for check, query and prove",
  async (mode) => {
    const cause = Error("capabilities unavailable");
    const adapter = { query: vi.fn() };
    const source = {
      adapter,
      getCapabilities:
        mode === "sync"
          ? () => {
              throw cause;
            }
          : () => Promise.reject(cause),
    };
    const evaluation =
      mode === "sync"
        ? createSqliteProgramEvaluation({ rules: [] }, source as never)
        : createSqliteProgramEvaluationAsync({ rules: [] }, source as never);
    const query = { name: "p", terms: [constant("no")] };

    for (const operation of ["check", "query", "prove"] as const)
      await expect(
        Promise.resolve().then(() => evaluation[operation](query)),
      ).rejects.toMatchObject({
        kind: "execution-error",
        code: "capability-discovery-failed",
        reason: "capabilities unavailable",
        message: "capabilities unavailable",
        cause,
      });
    expect(adapter.query).not.toHaveBeenCalled();
  },
);

it.each(["sync", "async"] as const)("rejects invalid %s facade cache limits at capture", (mode) => {
  const source = {
    adapter: { query: () => [] },
    getCapabilities: () => (mode === "sync" ? ({} as never) : Promise.resolve({} as never)),
  };
  const capture =
    mode === "sync"
      ? () =>
          createSqliteProgramEvaluation({ rules: [] }, source as never, {
            cache: { maxSqlBytes: Number.NaN },
          })
      : () =>
          createSqliteProgramEvaluationAsync({ rules: [] }, source as never, {
            cache: { maxSqlBytes: Number.NaN },
          });

  expect(capture).toThrow(/maxSqlBytes.*nonnegative safe integer/);
});

it.each(["sync", "async"] as const)(
  "rejects reserved comparison heads during %s policy capture",
  (mode) => {
    const adapter = { query: vi.fn(() => []) };
    const getCapabilities = vi.fn(() =>
      mode === "sync" ? ({} as never) : Promise.resolve({} as never),
    );
    const policy: ProgramDefinition = {
      rules: [{ head: { name: "eq", terms: [constant(1), constant(1)] } }],
    };
    const capture = () =>
      mode === "sync"
        ? createSqliteProgramEvaluation(policy, { adapter, getCapabilities } as never)
        : createSqliteProgramEvaluationAsync(policy, { adapter, getCapabilities } as never);

    expect(capture).toThrowError(
      expect.objectContaining({
        kind: "invalid",
        code: "reserved-head",
        reason: "Comparison names cannot be defined by rules.",
        diagnostics: [
          {
            code: "reserved-head",
            reason: "Comparison names cannot be defined by rules.",
            nodeIds: ["clause:0"],
          },
        ],
      }),
    );
    expect(adapter.query).not.toHaveBeenCalled();
    expect(getCapabilities).not.toHaveBeenCalled();
  },
);

/** Observes evaluation SQL separately from real store capability discovery. */
async function fixture(layout: "unified" | "split", contextFacts: readonly Fact[] = []) {
  const adapter = new NodeSqliteAdapter();
  cleanup.push(() => adapter.clearStatementCache());
  const store =
    layout === "split" ? new SqliteSplitFactStore(adapter) : new SqliteFactStore(adapter);
  const evaluationAdapter = {
    query: vi.fn((sql: string, ...params: unknown[]) => adapter.query(sql, ...params)),
  };
  return {
    adapter,
    store,
    querySpy: evaluationAdapter.query,
    capture: (policy: ProgramDefinition, options?: RuntimeOptions, maxCompoundTerms?: number) =>
      createSqliteProgramEvaluation(
        policy,
        {
          adapter: evaluationAdapter,
          getCapabilities: () => {
            const capabilities = { ...store.getCapabilities(), contextFacts };
            return maxCompoundTerms === undefined
              ? capabilities
              : { ...capabilities, limits: { ...capabilities.limits, maxCompoundTerms } };
          },
        },
        options,
      ),
  };
}

it("partitions SQLite identity-ordering validation rows before decoding proof payloads", () => {
  const adapter = new NodeSqliteAdapter(":memory:");
  try {
    const store = new SqliteSplitFactStore(adapter);
    store.insert({ name: "seed", terms: [constant(7)] });
    const query = { name: "positive", terms: [] };
    const evaluation = createSqliteProgramEvaluation(
      {
        key: "identity-ordering-validation",
        rules: [
          {
            head: query,
            body: {
              kind: "and",
              conditions: [
                { kind: "predicate", predicate: { name: "seed", terms: [x] } },
                { kind: "predicate", predicate: { name: "gt", terms: [x, constant(0)] } },
              ],
            },
          },
        ],
      },
      { adapter, getCapabilities: () => store.getCapabilities() },
    );
    let selected: SqlPlan | undefined;
    const proof = withCompilerObserver(
      {
        enter() {},
        exit() {},
        artifact(stage, value) {
          if (stage === "lowering.sql-plan") selected = value as SqlPlan;
        },
      },
      () => evaluation.prove(query),
    );
    expect(proof.result).toBe(true);
    expect(proof.evidence).not.toBeNull();
    const validation = selected?.validation;
    expect(validation).toEqual({
      markerColumn: "invalid_identity_operand",
      markerIndex: 0,
      payloadIndices: [1],
      rowWidth: 2,
    });
    expect(selected?.body).toMatchObject({
      op: "compound",
      arms: [
        {
          body: {
            block: { projection: [{ name: "invalid_identity_operand" }, { name: "proof_steps" }] },
          },
        },
        {
          body: {
            block: { projection: [{ name: "invalid_identity_operand" }, { name: "proof_steps" }] },
          },
        },
      ],
    });

    store.insert({ name: "seed", terms: [{ kind: "identity", type: "User", id: "alice" }] });
    expect(() => evaluation.check(query)).toThrow();
  } finally {
    adapter.close();
  }
});
