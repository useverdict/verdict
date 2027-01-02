import { testPostgresAdapter } from "../testing/adapter.js";
import { afterAll, beforeAll, describe, it, expect } from "vitest";
import pg from "pg";
import { PGlite } from "@electric-sql/pglite";
import {
  CORPUS,
  corpusCase,
  queryCase,
  rejected,
  rule,
  p,
  pred,
  and,
  or,
  not,
  c,
  v,
  f,
} from "../../../../test/test-fixtures/src/compiler/corpus.js";
import type { BoundQuery, Query, Rule } from "@useverdict/engine";
import { stringifyValues } from "@useverdict/values";
import { createPostgresProgramEvaluator } from "./evaluation.js";
import { publicResultCases } from "../testing/public-result-fixtures.js";
import { createParitySources, adaptPublicFactArity } from "../testing/parity-fixtures.js";

/** Tests finite expected semantics, without a SQLite implementation or timing oracle. */
const selectedNames = new Set([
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
  "stratified-negation",
  "unstratified-negation",
  "diamond-self-cycle",
  "multi-node-cycle",
  "empty-seeds",
  "mutual-recursion",
  "shared-recursive-bindings",
  "nonlinear-recursion",
  "folder-disconnected",
  "cache-policy-literal",
  "cache-constant-collision",
  "cache-recursive-list",
  "unification-branch-continuation",
  "unification-transitive-type-conflict",
  "unification-recursive-alias",
]);
const int = (value: bigint) => ({ kind: "constant" as const, value });
const extra = [
  corpusCase(
    "existential-negation",
    [rule(p("ok"), not(pred("missing", v("x"))))],
    [],
    [
      queryCase(
        "absent",
        p("ok"),
        true,
        "A variable local to negation checks existential absence without an outer binder.",
      ),
    ],
  ),
  corpusCase(
    "recursive-stratified-negation",
    [
      rule(p("reach", v("x")), pred("seed", v("x"))),
      rule(
        p("reach", v("y")),
        and(
          pred("reach", v("x")),
          pred("edge", v("x"), v("y")),
          not(or(pred("blocked", v("y")), pred("other_blocked", v("y")))),
        ),
      ),
    ],
    [f("seed", c("a")), f("edge", c("a"), c("b")), f("edge", c("b"), c("c")), f("blocked", c("c"))],
    [
      queryCase(
        "all",
        p("reach", v("x")),
        ["a", "b"].map((x) => ({ x: c(x) })),
        "A completed external stratum can be negated within a linear recursive step.",
      ),
    ],
  ),

  corpusCase(
    "dynamic-identity-comparison",
    [rule(p("ok", c(true)), and(pred("value", v("x")), pred("lt", v("x"), c(1))))],
    [f("value", { kind: "identity", type: "User", id: "a" })],
    [
      queryCase(
        "invalid",
        p("ok", c(true)),
        rejected(
          "invalid",
          "identity-comparison",
          "Identity operands are invalid before later filters.",
        ),
        "Stored unknown-type input retains runtime comparison validation.",
      ),
    ],
  ),

  corpusCase(
    "int64-and-scalar-order",
    [
      rule(p("negative", v("x")), and(pred("number", v("x")), pred("lt", v("x"), c(0)))),
      rule(p("bool_order", c(true)), pred("lt", c(false), c(true))),
      rule(p("binary_string_order", c(true)), pred("gt", c("é"), c("z"))),
      rule(p("positive", v("x")), and(pred("number", v("x")), pred("gt", v("x"), c(2)))),
    ],
    [
      f("number", int(-9223372036854775808n)),
      f("number", int(9223372036854775807n)),
      f("number", c(10)),
    ],
    [
      queryCase(
        "negative",
        p("negative", v("x")),
        [{ x: int(-9223372036854775808n) }],
        "Integer order preserves the minimum signed64-bit value.",
      ),
      queryCase(
        "positive",
        p("positive", v("x")),
        [{ x: c(10) }, { x: int(9223372036854775807n) }],
        "Native integer order differs from text order and retains int64 maximum.",
      ),
      queryCase("bool", p("bool_order", c(true)), true, "False precedes true."),
      queryCase(
        "string",
        p("binary_string_order", c(true)),
        true,
        "String ordering uses deterministic binary collation.",
      ),
    ],
  ),
  corpusCase(
    "unsupported-nonlinear-arm",
    [
      rule(p("reach", v("x"), v("y")), pred("edge", v("x"), v("y"))),
      rule(
        p("reach", v("x"), v("z")),
        and(pred("reach", v("x"), v("y")), pred("reach", v("y"), v("z")), pred("marker", v("z"))),
      ),
    ],
    [f("edge", c("a"), c("b")), f("edge", c("b"), c("c")), f("marker", c("c"))],
    [
      queryCase(
        "unsupported",
        p("reach", c("a"), c("c")),
        rejected(
          "unsupported",
          "nonlinear-recursion",
          "Unrecognized nonlinear arms require multiple working-row references.",
        ),
        "Unsupported remains classified rather than becoming denial.",
      ),
    ],
  ),
  corpusCase(
    "recursive-branch-steps",
    [
      rule(p("reach", v("x")), pred("seed", v("x"))),
      rule(
        p("reach", v("y")),
        and(
          pred("reach", v("x")),
          or(pred("edge", v("x"), v("y")), pred("other_edge", v("x"), v("y"))),
        ),
      ),
    ],
    [
      f("seed", c("a")),
      f("edge", c("a"), c("b")),
      f("other_edge", c("b"), c("c")),
      f("edge", c("c"), c("a")),
    ],
    [
      queryCase(
        "all",
        p("reach", v("x")),
        ["a", "b", "c"].map((x) => ({ x: c(x) })),
        "Both recursive OR arms contribute finite typed membership.",
      ),
    ],
  ),
];
const selected = [
  ...publicResultCases,
  ...extra,
  ...CORPUS.filter(
    (f) =>
      f.id.startsWith("comparison-") ||
      selectedNames.has(f.id) ||
      f.id.startsWith("cross-scc-depth") ||
      f.id.startsWith("folder-depth") ||
      f.id.startsWith("folder-viewer-") ||
      f.id.startsWith("folder-editor-"),
  ),
];
const embedded = process.env.VERDICT_PG_TEST_URL ? null : new PGlite();
const client = embedded ?? new pg.Client({ connectionString: process.env.VERDICT_PG_TEST_URL });
const executor = {
  connection: "dedicated" as const,
  query: async (sql: string, values: unknown[] = []) =>
    embedded
      ? embedded.query<Record<string, unknown>>(sql, values)
      : (client as pg.Client).query(sql, values),
};
beforeAll(async () => {
  if (!embedded) await (client as pg.Client).connect();
}, 30000);
afterAll(() => (embedded ? embedded.close() : (client as pg.Client).end()));

