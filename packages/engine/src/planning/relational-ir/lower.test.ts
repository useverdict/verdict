import { createEvaluationTermCodec } from "../../store/identity-codec.js";
import { expect, it } from "vitest";
import { generatePolicy, generateScenarios } from "../../../../../test/test-fixtures/seed.js";
import { composeAuthorizationRules } from "@useverdict/language";
import { compileRules } from "../../../../../test/test-fixtures/src/compiler/compile-rules.js";
import { DatabaseSync } from "node:sqlite";
import { compileProgram, specialize } from "../goal-ir/index.js";
import { deriveSemanticCacheIdentity } from "../goal-ir/index.js";
import { createExperimentalRuntime } from "../experiments/execute.js";
import { createRelationalLowering } from "../experiments/relational.js";
import type { StoreCapabilities } from "../experiments/contracts.js";
import { lowerRelational, findCommonLiteralBodies } from "./lower.js";
import { renderSqlite } from "./sqlite.js";
import { verifyRelational } from "./verify.js";
import type { Operator } from "./types.js";
import type { Condition, Rule, Fact, Query } from "../../types.js";
import { c, v, p, f, rule, and, pred, not, or, identity } from "../../testing/ast.js";

import type { SemanticPlan } from "../goal-ir/types.js";
import { createTransitivityRecognizer } from "./transitivity.js";
import { findCommonRelationProbes } from "./factor-common-relation-probes.js";
import { evaluateReference } from "../../../../../test/test-fixtures/src/compiler/reference-evaluator.js";
import { validateSuccessfulEvidence } from "../../../../../test/test-fixtures/src/compiler/successful-evidence.js";

const REFERENCE_LIMITS = { maxIterations: 200, maxTuples: 20_000 };

const fixtureRegistry = {
  encoding: "compact-v1" as const,
  allocationVersion: 1 as const,
  nextCode: 18,
  entries: [
    { code: 16, type: "User" },
    { code: 17, type: "Document" },
  ],
};
const fixtureCodec = createEvaluationTermCodec(fixtureRegistry);
const { backend, lower, deriveSqlCacheIdentity } = createRelationalLowering("B0", {
  verifyPlan: true,
});

const capabilities: StoreCapabilities = {
  identityCodec: fixtureRegistry,
  key: "empty",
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
  "%s flattens cyclic policy implication roles into finite source routes",
  (result) => {
    const x = v("actor"),
      d = v("document");
    const rules = [
      rule(p("role", x, c("viewer"), d), pred("role", x, c("editor"), d)),
      rule(p("role", x, c("editor"), d), pred("role", x, c("owner"), d)),
      rule(p("role", x, c("owner"), d), pred("role", x, c("editor"), d)),
    ];
    const specialized = specialize(
      compileProgram({ programId: "policy-implication-cycle", rules }),
      {
        query: p("role", identity("User", "alice"), c("viewer"), identity("Document", "doc")),
        result,
      },
      capabilities,
    );
    if (specialized.kind !== "ok") throw Error(specialized.reason);
    const plan = lowerRelational(specialized.plan);
    expect(plan.fixedpoints).toEqual([]);
    expect(verifyRelational(plan)).toEqual([]);
    expect(renderSqlite(plan, capabilities).sql).not.toContain("RECURSIVE");
  },
);

it.each(["check", "proof"] as const)(
  "%s normalizes equality-written role implications while preserving source bindings",
  (result) => {
    const actor = v("actor"),
      document = v("document"),
      name = v("name"),
      alias = v("alias");
    const rules = [
      rule(
        p("role", actor, name, document),
        and(
          pred("role", alias, c("editor"), document),
          pred("eq", actor, alias),
          pred("eq", name, c("viewer")),
        ),
      ),
      rule(
        p("role", actor, name, document),
        and(pred("role", actor, c("owner"), document), pred("eq", name, c("editor"))),
      ),
    ];
    const alice = identity("User", "alice"),
      doc = identity("Document", "doc");
    const query = p("role", alice, c("viewer"), doc);
    const outcome = specialize(
      compileProgram({ programId: "normalized-implications", rules }),
      { query, result },
      capabilities,
    );
    if (outcome.kind !== "ok") throw Error(outcome.reason);
    expect(outcome.plan.goals.some((goal) => goal.kind === "equal")).toBe(false);
    expect(lowerRelational(outcome.plan).fixedpoints).toEqual([]);
    assertEvaluation(
      "single",
      rules,
      [f("role", alice, c("owner"), doc)],
      [query, p("role", identity("Group", "alice"), c("viewer"), doc)],
      "both",
      undefined,
      result,
      (evidence) => {
        const claims = evidence.nodes.flatMap((node) =>
          node.claim.kind === "rule" ? [node.claim] : [],
        );
        if (claims.length) {
          expect(claims.find((claim) => claim.ruleIndex === 0)?.bindings).toMatchObject({
            actor: alice,
            alias: alice,
            name: c("viewer"),
            document: doc,
          });
        }
      },
    );
  },
);

it.each(["check", "bindings", "proof"] as const)(
  "%s retains independent literal alternatives and duplicate derivations after normalization",
  (result) => {
    const actor = v("actor"),
      action = v("action"),
      document = v("document");
    const rules = [
      rule(
        p("allow", actor, action, document),
        and(
          pred("role", actor, c("owner"), document),
          or(
            pred("eq", action, c("view")),
            pred("eq", action, c("view")),
            pred("eq", action, c("edit")),
          ),
        ),
      ),
    ];
    const alice = identity("User", "alice"),
      doc = identity("Document", "doc");
    const query = p("allow", alice, result === "bindings" ? action : c("view"), doc);
    const outcome = specialize(
      compileProgram({ programId: "normalized-alternatives", rules }),
      { query, result },
      capabilities,
    );
    if (outcome.kind !== "ok") throw Error(outcome.reason);
    const definition = outcome.plan.definitions.find(
      (definition) => definition.predicate.name === "allow",
    )!;
    expect(definition.clauses).toHaveLength(3);
    expect(definition.clauses.every((clause) => clause.head[1].kind === "policy-literal")).toBe(
      true,
    );
    assertEvaluation(
      "single",
      rules,
      [f("role", alice, c("owner"), doc)],
      [query],
      "both",
      undefined,
      result,
    );
  },
);

it.each(["single", "split"] as const)(
  "%s policy implication routes preserve typed verdicts, source bindings, and stored precedence",
  (layout) => {
    const actor = v("actor"),
      document = v("document");
    const rules = [
      rule(
        p("role", actor, c("viewer"), v("document", "Document")),
        pred("role", actor, c("editor"), document),
      ),
      rule(p("role", actor, c("editor"), document), pred("role", actor, c("owner"), document)),
      rule(p("role", actor, c("owner"), document), pred("role", actor, c("editor"), document)),
    ];
    const doc = identity("Document", "doc");
    const facts = [
      f("role", identity("User", "alice"), c("owner"), doc),
      f("role", identity("User", "bob"), c("editor"), doc),
      f("role", identity("User", "bob"), c("owner"), doc),
      f("role", identity("User", "carol"), c("viewer"), doc),
      f("role", identity("User", "alice"), c("owner"), identity("Folder", "doc")),
    ];
    const queries = ["alice", "bob", "carol", "nobody"].map((name) =>
      p("role", identity("User", name), c("viewer"), doc),
    );
    queries.push(p("role", identity("User", "alice"), c("viewer"), identity("Folder", "doc")));
    for (const result of ["check", "proof"] as const)
      assertEvaluation(layout, rules, facts, queries, "both", undefined, result, (evidence) => {
        const source = evidence.nodes.filter((node) => node.claim.kind === "rule");
        for (const node of source) {
          if (node.claim.kind !== "rule") throw Error("Expected source rule");
          expect(node.claim.bindings.actor).toEqual(node.claim.head.terms[0]);
          expect(node.claim.bindings.document).toEqual(doc);
        }
        const alice = source.find(
          (node) =>
            node.claim.kind === "rule" &&
            node.claim.bindings.actor.kind === "identity" &&
            node.claim.bindings.actor.id === "alice",
        );
        expect(
          source.map((node) => (node.claim.kind === "rule" ? node.claim.ruleIndex : -1)).sort(),
        ).toEqual(alice ? [0, 1] : source.length ? [0] : []);
      });
  },
);

it.each(["single", "split"] as const)(
  "%s policy implication aliases preserve original rules through mutual recursion",
  (layout) => {
    const x = v("x");
    const rules = [
      rule(p("a", x), pred("b", x)),
      rule(p("b", x), pred("a", x)),
      rule(p("b", x), pred("seed", x)),
    ];
    const facts = [f("seed", identity("User", "alice"))];
    const queries = [p("a", identity("User", "alice")), p("a", identity("Group", "alice"))];
    for (const result of ["check", "proof"] as const)
      assertEvaluation(layout, rules, facts, queries, "both", undefined, result, (evidence) => {
        expect(
          evidence.nodes
            .flatMap((node) => (node.claim.kind === "rule" ? [node.claim.ruleIndex] : []))
            .sort(),
        ).toEqual([0, 2]);
      });
  },
);

it("policy implication permission alternatives retain their selected source route", () => {
  const actor = v("actor"),
    document = v("document");
  const rules = [
    ...["read", "write"].map((action) =>
      rule(p("allow", actor, c(action), document), pred("role", actor, c("viewer"), document)),
    ),
    rule(p("role", actor, c("viewer"), document), pred("role", actor, c("editor"), document)),
    rule(p("role", actor, c("editor"), document), pred("role", actor, c("owner"), document)),
  ];
  const alice = identity("User", "alice"),
    doc = identity("Document", "doc");
  const facts = [f("role", alice, c("owner"), doc)];
  for (const action of ["read", "write"])
    for (const result of ["check", "proof"] as const)
      assertEvaluation(
        "single",
        rules,
        facts,
        [p("allow", alice, c(action), doc)],
        "both",
        undefined,
        result,
        (evidence) => {
          expect(
            evidence.nodes
              .flatMap((node) => (node.claim.kind === "rule" ? [node.claim.ruleIndex] : []))
              .sort(),
          ).toEqual([action === "read" ? 0 : 1, 2, 3]);
        },
      );
});

it("Proof retains bounded policy membership and original source proof templates", () => {
  const actor = v("actor"),
    resource = v("resource"),
    next = v("next");
  const rules = [
    rule(p("access", actor, resource), pred("direct", actor, resource)),
    rule(
      p("access", actor, resource),
      and(pred("parent", resource, next), pred("access", actor, next)),
    ),
  ];
  const query = p("access", identity("User", "alice"), identity("Document", "doc"));
  const specialized = specialize(
    compileProgram({ programId: "bounded-proof-membership", rules }),
    { query, result: "proof" },
    capabilities,
  );
  if (specialized.kind !== "ok") throw Error(specialized.reason);
  expect(specialized.plan.demandProgram?.strategy).toBe("positive-magic-v1");
  const plan = lowerRelational(specialized.plan);
  expect(plan.proofSource?.semantic.result.kind).toBe("proof");
  expect(plan.proofSource?.definitions.map((definition) => definition.id)).toContain(
    '["access",2]',
  );
  expect(
    plan.checkWithProof?.nodes
      .flatMap((node) => (node.claim.kind === "rule" ? [node.claim.ruleIndex] : []))
      .sort(),
  ).toEqual([0, 1]);
  expect(verifyRelational(plan)).toEqual([]);
  const facts = [
    f("parent", identity("Document", "doc"), identity("Folder", "middle")),
    f("parent", identity("Folder", "middle"), identity("Folder", "root")),
    f("parent", identity("Folder", "other"), identity("Folder", "root")),
    f("direct", identity("User", "alice"), identity("Folder", "root")),
  ];
  for (const layout of ["single", "split"] as const)
    for (const result of ["check", "proof"] as const)
      assertEvaluation(
        layout,
        rules,
        facts,
        [query, p("access", identity("User", "nobody"), identity("Document", "doc"))],
        "both",
        undefined,
        result,
        (evidence) => {
          expect(evidence.nodes.filter((node) => node.claim.kind === "rule")).toHaveLength(3);
        },
      );
});

it("eliminates Boolean unit joins while retaining live origins", () => {
  const policy = compileProgram({
    programId: "unit-joins",
    rules: compileRules(generatePolicy(1)),
  });
  const query = generateScenarios(1).find((scenario) => scenario.name === "rebac_8_deep")!.query;
  const result = specialize(policy, { query, result: "check" }, capabilities);
  if (result.kind !== "ok") throw Error(result.reason);
  const original = JSON.stringify(result.plan);
  const plan = lowerRelational(result.plan, "public-bag");
  const operators = new Map(
    [
      ...plan.definitions.flatMap((d) => collectOperators(d.input)),
      ...collectOperators(plan.root),
    ].map((op) => [op.id, op]),
  );
  const joins = [...operators.values()].filter((op) => op.kind === "join");
  expect(joins.filter((op) => op.left.kind === "unit" && op.left.columns.length === 0)).toEqual([]);
  expect(joins).toHaveLength(14);
  expect(operators.size).toBe(195);
  for (const [origin, ids] of Object.entries(plan.semanticToOperators))
    for (const id of ids) expect(operators.get(id)?.origins).toContain(origin);
  for (const op of operators.values())
    for (const origin of op.origins) expect(plan.semanticToOperators[origin]).toContain(op.id);
  expect(verifyRelational(plan)).toEqual([]);
  expect(JSON.stringify(result.plan)).toBe(original);
});

