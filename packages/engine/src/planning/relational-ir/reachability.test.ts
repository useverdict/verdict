import {
  withCompilerObserver,
  withSqliteRenderAttempt,
  type CompilerStageStatus,
  type SelectedLoweringArtifacts,
} from "../compiler-stages.js";
import { NodeSqliteAdapter } from "../../store/node-adapter.js";
import { SqliteFactStore } from "../../store/sqlite.js";
import { SqliteSplitFactStore } from "../../store/sqlite-split.js";
import { createSqlRuntime } from "../experiments/execute.js";
import { evaluateReference } from "../../../../../test/test-fixtures/src/compiler/reference-evaluator.js";
import { f, p, identity } from "../../testing/ast.js";

import { createRelationalLowering } from "../experiments/relational.js";
import type { StoreCapabilities } from "../experiments/contracts.js";
import { expect, it, vi } from "vitest";
import { validateGroundEvidence } from "../../../../../test/test-fixtures/src/compiler/ground-evidence.js";
import { validateSuccessfulEvidence } from "../../../../../test/test-fixtures/src/compiler/successful-evidence.js";
import { renderSqlite } from "./sqlite.js";
import { compileProgram, specialize, deriveSemanticCacheIdentity } from "../goal-ir/index.js";
import { specializeSource, specializeExecutionSource } from "../goal-ir/specialize.js";
import { constant } from "../../types.js";
import type { Condition, Rule, Fact, Query } from "../../types.js";
import { lowerRelational } from "./lower.js";
import { verifyRelational } from "./verify.js";
import type {
  AuthorizationReachabilityStrategy,
  Operator,
  RelationalPlan,
  SuccessfulTrace,
} from "./types.js";

const v = (name: string) => ({ kind: "variable" as const, name });
const atom = (name: string, ...terms: Rule["head"]["terms"]): Condition => ({
  kind: "predicate",
  predicate: { name, terms },
});
const and = (...conditions: Condition[]): Condition => ({ kind: "and", conditions });
const head = { name: "permission", terms: [v("actor"), v("node")] };
const rules: Rule[] = [
  { head, body: atom("grant", ...head.terms) },
  {
    head,
    body: and(atom("parent", v("node"), v("next")), atom("permission", v("actor"), v("next"))),
  },
];
function plan(
  multiple = false,
  result: "check" | "proof" | "bindings" = "check",
  normalize = false,
) {
  const query = multiple
    ? { name: "entry", terms: [] }
    : { name: "permission", terms: [constant("alice"), constant("doc")] };
  const source = specializeSource(
    compileProgram({
      programId: "relational-reachability",
      rules: [
        ...rules.map((rule, index) =>
          normalize && index === 1
            ? {
                ...rule,
                body: and(
                  atom("parent", v("node"), v("next")),
                  atom("eq", v("next"), v("alias")),
                  atom("permission", v("actor"), v("alias")),
                ),
              }
            : rule,
        ),
        ...(multiple
          ? [
              {
                head: query,
                body: and(atom("requests", ...head.terms), atom("permission", ...head.terms)),
              },
            ]
          : []),
      ],
    }),
    { query, result },
  );
  if (source.kind !== "ok") throw Error(source.reason);
  const execution = specializeExecutionSource(source.plan);
  if (execution.kind !== "ok") throw Error(execution.reason);
  return execution.plan;
}
function operators(plan: RelationalPlan): Operator[] {
  const found = new Map<string, Operator>();
  const visit = (op: Operator) => {
    if (found.has(op.id)) return;
    found.set(op.id, op);
    if ("input" in op) visit(op.input);
    if ("left" in op) {
      visit(op.left);
      visit(op.right);
    }
    if ("inner" in op) visit(op.inner);
    if (op.kind === "union") op.inputs.forEach(visit);
  };
  visit(plan.root);
  plan.definitions.forEach((d) => visit(d.input));
  return [...found.values()];
}
it.each([false, true])("isolates invocation state after demand rewriting (%s)", (multiple) => {
  const semantic = plan(multiple);
  const relational = lowerRelational(semantic, "typed-set", "resource-first-v1");
  const checks = operators(relational).filter((op) => op.kind === "reachability-check");
  expect(checks.length).toBeGreaterThan(0);
  for (const check of checks) {
    expect(check.invocation.mode).toBe(multiple ? "keyed" : "fixed");
    expect(check.invocation.key).toHaveLength(2);
    expect(check.stateKey).toHaveLength(multiple ? 3 : 1);
    expect(check.edges).toHaveLength(1);
    expect(check.terminals).toHaveLength(2);
  }
  expect(verifyRelational(relational)).toEqual([]);
});
it("keeps baseline and public bags on their established path", () => {
  const semantic = plan();
  expect(operators(lowerRelational(semantic)).some((op) => op.kind === "reachability-check")).toBe(
    false,
  );
  expect(
    operators(lowerRelational(semantic, "public-bag", "resource-first-v1")).some(
      (op) => op.kind === "reachability-check",
    ),
  ).toBe(false);
  expect(
    operators(lowerRelational(plan(false, "bindings"), "typed-set", "resource-first-v1")).some(
      (op) => op.kind === "reachability-check",
    ),
  ).toBe(false);
});

it("rejects missing invocation keys, incompatible output columns and detached witnesses", () => {
  const relational = lowerRelational(plan(), "typed-set", "resource-first-v1");
  const check = operators(relational).find((op) => op.kind === "reachability-check")!;
  if (check.kind !== "reachability-check") throw Error("Expected reachability");
  for (const corrupted of [
    { ...check, invocation: { ...check.invocation, key: check.invocation.key.slice(1) } },
    { ...check, columns: check.columns.slice(1) },
    {
      ...check,
      columns: check.columns.map((column) => ({
        ...column,
        type: { kind: "constant" as const, valueType: "string" as const },
      })),
    },
    { ...check, origins: ["detached-call"] },
    {
      ...check,
      edges: check.edges.map((edge) => ({
        ...edge,
        witness: { ...edge.witness, clause: "detached-clause" },
      })),
    },
  ]) {
    expect(
      verifyRelational({ ...relational, root: corrupted }).map((error) => error.code),
    ).toContain("reachability-contract");
  }
});