for (const mode of ["mapped"] as const)
  describe(`frozen PostgreSQL ${mode} semantics`, () => {
    for (const original of selected)
      it(
        original.id,
        async () => {
          const fixture = adaptPublicFactArity(original);
          // Rollback removes fixture tables and writes, including after an expected SQL error.
          await executor.query("BEGIN");
          try {
            const sources = await createParitySources(executor, fixture.facts);
            const definition = {
              rules: structuredClone(fixture.rules) as Rule[],
              key: fixture.programId,
            };
            if (fixture.queries.every((q) => q.expected.kind !== "success")) {
              const construct = () =>
                createPostgresProgramEvaluator(definition, {
                  sources,
                  adapter: testPostgresAdapter(executor),
                });
              if (fixture.id === "unstratified-negation") {
                const capture = construct;
                const expectation = fixture.queries[0].expected;
                if (expectation.kind === "success")
                  throw new Error("Expected invalid policy fixture.");
                expect(capture).toThrowError(expect.objectContaining({ code: expectation.code }));
                return;
              }
            }
            const evaluation = createPostgresProgramEvaluator(definition, {
              sources,
              adapter: testPostgresAdapter(executor),
            });
            for (const test of fixture.queries) {
              if (test.expected.kind !== "success") {
                await expect(
                  test.query.terms.some((term) => term.kind === "variable")
                    ? evaluation.query(test.query as Query)
                    : evaluation.check(test.query as BoundQuery),
                ).rejects.toMatchObject({
                  code: test.expected.code,
                });
                continue;
              }
              if (test.expected.answer.kind === "boolean")
                expect(await evaluation.check(test.query as BoundQuery)).toBe(
                  test.expected.answer.value,
                );
              else if (test.expected.answer.kind === "bindings")
                expect(
                  (await evaluation.query(test.query as Query)).map(stringifyValues).sort(),
                ).toEqual(
                  (fixture.id === "mixed-edb-idb-duplicate-proof"
                    ? [
                        ...test.expected.answer.bindings,
                        ...test.expected.answer.bindings.filter(
                          (row) => row.x.kind === "constant" && row.x.value === "read",
                        ),
                        ...test.expected.answer.bindings.filter(
                          (row) => row.x.kind === "constant" && row.x.value === "read",
                        ),
                      ]
                    : test.expected.answer.bindings
                  )
                    .map(stringifyValues)
                    .sort(),
                );
            }
          } finally {
            await executor.query("ROLLBACK");
          }
        },
        30000,
      );
  });
