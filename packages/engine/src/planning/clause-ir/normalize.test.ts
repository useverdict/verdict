import { expect, it } from "vitest";
import { constant, type Condition, type Variable } from "../../types.js";
import { buildDefinitions, relationUses } from "./definitions.js";
import { normalizeRule } from "./normalize.js";

const x: Variable = { kind: "variable", name: "x" };
const call = (name: string): Condition => ({ kind: "predicate", predicate: { name, terms: [x] } });
const alternatives = (...conditions: Condition[]): Condition => ({ kind: "or", conditions });
const head = { name: "result", terms: [x] };
const equal = (value: string): Condition => ({
  kind: "predicate",
  predicate: { name: "eq", terms: [x, constant(value)] },
});

it("shares an overflowing factor through its live join key", () => {
  const clauses = normalizeRule(
    {
      head,
      body: {
        kind: "and",
        conditions: [
          alternatives(call("a"), call("b"), call("c")),
          alternatives(call("d"), call("e"), call("f")),
        ],
      },
    },
    0,
  );
  const helpers = clauses.filter((c) => c.synthetic);
  expect(helpers).toHaveLength(3);
  expect(helpers[0].head.terms).toEqual([x]);
  const output = clauses.filter((c) => !c.synthetic);
  expect(output).toHaveLength(3);
  for (const arm of output) expect(arm.joins[1].predicate).toEqual(helpers[0].head);
});

it("folds sibling literal alternatives before counting joins", () => {
  const definitions = buildDefinitions({
    rules: [
      {
        head,
        body: {
          kind: "and",
          conditions: [
            call("source"),
            alternatives(equal("a"), equal("b")),
            alternatives(equal("b"), equal("c")),
          ],
        },
      },
    ],
  });
  const clauses = definitions.get("result/1")!.clauses;
  expect(relationUses(definitions.values())).toEqual(new Map([["source/1", 1]]));
  expect(clauses).toHaveLength(1);
  expect(clauses[0].joins).toHaveLength(1);
  expect(clauses[0].literalFilters.map((f) => f.values)).toEqual([
    [constant("a"), constant("b")],
    [constant("b"), constant("c")],
  ]);
});

it("keeps alternatives that bind the output as assignments", () => {
  const clauses = normalizeRule({ head, body: alternatives(equal("a"), equal("b")) }, 0);
  expect(clauses.map((c) => c.equalities[0].term)).toEqual([constant("a"), constant("b")]);
});

it("rejects a comparison whose operands cannot be supplied by a positive input", () => {
  expect(() =>
    buildDefinitions({
      rules: [
        { head, body: { kind: "predicate", predicate: { name: "gt", terms: [x, constant(1)] } } },
      ],
    }),
  ).toThrow(/Unbound comparison/);
});