it("retains a shared OR unit when another branch absorbs it", () => {
  const result = specialize(
    compileProgram({ programId: "shared-unit", rules: [rule(p("p"), or(pred("q"), and()))] }),
    { query: p("p"), result: "check" },
    capabilities,
  );
  if (result.kind !== "ok") throw Error(result.reason);
  const plan = lowerRelational(result.plan, "public-bag");
  const definition = plan.definitions.find((d) => d.clauses.length)!;
  const operators = collectOperators(definition.input);
  const unit = operators.find((op) => op.kind === "unit")!;
  expect(unit).toBeDefined();
  const reference = operators.find((op) => op.kind === "reference")!;
  expect(reference.origins).toEqual(expect.arrayContaining(unit.origins));
  for (const origin of unit.origins) {
    expect(plan.semanticToOperators[origin]).toContain(unit.id);
    expect(plan.semanticToOperators[origin]).toContain(reference.id);
  }
  expect(operators.filter((op) => op.kind === "join")).toEqual([]);
  expect(verifyRelational(plan)).toEqual([]);
});

it("renders literal bags with VALUES while preserving tagged duplicates and origins", () => {
  const specialized = specialize(
    compileProgram({ programId: "values-domain", rules: [] }),
    { query: p("unused", v("x")), result: "bindings" },
    capabilities,
  );
  if (specialized.kind !== "ok") throw Error(specialized.reason);
  const base = lowerRelational(specialized.plan);
  const column = { id: "value", type: { kind: "any" } } as const;
  const literals = [c("same"), c("same"), identity("User", "same")].map((value, i) => ({
    id: `literal-${i}`,
    value: value as Fact["terms"][number],
  }));
  const root: Extract<Operator, { kind: "union" }> = {
    id: "domain",
    kind: "union",
    columns: [column],
    semantics: "bag",
    origins: [],
    inputs: literals.map((literal, i) => ({
      id: `row-${i}`,
      kind: "project",
      columns: [column],
      semantics: "bag",
      origins: [],
      input: { id: `unit-${i}`, kind: "unit", columns: [], semantics: "bag", origins: [] },
      values: [{ column, value: { kind: "policy-literal", literal: literal.id } }],
    })),
  };
  const plan = { ...base, semantic: { ...base.semantic, literals }, root, definitions: [] };
  const rendered = renderSqlite(plan, capabilities);
  expect(rendered.sql.match(/\bVALUES\b/g)).toHaveLength(1);
  expect(rendered.sql).not.toContain("UNION ALL");
  const bindings = Object.fromEntries(
    rendered.parameters.map((parameter, i) => {
      if (parameter.kind !== "policy-literal") throw Error("Expected policy literal");
      const value = parameter.policyLiteral.value;
      const encoded =
        value.kind === "identity" ? fixtureCodec.encode(value) : fixtureCodec.encode(value);
      return [String(i + 1), encoded[parameter.encodedComponent]];
    }),
  );
  const db = new DatabaseSync(":memory:");
  try {
    expect(db.prepare(rendered.sql).all(bindings as Record<string, string | null>)).toEqual([
      { t0_typeCode: 1, t0_val: "same" },
      { t0_typeCode: 1, t0_val: "same" },
      { t0_typeCode: 16, t0_val: "same" },
    ]);
  } finally {
    db.close();
  }
  expect(
    renderSqlite(plan, {
      ...capabilities,
      limits: { ...capabilities.limits, maxCompoundTerms: 2 },
    }).sql,
  ).toContain("VALUES");
  expect(
    renderSqlite({ ...plan, root: { ...root, semantics: "set" } }, capabilities).sql,
  ).not.toContain("VALUES");
});