it.each([false, true])(
  "preserves complete original Proof routes without retaining a recovery-only closure (%s)",
  (normalize) => {
    const semantic = plan(false, "proof", normalize);
    const baseline = lowerRelational(semantic);
    const relational = lowerRelational(semantic, "typed-set", "resource-first-v1");
    // Source namespaces and prepared execution routes do not change the original evidence recipe.
    const sourceOperator = (input: Operator): Operator => {
      const base = { ...input, id: input.id.replace(/^proof-source:/, "") };
      if (input.kind === "join")
        return {
          ...base,
          kind: "join",
          left: sourceOperator(input.left),
          right: sourceOperator(input.right),
        };
      if (input.kind === "union")
        return { ...base, kind: "union", inputs: input.inputs.map(sourceOperator) };
      if (input.kind === "anti")
        return {
          ...base,
          kind: "anti",
          input: sourceOperator(input.input),
          inner: sourceOperator(input.inner),
          correlation: input.correlation,
        };
      if ("input" in input) return { ...base, input: sourceOperator(input.input) } as Operator;
      return base;
    };
    const sourceRecipe = (trace: SuccessfulTrace) => ({
      nodes: trace.nodes,
      root: trace.root,
      batches: trace.batches.map((batch) => ({ ...batch, input: sourceOperator(batch.input) })),
      groups: trace.groups?.map((group) => ({
        ...group,
        batch: { ...group.batch, input: sourceOperator(group.batch.input) },
      })),
    });
    expect(relational.reachabilitySource?.proof).toBeDefined();
    expect(sourceRecipe(relational.reachabilitySource!.proof!)).toEqual(
      sourceRecipe(baseline.checkWithProof!),
    );
    const source = semantic.authorizationReachability!.candidates[0];
    expect(relational.definitions.some((definition) => definition.id === source.definition)).toBe(
      false,
    );
    expect(
      relational.definitions
        .filter((definition) => definition.region !== null)
        .map((definition) => definition.id),
    ).toEqual([]);
    expect(verifyRelational(relational)).toEqual([]);
  },
);

const capabilities: StoreCapabilities = {
  identityCodec: { encoding: "compact-v1", allocationVersion: 1, nextCode: 16, entries: [] },
  key: "reachability-test",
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
  limits: { maxParameters: 32766, maxCompoundTerms: 500, maxSqlBytes: 1_000_000 },
};
it.each(["check", "proof"] as const)(
  "separates cache identities and renders %s traversal",
  (result) => {
    const baseline = createRelationalLowering();
    const selected = createRelationalLowering("B0", {
      authorizationReachability: "resource-first-v1",
      verifyPlan: true,
    });
    const semantic = plan(false, result);
    expect(selected.deriveSqlCacheIdentity(semantic, capabilities)).not.toEqual(
      baseline.deriveSqlCacheIdentity(semantic, capabilities),
    );
    const identities = (["check", "proof", "bindings"] as const).map((kind) =>
      selected.deriveSqlCacheIdentity(plan(false, kind), capabilities),
    );
    expect(new Set(identities.map((identity) => JSON.stringify(identity))).size).toBe(3);
    const execution = selected.lower(semantic, capabilities);
    const reference = baseline.lower(semantic, capabilities);
    expect(execution.kind).toBe("ok");
    if (execution.kind !== "ok" || reference.kind !== "ok")
      throw Error("Expected baseline fallback");
    expect(execution.executable.strategy.rejectedGuards).toEqual([]);
    expect(execution.executable.sql).toContain("reachability_0_walk");
    expect(execution.executable.sql).not.toContain("fixedpoint_");
    const rendered = renderSqlite(
      lowerRelational(semantic, "typed-set", "resource-first-v1"),
      capabilities,
    );
    const walk = rendered.cteGraph.nodes.find((node) => node.kind === "reachability-walk")!;
    expect(rendered.cteGraph.edges).toContainEqual({ from: walk.name, to: walk.name });
    const names = new Set(rendered.cteGraph.nodes.map((node) => node.name));
    for (const edge of rendered.cteGraph.edges) {
      expect(names.has(edge.from) && names.has(edge.to)).toBe(true);
    }
  },
);

it.each(["join", "alternative", "anti"] as const)(
  "keeps a generic caller and residual %s alongside an isolated call",
  (residual) => {
    const fixed = atom("permission", constant("alice"), constant("doc"));
    const generic = atom("permission", v("other"), constant("doc"));
    const guard = atom("enabled", constant("doc"));
    const tail: Condition =
      residual === "alternative"
        ? { kind: "or", conditions: [generic, guard] }
        : residual === "anti"
          ? and(generic, { kind: "not", condition: atom("blocked", constant("doc")) })
          : and(generic, guard);
    const query = { name: "entry", terms: [] };
    const source = specializeSource(
      compileProgram({
        programId: "mixed",
        rules: [...rules, { head: query, body: and(fixed, tail) }],
      }),
      { query, result: "check" },
    );
    if (source.kind !== "ok") throw Error(source.reason);
    const outcome = specializeExecutionSource(source.plan);
    if (outcome.kind !== "ok") throw Error(outcome.reason);
    const lowered = lowerRelational(outcome.plan, "typed-set", "resource-first-v1");
    const ops = operators(lowered);
    expect(ops.some((op) => op.kind === "reachability-check")).toBe(true);
    expect(lowered.definitions.some((definition) => definition.region !== null)).toBe(true);
    expect(ops.some((op) => op.kind === (residual === "alternative" ? "union" : residual))).toBe(
      true,
    );
    expect(verifyRelational(lowered)).toEqual([]);
    for (const [, Store] of layouts) {
      const facts = [
        f("grant", constant("alice"), constant("root")),
        f("parent", constant("doc"), constant("root")),
        f("grant", constant("bob"), constant("doc")),
        f("enabled", constant("doc")),
        f("blocked", constant("other")),
      ];
      const fixture = runtimeFixture(
        Store,
        [...rules, { head: query, body: and(fixed, tail) }],
        facts,
      );
      try {
        fixture.check(query, true);
        expect(fixture.executions[0].strategy.rejectedGuards).toEqual([]);
        expect(fixture.executions[0].sql).toContain("fixedpoint_");
        if (residual === "anti") {
          const blocked = f("blocked", constant("doc"));
          facts.push(blocked);
          fixture.store.insert(blocked);
          fixture.check(query, false);
        }
      } finally {
        fixture.adapter.close();
      }
    }
  },
);

