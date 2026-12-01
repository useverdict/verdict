import { expect, it } from "vitest";
import { compileProgram } from "./compile-program.js";
import { walkBindingPaths } from "./binding-paths.js";

it("merges equivalent alternatives before analyzing their continuation", () => {
  const x = { kind: "variable" as const, name: "x" };
  const known = { kind: "predicate" as const, predicate: { name: "known", terms: [x] } };
  const policy = compileProgram({
    programId: "equivalent-binding-paths",
    rules: [
      {
        head: { name: "p", terms: [x] },
        body: {
          kind: "and",
          conditions: Array.from({ length: 20 }, () => ({
            kind: "or",
            conditions: [known, known],
          })),
        },
      },
    ],
  });
  const clause = policy.definitions.find((definition) => definition.predicate.name === "p")!
    .clauses[0];
  let visits = 0;
  const paths = walkBindingPaths(
    new Map(policy.goals.map((goal) => [goal.id, goal])),
    clause.goal,
    { bound: new Map(), pending: [] },
    () => {
      visits++;
    },
  );
  expect(paths).toHaveLength(1);
  expect(visits).toBeLessThanOrEqual(policy.goals.length * 2);
  const witnesses = paths[0].bound.get(
    clause.head[0].kind === "variable" ? clause.head[0].variable : "",
  );
  expect(witnesses).toHaveLength(2);
});
