import { expect, it } from "vitest";
import { constant } from "../../types.js";
import type { Condition, Query, Rule, Variable } from "../../types.js";
import { compileProgram } from "./compile-program.js";
import { specialize } from "./specialize.js";
import { verify } from "./verify.js";
import type { StoreCapabilities } from "../experiments/contracts.js";
import type { SemanticPlan } from "./types.js";

type Mutable<T> = T extends object ? { -readonly [K in keyof T]: Mutable<T[K]> } : T;
const capabilities: StoreCapabilities = {
  identityCodec: { encoding: "compact-v1", allocationVersion: 1, nextCode: 16, entries: [] },
  key: "presentation",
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

const variable = (name: string, qualifier?: string): Variable => ({
  kind: "variable",
  name,
  ...(qualifier ? { qualifier } : {}),
});
const atom = (name: string, ...terms: Query["terms"]): Condition => ({
  kind: "predicate",
  predicate: { name, terms },
});
const policy = (rules: Rule[]) => compileProgram({ rules, programId: "presentation" });

it("source presentation keeps qualifier locations separate from synthesized type checks", () => {
  const p = policy([
    {
      head: { name: "p", terms: [variable("head", "User")] },
      body: {
        kind: "and",
        conditions: [
          atom("edge", variable("head"), { ...variable("local"), qualifier: "" }),
          atom("edge", variable("head"), variable("local", "Folder")),
          atom("edge", variable("head"), variable("local")),
        ],
      },
    },
  ]);
  expect(p.presentation).toBeDefined();
  const presentation = p.presentation!;
  const clause = presentation.definitions.find((d) => d.clauses.length)!.clauses[0];
  expect(clause.recipe).toBe("inline-body-with-qualifier-wrapper-v1");
  const body = presentation.nodes.find((n) => n.id === clause.body)!;
  expect(body.kind).toBe("and");
  if (body.kind !== "and") throw new Error("Expected source AND");
  const calls = body.children.map((id) => presentation.nodes.find((n) => n.id === id)!);
  expect(calls.map((n) => (n.kind === "call" ? n.arguments : []))).toEqual(
    ["", "Folder", null].map((qualifier) => [
      { ...clause.head[0], qualifier: null },
      { kind: "variable", variable: clause.displayBindings[1].variable, name: "local", qualifier },
    ]),
  );
  expect(clause.head[0]).toMatchObject({ name: "head", qualifier: "User" });
  expect(presentation.synthesized.map((entry) => entry.purpose)).toEqual([
    "qualifier-check",
    "qualifier-check",
    "qualifier-wrapper",
  ]);
  const semanticClause = p.definitions.find((d) => d.clauses.length)!.clauses[0];
  expect(p.goals.find((g) => g.id === semanticClause.goal)).toMatchObject({
    kind: "and",
    goals: [body.goal, ...presentation.synthesized.slice(0, 2).map((s) => s.goal)],
  });
  expect(
    specialize(
      p,
      {
        query: { name: "p", terms: [variable("query")] },
        result: "proof",
      },
      capabilities,
    ).kind,
  ).toBe("ok");
});

it("clause presentation distinguishes head aliases from standardized local names", () => {
  const p = policy([
    {
      head: { name: "p", terms: [variable("x"), variable("x")] },
      body: {
        kind: "and",
        conditions: [atom("q", variable("local")), atom("q", variable("local"))],
      },
    },
  ]);
  expect(p.presentation).toBeDefined();
  const presentation = p.presentation!;
  const clause = presentation.definitions.find((d) => d.clauses.length)!.clauses[0];
  expect(clause.displayBindings.map(({ sourceName, source }) => ({ sourceName, source }))).toEqual([
    { sourceName: "x", source: { kind: "call-argument", position: 1 } },
    { sourceName: "local", source: { kind: "local", naming: "invocation-scoped-v1" } },
  ]);
  const calls = presentation.nodes.filter((n) => n.kind === "call");
  expect(calls).toHaveLength(2);
  expect(calls[0].id).not.toBe(calls[1].id);
  expect(calls[0].arguments).toEqual(calls[1].arguments);
});

it("source recipes inline a single derived body and represent a bodyless rule as empty AND", () => {
  const p = policy([
    { head: { name: "p", terms: [] }, body: atom("q", constant("literal")) },
    { head: { name: "q", terms: [constant("literal")] } },
  ]);
  expect(p.presentation).toBeDefined();
  const presentation = p.presentation!;
  const definitions = presentation.definitions.filter((d) => d.clauses.length);
  expect(definitions.map((d) => d.recipe)).toEqual(
    Array(2).fill({
      kind: "relation-alternatives-v1",
      noApplicableClause: "pattern",
      oneDerivedAlternative: "inline",
      manyAlternatives: "or",
      recursionCut: "fixedpoint",
      storedFacts: "additive",
    }),
  );
  expect(definitions.map((d) => d.clauses[0].recipe)).toEqual(["inline-body-v1", "inline-body-v1"]);
  expect(
    definitions.map((d) => presentation.nodes.find((n) => n.id === d.clauses[0].body)?.recipe),
  ).toEqual(["relation-call-v1", "bodyless-rule-empty-and-v1"]);
  const call = presentation.nodes.find((n) => n.kind === "call")!;
  expect(call.arguments).toEqual([{ kind: "policy-literal", literal: p.literals[0].id }]);
});

it.each([
  "reserved-qualifier",
  "foreign-goal",
  "reordered-source-children",
  "foreign-display-variable",
  "synthesized-as-source",
  "missing-clause-presentation",
  "wrong-head-alias-position",
  "query-presentation-mismatch",
  "clause-body-descendant",
  "qualifier-wrapper-recipe",
  "qualifier-wrapper-body-mismatch",
])("presentation verifier rejects %s", (mutation) => {
  const qualified =
    mutation === "synthesized-as-source" ||
    mutation === "qualifier-wrapper-body-mismatch" ||
    mutation === "qualifier-wrapper-recipe";
  const outcome = specialize(
    policy([
      {
        head: { name: "p", terms: [variable("x", qualified ? "User" : undefined), variable("x")] },
        body: {
          kind: "and",
          conditions: [atom("a", variable("x"), variable("local")), atom("b", variable("local"))],
        },
      },
    ]),
    {
      query: { name: "p", terms: [variable("query", "User"), variable("query")] },
      result: "proof",
    },
    capabilities,
  );
  if (outcome.kind !== "ok") throw new Error(outcome.reason);
  expect(verify(outcome.plan)).toEqual([]);
  const p = structuredClone(outcome.plan) as Mutable<SemanticPlan>;
  const presentation = p.presentation!;
  const definition = presentation.definitions.find((d) => d.clauses.length)!;
  const clause = definition.clauses[0];
  const body = presentation.nodes.find((n) => n.id === clause.body)!;
  if (body.kind !== "and") throw new Error("Expected AND");
  const call = presentation.nodes.find((n) => n.id === body.children[0])!;
  if (call.kind !== "call") throw new Error("Expected call");
  if (mutation === "reserved-qualifier") {
    const term = call.arguments[0];
    if (term.kind !== "variable") throw new Error("Expected variable");
    term.qualifier = "Number";
  }
  if (mutation === "foreign-goal") call.goal = "missing";
  if (mutation === "reordered-source-children") body.children.reverse();
  if (mutation === "foreign-display-variable") {
    const term = call.arguments[0];
    if (term.kind !== "variable") throw new Error("Expected variable");
    term.variable = p.specialization.variables[0].id;
  }
  if (mutation === "synthesized-as-source") call.goal = presentation.synthesized[0].goal;
  if (mutation === "missing-clause-presentation") definition.clauses = [];
  if (mutation === "wrong-head-alias-position")
    clause.displayBindings[0].source = { kind: "call-argument", position: 0 };
  if (mutation === "query-presentation-mismatch") {
    const term = presentation.query.arguments[0];
    if (term.kind !== "variable") throw new Error("Expected query variable");
    term.qualifier = null;
  }
  if (mutation === "clause-body-descendant" || mutation === "qualifier-wrapper-body-mismatch")
    clause.body = call.id;
  if (mutation === "qualifier-wrapper-recipe") clause.recipe = "inline-body-v1";
  expect(verify(p).map((d) => d.code)).toContain(
    `presentation-${mutation === "reserved-qualifier" ? "qualifier" : mutation}`,
  );
});