it("retains a shared source call when one invocation path is unbound", () => {
  const query = { name: "entry", terms: [] };
  const source = specializeSource(
    compileProgram({
      programId: "shared-call",
      rules: [
        ...rules,
        { head: { name: "wrapper", terms: head.terms }, body: atom("permission", ...head.terms) },
        {
          head: query,
          body: and(
            atom("wrapper", constant("alice"), constant("doc")),
            atom("wrapper", v("other"), constant("doc")),
          ),
        },
      ],
    }),
    { query, result: "check" },
  );
  if (source.kind !== "ok") throw Error(source.reason);
  const execution = specializeExecutionSource(source.plan);
  if (execution.kind !== "ok") throw Error(execution.reason);
  const invocations = execution.plan.authorizationReachability!.invocations;
  expect(invocations.map((invocation) => invocation.kind)).toEqual(["bound", "fallback"]);
  expect(
    operators(lowerRelational(execution.plan, "typed-set", "resource-first-v1")).some(
      (op) => op.kind === "reachability-check",
    ),
  ).toBe(false);
});

it("does not accept source descriptors as live membership definitions", () => {
  const relational = lowerRelational(plan(false, "proof"), "typed-set", "resource-first-v1");
  const source = relational.reachabilitySource!.definitions.find(
    (definition) => definition.region !== null,
  )!;
  const root: Operator = {
    id: "corrupt-reference",
    kind: "reference",
    definition: source.id,
    columns: source.columns,
    demand: null,
    specialization: null,
    origins: [relational.semantic.root],
    semantics: "set",
  };
  expect(verifyRelational({ ...relational, root }).map((error) => error.code)).toContain(
    "missing-definition",
  );
});

function runtimeFixture(
  Store: typeof SqliteFactStore | typeof SqliteSplitFactStore,
  policyRules: Rule[],
  facts: Fact[],
  caps?: (value: StoreCapabilities) => StoreCapabilities,
  strategy: AuthorizationReachabilityStrategy = "resource-first-v1",
) {
  const adapter = new NodeSqliteAdapter();
  const store = new Store(adapter);
  store.batch(facts, []);
  const capabilities = caps ? caps(store.getCapabilities()) : store.getCapabilities();
  const lowering = createRelationalLowering("B0", {
    authorizationReachability: strategy,
    verifyPlan: true,
  });
  const executions: Extract<ReturnType<typeof lowering.lower>, { kind: "ok" }>["executable"][] = [];
  const runtime = createSqlRuntime({
    compileProgram,
    specialize,
    deriveSemanticCacheIdentity,
    ...lowering,
    lower: (plan, caps) => {
      const result = lowering.lower(plan, caps);
      if (result.kind === "ok") executions.push(result.executable);
      return result;
    },
    cacheMode: "both",
    adapter,
  });
  const policy = compileProgram({ programId: "traversal-execution", rules: policyRules });
  return {
    adapter,
    store,
    executions,
    check(query: Query, expected: boolean) {
      const oracle = evaluateReference({
        rules: policyRules,
        facts,
        query,
        result: "check",
        limits: { maxIterations: 200, maxTuples: 20_000 },
      });
      expect(oracle).toMatchObject({
        kind: "success",
        answer: { kind: "boolean", value: expected },
      });
      expect(runtime.evaluate({ policy, query, result: "check", capabilities })).toMatchObject({
        kind: "success",
        answer: { kind: "boolean", value: expected },
      });
    },
    runtime,
    policy,
    capabilities,
  };
}
const layouts = [
  ["unified", SqliteFactStore],
  ["split", SqliteSplitFactStore],
] as const;
it("keeps a terminal anti-probe local to its derived grant route", () => {
  const [seed, step] = rules;
  const graphRules: Rule[] = [
    {
      ...seed,
      body: and(seed.body!, { kind: "not", condition: atom("blocked", v("actor")) }),
    },
    step,
  ];
  const fixture = runtimeFixture(SqliteSplitFactStore, graphRules, [
    f("parent", constant("doc"), constant("root")),
    f("grant", constant("alice"), constant("root")),
    f("grant", constant("bob"), constant("root")),
    f("blocked", constant("alice")),
    f("blocked", constant("bob")),
    f("permission", constant("alice"), constant("root")),
  ]);
  try {
    fixture.check(p("permission", constant("alice"), constant("doc")), true);
    const sql = fixture.executions.at(-1)!.sql;
    expect(sql).toContain('"direct_reachability_walk"');
    expect(sql).toContain('NOT EXISTS (SELECT 1 FROM "fact_blocked_1"');
    fixture.check(p("permission", constant("bob"), constant("doc")), false);
  } finally {
    fixture.adapter.close();
  }
});

it("shares disjunctive walk state only for the same fixed seed origin", () => {
  const graphRules: Rule[] = [
    ...rules,
    {
      head: { name: "either_actor", terms: [v("left"), v("right"), v("node")] },
      body: {
        kind: "or",
        conditions: [
          atom("permission", v("left"), v("node")),
          atom("permission", v("right"), v("node")),
        ],
      },
    },
    {
      head: { name: "either_node", terms: [v("actor"), v("left"), v("right")] },
      body: {
        kind: "or",
        conditions: [
          atom("permission", v("actor"), v("left")),
          atom("permission", v("actor"), v("right")),
        ],
      },
    },
  ];
  const fixture = runtimeFixture(SqliteSplitFactStore, graphRules, [
    f("parent", constant("doc"), constant("root")),
    f("grant", constant("alice"), constant("root")),
  ]);
  try {
    fixture.check(p("either_actor", constant("bob"), constant("alice"), constant("doc")), true);
    expect(fixture.executions.at(-1)!.sql).toContain('"direct_reachability_walk"');
    fixture.check(p("either_actor", constant("bob"), constant("carol"), constant("doc")), false);

    fixture.check(p("either_node", constant("alice"), constant("doc"), constant("doc")), true);
    const distinct = fixture.executions.at(-1)!.sql;
    expect(distinct).toContain('"reachability_0_walk"');
    expect(distinct).toContain('"reachability_1_walk"');
    fixture.check(p("either_node", constant("alice"), constant("missing"), constant("doc")), true);
    fixture.check(
      p("either_node", constant("alice"), constant("missing"), constant("missing")),
      false,
    );
  } finally {
    fixture.adapter.close();
  }
});