it.each(["scan", "set union"] as const)(
  "fuses unary chains over %s while preserving multiplicity",
  (boundary) => {
    const specialized = specialize(
      compileProgram({ programId: "unary-fusion", rules: [] }),
      { query: p("stored", v("x")), result: "bindings" },
      capabilities,
    );
    if (specialized.kind !== "ok") throw Error(specialized.reason);
    const plan = lowerRelational(specialized.plan);
    const definition = specialized.plan.definitions.find((d) => d.predicate.name === "stored")!;
    const column = { id: "source", type: { kind: "any" } } as const;
    const first = { ...column, id: "first" };
    const second = { ...column, id: "second" };
    const scan: Operator = {
      id: "scan",
      kind: "scan",
      definition: definition.id,
      demand: null,
      specialization: null,
      columns: [column],
      origins: [],
      semantics: "bag",
    };
    const project: Operator = {
      ...scan,
      id: "project",
      kind: "project",
      input:
        boundary === "scan"
          ? scan
          : {
              ...scan,
              id: "set",
              kind: "union",
              semantics: "set",
              inputs: [scan, { ...scan, id: "second-scan" }],
            },
      columns: [first, second],
      values: [first, second].map((output) => ({
        column: output,
        value: { kind: "column" as const, column: column.id },
      })),
    };
    const filter: Operator = {
      ...project,
      id: "filter",
      kind: "select",
      input: project,
      predicate: {
        kind: "equal",
        left: { kind: "column", column: first.id },
        right: { kind: "column", column: second.id },
      },
    };
    const root: Operator = {
      ...project,
      id: "root",
      input: filter,
      values: [first, second].map((output) => ({
        column: output,
        value: { kind: "column" as const, column: output.id },
      })),
    };
    const rendered = renderSqlite(
      { ...plan, definitions: [], root },
      {
        ...capabilities,
        layout: {
          kind: "split-table",
          tables: [
            {
              predicate: { name: "stored", arity: 1 },
              table: "stored",
              factIdColumn: null,
              terms: [{ typeCode: "k", val: "v" }],
            },
          ],
        },
      },
    );
    if (boundary === "scan") {
      const fused = rendered.sql.replace(/^SELECT .*? FROM \(/s, "");
      expect(fused.match(/\bSELECT\b/g)).toHaveLength(1);
    } else {
      expect(rendered.sql).toContain(" UNION ");
      expect(rendered.sql).not.toContain(" UNION ALL ");
    }
    const db = new DatabaseSync(":memory:");
    try {
      db.exec("CREATE TABLE stored(k,v); INSERT INTO stored VALUES (16,'a'),(16,'a')");
      expect(
        db
          .prepare(rendered.sql)
          .all()
          .map((row) => Object.values(row)),
      ).toEqual(Array.from({ length: boundary === "scan" ? 2 : 1 }, () => [16, "a", 16, "a"]));
    } finally {
      db.close();
    }
  },
);

function collectOperators(root: Operator): Operator[] {
  const operators: Operator[] = [];
  const seen = new Set<string>();
  const visit = (operator: Operator) => {
    if (seen.has(operator.id)) return;
    seen.add(operator.id);
    operators.push(operator);
    if (operator.kind === "select" || operator.kind === "project" || operator.kind === "exists")
      visit(operator.input);
    else if (operator.kind === "join") {
      visit(operator.left);
      visit(operator.right);
    } else if (operator.kind === "union") operator.inputs.forEach(visit);
    else if (operator.kind === "anti") {
      visit(operator.input);
      visit(operator.inner);
    }
  };
  visit(root);
  return operators;
}

function relationReferencesTo(plan: SemanticPlan, predicate: string) {
  const definition = plan.definitions.find((candidate) => candidate.predicate.name === predicate)!;
  return lowerRelational(plan).definitions.flatMap((candidate) =>
    candidate.clauses.flatMap((clause) =>
      collectOperators(clause.input).filter(
        (operator): operator is Extract<Operator, { kind: "reference" }> =>
          operator.kind === "reference" && operator.definition === definition.id,
      ),
    ),
  );
}

const transitiveRules = [
  rule(p("reach", v("x"), v("y")), pred("edge", v("x"), v("y"))),
  rule(
    p("reach", v("x"), v("z")),
    and(pred("reach", v("x"), v("y")), pred("reach", v("y"), v("z"))),
  ),
];

it("transitivity anchors an empty excluded seed", () => {
  const specialized = specialize(
    compileProgram({ rules: [transitiveRules[1]], programId: "transitivity-empty-seed" }),
    { query: p("reach", v("x"), v("z")), result: "bindings" },
    capabilities,
  );
  if (specialized.kind !== "ok") throw Error("Expected semantic plan");
  const plan: SemanticPlan = {
    ...specialized.plan,
    definitions: specialized.plan.definitions.map((definition) => ({
      ...definition,
      edb: "exclude",
    })),
  };
  const result = lower(plan, capabilities);
  expect(result.kind).toBe("ok");
  if (result.kind !== "ok") throw Error("Expected executable closure");
  const db = new DatabaseSync(":memory:");
  try {
    expect(db.prepare(result.executable.sql).all()).toEqual([]);
  } finally {
    db.close();
  }
});

it("keeps a nonrecursive bounded SQLite anchor when the grounded root is recursive", () => {
  const x = v("x");
  const y = v("y");
  const rules = [
    rule(p("reachable", x, x), pred("seed", x)),
    rule(p("reachable", x, x), and(pred("edge", x, y), pred("reachable", y, y))),
  ];
  const boundedSqliteCapabilities: StoreCapabilities = {
    ...capabilities,
    key: "bounded-sqlite-storage",
    sqlite: {
      version: "bounded-sqlite",
      sourceId: "bounded-sqlite-storage",
    },
    layout: {
      kind: "single-table",
      table: "facts",
      predicateColumn: "name",
      arityColumn: "arity",
      factIdColumn: "rowid",
      terms: [
        { typeCode: "t1_type_code", val: "t1_val" },
        { typeCode: "t2_type_code", val: "t2_val" },
        { typeCode: "t3_type_code", val: "t3_val" },
      ],
    },
    limits: { maxParameters: 100, maxCompoundTerms: 5, maxSqlBytes: 100_000 },
  };
  const alice = identity("User", "alice");
  const specialized = specialize(
    compileProgram({ rules, programId: "bounded-sqlite-recursive-root" }),
    { query: p("reachable", alice, alice), result: "check" },
    boundedSqliteCapabilities,
  );
  expect(specialized.kind).toBe("ok");
  if (specialized.kind !== "ok") throw new Error(specialized.reason);
  expect(specialized.plan.demandProgram?.strategy).toBe("positive-magic-v1");

  const result = lower(specialized.plan, boundedSqliteCapabilities);
  expect(result.kind).toBe("ok");
  if (result.kind !== "ok") throw new Error(result.reason);
  const fixedpointStart = result.executable.sql.indexOf('"fixedpoint_0"');
  const fixedpointEnd = result.executable.sql.indexOf("),\n", fixedpointStart);
  const fixedpoint = result.executable.sql.slice(fixedpointStart, fixedpointEnd);
  expect(fixedpoint).toContain(" UNION ");
});

const joinedSeed = rule(
  p("reach", v("x"), v("z")),
  and(pred("left", v("x"), v("y")), pred("right", v("y"), v("z"))),
);

it.each([
  {
    name: "stored-only seeds",
    rules: transitiveRules,
    facts: [f("reach", c("a"), c("b")), f("reach", c("b"), c("c"))],
  },
  {
    name: "mixed joined seeds",
    rules: [...transitiveRules, joinedSeed],
    facts: [
      f("edge", c("a"), c("b")),
      f("reach", c("b"), c("c")),
      f("left", c("c"), c("join")),
      f("right", c("join"), c("d")),
    ],
  },
  {
    name: "duplicate cyclic seeds",
    rules: transitiveRules,
    facts: [f("reach", c("a"), c("b")), f("reach", c("a"), c("b")), f("edge", c("b"), c("a"))],
  },
  {
    name: "tagged joins",
    rules: transitiveRules,
    facts: [
      f("edge", c("start"), identity("User", "same")),
      f("reach", identity("User", "same"), c("user")),
      f("edge", identity("Folder", "same"), c("folder")),
      f("edge", c("same"), c("string")),
      f("reach", c("zero"), c(0)),
      f("reach", c(false), c("boolean")),
      f("edge", c("0"), c("numeric-string")),
    ],
  },
  {
    name: "reversed conjunction order",
    rules: [
      transitiveRules[0],
      rule(
        p("reach", v("x"), v("z")),
        and(pred("reach", v("y"), v("z")), pred("reach", v("x"), v("y"))),
      ),
    ],
    facts: [f("edge", c("a"), c("b")), f("edge", c("b"), c("c"))],
  },
])("transitivity completes $name", ({ rules, facts }) => {
  for (const layout of ["split", "single"] as const)
    assertEvaluation(
      layout,
      rules,
      facts,
      [p("reach", v("from"), v("to"))],
      "uncached",
      undefined,
      "bindings",
    );
});

it.each(["split", "single"] as const)(
  "%s transitivity filters completed closure after cached rebinding",
  (layout) => {
    const rules = [
      ...transitiveRules,
      rule(p("reach", v("x"), v("z")), pred("selected", v("x"), v("z"), c("a"))),
    ];
    const facts = [
      f("edge", c("a"), c("b")),
      f("edge", c("b"), c("c")),
      f("selected", c("c"), c("d"), c("a")),
      f("selected", c("c"), c("wrong"), c("b")),
    ];
    for (const cacheMode of ["uncached", "semantic-only", "SQL-only", "both"] as const)
      assertEvaluation(
        layout,
        rules,
        facts,
        ["a", "b", "a"].map((value) => p("reach", c(value), v("target"))),
        cacheMode,
        undefined,
        "bindings",
      );
  },
);

function transitivePlan(): SemanticPlan {
  const result = specialize(
    compileProgram({ rules: transitiveRules, programId: "transitivity-guard" }),
    { query: p("reach", v("x"), v("z")), result: "bindings" },
    capabilities,
  );
  if (result.kind !== "ok") throw Error("Expected transitivity plan");
  return result.plan;
}

it.each([
  "restricted-step",
  "nontransitive-join",
  "extra-goal",
  "extra-step",
  "mutual-region",
  "recursive-seed-dependency",
  "incompatible-specialization",
  "incompatible-demand",
  "captured-step",
  "incomplete-tuple-key",
])("transitivity rejects %s", (kind) => {
  const plan = transitivePlan();
  const region = plan.regions[0],
    member = region.members[0];
  const definition = plan.definitions.find((d) => d.id === member.definition)!;
  const step = definition.clauses.find((clause) => clause.id === member.stepClauses[0])!;
  const body = plan.goals.find((g) => g.id === step.goal)!;
  if (body.kind !== "and") throw Error("Expected composition");
  const left = plan.goals.find((g) => g.id === body.goals[0])!;
  if (left.kind !== "relation") throw Error("Expected left call");
  const changed: SemanticPlan =
    kind === "restricted-step"
      ? {
          ...plan,
          variables: plan.variables.map((variable) =>
            variable.scope === step.scope
              ? { ...variable, type: { kind: "constant", valueType: "string" } }
              : variable,
          ),
        }
      : kind === "nontransitive-join"
        ? {
            ...plan,
            goals: plan.goals.map((g) =>
              g.id === left.id ? { ...left, arguments: [...left.arguments].reverse() } : g,
            ),
          }
        : kind === "extra-goal"
          ? {
              ...plan,
              goals: plan.goals.map((g) =>
                g.id === body.id ? { ...body, goals: [...body.goals, left.id] } : g,
              ),
            }
          : kind === "extra-step"
            ? {
                ...plan,
                regions: [
                  {
                    ...region,
                    members: [
                      {
                        ...member,
                        stepClauses: [...member.stepClauses, ...member.seedClauses],
                        seedClauses: [],
                      },
                    ],
                  },
                ],
              }
            : kind === "mutual-region"
              ? {
                  ...plan,
                  regions: [
                    {
                      ...region,
                      members: [...region.members, { ...member, definition: "another" }],
                    },
                  ],
                }
              : kind === "recursive-seed-dependency"
                ? {
                    ...plan,
                    definitions: plan.definitions.map((d) =>
                      d.id !== definition.id ? { ...d, region: "other-region" } : d,
                    ),
                  }
                : kind === "incompatible-specialization"
                  ? {
                      ...plan,
                      goals: plan.goals.map((g) =>
                        g.id === left.id
                          ? { ...left, reference: { ...left.reference, specialization: "other" } }
                          : g,
                      ),
                    }
                  : kind === "incompatible-demand"
                    ? {
                        ...plan,
                        demands: plan.demands.map((d) =>
                          d.id === left.reference.demand ? { ...d, specialization: "other" } : d,
                        ),
                      }
                    : kind === "captured-step"
                      ? {
                          ...plan,
                          scopes: plan.scopes.map((scope) =>
                            scope.id === step.scope
                              ? { ...scope, captures: [definition.formals[0]] }
                              : scope,
                          ),
                        }
                      : {
                          ...plan,
                          regions: [
                            { ...region, members: [{ ...member, tupleKeyPositions: [0] }] },
                          ],
                        };
  expect(createTransitivityRecognizer(changed)(changed.regions[0])).toBeUndefined();
});

it.each([
  "missing-seed-reference",
  "wrong-step-reference",
  "omitted-seed-clause",
  "omitted-stored-seed",
])("transitivity verifier rejects %s", (kind) => {
  const plan = lowerRelational(transitivePlan());
  const strategy = plan.transitiveClosures[0];
  expect(strategy).toBeDefined();
  const step = plan.semantic.definitions
    .flatMap((d) => d.clauses)
    .find((clause) => plan.semantic.regions[0].members[0].stepClauses.includes(clause.id))!;
  const body = plan.semantic.goals.find((g) => g.id === step.goal)!;
  if (body.kind !== "and") throw Error("Expected composition");
  let changed = {
    ...strategy,
    seedReference:
      kind === "missing-seed-reference" ? "missing" : plan.semanticToOperators[body.goals[0]][0],
  };
  let definitions = plan.definitions;
  if (kind.startsWith("omitted-")) {
    const definition = definitions.find((d) => d.id === strategy.definition)!;
    if (strategy.seed.kind !== "union" || definition.input.kind !== "union")
      throw Error("Expected seed union");
    const omitted = strategy.seed.inputs.find(
      (input) => (input.kind === "scan") === (kind === "omitted-stored-seed"),
    )!;
    changed = {
      ...strategy,
      seed: { ...strategy.seed, inputs: strategy.seed.inputs.filter((input) => input !== omitted) },
    };
    const input = {
      ...definition.input,
      inputs: definition.input.inputs.filter((input) => input !== omitted),
    };
    definitions = definitions.map((d) => (d.id === definition.id ? { ...d, input } : d));
  }
  expect(
    verifyRelational({ ...plan, definitions, transitiveClosures: [changed] }).map(
      (error) => error.code,
    ),
  ).toContain("transitivity-strategy");
});

function assertEvaluation(
  layout: "single" | "split",
  rules: readonly Rule[] | readonly import("../goal-ir/types.js").Immutable<Rule>[],
  facts: readonly Fact[] | readonly import("../goal-ir/types.js").Immutable<Fact>[],
  queries: readonly Query[] | readonly import("../goal-ir/types.js").Immutable<Query>[],
  cacheMode: import("../experiments/contracts.js").CacheMode,
  anchored?: import("../experiments/contracts.js").ExpectedAnswer,
  result: "bindings" | "check" | "proof" = "check",
  inspect?: (evidence: import("../experiments/contracts.js").TraceEvidence) => void,
) {
  const db = new DatabaseSync(":memory:");
  const predicates = [
    ...new Map(
      facts.map((f) => [
        JSON.stringify([f.name, f.terms.length]),
        { name: f.name, arity: f.terms.length },
      ]),
    ).values(),
  ];
  const types = [
    ...new Set(
      facts.flatMap((fact) =>
        fact.terms.flatMap((term) => (term.kind === "identity" ? [term.type] : [])),
      ),
    ),
  ].sort();
  const localRegistry = {
    encoding: "compact-v1" as const,
    allocationVersion: 1 as const,
    nextCode: 16 + types.length,
    entries: types.map((type, index) => ({ code: 16 + index, type })),
  };
  const localCodec = createEvaluationTermCodec(localRegistry);
  const width = Math.max(0, ...facts.map((f) => f.terms.length));
  const terms = Array.from({ length: width }, (_, index) => ({
    typeCode: `k${index}`,
    val: `v${index}`,
  }));
  const columns = terms.flatMap((term) => Object.values(term)).join(",");
  if (layout === "single") db.exec(`CREATE TABLE facts(p,a${columns ? `,${columns}` : ""})`);
  else
    predicates.forEach((_, index) =>
      db.exec(`CREATE TABLE f${index}(unit${columns ? `,${columns}` : ""})`),
    );
  for (const fact of facts) {
    const encoded: (string | number | null)[] = fact.terms.flatMap((term) => {
      const value = localCodec.encode(term);
      return [value.typeCode, value.val];
    });
    while (encoded.length < width * 2) encoded.push(null);
    const placeholders = Array.from({ length: width * 2 }, () => "?");
    if (layout === "single")
      db.prepare(`INSERT INTO facts VALUES (${["?", "?", ...placeholders].join(",")})`).run(
        fact.name,
        fact.terms.length,
        ...encoded,
      );
    else
      db.prepare(
        `INSERT INTO f${predicates.findIndex((p) => p.name === fact.name && p.arity === fact.terms.length)} VALUES (${["?", ...placeholders].join(",")})`,
      ).run(1, ...encoded);
  }
  const caps: StoreCapabilities = {
    ...capabilities,
    identityCodec: localRegistry,
    layout:
      layout === "single"
        ? {
            kind: "single-table",
            table: "facts",
            predicateColumn: "p",
            arityColumn: "a",
            factIdColumn: null,
            terms,
          }
        : {
            kind: "split-table",
            tables: predicates.map((predicate, index) => ({
              predicate,
              table: `f${index}`,
              factIdColumn: null,
              terms,
            })),
          },
  };
  const runtime = createExperimentalRuntime({
    compileProgram,
    specialize,
    deriveSemanticCacheIdentity,
    backend,
    lower,
    deriveSqlCacheIdentity,
    cacheMode,
    adapter: { query: (sql, ...params) => db.prepare(sql).all(...(params as never[])) },
  });
  const policy = compileProgram({ rules, programId: "supported-evaluation" });
  try {
    for (const query of queries) {
      const expected =
        anchored ??
        evaluateReference({
          rules,
          facts,
          query,
          result: result === "proof" ? "check" : result,
          limits: REFERENCE_LIMITS,
        });
      const actual = runtime.evaluate({
        policy,
        query,
        result,
        capabilities: caps,
        limits: { maxRows: 1000, timeoutMs: 1000 },
      });
      expect(actual.kind, JSON.stringify(actual)).toBe("success");
      if (result === "check" || result === "proof") {
        if (
          actual.kind !== "success" ||
          expected.kind !== "success" ||
          expected.answer.kind !== "boolean" ||
          (actual.answer.kind !== "boolean" && actual.answer.kind !== "proof")
        )
          throw Error("Expected authorization outcomes");
        expect(actual.answer.value).toBe(expected.answer.value);
        if (actual.answer.kind === "proof") {
          expect(actual.answer.incompleteReason).toBeUndefined();
          if (actual.answer.value) {
            expect(actual.answer.evidence).not.toBeNull();
            expect(
              validateSuccessfulEvidence({
                rules,
                facts,
                query,
                evidence: actual.answer.evidence!,
                limits: REFERENCE_LIMITS,
              }),
            ).toEqual({ kind: "valid", valid: true, issues: [] });
            inspect?.(actual.answer.evidence!);
          } else expect(actual.answer.evidence).toBeNull();
        }
        continue;
      }
      if (result === "bindings") {
        if (actual.kind !== "success" || expected.kind !== "success")
          throw Error("Expected bindings outcomes");
        expect(actual.answer).toEqual(expected.answer);
        continue;
      }
    }
  } finally {
    db.close();
  }
}

it.each(["split", "single"] as const)(
  "%s layout preserves quoted metadata during parameter binding",
  (layout) => {
    const db = new DatabaseSync(":memory:");
    const table = 'value"__relational_parameter_0__';
    const column = 'v"__relational_parameter_1__';
    const predicate = "value'__relational_parameter_2__";
    db.exec(
      'CREATE TABLE "value""__relational_parameter_0__"(p,a,k,"v""__relational_parameter_1__")',
    );
    const insert = db.prepare('INSERT INTO "value""__relational_parameter_0__" VALUES (?,1,1,?)');
    insert.run(predicate, "a");
    insert.run(predicate, "b");
    const terms = [{ typeCode: "k", val: column }];
    const caps: StoreCapabilities = {
      ...capabilities,
      layout:
        layout === "split"
          ? {
              kind: "split-table",
              tables: [
                { predicate: { name: predicate, arity: 1 }, table, factIdColumn: null, terms },
              ],
            }
          : {
              kind: "single-table",
              table,
              predicateColumn: "p",
              arityColumn: "a",
              factIdColumn: null,
              terms,
            },
    };
    const x = { kind: "variable" as const, name: "x" };
    const policy = compileProgram({
      programId: "quoted-parameters",
      rules: [
        {
          head: { name: "selected", terms: [x] },
          body: {
            kind: "and",
            conditions: [
              { kind: "predicate", predicate: { name: predicate, terms: [x] } },
              {
                kind: "predicate",
                predicate: { name: "eq", terms: [x, { kind: "constant", value: "a" }] },
              },
            ],
          },
        },
      ],
    });
    const runtime = createExperimentalRuntime({
      backend,
      compileProgram,
      specialize,
      deriveSemanticCacheIdentity,
      lower,
      deriveSqlCacheIdentity,
      cacheMode: "both",
      adapter: { query: (sql, ...params) => db.prepare(sql).all(...(params as never[])) },
    });
    try {
      for (const value of ["a", "b", "a"]) {
        expect(
          runtime.evaluate({
            policy,
            query: { name: "selected", terms: [{ kind: "constant", value }] },
            result: "check",
            capabilities: caps,
            limits: { maxRows: 10, timeoutMs: 1000 },
          }),
        ).toMatchObject({ kind: "success", answer: { kind: "boolean", value: value === "a" } });
      }
    } finally {
      db.close();
    }
  },
);

it.each([
  {
    name: "identity comparison",
    data: "(16,'a')",
    placement: "plain",
    invalid: false,
    value: false,
  },
  {
    name: "identity alongside a successful constant",
    data: "(1,'other'),(16,'a')",
    placement: "plain",
    invalid: false,
    value: true,
  },
  {
    name: "identity before a false suffix",
    data: "(16,'a')",
    placement: "suffix",
    invalid: false,
    value: false,
  },
  {
    name: "identity after a false prefix",
    data: "(16,'a')",
    placement: "prefix",
    invalid: false,
    value: false,
  },
  {
    name: "identity under correlated negation",
    data: "(16,'a')",
    placement: "not",
    invalid: false,
    value: true,
  },
  {
    name: "identity in a recursive step",
    data: "(16,'a')",
    placement: "recursive",
    invalid: false,
    value: true,
  },
  {
    name: "matching constant",
    data: "(1,'other')",
    placement: "plain",
    invalid: false,
    value: true,
  },
  {
    name: "nonmatching constant",
    data: "(1,'a')",
    placement: "plain",
    invalid: false,
    value: false,
  },
  {
    name: "mixed constant types",
    data: "(3,1)",
    placement: "plain",
    invalid: false,
    value: false,
  },
  {
    name: "matching constant under negation",
    data: "(1,'other')",
    placement: "not",
    invalid: false,
    value: false,
  },
  { name: "empty comparison input", data: "", placement: "plain", invalid: false, value: false },
])("preserves comparison outcomes for $name", ({ data, placement, invalid, value }) => {
  const db = new DatabaseSync(":memory:");
  db.exec(`CREATE TABLE value(k,v);${data ? `INSERT INTO value VALUES ${data};` : ""}`);
  const caps: StoreCapabilities = {
    ...capabilities,
    layout: {
      kind: "split-table",
      tables: [
        {
          predicate: { name: "value", arity: 1 },
          table: "value",
          factIdColumn: null,
          terms: [{ typeCode: "k", val: "v" }],
        },
      ],
    },
  };
  const x = { kind: "variable" as const, name: "x" };
  const source: Condition = { kind: "predicate", predicate: { name: "value", terms: [x] } };
  const compare: Condition = {
    kind: "predicate",
    predicate: { name: "eq", terms: [x, { kind: "constant", value: "other" }] },
  };
  const missing: Condition = { kind: "predicate", predicate: { name: "missing", terms: [] } };
  const conditions: Condition[] =
    placement === "prefix"
      ? [missing, source, compare]
      : [
          source,
          placement === "not" ? { kind: "not", condition: compare } : compare,
          ...(placement === "suffix" ? [missing] : []),
        ];
  const rules: Rule[] =
    placement === "recursive"
      ? [
          { head: { name: "p", terms: [x] }, body: source },
          {
            head: { name: "p", terms: [x] },
            body: {
              kind: "and",
              conditions: [{ kind: "predicate", predicate: { name: "p", terms: [x] } }, compare],
            },
          },
          {
            head: { name: "ok", terms: [] },
            body: { kind: "predicate", predicate: { name: "p", terms: [x] } },
          },
        ]
      : [{ head: { name: "ok", terms: [] }, body: { kind: "and", conditions } }];
  const policy = compileProgram({ programId: `comparison-${placement}`, rules });
  const runtime = createExperimentalRuntime({
    backend,
    compileProgram,
    specialize,
    deriveSemanticCacheIdentity,
    lower,
    deriveSqlCacheIdentity,
    cacheMode: "both",
    adapter: { query: (sql, ...params) => db.prepare(sql).all(...(params as never[])) },
  });
  try {
    for (const result of ["check", "bindings"] as const) {
      const actual = runtime.evaluate({
        policy,
        query: { name: "ok", terms: [] },
        result,
        capabilities: caps,
        limits: { maxRows: 10, timeoutMs: 1000 },
      });
      if (invalid) expect(actual).toMatchObject({ kind: "invalid", code: "identity-comparison" });
      else
        expect(actual).toMatchObject({
          kind: "success",
          answer:
            result === "check"
              ? { kind: "boolean", value }
              : { kind: "bindings", bindings: value ? [{}] : [] },
        });
    }
  } finally {
    db.close();
  }
});

it("constant rule heads retain a projected binding without an EDB table", () => {
  const policy = compileProgram({
    programId: "constant",
    rules: [{ head: { name: "p", terms: [{ kind: "constant", value: "read" }] } }],
  });
  const result = specialize(
    policy,
    { query: { name: "p", terms: [{ kind: "variable", name: "action" }] }, result: "bindings" },
    capabilities,
  );
  expect(result.kind).toBe("ok");
  if (result.kind !== "ok") throw Error(result.reason);
  const lowered = lower(result.plan, capabilities);
  expect(lowered.kind).toBe("ok");
  if (lowered.kind !== "ok") throw Error("Missing lowering");
  expect(lowered.executable.output.bindings.map((binding) => binding.name)).toEqual(["action"]);
});

it.each(["select", "join"] as const)("%s cannot silently drop live physical columns", (kind) => {
  const specialized = specialize(
    compileProgram({
      programId: "schema",
      rules: [{ head: { name: "p", terms: [{ kind: "constant", value: "x" }] } }],
    }),
    { query: { name: "p", terms: [{ kind: "variable", name: "x" }] }, result: "bindings" },
    capabilities,
  );
  if (specialized.kind !== "ok") throw Error(specialized.reason);
  const relational = lowerRelational(specialized.plan),
    input = relational.root;
  const root: Operator =
    kind === "select"
      ? {
          ...input,
          kind: "select",
          input,
          columns: [],
          predicate: {
            kind: "equal",
            left: { kind: "column", column: input.columns[0].id },
            right: { kind: "column", column: input.columns[0].id },
          },
        }
      : {
          ...input,
          kind: "join",
          left: input,
          right: {
            id: "unit",
            origins: [specialized.plan.root],
            kind: "unit",
            semantics: "bag",
            columns: [],
          },
          columns: [],
        };
  expect(verifyRelational({ ...relational, root }).map((d) => d.code)).toContain("operator-schema");
});

it("operators cannot discard their semantic provenance", () => {
  const specialized = specialize(
    compileProgram({ programId: "provenance", rules: [] }),
    { query: { name: "p", terms: [] }, result: "check" },
    capabilities,
  );
  if (specialized.kind !== "ok") throw Error(specialized.reason);
  const relational = lowerRelational(specialized.plan);
  expect(
    verifyRelational({ ...relational, root: { ...relational.root, origins: [] } }).map(
      (d) => d.code,
    ),
  ).toContain("missing-provenance");
});

it("shares proof permission bodies while retaining the source route", () => {
  const rules = ["read", "write"].map((action) =>
    rule(
      p("allow", v("actor"), c(action), v("resource")),
      pred("role", v("actor"), c("reader"), v("resource")),
    ),
  );
  const specialized = specialize(
    // An uncaptured plan preserves every action alternative for body factoring.
    { ...compileProgram({ programId: "checkWithProof-permission-bodies", rules }) },
    {
      query: p("allow", identity("User", "alice"), c("write"), identity("Document", "doc")),
      result: "proof",
    },
    capabilities,
  );
  if (specialized.kind !== "ok") throw Error(specialized.reason);
  const plan = lowerRelational(specialized.plan);
  expect(verifyRelational(plan)).toEqual([]);
  expect(plan.checkWithProof?.groups).toHaveLength(1);
  expect(
    collectOperators(plan.checkWithProof!.groups![0].batch.input).filter(
      (operator) => operator.kind === "reference",
    ),
  ).toHaveLength(1);
});

it("shares permission bodies without retaining duplicate clause execution trees", () => {
  const rules = ["read", "read", "write"].map((action) =>
    rule(
      p("permission", v("actor"), c(action), v("resource")),
      pred("role", v("actor"), c("reader"), v("resource", "Document")),
    ),
  );
  const specialized = specialize(
    // An uncaptured plan preserves every action alternative for body factoring.
    { ...compileProgram({ programId: "permission-bodies", rules }) },
    {
      query: p("permission", v("actor"), v("action"), v("resource", "Document")),
      result: "bindings",
    },
    capabilities,
  );
  if (specialized.kind !== "ok") throw Error(specialized.reason);
  const semantic = specialized.plan;
  const original = JSON.stringify(semantic);
  const plan = lowerRelational(semantic, "public-bag");
  const source = semantic.definitions.find((d) => d.predicate.name === "permission")!;
  const definition = plan.definitions.find((d) => d.id === source.id)!;
  const operators = collectOperators(definition.input);
  expect(operators.filter((op) => op.kind === "reference")).toHaveLength(1);
  expect(definition.clauses).toEqual([]);
  expect(source.clauses).toHaveLength(3);
  expect(JSON.stringify(semantic)).toBe(original);
  expect(verifyRelational(plan)).toEqual([]);
  const domain = operators.find(
    (op) =>
      op.kind === "union" &&
      op.inputs.length === 3 &&
      op.inputs.every(
        (input) =>
          input.kind === "project" &&
          input.values.length === 2 &&
          input.values.every((value) => value.value.kind === "policy-literal"),
      ),
  );
  expect(domain?.semantics).toBe("bag");
  const liveLiterals = new Set(
    operators.flatMap((op) =>
      op.kind === "project"
        ? op.values.flatMap(({ value }) => (value.kind === "policy-literal" ? [value.literal] : []))
        : [],
    ),
  );
  expect(liveLiterals).toEqual(new Set(semantic.literals.map((literal) => literal.id)));
  for (const origin of source.clauses.flatMap((clause) => [clause.id, clause.goal]))
    expect(
      plan.semanticToOperators[origin]?.some((id) => operators.some((op) => op.id === id)),
    ).toBe(true);
  const caps: StoreCapabilities = {
    ...capabilities,
    layout: {
      kind: "split-table",
      tables: ["role", "permission"].map((name) => ({
        predicate: { name, arity: 3 },
        table: name,
        factIdColumn: null,
        terms: [0, 1, 2].map((i) => ({
          typeCode: `k${i}`,
          val: `v${i}`,
        })),
      })),
    },
  };
  const rendered = renderSqlite({ ...plan, root: definition.input }, caps);
  const db = new DatabaseSync(":memory:");
  try {
    for (const name of ["role", "permission"]) db.exec(`CREATE TABLE ${name}(k0,v0,k1,v1,k2,v2)`);
    db.exec(
      "INSERT INTO role VALUES (16,'alice',1,'reader',17,'doc'),(16,'alice',1,'reader',17,'doc'); INSERT INTO permission VALUES (16,'stored',1,'read',17,'doc')",
    );
    const parameters = Object.fromEntries(
      rendered.parameters.map((parameter, index) => {
        if (
          parameter.kind !== "policy-literal" ||
          parameter.policyLiteral.value.kind !== "constant"
        )
          throw Error("Expected permission constant");
        const encoded = {
          typeCode: 1,
          val: parameter.policyLiteral.value.value,
        };
        return [String(index + 1), encoded[parameter.encodedComponent]];
      }),
    );
    const rows = db.prepare(rendered.sql).all(parameters as Record<string, string | null>);
    expect(rows.map((row) => [row.t0_val, row.t1_val]).sort()).toEqual([
      ["alice", "read"],
      ["alice", "read"],
      ["alice", "read"],
      ["alice", "read"],
      ["alice", "write"],
      ["alice", "write"],
      ["stored", "read"],
    ]);
    const facts = [
      f("role", identity("User", "alice"), c("reader"), identity("Document", "doc")),
      f("permission", identity("User", "stored"), c("read"), identity("Document", "doc")),
    ];
    for (const [actor, action] of [
      ["alice", "read"],
      ["alice", "write"],
      ["alice", "absent"],
      ["stored", "read"],
      ["stored", "write"],
    ]) {
      const expected = evaluateReference({
        rules,
        facts,
        query: p("permission", identity("User", actor), c(action), identity("Document", "doc")),
        result: "check",
        limits: REFERENCE_LIMITS,
      });
      expect(expected).toMatchObject({
        kind: "success",
        answer: {
          kind: "boolean",
          value: rows.some((row) => row.t0_val === actor && row.t1_val === action),
        },
      });
    }
  } finally {
    db.close();
  }
});

it.each(["demand", "role-type", "resource-type", "alias", "comparison"] as const)(
  "keeps distinct permission bodies when their %s constraints differ",
  (difference) => {
    const rules = ["read", "write"].map((action) =>
      rule(
        p("permission", v("actor"), c(action), v("resource")),
        pred("role", v("actor"), c("reader"), v("resource", "Document")),
      ),
    );
    const specialized = specialize(
      // An uncaptured plan preserves every action alternative for guard comparison.
      { ...compileProgram({ programId: "permission-guards", rules }) },
      {
        query: p("permission", identity("User", "alice"), c("read"), identity("Document", "doc")),
        result: "check",
      },
      capabilities,
    );
    if (specialized.kind !== "ok") throw Error(specialized.reason);
    const plan = structuredClone(specialized.plan) as SemanticPlan;
    const source = plan.definitions.find((d) => d.predicate.name === "permission")!;
    const group = findCommonLiteralBodies(plan).get(source.id)![0];
    const second = group[1];
    const mutated: SemanticPlan = {
      ...plan,
      demands: plan.demands.map((demand) =>
        difference === "demand" && demand.id === second.call.reference.demand
          ? {
              ...demand,
              propagation: [
                ...demand.propagation,
                { from: "different-producer", through: [plan.root] },
              ],
            }
          : demand,
      ),
      literals: plan.literals.map((literal) =>
        difference === "role-type" &&
        second.call.arguments[1].kind === "policy-literal" &&
        literal.id === second.call.arguments[1].literal
          ? { ...literal, value: identity("Role", "reader") as Fact["terms"][number] }
          : literal,
      ),
      goals: plan.goals.map((goal) => {
        if (
          difference === "resource-type" &&
          goal.id === second.types[0].id &&
          goal.kind === "type"
        )
          return { ...goal, type: { kind: "identity" as const, type: "Other" } };
        if (difference === "alias" && goal.id === second.call.id && goal.kind === "relation")
          return { ...goal, arguments: [goal.arguments[0], goal.arguments[1], goal.arguments[0]] };
        if (difference === "comparison" && goal.id === second.types[0].id)
          return {
            id: goal.id,
            scope: goal.scope,
            kind: "equal" as const,
            left: second.call.arguments[0],
            right: second.call.arguments[2],
          };
        return goal;
      }),
    };
    expect(findCommonLiteralBodies(mutated).size).toBe(0);
    const lowered = lowerRelational(mutated, "public-bag");
    expect(lowered.definitions.find((d) => d.id === source.id)!.clauses).toHaveLength(2);
  },
);

it("factors sibling Boolean relation probes with one differing literal", () => {
  const query = p(
    "allow",
    identity("User", "alice"),
    c("read"),
    identity("Document", "inherited-document"),
  );
  const specialized = specialize(
    compileProgram({
      programId: "factored-relation-probes",
      rules: [
        rule(
          p("has_permission", v("user"), c("read"), v("resource")),
          or(
            pred("has_role", v("user"), c("viewer"), v("resource")),
            pred("has_role", v("user"), c("editor"), v("resource")),
          ),
        ),
        rule(
          p("allow", v("user"), v("action"), v("resource")),
          pred("has_permission", v("user"), v("action"), v("resource")),
        ),
      ],
    }),
    { query, result: "check" },
    capabilities,
  );
  if (specialized.kind !== "ok") throw Error(specialized.reason);
  const relational = lowerRelational(specialized.plan, "public-bag");
  const permission = relational.definitions.find(
    (definition) =>
      specialized.plan.definitions.find((candidate) => candidate.id === definition.id)?.predicate
        .name === "has_permission",
  )!;
  const [readClause] = permission.clauses;
  const references = collectOperators(readClause.input).filter(
    (operator): operator is Extract<Operator, { kind: "reference" }> =>
      operator.kind === "reference" &&
      specialized.plan.definitions.find((definition) => definition.id === operator.definition)
        ?.predicate.name === "has_role",
  );
  expect(references).toHaveLength(1);
  expect(new Set(references[0].origins)).toEqual(
    new Set(
      specialized.plan.goals
        .filter(
          (goal) =>
            goal.kind === "relation" &&
            specialized.plan.definitions.find(
              (definition) => definition.id === goal.reference.definition,
            )?.predicate.name === "has_role" &&
            goal.scope.startsWith("scope:branch:"),
        )
        .map((goal) => goal.id),
    ),
  );
  for (const origin of references[0].origins)
    expect(relational.semanticToOperators[origin]).toContain(references[0].id);
  const literalDomain = collectOperators(readClause.input).find(
    (operator) =>
      operator.kind === "union" &&
      operator.semantics === "set" &&
      operator.inputs.length === 2 &&
      operator.inputs.every(
        (input) =>
          input.kind === "project" &&
          input.values.length === 1 &&
          input.values[0].value.kind === "policy-literal",
      ),
  );
  expect(literalDomain).toBeDefined();

  const candidate = createRelationalLowering("B0", { verifyPlan: true });
  expect(candidate.deriveSqlCacheIdentity(specialized.plan, capabilities)).toMatchObject({
    kind: "ok",
    identity: {
      producerVersion: specialized.plan.producerVersion,
      renderer: "relational-sqlite-v33-integer-comparisons",
      rewrites: [
        "factor-common-relation-probe-v3",
        "factor-common-literal-body-v6",
        "factor-proof-body-v2",
        "flatten-policy-implication-v1",
        "shared-compound-materialization-v1",
        "redundant-predicate-elimination-v1",
        "policy-literal-parameter-reuse-v1",
        "unary-sql-fusion-v2",
      ],
    },
  });
  const publicCandidate = createRelationalLowering("B0", {
    enumeration: "public-bag",
    verifyPlan: true,
  });
  expect(publicCandidate.deriveSqlCacheIdentity(specialized.plan, capabilities)).toMatchObject({
    kind: "ok",
    identity: {
      producerVersion: specialized.plan.producerVersion,
      renderer: "relational-sqlite-v33-integer-comparisons-public-bag-v1",
      rewrites: [
        "factor-common-relation-probe-v3",
        "factor-common-literal-body-v6",
        "factor-proof-body-v2",
        "flatten-policy-implication-v1",
        "shared-compound-materialization-v1",
        "redundant-predicate-elimination-v1",
        "policy-literal-parameter-reuse-v1",
        "unary-sql-fusion-v2",
      ],
    },
  });
});

it("keeps ordinary lowering for incompatible Boolean probe alternatives", () => {
  const user = v("user");
  const resource = v("resource");
  const alternatives = [
    or(
      pred("has_role", user, c("viewer"), resource),
      pred("has_role", user, c("viewer"), resource),
    ),
    or(
      pred("has_role", user, c("viewer"), resource),
      pred("has_role", user, c("editor"), v("otherResource")),
    ),
  ];
  for (const [index, body] of alternatives.entries()) {
    const specialized = specialize(
      compileProgram({
        programId: "factoring-incompatible-" + index,
        rules: [rule(p("allow", user, resource), body)],
      }),
      {
        query: p("allow", identity("User", "alice"), identity("Document", "document")),
        result: "check",
      },
      capabilities,
    );
    if (specialized.kind !== "ok") throw Error(specialized.reason);
    expect(findCommonRelationProbes(specialized.plan)).toEqual([]);
  }
});

it("keeps ordinary lowering for sibling probes under negation", () => {
  const user = v("user");
  const specialized = specialize(
    compileProgram({
      programId: "factoring-negative-context",
      rules: [
        rule(
          p("allow", user),
          not(or(pred("blocked", user, c("viewer")), pred("blocked", user, c("editor")))),
        ),
      ],
    }),
    { query: p("allow", identity("User", "alice")), result: "check" },
    capabilities,
  );
  if (specialized.kind !== "ok") throw Error(specialized.reason);
  expect(findCommonRelationProbes(specialized.plan)).toEqual([]);
  const lowered = lowerRelational(specialized.plan);
  const blocked = specialized.plan.definitions.find(
    (definition) => definition.predicate.name === "blocked",
  )!;
  expect(
    collectOperators(lowered.root).filter(
      (operator) => operator.kind === "reference" && operator.definition === blocked.id,
    ),
  ).toHaveLength(2);
});

it("keeps ordinary lowering for sibling probes in a comparison-validation path", () => {
  const user = v("user");
  const specialized = specialize(
    compileProgram({
      programId: "factoring-comparison-context",
      rules: [
        rule(
          p("allow", user),
          and(
            or(pred("role", user, c("viewer")), pred("role", user, c("editor"))),
            pred("eq", user, user),
          ),
        ),
      ],
    }),
    { query: p("allow", identity("User", "alice")), result: "check" },
    capabilities,
  );
  if (specialized.kind !== "ok") throw Error(specialized.reason);
  expect(findCommonRelationProbes(specialized.plan)).toEqual([]);
  expect(relationReferencesTo(specialized.plan, "role")).toHaveLength(2);

  const equalityPlan: SemanticPlan = {
    ...specialized.plan,
    goals: specialized.plan.goals.map((goal) =>
      goal.kind === "compare"
        ? {
            id: goal.id,
            scope: goal.scope,
            kind: "equal",
            left: goal.left,
            right: goal.right,
          }
        : goal,
    ),
  };
  expect(findCommonRelationProbes(equalityPlan)).toEqual([]);
  expect(relationReferencesTo(equalityPlan, "role")).toHaveLength(2);
});

it.each(["missing-column", "union-schema", "unbound-correlation", "missing-tuple-key"])(
  "verifier rejects %s without rendering SQL",
  (code) => {
    const specialized = specialize(
      compileProgram({
        programId: "verifier",
        rules: [{ head: { name: "p", terms: [{ kind: "constant", value: "x" }] } }],
      }),
      { query: { name: "p", terms: [{ kind: "variable", name: "x" }] }, result: "bindings" },
      capabilities,
    );
    if (specialized.kind !== "ok") throw Error(specialized.reason);
    const plan = lowerRelational(specialized.plan),
      input = plan.root;
    let root: Operator = input;
    if (code === "missing-column")
      root = {
        ...input,
        kind: "select",
        input,
        predicate: {
          kind: "equal",
          left: { kind: "column", column: "missing" },
          right: { kind: "column", column: input.columns[0].id },
        },
      };
    if (code === "union-schema")
      root = {
        ...input,
        kind: "union",
        inputs: [
          input,
          {
            ...input,
            columns: input.columns.map((c) => ({
              ...c,
              type: { kind: "identity", type: "Other" },
            })),
          },
        ],
      };
    if (code === "unbound-correlation")
      root = {
        ...input,
        kind: "anti",
        input,
        inner: { id: "empty", kind: "unit", columns: [], origins: input.origins, semantics: "bag" },
        correlation: ["missing"],
      };
    const definitions =
      code === "missing-tuple-key"
        ? plan.definitions.map((d) => ({ ...d, tupleKey: ["missing"] }))
        : plan.definitions;
    expect(verifyRelational({ ...plan, root, definitions }).map((d) => d.code)).toContain(code);
  },
);

it("nontransitive recursive references fail explicitly instead of returning an empty answer", () => {
  const x = { kind: "variable" as const, name: "x" },
    y = { kind: "variable" as const, name: "y" },
    z = { kind: "variable" as const, name: "z" };
  const specialized = specialize(
    compileProgram({
      programId: "nonlinear",
      rules: [
        {
          head: { name: "p", terms: [x, z] },
          body: {
            kind: "and",
            conditions: [
              { kind: "predicate", predicate: { name: "p", terms: [x, y] } },
              { kind: "predicate", predicate: { name: "p", terms: [z, y] } },
            ],
          },
        },
      ],
    }),
    { query: { name: "p", terms: [x, z] }, result: "bindings" },
    capabilities,
  );
  if (specialized.kind !== "ok") throw Error(specialized.reason);
  expect(lower(specialized.plan, capabilities)).toMatchObject({
    kind: "unsupported",
    code: "nonlinear-recursion",
  });
});

it("correlated anti-join filters only the matching outer binding", () => {
  const db = new DatabaseSync(":memory:");
  db.exec(
    "CREATE TABLE candidate(k,v); CREATE TABLE banned(k,v); INSERT INTO candidate VALUES (1,'allowed'),(1,'blocked'); INSERT INTO banned VALUES (1,'blocked');",
  );
  const variable = { kind: "variable" as const, name: "x" };
  const caps: StoreCapabilities = {
    ...capabilities,
    layout: {
      kind: "split-table",
      tables: ["candidate", "banned"].map((name) => ({
        predicate: { name, arity: 1 },
        table: name,
        factIdColumn: null,
        terms: [{ typeCode: "k", val: "v" }],
      })),
    },
  };
  const policy = compileProgram({
    programId: "correlation",
    rules: [
      {
        head: { name: "allowed", terms: [variable] },
        body: {
          kind: "and",
          conditions: [
            { kind: "predicate", predicate: { name: "candidate", terms: [variable] } },
            {
              kind: "not",
              condition: { kind: "predicate", predicate: { name: "banned", terms: [variable] } },
            },
          ],
        },
      },
    ],
  });
  const runtime = createExperimentalRuntime({
    backend,
    compileProgram,
    specialize,
    deriveSemanticCacheIdentity,
    lower,
    deriveSqlCacheIdentity,
    cacheMode: "uncached",
    adapter: { query: (sql, ...params) => db.prepare(sql).all(...(params as never[])) },
  });
  const result = runtime.evaluate({
    policy,
    query: { name: "allowed", terms: [variable] },
    result: "bindings",
    capabilities: caps,
    limits: { maxRows: 10, timeoutMs: 1000 },
  });
  db.close();
  expect(result).toMatchObject({
    kind: "success",
    answer: { kind: "bindings", bindings: [{ x: { kind: "constant", value: "allowed" } }] },
  });
});

it.each([
  {
    name: "unary",
    head: '"read"',
    body: 'enabled("collaboration")',
    call: "action",
    fact: f("enabled", c("collaboration")),
  },
  {
    name: "binary first",
    head: '"read", user',
    body: "active(user)",
    call: "action, user",
    fact: f("active", c("alice")),
  },
  {
    name: "binary last",
    head: 'user, "read"',
    body: "active(user)",
    call: "user, action",
    fact: f("active", c("alice")),
  },
  {
    name: "ternary first permutation",
    head: '"read", user, doc',
    body: 'role("member", doc, user)',
    call: "action, user, doc",
    fact: f("role", c("member"), c("doc"), c("alice")),
  },
  {
    name: "ternary middle permutation",
    head: 'user, "read", doc',
    body: 'role(doc, user, "member")',
    call: "user, action, doc",
    fact: f("role", c("doc"), c("alice"), c("member")),
  },
  {
    name: "ternary last permutation",
    head: 'user, doc, "read"',
    body: 'role(doc, "member", user)',
    call: "user, doc, action",
    fact: f("role", c("doc"), c("member"), c("alice")),
  },
  {
    name: "binary fixed head",
    head: '"read", "scope"',
    body: 'enabled("collaboration")',
    call: 'action, "scope"',
    fact: f("enabled", c("collaboration")),
  },
  {
    name: "ternary fixed head",
    head: 'user, "scope", "read"',
    body: "active(user)",
    call: 'user, "scope", action',
    fact: f("active", c("alice")),
  },
  {
    name: "repeated variable",
    head: 'user, user, "read"',
    body: 'role(user, "member", user)',
    call: "user, user, action",
    fact: f("role", c("alice"), c("member"), c("alice")),
  },
])("shares $name bodies surviving a bound outer query", ({ head, body, call, fact }) => {
  const rules = compileRules(
    [
      `candidate(${head}) if ${body};`,
      `candidate(${head.replace('"read"', '"write"').replaceAll("user", "actor").replaceAll("doc", "item")}) if ${body.replaceAll("user", "actor").replaceAll("doc", "item")};`,
      `gate("ok") if candidate(${call});`,
    ].join("\n"),
  );
  const grounded = (action: string, actor = "alice") =>
    head.split(",").map((term) => {
      const value = term.trim();
      return value === '"read"'
        ? c(action)
        : value === "user"
          ? c(actor)
          : value === "doc"
            ? c("doc")
            : c(JSON.parse(value));
    });
  const facts = [fact, f("candidate", ...grounded("stored", "stored-user"))];
  for (const result of ["check", "proof"] as const) {
    const selected = specialize(
      compileProgram({ programId: "position-factoring", rules }),
      {
        query: p("gate", c("ok")),
        result,
      },
      capabilities,
    );
    if (selected.kind !== "ok") throw Error(selected.reason);
    const semantic = selected.plan;
    expect([...findCommonLiteralBodies(semantic).values()].flat()).toHaveLength(1);
    const relational = lowerRelational(semantic);
    expect(verifyRelational(relational)).toEqual([]);
    const definition = relational.definitions.find(
      (d) =>
        d.id === semantic.definitions.find((source) => source.predicate.name === "candidate")!.id,
    )!;
    expect(collectOperators(definition.input).filter((op) => op.kind === "reference")).toHaveLength(
      1,
    );
    const groups = [...findCommonLiteralBodies(semantic).values()].flat();
    const literalIds = new Set(
      groups.flatMap((group) =>
        group.flatMap((body) =>
          [...body.clause.head, ...body.call.arguments].flatMap((term) =>
            term.kind === "policy-literal" ? [term.literal] : [],
          ),
        ),
      ),
    );
    const live = new Set(
      collectOperators(definition.input).flatMap((op) =>
        op.kind === "project"
          ? op.values.flatMap(({ value }) =>
              value.kind === "policy-literal" ? [value.literal] : [],
            )
          : [],
      ),
    );
    expect(live).toEqual(literalIds);
    if (result === "proof") expect(relational.checkWithProof?.groups?.length).toBeGreaterThan(0);
    assertEvaluation(
      "split",
      rules,
      facts,
      [
        p("gate", c("ok")),
        p("gate", c("absent")),
        p("candidate", ...grounded("read")),
        p("candidate", ...grounded("write")),
        p("candidate", ...grounded("absent")),
        p("candidate", ...grounded("stored", "stored-user")),
      ],
      "both",
      undefined,
      result,
    );
  }
});

it.each([
  {
    name: "swapped head/body mapping",
    first: 'candidate("read", x, y) if source(y, x);',
    second: 'candidate("write", a, b) if source(a, b);',
  },
  {
    name: "repeated head variable",
    first: 'candidate("read", x, x) if source(x, x);',
    second: 'candidate("write", a, b) if source(a, b);',
  },
  {
    name: "repeated body variable",
    first: 'candidate("read", x) if source(x, x);',
    second: 'candidate("write", a) if source(a, b);',
  },
])("keeps incompatible $name bodies separate", ({ first, second }) => {
  const rules = compileRules(`${first} ${second}`);
  const arity = rules[0].head.terms.length;
  for (const result of ["check", "proof"] as const) {
    const selected = specialize(
      { ...compileProgram({ programId: "unsafe-position-sharing", rules }) },
      {
        query: p(
          "candidate",
          ...Array.from({ length: arity }, (_, i) => (i === 0 ? c("read") : c("alice"))),
        ),
        result,
      },
      capabilities,
    );
    if (selected.kind !== "ok") throw Error(selected.reason);
    expect(findCommonLiteralBodies(selected.plan).size).toBe(0);
    expect(lowerRelational(selected.plan).checkWithProof?.groups ?? []).toHaveLength(0);
    assertEvaluation(
      "split",
      rules,
      [f("source", c("alice"), c("bob")), f("source", c("alice"), c("viewer"))],
      [
        p("candidate", ...[c("read"), c("alice"), c("bob")].slice(0, arity)),
        p("candidate", ...[c("write"), c("alice"), c("bob")].slice(0, arity)),
      ],
      "both",
      undefined,
      result,
    );
  }
});

it.each([
  { head: '"read"', body: 'enabled("a") and enabled("b")', call: "action" },
  { head: '"read", user', body: 'active(user) and enabled("a")', call: "action, user" },
  { head: 'user, "read"', body: 'active(user) and enabled("a")', call: "user, action" },
])("shares existing conjunction Proof shapes for head $head", ({ head, body, call }) => {
  const rules = compileRules(
    `candidate(${head}) if ${body}; candidate(${head.replace('"read"', '"write"')}) if ${body}; gate("ok") if candidate(${call});`,
  );
  const selected = specialize(
    compileProgram({ programId: "conjoined-position-sharing", rules }),
    {
      query: p("gate", c("ok")),
      result: "proof",
    },
    capabilities,
  );
  if (selected.kind !== "ok") throw Error(selected.reason);
  const plan = lowerRelational(selected.plan);
  expect(plan.checkWithProof?.groups).toHaveLength(1);
  expect(verifyRelational(plan)).toEqual([]);
  assertEvaluation(
    "split",
    rules,
    [f("active", c("alice")), f("enabled", c("a")), f("enabled", c("b"))],
    [p("gate", c("ok"))],
    "both",
    undefined,
    "proof",
  );
});

it.each([
  [1, 0],
  [2, 0],
  [2, 1],
  [3, 0],
  [3, 1],
  [3, 2],
])("already shares Boolean probes of arity %s at literal position %s", (arity, position) => {
  const args = (literal: string) =>
    Array.from({ length: arity }, (_, i) => (i === position ? c(literal) : v("x")));
  const rules = [
    rule(
      p("gate", arity === 1 ? c("ok") : v("x")),
      or(pred("source", ...args("read")), pred("source", ...args("write"))),
    ),
  ];
  const query = p("gate", c(arity === 1 ? "ok" : "alice"));
  const selected = specialize(
    compileProgram({ programId: "probe-position-audit", rules }),
    { query, result: "check" },
    capabilities,
  );
  if (selected.kind !== "ok") throw Error(selected.reason);
  expect(findCommonRelationProbes(selected.plan).map((probe) => probe.differingPositions)).toEqual([
    [position],
  ]);
  expect(verifyRelational(lowerRelational(selected.plan))).toEqual([]);
  const terms = args("write").map((term) =>
    term.kind === "variable" ? c("alice") : term,
  ) as Fact["terms"];
  assertEvaluation("split", rules, [f("source", ...terms)], [query], "both");
});

it.each([
  {
    first: '"read", "read"',
    second: '"comment", "comment"',
    call: "action, stage",
    values: [c("read"), c("read")],
  },
  {
    first: '"read", "published"',
    second: '"comment", "review"',
    call: "action, stage",
    values: [c("read"), c("published")],
  },
  {
    first: '"read", "published", doc',
    second: '"comment", "review", doc',
    call: 'action, stage, "doc"',
    values: [c("read"), c("published"), c("doc")],
  },
  {
    first: '"read", "published", 1',
    second: '"comment", "review", 2',
    call: "action, stage, version",
    values: [c("read"), c("published"), c(1)],
  },
])(
  "shares correlated head tuples $first with separate proof routes",
  ({ first, second, call, values }) => {
    const body = first.includes("doc") ? "enabled(doc)" : 'enabled("doc")';
    const rules = compileRules(`
    candidate(${first}) if ${body};
    candidate(${second}) if ${body};
    candidate(${first}) if ${body};
    gate("ok") if candidate(${call});
  `);
    for (const result of ["check", "proof"] as const) {
      const selected = specialize(
        compileProgram({ programId: "tuple-heads", rules }),
        { query: p("gate", c("ok")), result },
        capabilities,
      );
      if (selected.kind !== "ok") throw Error(selected.reason);
      const groups = [...findCommonLiteralBodies(selected.plan).values()].flat();
      expect(groups).toHaveLength(1);
      expect(groups[0]).toHaveLength(3);
      const relational = lowerRelational(selected.plan);
      expect(verifyRelational(relational)).toEqual([]);
      const source = selected.plan.definitions.find((d) => d.predicate.name === "candidate")!;
      expect(
        collectOperators(relational.definitions.find((d) => d.id === source.id)!.input).filter(
          (op) => op.kind === "reference",
        ),
      ).toHaveLength(1);
      if (result === "proof")
        expect(relational.checkWithProof?.groups?.some((g) => g.indexes.length === 3)).toBe(true);
      assertEvaluation(
        "split",
        rules,
        [f("enabled", c("doc"))],
        [
          p("gate", c("ok")),
          p("candidate", ...values),
          p("candidate", c("read"), c("review"), ...values.slice(2)),
        ],
        "both",
        undefined,
        result,
      );
    }
  },
);

it.each([2, 3])("shares %s-position literal probes without crossing tuples", (arity) => {
  const args = (action: string, stage: string, version: number) =>
    [c(action), c(stage), c(version)].slice(0, arity);
  const rules = [
    rule(
      p("gate", c("ok")),
      or(
        pred("source", ...args("read", "published", 1)),
        pred("source", ...args("comment", "review", 2)),
      ),
    ),
  ];
  const query = p("gate", c("ok"));
  const selected = specialize(
    compileProgram({ programId: "tuple-probes", rules }),
    { query, result: "check" },
    capabilities,
  );
  if (selected.kind !== "ok") throw Error(selected.reason);
  expect(findCommonRelationProbes(selected.plan)).toHaveLength(1);
  expect(verifyRelational(lowerRelational(selected.plan))).toEqual([]);
  for (const terms of [
    args("read", "review", 1),
    args("comment", "published", 2),
    args("read", "published", 1),
    args("comment", "review", 2),
  ])
    assertEvaluation("split", rules, [f("source", ...terms)], [query], "both");
});

it("keeps literal alias collisions separate from shared tuple proof routes", () => {
  const rules = compileRules(`
    candidate("read", "published", doc) if source("read", doc);
    candidate("comment", "review", doc) if source("read", doc);
    gate("ok") if candidate(action, stage, "doc");
  `);
  const selected = specialize(
    compileProgram({ programId: "tuple-alias-collision", rules }),
    { query: p("gate", c("ok")), result: "proof" },
    capabilities,
  );
  if (selected.kind !== "ok") throw Error(selected.reason);
  // A semantic producer may reuse a literal ID across occurrences. Construct
  // that alias explicitly because the parser assigns separate occurrence IDs.
  const definition = selected.plan.definitions.find((d) => d.predicate.name === "candidate")!;
  const source = selected.plan.definitions.find((d) => d.predicate.name === "source")!;
  const call = selected.plan.goals.find(
    (g) => g.kind === "relation" && g.reference.definition === source.id,
  )!;
  if (call.kind !== "relation") throw Error("Expected source call");
  const aliased: SemanticPlan = {
    ...selected.plan,
    definitions: selected.plan.definitions.map((d) =>
      d.id === definition.id
        ? {
            ...d,
            clauses: d.clauses.map((clause, index) =>
              index === 0
                ? { ...clause, head: [call.arguments[0], ...clause.head.slice(1)] }
                : clause,
            ),
          }
        : d,
    ),
  };
  expect(findCommonLiteralBodies(aliased).size).toBe(0);
  assertEvaluation(
    "split",
    rules,
    [f("source", c("read"), c("doc"))],
    [
      p("gate", c("ok")),
      p("candidate", c("comment"), c("review"), c("doc")),
      p("candidate", c("read"), c("review"), c("doc")),
    ],
    "both",
    undefined,
    "proof",
  );
});

it.each([
  {
    name: "unary heads and calls",
    first: 'candidate("read") if source("viewer");',
    second: 'candidate("write") if source("editor");',
    call: "action",
    viewer: [c("viewer")],
    editor: [c("editor")],
    read: [c("read")],
    write: [c("write")],
  },
  {
    name: "permuted binary calls",
    first: 'candidate("read", user) if source("viewer", user);',
    second: 'candidate("write", actor) if source("editor", actor);',
    call: 'action, "alice"',
    viewer: [c("viewer"), c("alice")],
    editor: [c("editor"), c("alice")],
    read: [c("read"), c("alice")],
    write: [c("write"), c("alice")],
  },
  {
    name: "typed ternary calls",
    first: 'candidate(user: User, "read", doc: Document) if source(doc, user, "viewer");',
    second: 'candidate(actor: User, "write", item: Document) if source(item, actor, "editor");',
    call: "User:alice, action, Document:doc",
    viewer: [identity("Document", "doc"), identity("User", "alice"), c("viewer")],
    editor: [identity("Document", "doc"), identity("User", "alice"), c("editor")],
    read: [identity("User", "alice"), c("read"), identity("Document", "doc")],
    write: [identity("User", "alice"), c("write"), identity("Document", "doc")],
  },
])(
  "shares paired $name without crossing head and body values",
  ({ first, second, call, viewer, editor, read, write }) => {
    const rules = compileRules(`${first} ${second} ${first} gate("ok") if candidate(${call});`);
    const query = p("gate", c("ok"));
    for (const result of ["check", "proof"] as const) {
      const selected = specialize(
        compileProgram({ programId: "paired-literals", rules }),
        { query, result },
        capabilities,
      );
      if (selected.kind !== "ok") throw Error(selected.reason);
      const groups = [...findCommonLiteralBodies(selected.plan).values()].flat();
      expect(groups).toHaveLength(1);
      expect(groups[0]).toHaveLength(3);
      const relational = lowerRelational(selected.plan);
      expect(verifyRelational(relational)).toEqual([]);
      const definition = selected.plan.definitions.find((d) => d.predicate.name === "candidate")!;
      const body = relational.definitions.find((d) => d.id === definition.id)!;
      expect(collectOperators(body.input).filter((op) => op.kind === "reference")).toHaveLength(1);
      if (result === "proof") {
        const shared = relational.checkWithProof!.groups!.find(
          (group) => group.indexes.length === 3,
        )!;
        expect(shared).toBeDefined();
        expect(
          shared.indexes.map((index) =>
            relational.checkWithProof!.batches[index].claims.flatMap((claim) => {
              const source = relational.checkWithProof!.nodes.find(
                (node) => node.id === claim.node,
              )!;
              return source.claim.kind === "rule" ? [source.claim.ruleIndex] : [];
            }),
          ),
        ).toEqual([[0], [1], [2]]);
      }
      for (const roles of [[], [viewer], [editor], [viewer, editor]]) {
        const facts = roles.map((terms) => f("source", ...terms));
        assertEvaluation(
          "split",
          rules,
          facts,
          [query, p("candidate", ...read), p("candidate", ...write)],
          "both",
          undefined,
          result,
        );
      }
      assertEvaluation(
        "single",
        rules,
        [f("source", ...viewer), f("candidate", ...write)],
        [query, p("candidate", ...write)],
        "both",
        undefined,
        result,
      );
    }
  },
);

it.each(["origin", "demand", "literal", "column", "missing-input"] as const)(
  "rejects a shared literal demand certificate with a mismatched %s",
  (difference) => {
    const rules = compileRules(`
      candidate("read", user) if source("viewer", "published", user);
      candidate("write", actor) if source("editor", "review", actor);
      gate("ok") if candidate(action, "alice");
    `);
    const selected = specialize(
      compileProgram({ programId: "paired-demand-certificate", rules }),
      { query: p("gate", c("ok")), result: "check" },
      capabilities,
    );
    if (selected.kind !== "ok") throw Error(selected.reason);
    const plan = lowerRelational(selected.plan);
    const source = selected.plan.definitions.find((d) => d.predicate.name === "candidate")!;
    const reference = collectOperators(
      plan.definitions.find((d) => d.id === source.id)!.input,
    ).find(
      (op): op is Extract<Operator, { kind: "reference" }> =>
        op.kind === "reference" && !!op.literalDemands,
    )!;
    expect(reference.demand).toBeNull();
    const literalDemands = reference.literalDemands!.map((alternative, index) =>
      index === 0
        ? {
            ...alternative,
            ...(difference === "origin" ? { origin: selected.plan.root } : {}),
            ...(difference === "demand" ? { demand: "different-demand" } : {}),
            bindings: (difference === "missing-input"
              ? alternative.bindings.slice(1)
              : alternative.bindings
            ).map((binding) => ({
              ...binding,
              ...(difference === "literal" ? { literal: "different-literal" } : {}),
              ...(difference === "column" ? { column: "different-column" } : {}),
            })),
          }
        : alternative,
    );
    expect(
      verifyRelational({ ...plan, root: { ...reference, literalDemands } }).map(
        (error) => error.code,
      ),
    ).toContain("literal-demand-contract");
  },
);

it.each(["producer", "input-origin", "peer-class", "specialization", "derived"] as const)(
  "keeps paired bodies separate for incompatible %s demands",
  (difference) => {
    const rules = compileRules(`
      candidate("read", user) if source("viewer", user);
      candidate("write", actor) if source("editor", actor);
      gate("ok") if candidate(action, "alice");
      ${difference === "derived" ? "source(role, user) if assignment(role, user);" : ""}
    `);
    const selected = specialize(
      compileProgram({ programId: "paired-demand-constraints", rules }),
      { query: p("gate", c("ok")), result: "proof" },
      capabilities,
    );
    if (selected.kind !== "ok") throw Error(selected.reason);
    const candidate = selected.plan.definitions.find((d) => d.predicate.name === "candidate")!;
    const call = selected.plan.goals.find(
      (goal) => goal.scope === candidate.clauses[1].scope && goal.kind === "relation",
    )!;
    if (call.kind !== "relation") throw Error("Expected relation call");
    const changed: SemanticPlan = {
      ...selected.plan,
      goals: selected.plan.goals.map((goal) =>
        difference === "specialization" && goal.id === call.id
          ? { ...call, reference: { ...call.reference, specialization: "other" } }
          : goal,
      ),
      demands: selected.plan.demands.map((demand) =>
        demand.id === call.reference.demand
          ? {
              ...demand,
              inputs: demand.inputs.map((input) =>
                input.position === 0
                  ? {
                      ...input,
                      ...(difference === "producer" ? { boundBy: [selected.plan.root] } : {}),
                      ...(difference === "input-origin"
                        ? { source: candidate.clauses[1].head[0] }
                        : {}),
                    }
                  : input,
              ),
              ...(difference === "peer-class" ? { unionWith: ["different-demand"] } : {}),
            }
          : demand,
      ),
    };
    expect(findCommonLiteralBodies(changed).size).toBe(0);
  },
);

it.each([false, true])(
  "shares ordered positive conjunctions with local witnesses and original proof routes (tagged=%s)",
  (tagged) => {
    const source = `
    permission(user, "read", doc) if document_org(doc, org) and role(user, "member", org);
    permission(actor, "comment", item) if document_org(item, organization) and role(actor, "member", organization);
    permission(user, "read", doc) if document_org(doc, org) and role(user, "member", org);
    eligible(user, doc) if permission(user, action, doc);
  `;
    const rules = compileRules(
      tagged
        ? source
            .replaceAll("user,", "user: User,")
            .replaceAll("actor,", "actor: User,")
            .replaceAll("doc)", "doc: Document)")
            .replaceAll("item)", "item: Document)")
            .replaceAll("org)", "org: Organization)")
            .replaceAll("organization)", "organization: Organization)")
        : source,
    );
    const actor = (id: string) => (tagged ? identity("User", id) : c(id));
    const doc = tagged ? identity("Document", "doc") : c("doc");
    const org = (id: string) => (tagged ? identity("Organization", id) : c(id));
    const query = p("eligible", actor("alice"), doc);
    const facts = [
      f("document_org", doc, org("org1")),
      f("document_org", doc, org("org2")),
      f("role", actor("alice"), c("member"), org("org1")),
      f("role", actor("alice"), c("member"), org("org2")),
      f("role", actor("other"), c("member"), org("unrelated")),
      f("permission", actor("stored"), c("custom"), doc),
    ];
    for (const result of ["check", "proof"] as const) {
      const selected = specialize(
        compileProgram({ programId: "conjunction-bodies", rules }),
        { query, result },
        capabilities,
      );
      if (selected.kind !== "ok") throw Error(selected.reason);
      const before = JSON.stringify(selected.plan);
      const groups = [...findCommonLiteralBodies(selected.plan).values()].flat();
      expect(groups).toHaveLength(1);
      expect(groups[0]).toHaveLength(3);
      const plan = lowerRelational(selected.plan);
      expect(verifyRelational(plan)).toEqual([]);
      expect(JSON.stringify(selected.plan)).toBe(before);
      const definition = selected.plan.definitions.find((d) => d.predicate.name === "permission")!;
      const lowered = plan.definitions.find((d) => d.id === definition.id)!;
      const operators = collectOperators(lowered.input);
      expect(lowered.clauses).toEqual([]);
      expect(operators.filter((op) => op.kind === "reference")).toHaveLength(2);
      for (const clause of definition.clauses)
        expect(
          plan.semanticToOperators[clause.id].some((id) => operators.some((op) => op.id === id)),
        ).toBe(true);
      if (result === "proof")
        expect(plan.checkWithProof!.groups!.some((group) => group.indexes.length === 3)).toBe(true);
      assertEvaluation(
        "split",
        rules,
        facts,
        [query, p("eligible", actor("other"), doc), p("eligible", actor("stored"), doc)],
        "both",
        undefined,
        result,
      );
    }
  },
);

it.each([
  {
    name: "correlation",
    second: 'document_org(item, organization) and role(actor, "member", other)',
  },
  {
    name: "literal",
    second: 'document_org(item, organization) and role(actor, "owner", organization)',
  },
  {
    name: "order",
    second: 'role(actor, "member", organization) and document_org(item, organization)',
  },
])("keeps incompatible conjunction $name separate", ({ second }) => {
  const rules = compileRules(`
    permission(user, "read", doc) if document_org(doc, org) and role(user, "member", org);
    permission(actor, "comment", item) if ${second};
    eligible(user, doc) if permission(user, action, doc);
  `);
  const selected = specialize(
    compileProgram({ programId: "conjunction-fallback", rules }),
    { query: p("eligible", c("alice"), c("doc")), result: "check" },
    capabilities,
  );
  if (selected.kind !== "ok") throw Error(selected.reason);
  expect([...findCommonLiteralBodies(selected.plan).values()].flat()).toHaveLength(0);
  expect(verifyRelational(lowerRelational(selected.plan))).toEqual([]);
});

it.each([
  "capture",
  "input",
  "producer",
  "consumer",
  "propagation",
  "peer-class",
  "specialization",
] as const)("keeps joined bodies separate for incompatible %s obligations", (difference) => {
  const rules = compileRules(`
      permission(user, "read", doc) if document_org(doc, org) and role(user, "member", org);
      permission(actor, "comment", item) if document_org(item, organization) and role(actor, "member", organization);
      eligible(user, doc) if permission(user, action, doc);
    `);
  const selected = specialize(
    compileProgram({ programId: "conjunction-demands", rules }),
    { query: p("eligible", c("alice"), c("doc")), result: "check" },
    capabilities,
  );
  if (selected.kind !== "ok") throw Error(selected.reason);
  expect(findCommonLiteralBodies(selected.plan).size).toBe(1);
  const definition = selected.plan.definitions.find((d) => d.predicate.name === "permission")!;
  const clause = definition.clauses[1];
  const call = selected.plan.goals.find(
    (goal) =>
      goal.scope === clause.scope &&
      goal.kind === "relation" &&
      selected.plan.definitions.find((d) => d.id === goal.reference.definition)?.predicate.name ===
        "role",
  );
  if (call?.kind !== "relation" || call.reference.demand === null)
    throw Error("Expected concrete role demand");
  const changed: SemanticPlan = {
    ...selected.plan,
    scopes: selected.plan.scopes.map((scope) =>
      scope.id === clause.scope && difference === "capture"
        ? { ...scope, captures: [definition.formals[0]] }
        : scope,
    ),
    goals: selected.plan.goals.map((goal) =>
      goal.id === call.id && difference === "specialization"
        ? { ...call, reference: { ...call.reference, specialization: "different" } }
        : goal,
    ),
    demands: selected.plan.demands.map((demand) =>
      demand.id === call.reference.demand
        ? {
            ...demand,
            inputs: demand.inputs.map((input) =>
              input.position === 1
                ? {
                    ...input,
                    ...(difference === "input" ? { source: clause.head[1] } : {}),
                    ...(difference === "producer" ? { boundBy: [selected.plan.root] } : {}),
                  }
                : input,
            ),
            ...(difference === "consumer" ? { consumers: [selected.plan.root] } : {}),
            ...(difference === "propagation"
              ? { propagation: [{ from: demand.id, through: [selected.plan.root] }] }
              : {}),
            ...(difference === "peer-class" ? { unionWith: ["unrelated-demand"] } : {}),
          }
        : demand,
    ),
  };
  expect(findCommonLiteralBodies(changed).size).toBe(0);
});

it("retains ordinary lowering when positive conjunction recognition exceeds its node budget", () => {
  const body = Array.from({ length: 17 }, (_, index) => `source(user, "${index}")`).join(" and ");
  const rules = compileRules(
    `candidate("read", user) if ${body}; candidate("write", user) if ${body}; gate("ok") if candidate(action, "alice");`,
  );
  const selected = specialize(
    compileProgram({ programId: "conjunction-budget", rules }),
    { query: p("gate", c("ok")), result: "check" },
    capabilities,
  );
  if (selected.kind !== "ok") throw Error(selected.reason);
  expect(findCommonLiteralBodies(selected.plan).size).toBe(0);
  expect(verifyRelational(lowerRelational(selected.plan))).toEqual([]);
});

it("retains intermediate literal-body clauses needed by implication routes", () => {
  const rules = composeAuthorizationRules(
    compileRules(`
    allow(actor, action, resource) if module_role(actor, action, resource);
    module_role(actor, "read", resource) if user_role(actor, "read", resource);
    user_role(actor, "read", resource) if grant(actor, "reader", resource);
    user_role(actor, "read", resource) if grant(actor, "admin", resource);
  `),
    "authorize",
  );
  const selected = specialize(compileProgram({ rules, programId: "route-grouping" }), {
    query: p("authorize", c("u"), c("read"), c("r")),
    result: "check",
  });
  if (selected.kind !== "ok") throw Error(selected.reason);
  const result = lower(
    selected.plan,
    { ...capabilities, contextFacts: [f("grant", c("u"), c("admin"), c("r"))] },
    fixtureCodec,
  );
  if (result.kind !== "ok") throw Error(result.reason);
  const rendered = result.executable;
  const role = selected.plan.definitions.find(
    (definition) => definition.predicate.name === "user_role",
  )!;
  expect(rendered.strategy.applications).toContainEqual({
    rewrite: "factor-common-literal-body-v6",
    nodeIds: [role.clauses[0].id, role.clauses[0].goal, role.clauses[1].id, role.clauses[1].goal],
  });
  const db = new DatabaseSync(":memory:");
  try {
    const bindings = Object.fromEntries(
      rendered.parameters.map((parameter, i) => {
        const term =
          parameter.kind === "policy-literal"
            ? parameter.policyLiteral.value
            : parameter.kind === "query-slot"
              ? [c("u"), c("read"), c("r")][Number(parameter.querySlot.split(":").at(-1))]
              : [c("u"), c("admin"), c("r")][parameter.argumentPosition];
        return [String(i + 1), fixtureCodec.encode(term)[parameter.encodedComponent]];
      }),
    );
    expect(db.prepare(rendered.sql).all(bindings)).toHaveLength(1);
  } finally {
    db.close();
  }
});

it("folds finite policy facts only for a closed predicate, preserving tuple correlations", () => {
  const policy = compileProgram({
    programId: "finite-facts",
    rules: compileRules(`
      pair("a", 1);
      pair("b", 2);
      allowed(x, y) if pair(x, y) and candidate(x, y);
    `),
  });
  const selected = specialize(
    policy,
    { query: p("allowed", v("x"), v("y")), result: "bindings" },
    capabilities,
  );
  if (selected.kind !== "ok") throw Error(selected.reason);
  const isPair = (predicate: { name: string; arity: number }) =>
    predicate.name === "pair" && predicate.arity === 2;
  const folded = lowerRelational(selected.plan, "typed-set", "baseline", isPair);
  const open = lowerRelational(selected.plan);
  const calledPair = (plan: ReturnType<typeof lowerRelational>) => {
    const pair = plan.semantic.definitions.find((definition) => isPair(definition.predicate))!;
    const allowed = plan.semantic.definitions.find(
      (definition) => definition.predicate.name === "allowed",
    )!;
    return collectOperators(
      plan.definitions.find((definition) => definition.id === allowed.id)!.input,
    ).some((op) => op.kind === "reference" && op.definition === pair.id);
  };
  expect(calledPair(open)).toBe(true);
  expect(calledPair(folded)).toBe(false);
  expect(verifyRelational(folded)).toEqual([]);
  const db = new DatabaseSync(":memory:");
  try {
    const runtime = createExperimentalRuntime({
      backend,
      compileProgram,
      specialize,
      deriveSemanticCacheIdentity,
      lower,
      deriveSqlCacheIdentity,
      cacheMode: "both",
      adapter: { query: (sql, ...params) => db.prepare(sql).all(...(params as never[])) },
    });
    const evaluate = (contextFacts: Fact[]) =>
      runtime.evaluate({
        policy,
        query: p("allowed", v("x"), v("y")),
        result: "bindings",
        capabilities: {
          ...capabilities,
          key: JSON.stringify(contextFacts.map((fact) => [fact.name, fact.terms.length])),
          contextFacts,
        },
        limits: { maxRows: 10, timeoutMs: 1000 },
      });
    const candidate = f("candidate", c("a"), c(2));
    expect(evaluate([candidate])).toMatchObject({
      kind: "success",
      answer: { kind: "bindings", bindings: [] },
    });
    expect(evaluate([candidate, f("pair", c("a"), c(2))])).toMatchObject({
      kind: "success",
      answer: { kind: "bindings", bindings: [{ x: c("a"), y: c(2) }] },
    });
  } finally {
    db.close();
  }
});

it("folds finite policy facts on type-specialized closed predicates", () => {
  const policy = compileProgram({
    programId: "typed-finite-facts",
    rules: compileRules(`
      role_grants("admin", "read");
      role_grants("editor", "read");
      role_grants("admin", "write");
      allow(u: User, "read", d: Document) if role_grants(r, "read") and membership(u, r, d);
      allow(u: Service, "read", d: Document) if service_access(u, d);
    `),
  });
  const selected = specialize(
    policy,
    {
      query: p("allow", identity("User", "u1"), c("read"), identity("Document", "d1")),
      result: "check",
    },
    capabilities,
  );
  if (selected.kind !== "ok") throw Error(selected.reason);
  const isRoleGrants = (predicate: { name: string; arity: number }) =>
    predicate.name === "role_grants" && predicate.arity === 2;
  const roleGrants = selected.plan.definitions.find((definition) =>
    isRoleGrants(definition.predicate),
  )!;
  expect(roleGrants.typeRestriction).toBeDefined();
  const folded = lowerRelational(selected.plan, "typed-set", "baseline", isRoleGrants);
  const allow = folded.semantic.definitions.find(
    (definition) => definition.predicate.name === "allow",
  )!;
  expect(
    collectOperators(
      folded.definitions.find((definition) => definition.id === allow.id)!.input,
    ).some((op) => op.kind === "reference" && op.definition === roleGrants.id),
  ).toBe(false);
  expect(verifyRelational(folded)).toEqual([]);
});

it("applies scalar qualifiers before ordering in a demand-specialized recursive rule", () => {
  const policy = compileProgram({
    programId: "scalar-ordering",
    rules: compileRules(`
      path(x, y) if edge(x, y);
      path(x, z) if edge(x, y) and threshold(value: int) and value > 1 and path(y, z);
    `),
  });
  const db = new DatabaseSync(":memory:");
  try {
    const runtime = createExperimentalRuntime({
      backend,
      compileProgram,
      specialize,
      deriveSemanticCacheIdentity,
      lower,
      deriveSqlCacheIdentity,
      cacheMode: "both",
      adapter: { query: (sql, ...params) => db.prepare(sql).all(...(params as never[])) },
    });
    for (const [threshold, expected] of [
      [identity("User", "other"), false],
      [c(2), true],
    ] as const) {
      const actual = runtime.evaluate({
        policy,
        query: p("path", c("a"), c("z")),
        result: "check",
        capabilities: {
          ...capabilities,
          key: "scalar-ordering",
          contextFacts: [
            f("edge", c("a"), c("b")),
            f("edge", c("b"), c("z")),
            f("threshold", threshold),
          ],
        },
        limits: { maxRows: 10, timeoutMs: 1000 },
      });
      expect(actual).toMatchObject({
        kind: "success",
        answer: { kind: "boolean", value: expected },
      });
    }
  } finally {
    db.close();
  }
});

it("hoists common actor-only gates across allow routes without suppressing stored alternatives", () => {
  const policy = compileProgram({
    programId: "actor-gates",
    rules: compileRules(`
    allow(actor, "read", doc) if reader(actor, doc) and enabled(actor) and not blocked(actor);
    allow(actor, "read", doc) if writer(actor, doc) and enabled(actor) and not blocked(actor);
  `),
  });
  const query = p("allow", c("alice"), c("read"), c("doc"));
  const selected = specialize(policy, { query, result: "check" }, capabilities);
  if (selected.kind !== "ok") throw Error(selected.reason);
  const closed = lowerRelational(
    selected.plan,
    "typed-set",
    "baseline",
    (predicate) => predicate.name === "allow",
  );
  const open = lowerRelational(selected.plan);
  const count = (plan: ReturnType<typeof lowerRelational>, name: string) => {
    const target = plan.semantic.definitions.find(
      (definition) => definition.predicate.name === name,
    )!;
    const allow = plan.semantic.definitions.find(
      (definition) => definition.predicate.name === "allow",
    )!;
    return collectOperators(
      plan.definitions.find((definition) => definition.id === allow.id)!.input,
    ).filter((op) => op.kind === "reference" && op.definition === target.id).length;
  };
  for (const gate of ["enabled", "blocked"]) {
    expect(count(open, gate)).toBe(2);
    expect(count(closed, gate)).toBe(1);
  }
  expect(verifyRelational(closed)).toEqual([]);
  const db = new DatabaseSync(":memory:");
  try {
    const runtime = createExperimentalRuntime({
      backend,
      compileProgram,
      specialize,
      deriveSemanticCacheIdentity,
      lower,
      deriveSqlCacheIdentity,
      cacheMode: "both",
      adapter: { query: (sql, ...params) => db.prepare(sql).all(...(params as never[])) },
    });
    const reader = f("reader", c("alice"), c("doc"));
    const enabled = f("enabled", c("alice"));
    const blocked = f("blocked", c("alice"));
    const asserted = f("allow", c("alice"), c("read"), c("doc"));
    for (const [contextFacts, expected] of [
      [[reader], false],
      [[reader, enabled], true],
      [[reader, enabled, blocked], false],
      [[reader, enabled, blocked, asserted], true],
    ] as const) {
      const actual = runtime.evaluate({
        policy,
        query,
        result: "check",
        capabilities: {
          ...capabilities,
          key: JSON.stringify(contextFacts.map((fact) => [fact.name, fact.terms.length])),
          contextFacts,
        },
        limits: { maxRows: 10, timeoutMs: 1000 },
      });
      expect(actual).toMatchObject({
        kind: "success",
        answer: { kind: "boolean", value: expected },
      });
    }
  } finally {
    db.close();
  }
});

it("preserves actor variable binding when a hoisted positive gate precedes another consumer", () => {
  const policy = compileProgram({
    programId: "hoisted-gate-leading",
    rules: compileRules(`
      allow(actor, "read", doc) if enabled(actor) and actor != "guest" and reader(actor, doc);
      allow(actor, "read", doc) if enabled(actor) and actor != "guest" and writer(actor, doc);
    `),
  });
  const query = p("allow", c("alice"), c("read"), c("doc"));
  const selected = specialize(policy, { query, result: "check" }, capabilities);
  if (selected.kind !== "ok") throw Error(selected.reason);
  const closed = lowerRelational(
    selected.plan,
    "typed-set",
    "baseline",
    (predicate) => predicate.name === "allow",
  );
  expect(verifyRelational(closed)).toEqual([]);
  const db = new DatabaseSync(":memory:");
  try {
    const runtime = createExperimentalRuntime({
      backend,
      compileProgram,
      specialize,
      deriveSemanticCacheIdentity,
      lower,
      deriveSqlCacheIdentity,
      cacheMode: "both",
      adapter: { query: (sql, ...params) => db.prepare(sql).all(...(params as never[])) },
    });
    const evaluate = (actor: string, contextFacts: Fact[]) =>
      runtime.evaluate({
        policy,
        query: p("allow", c(actor), c("read"), c("doc")),
        result: "check",
        capabilities: {
          ...capabilities,
          key: JSON.stringify(contextFacts.map((fact) => [fact.name, fact.terms.length])),
          contextFacts,
        },
        limits: { maxRows: 10, timeoutMs: 1000 },
      });
    expect(
      evaluate("alice", [f("enabled", c("alice")), f("reader", c("alice"), c("doc"))]),
    ).toMatchObject({ kind: "success", answer: { kind: "boolean", value: true } });
    expect(
      evaluate("guest", [f("enabled", c("guest")), f("reader", c("guest"), c("doc"))]),
    ).toMatchObject({ kind: "success", answer: { kind: "boolean", value: false } });
  } finally {
    db.close();
  }
});

it("folds multiple single-variable literal-set facts without multiplying row budget", () => {
  const policy = compileProgram({
    programId: "literal-set-folding",
    rules: compileRules(`
      allowed_role("r1");
      allowed_role("r2");
      allowed_role("r3");
      allowed_role("r4");
      allowed_status("s1");
      allowed_status("s2");
      allowed_status("s3");
      allowed_status("s4");
      allow(u, d) if allowed_role(r) and allowed_status(s) and membership(u, r, s, d);
    `),
  });
  const query = p("allow", c("alice"), c("doc"));
  const selected = specialize(policy, { query, result: "check" }, capabilities);
  if (selected.kind !== "ok") throw Error(selected.reason);
  const closed = lowerRelational(
    selected.plan,
    "typed-set",
    "baseline",
    (predicate) => predicate.name === "allowed_role" || predicate.name === "allowed_status",
  );
  const allow = closed.semantic.definitions.find(
    (definition) => definition.predicate.name === "allow",
  )!;
  const refs = collectOperators(
    closed.definitions.find((definition) => definition.id === allow.id)!.input,
  )
    .filter((op) => op.kind === "reference")
    .map((op) => closed.semantic.definitions.find((d) => d.id === op.definition)?.predicate.name);
  expect(refs).not.toContain("allowed_role");
  expect(refs).not.toContain("allowed_status");
  expect(verifyRelational(closed)).toEqual([]);
});

it("folds non-recursive finite facts even when an unrelated recursive region exists", () => {
  const policy = compileProgram({
    programId: "finite-facts-with-recursion",
    rules: compileRules(`
      role_grants("admin", "read");
      role_grants("editor", "read");
      ancestor(x, y) if parent(x, y);
      ancestor(x, z) if parent(x, y) and ancestor(y, z);
      allow(u, "read", d) if role_grants(r, "read") and membership(u, r, d);
      allow(u, "read", d) if ancestor(d, f) and membership(u, "admin", f);
    `),
  });
  const query = p("allow", c("alice"), c("read"), c("doc"));
  const selected = specialize(policy, { query, result: "check" }, capabilities);
  if (selected.kind !== "ok") throw Error(selected.reason);
  expect(selected.plan.regions.length).toBeGreaterThan(0);
  const closed = lowerRelational(
    selected.plan,
    "typed-set",
    "baseline",
    (predicate) => predicate.name === "role_grants",
  );
  const allow = closed.semantic.definitions.find(
    (definition) => definition.predicate.name === "allow",
  )!;
  const roleGrantsIds = new Set(
    closed.semantic.definitions
      .filter((definition) => definition.predicate.name === "role_grants")
      .map((definition) => definition.id),
  );
  expect(
    collectOperators(
      closed.definitions.find((definition) => definition.id === allow.id)!.input,
    ).some((op) => op.kind === "reference" && roleGrantsIds.has(op.definition)),
  ).toBe(false);
  expect(verifyRelational(closed)).toEqual([]);
});
