import { testPostgresAdapter } from "../testing/adapter.js";
import { afterAll, beforeAll, expect, it } from "vitest";
import pg from "pg";
import { PGlite } from "@electric-sql/pglite";
import { createPostgresProgramEvaluator } from "./evaluation.js";
import type { Condition } from "@useverdict/engine";

const embedded = process.env.VERDICT_PG_TEST_URL ? null : new PGlite();
const client = embedded ?? new pg.Client({ connectionString: process.env.VERDICT_PG_TEST_URL });
const who = { kind: "variable" as const, name: "who" };
const user = { kind: "identity" as const, type: "User", id: "u1" };
const call = (name: string): Condition => ({
  kind: "predicate",
  predicate: { name, terms: [who] },
});
beforeAll(async () => {
  if (!embedded) await (client as pg.Client).connect();
  await (embedded
    ? embedded.exec(
        "CREATE TEMP TABLE trace_left(id text); CREATE TEMP TABLE trace_right(id text); INSERT INTO trace_left VALUES ('u1')",
      )
    : (client as pg.Client).query(
        "CREATE TEMP TABLE trace_left(id text); CREATE TEMP TABLE trace_right(id text); INSERT INTO trace_left VALUES ('u1')",
      ));
});
afterAll(() => (embedded ? embedded.close() : (client as pg.Client).end()));
it("retains public duplicate bindings", async () => {
  const evaluator = createPostgresProgramEvaluator(
    {
      rules: [
        { head: { name: "allowed", terms: [who] }, body: call("left") },
        { head: { name: "allowed", terms: [who] }, body: call("left") },
      ],
    },
    {
      sources: [
        {
          predicate: "left",
          schema: "pg_temp",
          table: "trace_left",
          terms: [{ column: "id", type: { kind: "identity", type: "User" }, physicalType: "text" }],
        },
      ],
      adapter: testPostgresAdapter({
        query: async (sql, parameters) =>
          embedded
            ? embedded.query(sql, [...parameters])
            : (client as pg.Client).query(sql, [...parameters]),
      }),
    },
  );
  expect(await evaluator.query({ name: "allowed", terms: [who] })).toEqual([
    { who: user },
    { who: user },
  ]);
});

import { CORPUS } from "../../../../test/test-fixtures/src/compiler/corpus.js";
import { validateSuccessfulEvidence } from "../../../../test/test-fixtures/src/compiler/successful-evidence.js";
import { createParitySources, adaptPublicFactArity } from "../testing/parity-fixtures.js";
import type { BoundQuery, GroundTerm } from "@useverdict/engine";
import { stringifyValues } from "@useverdict/values";

it("plans aliased transitivity for checks, bindings and proofs", async () => {
  const fixture = CORPUS.find((test) => test.id === "nonlinear-recursion")!;
  const x = { kind: "variable" as const, name: "x" };
  const y = { kind: "variable" as const, name: "y" };
  const z = { kind: "variable" as const, name: "z" };
  const alias = { kind: "variable" as const, name: "alias" };
  const atom = (name: string, terms: (typeof x)[]): Condition => ({
    kind: "predicate",
    predicate: { name, terms },
  });
  const rules = [
    { head: { name: "reach", terms: [x, y] }, body: atom("edge", [x, y]) },
    {
      head: { name: "reach", terms: [x, z] },
      body: {
        kind: "and" as const,
        conditions: [atom("eq", [y, alias]), atom("reach", [x, y]), atom("reach", [alias, z])],
      },
    },
  ];
  const executor = {
    connection: "dedicated" as const,
    query: async (sql: string, values: unknown[] = []) =>
      embedded
        ? embedded.query<Record<string, unknown>>(sql, values)
        : (client as pg.Client).query(sql, values),
  };
  await executor.query("BEGIN");
  try {
    const sources = await createParitySources(executor, fixture.facts);
    const evaluation = createPostgresProgramEvaluator(
      { rules },
      { sources, adapter: testPostgresAdapter(executor) },
    );
    const [a, b] = fixture.facts[0].terms;
    const target = fixture.facts[1].terms[1];
    const query = { name: "reach", terms: [a, target] };
    expect(await evaluation.check(query)).toBe(true);
    expect(await evaluation.query({ name: "reach", terms: [a, z] })).toEqual(
      expect.arrayContaining([{ z: b }, { z: target }]),
    );
    const proof = await evaluation.prove(query);
    expect(proof.evidence?.trace.nodes.map((node) => node.claim)).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          kind: "rule",
          ruleIndex: 1,
          bindings: { x: a, y: b, alias: b, z: target },
        }),
        { kind: "comparison", operator: "eq", left: b, right: b },
      ]),
    );
  } finally {
    await executor.query("ROLLBACK");
  }
});

