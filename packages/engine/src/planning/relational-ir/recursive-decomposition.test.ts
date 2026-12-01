import { expect, it } from "vitest";
import { decomposeRecursiveDefinition } from "../../internal.js";
import { compileProgram } from "../goal-ir/index.js";
import { specializeSource } from "../goal-ir/specialize.js";
import { lowerRelationalBaseline } from "./lower.js";
import { constant, type Condition, type Rule } from "../../types.js";

const v = (name: string) => ({ kind: "variable" as const, name });
const atom = (name: string, ...terms: Rule["head"]["terms"]): Condition => ({
  kind: "predicate",
  predicate: { name, terms },
});
const and = (...conditions: Condition[]): Condition => ({ kind: "and", conditions });
const head = { name: "permission", terms: [v("actor"), v("node")] };
const recursive = atom("permission", v("actor"), v("next"));
function plan(
  extra: Rule[] = [],
  step: Condition = and(atom("parent", v("node"), v("next")), recursive),
) {
  const source = specializeSource(
    compileProgram({
      programId: "decomposition",
      rules: [
        {
          head,
          body: and(atom("member", v("actor"), v("team")), atom("grant", v("team"), v("node"))),
        },
        { head, body: atom("owner", ...head.terms) },
        { head, body: step },
        ...extra,
      ],
    }),
    { query: { name: "permission", terms: [constant("alice"), constant("doc")] }, result: "proof" },
  );
  if (source.kind !== "ok") throw Error(source.reason);
  return lowerRelationalBaseline(source.plan);
}

it("separates complete stored and clause seeds from linear recursive steps", () => {
  const relational = plan();
  const definition = relational.definitions.find((d) => d.region !== null)!;
  const result = decomposeRecursiveDefinition(relational, definition.id);
  expect(result.kind).toBe("decomposed");
  if (result.kind !== "decomposed") throw Error(result.reason);
  expect(result.stored).toMatchObject({
    kind: "scan",
    definition: definition.id,
    columns: definition.columns,
  });
  expect(result.seeds.map((clause) => clause.id)).toEqual(result.region.members[0].seedClauses);
  expect(result.steps.map((clause) => clause.id)).toEqual(result.region.members[0].stepClauses);
  expect(result.seeds).toHaveLength(2);
  expect(result.steps).toHaveLength(1);
});

it.each([
  {
    name: "nonlinear recursion",
    extra: [],
    step: and(
      atom("parent", v("node"), v("next")),
      recursive,
      atom("permission", v("actor"), v("node")),
    ),
    reason: "nonlinear-recursion",
  },
  {
    name: "recursive seed helper",
    extra: [{ head: { name: "owner", terms: head.terms }, body: atom("owner", ...head.terms) }],
    reason: "recursive-input",
  },
  {
    name: "negative seed helper",
    extra: [
      {
        head: { name: "owner", terms: head.terms },
        body: and(atom("grant", ...head.terms), {
          kind: "not" as const,
          condition: atom("blocked", v("actor")),
        }),
      },
    ],
    reason: "nonpositive-input",
  },
])("refuses $name before returning executable parts", ({ extra, step, reason }) => {
  const relational = plan(extra, step);
  const definition = relational.definitions.find(
    (d) =>
      d.region !== null &&
      relational.semantic.definitions.find((s) => s.id === d.id)?.predicate.name === "permission",
  )!;
  expect(decomposeRecursiveDefinition(relational, definition.id)).toEqual({
    kind: "unsupported",
    reason,
  });
});