it.each(layouts)("%s keeps distinct fixed input origins isolated after rebinding", (_, Store) => {
  const graphRules: Rule[] = [
    ...rules,
    {
      head: { name: "joint", terms: [v("left"), v("right"), v("node")] },
      body: and(
        atom("permission", v("left"), v("node")),
        atom("permission", v("right"), v("node")),
      ),
    },
  ];
  const facts = [
    f("parent", constant("doc"), constant("root")),
    f("grant", constant("alice"), constant("root")),
  ];
  const fixture = runtimeFixture(Store, graphRules, facts);
  try {
    for (const [left, right, expected] of [
      ["alice", "alice", true],
      ["alice", "bob", false],
      ["bob", "alice", false],
      ["alice", "alice", true],
    ] as const) {
      const query = { name: "joint", terms: [constant(left), constant(right), constant("doc")] };
      fixture.check(query, expected);
      const outcome = fixture.runtime.evaluate({
        policy: fixture.policy,
        query,
        result: "proof",
        capabilities: fixture.capabilities,
      });
      expect(outcome).toMatchObject({
        kind: "success",
        answer: { kind: "proof", value: expected },
      });
      if (expected && outcome.kind === "success" && outcome.answer.kind === "proof")
        expect(
          validateSuccessfulEvidence({
            rules: graphRules,
            facts,
            query,
            evidence: outcome.answer.evidence!,
            limits: { maxIterations: 200, maxTuples: 20_000 },
          }).kind,
        ).toBe("valid");
    }
  } finally {
    fixture.adapter.close();
  }
});
it.each(
  layouts.flatMap(([layout, Store]) =>
    (["resource-first-v1", "actor-first-v1"] as const).map(
      (direction) => [layout, direction, Store] as const,
    ),
  ),
)(
  "%s executes typed traversal (%s) and rebinds cached start/context values",
  (_layout, direction, Store) => {
    const c = constant;
    const graphRules: Rule[] = [
      ...rules,
      {
        head,
        body: and(
          atom("owned_parent", v("actor"), v("node"), v("next")),
          atom("permission", v("actor"), v("next")),
        ),
      },
      {
        head: { name: "parent", terms: [v("node"), v("next")] },
        body: atom("shortcut", v("node"), v("next")),
      },
      { head: { name: "grant", terms: head.terms }, body: atom("delegated", ...head.terms) },
    ];
    const facts = [
      f("grant", c("alice"), c("root")),
      f("parent", c("direct"), c("root")),
      ...Array.from({ length: 12 }, (_, index) =>
        f("parent", c(`deep${index}`), c(index === 11 ? "root" : `deep${index + 1}`)),
      ),
      f("parent", c("disconnected"), c("orphan")),
      f("parent", c("multi"), c("orphan")),
      f("parent", c("multi"), c("root")),
      f("parent", c("diamond"), c("left")),
      f("parent", c("diamond"), c("right")),
      f("parent", c("left"), c("root")),
      f("parent", c("right"), c("root")),
      f("parent", c("duplicate"), c("root")),
      f("shortcut", c("duplicate"), c("root")),
      f("parent", c("cycle"), c("cycle2")),
      f("parent", c("cycle2"), c("cycle")),
      f("parent", c("cycle2"), c("root")),
      f("parent", c("closed"), c("closed2")),
      f("parent", c("closed2"), c("closed")),
      f("shortcut", c("derived"), c("root")),
      f("delegated", c("alice"), c("delegated")),
      f("permission", c("alice"), c("stored")),
      f("parent", c("stored-child"), c("stored")),
      f("owned_parent", c("bob"), c("bob-only"), c("root")),
      f("owned_parent", c("alice"), c("alice-only"), c("root")),
      f("parent", c(1), c("root")),
      f("parent", identity("Folder", "same"), c("root")),
    ];
    const fixture = runtimeFixture(Store, graphRules, facts, undefined, direction);
    try {
      for (const [node, expected] of [
        ["root", true],
        ["direct", true],
        ["deep0", true],
        ["disconnected", false],
        ["multi", true],
        ["diamond", true],
        ["duplicate", true],
        ["cycle", true],
        ["closed", false],
        ["missing", false],
        ["derived", true],
        ["delegated", true],
        ["stored-child", true],
        ["bob-only", false],
        ["alice-only", true],
      ] as const)
        fixture.check(p("permission", c("alice"), c(node)), expected);
      fixture.check(p("permission", c("bob"), c("direct")), false);
      fixture.check(p("permission", c("alice"), c("direct")), true);
      expect(fixture.executions).toHaveLength(1);
      for (const [node, expected] of [
        [c(1), true],
        [c("1"), false],
        [identity("Folder", "same"), true],
        [identity("File", "same"), false],
        [c("same"), false],
      ] as const)
        fixture.check(p("permission", c("alice"), node), expected);
      for (const execution of fixture.executions) {
        expect(execution.strategy.rejectedGuards).toEqual([]);
        expect(execution.strategy.recursion).toContain(direction);
        expect(execution.sql).toContain("_walk");
        if (direction === "actor-first-v1")
          expect(execution.sql).not.toContain("direct_reachability_walk");
        expect(execution.sql).not.toContain("fixedpoint_");
      }
    } finally {
      fixture.adapter.close();
    }
  },
);
it.each(
  layouts.flatMap(([layout, Store]) =>
    (["resource-first-v1", "actor-first-v1"] as const).map(
      (direction) => [layout, direction, Store] as const,
    ),
  ),
)("%s isolates keyed invocation context and start nodes (%s)", (_layout, direction, Store) => {
  const query = p("entry");
  const policyRules = [
    ...rules,
    { head: query, body: and(atom("requests", ...head.terms), atom("permission", ...head.terms)) },
  ];
  const facts = [
    f("grant", constant("alice"), constant("root")),
    f("parent", constant("good"), constant("root")),
    f("requests", constant("alice"), constant("bad")),
    f("requests", constant("bob"), constant("good")),
  ];
  const fixture = runtimeFixture(Store, policyRules, facts, undefined, direction);
  try {
    fixture.check(query, false);
    const request = f("requests", constant("alice"), constant("good"));
    facts.push(request);
    fixture.store.insert(request);
    fixture.check(query, true);
    expect(fixture.executions).toHaveLength(1);
    expect(fixture.executions[0].strategy.rejectedGuards).toEqual([]);
    expect(fixture.executions[0].strategy.recursion).toContain(direction);
  } finally {
    fixture.adapter.close();
  }
});