const evidenceCases = new Set([
  "constant-head-list",
  "qualified-head-list",
  "direct-typed",
  "join-or-parameters",
  "constant-qualified-heads",
  "missing-edb-derived-relation",
  "mixed-edb-idb-compatibility",
  "mixed-edb-idb-failing-rule",
  "mixed-edb-idb-duplicate-proof",
  "mixed-edb-idb-negation",
  "diamond-self-cycle",
  "multi-node-cycle",
  "empty-seeds",
  "mutual-recursion",
  "shared-recursive-bindings",
  "nonlinear-recursion",
  "folder-disconnected",
  "unification-branch-continuation",
  "unification-transitive-type-conflict",
  "unification-recursive-alias",
]);
for (const original of CORPUS.filter(
  (fixture) =>
    evidenceCases.has(fixture.id) ||
    (fixture.id.startsWith("comparison-") &&
      fixture.queries.some((query) => query.expected.kind === "success")) ||
    fixture.id.startsWith("cross-scc-depth") ||
    fixture.id.startsWith("folder-depth"),
)) {
  it(
    `recovers finite original-source evidence: ${original.id}`,
    async () => {
      const fixture = adaptPublicFactArity(original);
      const executor = {
        connection: "dedicated" as const,
        query: async (sql: string, values: unknown[] = []) =>
          embedded
            ? embedded.query<Record<string, unknown>>(sql, values)
            : (client as pg.Client).query(sql, values),
      };
      // Keep the shared trace fixtures while discarding each corpus case's temporary tables.
      await executor.query("BEGIN");
      try {
        const sources = await createParitySources(executor, fixture.facts);
        const definition = { rules: fixture.rules, key: fixture.programId };
        const evaluations = [
          createPostgresProgramEvaluator(definition, {
            sources,
            adapter: testPostgresAdapter(executor),
          }),
        ];
        for (const evaluation of evaluations)
          for (const test of fixture.queries) {
            if (test.expected.kind !== "success") continue;
            const queries: BoundQuery[] =
              test.expected.answer.kind === "boolean"
                ? [test.query as BoundQuery]
                : test.expected.answer.kind === "bindings"
                  ? test.expected.answer.bindings.map((row) => ({
                      name: test.query.name,
                      terms: test.query.terms.map((term) =>
                        term.kind === "variable" ? row[term.name] : term,
                      ) as GroundTerm[],
                    }))
                  : [];
            for (const query of queries) {
              const expected =
                test.expected.answer.kind === "boolean" ? test.expected.answer.value : true;
              const result = await evaluation.prove(query);
              expect(result.result).toBe(expected);
              expect(result.context.executionScope.kind).toBe("statement");
              expect(
                result.evidence !== null ? "proof" : result.result ? "incomplete" : "non-match",
                stringifyValues(result),
              ).toBe(expected ? "proof" : "non-match");
              if (result.evidence === null) continue;
              const negated = result.evidence.trace.nodes.some((node) => node.claim.kind === "not");
              if (!negated)
                expect(
                  validateSuccessfulEvidence({
                    rules: fixture.rules,
                    facts: fixture.facts,
                    query,
                    evidence: result.evidence.trace,
                    limits: { maxIterations: 100, maxTuples: 10000 },
                  }),
                ).toMatchObject({ kind: "valid" });
              else
                for (const { claim } of result.evidence.trace.nodes)
                  if (claim.kind === "absence")
                    expect(fixture.facts).not.toContainEqual(claim.query);
            }
          }
      } finally {
        await executor.query("ROLLBACK");
      }
    },
    original.id === "unification-branch-continuation" ? 120000 : 30000,
  );
}
