import { expect, it } from "vitest";
import { createSqliteEngine, type Fact } from "@useverdict/engine";
import { NodeSqliteAdapter } from "@useverdict/engine/sqlite";
import type { CompiledScript, CompiledAssertion } from "@useverdict/language";
import { executeProgram, executeTests } from "./index.js";

const integer = (value: number | bigint) => ({ kind: "constant" as const, value });
const fact = (value: number | bigint): Fact => ({ name: "p", terms: [integer(value)] });
const query = { name: "p", terms: [{ kind: "variable" as const, name: "x" }] };
const span = { start: 0, end: 1 };
const program = (overrides: Partial<CompiledScript> = {}): CompiledScript => ({
  profile: "general",
  rules: [],
  facts: [fact(1), fact(2)],
  queries: [],
  assertions: [],
  mutations: [],
  queryBlocks: [],
  tests: [],
  ...overrides,
});
function scope() {
  const adapter = new NodeSqliteAdapter();
  return {
    dependencies: { ...createSqliteEngine({ adapter }), fork: scope },
    close: () => adapter.close(),
  };
}
const assertion = (overrides: Partial<CompiledAssertion> = {}): CompiledAssertion => ({
  query,
  comparison: "equals",
  negated: false,
  expected: [fact(1), fact(2)],
  text: "assert p(x) equals { p(1), p(2) };",
  span,
  ...overrides,
});

it.each([
  ["nonempty", false, [], true],
  ["nonempty", true, [], false],
  ["equals", false, [fact(1), fact(2), fact(1)], true],
  ["equals", true, [fact(1)], true],
  ["equals", false, [], false],
  ["contains", false, [fact(1)], true],
  ["contains", true, [fact(3)], true],
  ["contains", false, [], true],
  ["contains", true, [], false],
] as const)(
  "compares complete predicate sets: %s negated=%s",
  (comparison, negated, expected, passed) => {
    const report = executeTests(
      program({
        tests: [
          {
            name: "comparison",
            span,
            program: program({
              facts: [],
              assertions: [assertion({ comparison, negated, expected: [...expected] })],
            }),
          },
        ],
      }),
      scope,
    );
    expect(report.passed).toBe(passed);
    expect(report.tests[0].assertions[0]).toMatchObject({
      passed,
      comparison,
      negated,
      actual: [
        { predicate: "p", terms: [1] },
        { predicate: "p", terms: [2] },
      ],
    });
  },
);

it("uses inherited base state and local clauses, ignores root steps, and isolates siblings", () => {
  let opened = 0;
  let closed = 0;
  const localRule = {
    head: { name: "local", terms: query.terms },
    body: { kind: "predicate" as const, predicate: query },
  };
  const output = executeTests(
    program({
      assertions: [assertion({ expected: [] })],
      tests: [
        {
          name: "local",
          span,
          program: program({
            facts: [fact(3)],
            rules: [localRule],
            assertions: [
              assertion({
                query: { name: "local", terms: query.terms },
                expected: [1, 2, 3].map((value) => ({ name: "local", terms: [integer(value)] })),
              }),
            ],
          }),
        },
        { name: "sibling", span, program: program({ facts: [], assertions: [assertion()] }) },
      ],
    }),
    () => {
      opened++;
      const local = scope();
      return {
        ...local,
        close: () => {
          closed++;
          local.close();
        },
      };
    },
  );
  expect(output.tests.map((test) => [test.name, test.passed])).toEqual([
    ["local", true],
    ["sibling", true],
  ]);
  expect([opened, closed]).toEqual([2, 2]);
});

it("stops an ordinary run at the first failed assertion in source order", () => {
  const seen: string[] = [];
  const input = program({
    queries: [
      { query: { name: "before", terms: query.terms }, projection: [], span },
      { query: { name: "after", terms: query.terms }, projection: [], span: { start: 4, end: 5 } },
    ],
    assertions: [assertion({ comparison: "nonempty", span: { start: 2, end: 3 } })],
  });
  expect(() =>
    executeProgram(input, {
      store: { batch: () => undefined },
      fork: scope,
      createProgram: () => ({
        query: (value) => {
          seen.push(value.name);
          return [];
        },
      }),
    }),
  ).toThrow(/assertion/i);
  expect(seen).toEqual(["before", "p"]);
});

it("continues assertions after failures and sibling tests after evaluation errors, closing scopes", () => {
  let closed = 0;
  const report = executeTests(
    program({
      tests: [
        {
          name: "failed",
          span,
          program: program({
            assertions: [assertion({ expected: [] }), assertion({ negated: true, expected: [] })],
          }),
        },
        {
          name: "error",
          span,
          program: program({
            queries: [{ query: { name: "crash", terms: query.terms }, projection: [], span }],
          }),
        },
        { name: "next", span, program: program({ assertions: [assertion()] }) },
      ],
    }),
    () => ({
      dependencies: {
        store: { batch: () => undefined },
        fork: scope,
        createProgram: () => ({
          query: (value) => {
            if (value.name === "crash") throw new Error("test evaluation failed");
            return [{ x: integer(1) }, { x: integer(2) }];
          },
        }),
      },
      close: () => {
        closed++;
      },
    }),
  );
  expect(report.tests[0].assertions.map((value) => value.passed)).toEqual([false, true]);
  expect(report.tests[1].diagnostics).toEqual([{ position: 0, message: "test evaluation failed" }]);
  expect(report.tests[2].passed).toBe(true);
  expect(closed).toBe(3);
});