it.each([
  ["parameters", { limits: { ...capabilities.limits, maxParameters: 1 } }],
  ["compound arms", { limits: { ...capabilities.limits, maxCompoundTerms: 1 } }],
  [
    "recursive references",
    { recursiveCte: { ...capabilities.recursiveCte, maxRecursiveReferences: 0 } },
  ],
  ["recursive support", { recursiveCte: { ...capabilities.recursiveCte, supported: false } }],
] as const)("preserves the baseline diagnostic when %s cannot execute", (_label, restriction) => {
  const restricted = { ...capabilities, ...restriction };
  const baseline = createRelationalLowering().lower(plan(), restricted);
  const selected = createRelationalLowering("B0", {
    authorizationReachability: "resource-first-v1",
    verifyPlan: true,
  }).lower(plan(), restricted);
  expect(baseline.kind).toBe("unsupported");
  expect(selected).toEqual(baseline);
});

it.each(
  layouts.flatMap(([layout, Store]) =>
    ["bodyless-terminal", "actor-only-terminal", "unbound-edge-from"].map((shape) => ({
      layout,
      Store,
      shape,
    })),
  ),
)(
  "$layout retains grounded Check/Proof when graph projection is unavailable ($shape)",
  ({ Store, shape }) => {
    const c = constant;
    const policyRules: Rule[] =
      shape === "unbound-edge-from"
        ? [
            rules[0],
            {
              head,
              body: and(atom("anchor", v("next")), atom("permission", v("actor"), v("next"))),
            },
          ]
        : [
            {
              head,
              ...(shape === "actor-only-terminal" ? { body: atom("enabled", v("actor")) } : {}),
            },
            rules[1],
          ];
    const facts = [
      f("enabled", c("alice")),
      f("anchor", c("root")),
      f("grant", c("alice"), c("root")),
    ];
    const fixture = runtimeFixture(Store, policyRules, facts);
    try {
      expect(fixture.policy.diagnostics).toEqual([]);
      const query = p("permission", c("alice"), c("doc"));
      const baselineLowering = createRelationalLowering("B0", { verifyPlan: true });
      const baselineRuntime = createSqlRuntime({
        compileProgram,
        specialize,
        deriveSemanticCacheIdentity,
        ...baselineLowering,
        cacheMode: "both",
        adapter: fixture.adapter,
      });
      for (const result of ["check", "proof"] as const) {
        const input = { policy: fixture.policy, query, result, capabilities: fixture.capabilities };
        const semantic = specialize(fixture.policy, { query, result }, fixture.capabilities);
        if (semantic.kind !== "ok") throw Error(semantic.reason);
        const baseline = baselineLowering.lower(semantic.plan, fixture.capabilities);
        if (result === "proof") {
          expect(baseline).toMatchObject({ kind: "invalid", code: "missing-column" });
          expect(fixture.runtime.evaluate(input)).toEqual(baselineRuntime.evaluate(input));
          continue;
        }
        expect(baseline.kind, JSON.stringify(baseline)).toBe("ok");
        const expected = baselineRuntime.evaluate(input);
        expect(expected).toMatchObject({ kind: "success", answer: { value: true } });
        const actual = fixture.runtime.evaluate(input);
        expect(actual, JSON.stringify(actual)).toMatchObject({
          kind: "success",
          answer: { value: true },
        });
        const execution = fixture.executions.at(-1)!;
        expect(execution.sql).toBe(baseline.kind === "ok" ? baseline.executable.sql : "");
        expect(execution.strategy.rejectedGuards.map((guard) => guard.diagnostic.code)).toEqual([
          "reachability-projection",
        ]);
      }
    } finally {
      fixture.adapter.close();
    }
  },
);

