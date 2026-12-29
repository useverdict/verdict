import { expect, it } from "vitest";
import { constant, type Term } from "../../types.js";
import { buildDefinitions } from "./definitions.js";
import { specializeClauses } from "./specialize.js";

const call = (name: string, term: Term) =>
  ({ kind: "predicate", predicate: { name, terms: [term] } }) as const;
const variable = (qualifier?: string) => ({ kind: "variable", name: "x", qualifier }) as const;

it.each([
  [constant("read"), constant("write")],
  [variable("Document"), variable("Folder")],
])("breaks a cycle through incompatible producers %#", (left, right) => {
  const definitions = buildDefinitions({
    rules: [
      { head: call("a", left).predicate, body: call("b", left) },
      { head: call("b", right).predicate, body: call("a", right) },
      { head: call("b", left).predicate, body: call("seed", left) },
    ],
  });
  const plan = specializeClauses(definitions, "a/1", []);
  expect(plan.order.map((d) => d.name)).toEqual(["seed", "b", "a"]);
  expect(plan.order[1].clauses).toHaveLength(1);
});

it("keeps distinct literal calls in separate variants", () => {
  const a = constant("read"),
    b = constant("write");
  const definitions = buildDefinitions({
    rules: [
      {
        head: call("root", a).predicate,
        body: { kind: "and", conditions: [call("grant", a), call("grant", b)] },
      },
      { head: call("grant", a).predicate },
      { head: call("grant", b).predicate },
    ],
  });
  const plan = specializeClauses(definitions, "root/1", []);
  expect(plan.order.filter((d) => d.name === "grant").map((d) => d.clauses.length)).toEqual([1, 1]);
  expect(plan.order.at(-1)!.clauses[0].joins.map((j) => j.relation)).toHaveLength(2);
  expect(new Set(plan.order.at(-1)!.clauses[0].joins.map((j) => j.relation)).size).toBe(2);
});