it("retries baseline SQL when a valid traversal exceeds the SQL byte limit", () => {
  const wideRules = [
    ...Array.from({ length: 30 }, (_, index) => ({
      head,
      body: atom(`grant${index}`, ...head.terms),
    })),
    rules[1],
  ];
  const fixture = runtimeFixture(
    SqliteSplitFactStore,
    wideRules,
    Array.from({ length: 30 }, (_, index) =>
      f(`grant${index}`, constant("alice"), constant("root")),
    ),
  );
  try {
    const sourceCapabilities = { ...fixture.store.getCapabilities(), limits: capabilities.limits };
    const query = p("permission", constant("alice"), constant("doc"));
    const specialized = specialize(fixture.policy, { query, result: "check" }, sourceCapabilities);
    if (specialized.kind !== "ok") throw Error(specialized.reason);
    const baseline = createRelationalLowering().lower(specialized.plan, sourceCapabilities);
    const selected = createRelationalLowering("B0", {
      authorizationReachability: "resource-first-v1",
      verifyPlan: true,
    });
    if (baseline.kind !== "ok") throw Error(baseline.reason);
    const restricted = {
      ...sourceCapabilities,
      limits: {
        ...capabilities.limits,
        maxSqlBytes: new TextEncoder().encode(baseline.executable.sql).byteLength,
      },
    };
    const publications: SelectedLoweringArtifacts[] = [];
    const probeAnalysis: CompilerStageStatus[] = [];
    let initial: unknown;
    const fallback = withCompilerObserver(
      {
        enter() {},
        exit(stage, status) {
          if (stage === "lowering.relation-probe-analysis") probeAnalysis.push(status);
        },
        artifact(stage, value) {
          if (stage === "lowering.relational") initial = value;
        },
        selectedLowering(actual) {
          publications.push(actual);
        },
      },
      () => selected.lower(specialized.plan, restricted),
    );
    expect(probeAnalysis.at(-1)).toBe("reused");
    expect(publications).toHaveLength(1);
    expect(publications[0].relational).not.toBe(initial);
    expect(publications[0].renderAttempt).toBe(1);
    expect(publications[0].physical.kind).toBe("available");
    if (fallback.kind === "ok") {
      expect(publications[0].executable.output).toBe(fallback.executable.output);
      expect(publications[0].executable.trace).toBe(fallback.executable.trace);
    }
    const baselineRendered = renderSqlite(lowerRelational(specialized.plan), restricted);
    let attempts = 0;
    const custom = createRelationalLowering("B0", {
      authorizationReachability: "resource-first-v1",
      rendering: {
        identity: "scoped-custom-no-selector",
        render(...args) {
          return attempts++ === 0 ? renderSqlite(...args) : baselineRendered;
        },
      },
    });
    const customPublications: SelectedLoweringArtifacts[] = [];
    const customResult = withCompilerObserver(
      {
        enter() {},
        exit() {},
        selectedLowering(actual) {
          customPublications.push(actual);
        },
      },
      () => custom.lower(specialized.plan, restricted),
    );
    expect(customResult.kind).toBe("ok");
    expect(attempts).toBe(2);
    expect(customPublications).toHaveLength(1);
    expect(customPublications[0].physical).toEqual({
      kind: "unavailable",
      reason: "renderer-did-not-publish-physical",
      renderAttempt: 1,
    });
    const nestedPublications: SelectedLoweringArtifacts[] = [];
    const nestedRenderer = createRelationalLowering("B0", {
      rendering: {
        identity: "nested-selector-scopes",
        render(...args) {
          const nested = withSqliteRenderAttempt(900, () => renderSqlite(...args));
          expect(nested.physical.kind).toBe("available");
          expect(() =>
            withSqliteRenderAttempt(901, () => {
              renderSqlite(...args);
              throw Error("nested-render-failure");
            }),
          ).toThrow("nested-render-failure");
          return renderSqlite(...args);
        },
      },
    });
    expect(
      withCompilerObserver(
        {
          enter() {},
          exit() {},
          selectedLowering(actual) {
            nestedPublications.push(actual);
          },
        },
        () => nestedRenderer.lower(specialized.plan, sourceCapabilities),
      ).kind,
    ).toBe("ok");
    expect(nestedPublications[0].physical.kind).toBe("available");
    expect(nestedPublications[0].physical.renderAttempt).toBe(0);
    const ambiguous = createRelationalLowering("B0", {
      rendering: {
        identity: "scoped-custom-multiple-selectors",
        render(...args) {
          renderSqlite(...args);
          return renderSqlite(...args);
        },
      },
    });
    const ambiguousPublications: SelectedLoweringArtifacts[] = [];
    expect(
      withCompilerObserver(
        {
          enter() {},
          exit() {},
          selectedLowering(actual) {
            ambiguousPublications.push(actual);
          },
        },
        () => ambiguous.lower(specialized.plan, sourceCapabilities),
      ).kind,
    ).toBe("ok");
    expect(ambiguousPublications[0].physical).toEqual({
      kind: "unavailable",
      reason: "ambiguous-physical-selection",
      renderAttempt: 0,
    });
    expect(fallback.kind).toBe("ok");
    if (fallback.kind !== "ok") throw Error(fallback.reason);
    expect(fallback.executable.sql).toBe(baseline.executable.sql);
    expect(
      fallback.executable.strategy.rejectedGuards.map((guard) => guard.diagnostic.code),
    ).toContain("sql-length-limit-exceeded");
    expect(
      fixture.runtime.evaluate({
        policy: fixture.policy,
        query,
        result: "check",
        capabilities: restricted,
      }),
    ).toMatchObject({ kind: "success", answer: { kind: "boolean", value: false } });
    expect(
      fixture.runtime.evaluate({
        policy: fixture.policy,
        query,
        result: "check",
        capabilities: {
          ...restricted,
          key: "neither-fits",
          limits: { ...restricted.limits, maxSqlBytes: 1 },
        },
      }),
    ).toMatchObject({ kind: "unsupported", code: "sql-length-limit-exceeded" });
  } finally {
    fixture.adapter.close();
  }
});

it("preserves baseline compound-recursion rejection for multiple directed edge arms", () => {
  const fixture = runtimeFixture(
    SqliteSplitFactStore,
    [
      ...rules,
      {
        head,
        body: and(
          atom("alternate", v("node"), v("next")),
          atom("permission", v("actor"), v("next")),
        ),
      },
    ],
    [],
  );
  try {
    const restricted = {
      ...capabilities,
      recursiveCte: { ...capabilities.recursiveCte, compoundRecursiveTerms: false },
    };
    const semantic = specialize(
      fixture.policy,
      { query: p("permission", constant("alice"), constant("doc")), result: "check" },
      restricted,
    );
    if (semantic.kind !== "ok") throw Error(semantic.reason);
    const baseline = createRelationalLowering().lower(semantic.plan, restricted);
    expect(baseline).toMatchObject({ kind: "unsupported", code: "compound-recursion" });
    expect(
      createRelationalLowering("B0", { authorizationReachability: "resource-first-v1" }).lower(
        semantic.plan,
        restricted,
      ),
    ).toEqual(baseline);
  } finally {
    fixture.adapter.close();
  }
});

it.each(
  layouts.flatMap(([layout, Store]) =>
    ["edge-first", "recursive-first", "alias"].map((order) => ({ layout, Store, order })),
  ),
)("$layout recovers one complete finite source witness ($order)", ({ Store, order }) => {
  const c = constant;
  const graphRules: Rule[] = [
    rules[0],
    {
      head,
      body: and(
        ...(order === "recursive-first"
          ? [atom("permission", v("actor"), v("next")), atom("parent", v("node"), v("next"))]
          : order === "alias"
            ? [
                atom("parent", v("node"), v("next")),
                atom("eq", v("next"), v("alias")),
                atom("permission", v("actor"), v("alias")),
              ]
            : [atom("parent", v("node"), v("next")), atom("permission", v("actor"), v("next"))]),
      ),
    },
    {
      head: { name: "parent", terms: [v("node"), v("next")] },
      body: atom("shortcut", v("node"), v("next")),
    },
    { head: { name: "grant", terms: head.terms }, body: atom("delegated", ...head.terms) },
  ];
  const facts = [
    f("parent", c("doc"), c("dead")),
    f("parent", c("dead"), c("dead")),
    f("shortcut", c("doc"), c("mid")),
    f("parent", c("mid"), c("doc")),
    f("parent", c("mid"), c("root")),
    f("delegated", c("alice"), c("root")),
  ];
  const fixture = runtimeFixture(Store, graphRules, facts);
  const spy = vi.spyOn(fixture.adapter, "query");
  try {
    for (const [actor, node, value] of [
      ["alice", "doc", true],
      ["alice", "dead", false],
      ["bob", "doc", false],
      ["alice", "mid", true],
    ] as const) {
      const query = p("permission", c(actor), c(node));
      fixture.check(query, value);
      spy.mockClear();
      const actual = fixture.runtime.evaluate({
        policy: fixture.policy,
        query,
        result: "proof",
        capabilities: fixture.capabilities,
      });
      expect(actual, JSON.stringify(actual)).toMatchObject({
        kind: "success",
        answer: { kind: "proof", value },
      });
      if (actual.kind !== "success" || actual.answer.kind !== "proof")
        throw Error("Expected proof");
      expect(spy).toHaveBeenCalledTimes(1);
      expect(actual.answer.incompleteReason).toBeUndefined();
      if (value) {
        expect(actual.answer.evidence).not.toBeNull();
        expect(
          validateSuccessfulEvidence({
            rules: graphRules,
            facts,
            query,
            evidence: actual.answer.evidence!,
            limits: { maxIterations: 200, maxTuples: 20_000 },
          }),
        ).toEqual({ kind: "valid", valid: true, issues: [] });
        expect(JSON.stringify(actual.answer.evidence)).not.toContain("dead");
      } else expect(actual.answer.evidence).toBeNull();
    }
    for (const execution of fixture.executions) {
      expect(execution.strategy.rejectedGuards).toEqual([]);
      expect(execution.sql).toContain("_walk");
      expect(execution.sql).not.toContain("fixedpoint_");
    }
  } finally {
    fixture.adapter.close();
  }
});

it.each(layouts)("%s preserves keyed source bindings and enclosing absence", (_layout, Store) => {
  const c = constant;
  const query = p("entry");
  const policyRules: Rule[] = [
    ...rules,
    {
      head: query,
      body: and(atom("requests", ...head.terms), atom("permission", ...head.terms), {
        kind: "not",
        condition: atom("blocked", ...head.terms),
      }),
    },
  ];
  const facts = [
    f("grant", c("alice"), c("root")),
    f("parent", c("good"), c("root")),
    f("requests", c("alice"), c("bad")),
    f("requests", c("bob"), c("good")),
    f("requests", c("alice"), c("good")),
  ];
  const fixture = runtimeFixture(Store, policyRules, facts);
  try {
    const actual = fixture.runtime.evaluate({
      policy: fixture.policy,
      query,
      result: "proof",
      capabilities: fixture.capabilities,
    });
    expect(actual, JSON.stringify(actual)).toMatchObject({
      kind: "success",
      answer: { kind: "proof", value: true },
    });
    if (actual.kind !== "success" || actual.answer.kind !== "proof") throw Error("Expected proof");
    expect(actual.answer.incompleteReason).toBeUndefined();
    const evidence = actual.answer.evidence!;
    // Proof certifies an absence as matched; the ground-trace validator marks the absent query failed.
    expect(
      validateGroundEvidence({
        rules: policyRules,
        facts,
        query,
        evidence: {
          ...evidence,
          nodes: evidence.nodes.map((node) =>
            node.claim.kind === "absence" ? { ...node, status: "failed" as const } : node,
          ),
        },
        limits: { maxIterations: 200, maxTuples: 20_000 },
      }),
    ).toEqual({ kind: "valid", valid: true, issues: [] });
    expect(evidence.nodes.find((node) => node.claim.kind === "absence")?.claim).toMatchObject({
      kind: "absence",
      query: p("blocked", c("alice"), c("good")),
    });
    expect(JSON.stringify(evidence)).not.toContain("bob");
    expect(JSON.stringify(evidence)).not.toContain("bad");
    expect(fixture.executions[0].strategy.rejectedGuards).toEqual([]);
    expect(fixture.executions[0].sql).not.toContain("fixedpoint_");
  } finally {
    fixture.adapter.close();
  }
});

it.each(layouts)("%s recovers typed stored terminals and request facts", (_layout, Store) => {
  const c = constant;
  const folder = identity("Folder", "same"),
    file = identity("File", "same");
  const facts = [
    f("parent", c("start"), folder),
    f("parent", folder, file),
    f("parent", file, folder),
    f("permission", c("alice"), file),
  ];
  const context = f("parent", c("request"), c("start"));
  const fixture = runtimeFixture(Store, rules, facts, (caps) => ({
    ...caps,
    contextFacts: [context],
  }));
  try {
    for (const start of [c("start"), c("request"), folder, file]) {
      const query = p("permission", c("alice"), start);
      const actual = fixture.runtime.evaluate({
        policy: fixture.policy,
        query,
        result: "proof",
        capabilities: fixture.capabilities,
      });
      expect(actual, JSON.stringify(actual)).toMatchObject({
        kind: "success",
        answer: { kind: "proof", value: true },
      });
      if (actual.kind !== "success" || actual.answer.kind !== "proof")
        throw Error("Expected proof");
      expect(actual.answer.incompleteReason).toBeUndefined();
      expect(
        validateSuccessfulEvidence({
          rules,
          facts: [...facts, context],
          query,
          evidence: actual.answer.evidence!,
          limits: { maxIterations: 200, maxTuples: 20_000 },
        }),
      ).toEqual({ kind: "valid", valid: true, issues: [] });
    }
    expect(
      fixture.executions.every((execution) => execution.strategy.rejectedGuards.length === 0),
    ).toBe(true);
  } finally {
    fixture.adapter.close();
  }
});

it.each(layouts)(
  "%s completes unrelated recursive supports alongside reachability",
  (_layout, Store) => {
    const c = constant;
    const query = p("entry");
    const policyRules: Rule[] = [
      ...rules,
      { head: p("member", ...head.terms), body: atom("seed", ...head.terms) },
      {
        head: p("member", ...head.terms),
        body: and(atom("left", v("node"), v("next")), atom("alias", v("actor"), v("next"))),
      },
      {
        head: p("alias", ...head.terms),
        body: and(atom("right", v("node"), v("next")), atom("member", v("actor"), v("next"))),
      },
      {
        head: query,
        body: and(atom("permission", c("alice"), c("doc")), atom("alias", c("alice"), c("doc"))),
      },
    ];
    const facts = [
      f("grant", c("alice"), c("root")),
      f("parent", c("doc"), c("root")),
      f("seed", c("alice"), c("root")),
      f("right", c("doc"), c("root")),
      f("left", c("root"), c("doc")),
    ];
    const fixture = runtimeFixture(Store, policyRules, facts);
    try {
      const actual = fixture.runtime.evaluate({
        policy: fixture.policy,
        query,
        result: "proof",
        capabilities: fixture.capabilities,
      });
      expect(actual, JSON.stringify(actual)).toMatchObject({
        kind: "success",
        answer: { kind: "proof", value: true },
      });
      if (actual.kind !== "success" || actual.answer.kind !== "proof")
        throw Error("Expected proof");
      expect(actual.answer.incompleteReason).toBeUndefined();
      expect(
        validateSuccessfulEvidence({
          rules: policyRules,
          facts,
          query,
          evidence: actual.answer.evidence!,
          limits: { maxIterations: 200, maxTuples: 20_000 },
        }),
      ).toEqual({ kind: "valid", valid: true, issues: [] });
      expect(fixture.executions[0].strategy.rejectedGuards).toEqual([]);
      expect(fixture.executions[0].sql).toContain("_walk");
      expect(fixture.executions[0].sql).toContain("fixedpoint_");
    } finally {
      fixture.adapter.close();
    }
  },
);

it.each(layouts)(
  "%s agrees with the oracle on every three-node edge subset",
  (layout, Store) => {
    const actor = identity("User", "alice");
    const nodes = [constant(1), constant("1"), identity("Folder", "1")];
    const edges = nodes.flatMap((from) => nodes.map((to) => f("parent", from, to)));
    const grants = nodes.map((node) => f("grant", actor, node));
    const facts = [...edges, ...grants];
    const fixture = runtimeFixture(Store, rules, facts);
    const queries = [
      ...nodes.map((node) => p("permission", actor, node)),
      p("permission", constant("alice"), nodes[0]),
    ];
    try {
      for (let mask = 0; mask < 1 << edges.length; mask++) {
        for (let terminal = -1; terminal < nodes.length; terminal++) {
          const selected = [
            ...edges.filter((_, index) => Boolean(mask & (1 << index))),
            ...(terminal < 0 ? [] : [grants[terminal]]),
          ];
          fixture.store.batch(selected, facts);
          facts.splice(0, facts.length, ...selected);
          for (const query of queries) {
            const label = JSON.stringify({ mask, terminal, query });
            const oracle = evaluateReference({
              rules,
              facts,
              query,
              result: "check",
              limits: { maxIterations: 20, maxTuples: 1000 },
            });
            if (oracle.kind !== "success" || oracle.answer.kind !== "boolean")
              throw Error(`Oracle did not complete: ${label}`);
            const input = { policy: fixture.policy, query, capabilities: fixture.capabilities };
            expect(fixture.runtime.evaluate({ ...input, result: "check" }), label).toMatchObject({
              kind: "success",
              answer: { kind: "boolean", value: oracle.answer.value },
            });
            const proof = fixture.runtime.evaluate({ ...input, result: "proof" });
            expect(proof, label).toMatchObject({
              kind: "success",
              answer: { kind: "proof", value: oracle.answer.value },
            });
            if (proof.kind !== "success" || proof.answer.kind !== "proof")
              throw Error(`Proof did not complete: ${label}`);
            expect(proof.answer.incompleteReason, label).toBeUndefined();
            if (!oracle.answer.value) expect(proof.answer.evidence, label).toBeNull();
            else {
              expect(proof.answer.evidence, label).not.toBeNull();
              expect(
                validateSuccessfulEvidence({
                  rules,
                  facts,
                  query,
                  evidence: proof.answer.evidence!,
                  limits: { maxIterations: 20, maxTuples: 1000 },
                }),
                label,
              ).toEqual({ kind: "valid", valid: true, issues: [] });
            }
          }
        }
      }
      expect(fixture.executions.length).toBeGreaterThan(0);
      if (layout === "split") {
        const direct = fixture.executions.find(({ sql }) =>
          sql.startsWith('WITH RECURSIVE "direct_reachability_walk"'),
        );
        expect(direct?.sql).toContain('SELECT 1 AS "unit" WHERE EXISTS');
      }
      for (const executable of fixture.executions) {
        expect(executable.strategy.recursion).toContain("authorization-resource-first-v1/");
        expect(executable.strategy.rejectedGuards).toEqual([]);
        expect(executable.sql).toMatch(/"(?:reachability_0_walk|direct_reachability_walk)"/);
        expect(executable.sql).not.toContain("fixedpoint_");
      }
    } finally {
      fixture.adapter.close();
    }
  },
  120_000,
);
