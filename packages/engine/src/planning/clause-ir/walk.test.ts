import { expect, it } from "vitest";
import { constant, type Term } from "../../types.js";
import { buildDefinitions } from "./definitions.js";
import { linearStep, strictClosure } from "./walk.js";

const x = { kind: "variable", name: "x" } as const;
const y = { kind: "variable", name: "y" } as const;
const z = { kind: "variable", name: "z" } as const;
const edge = (a: Term, b: Term) =>
  ({ kind: "predicate", predicate: { name: "edge", terms: [a, b] } }) as const;
const path = (...terms: Term[]) =>
  ({ kind: "predicate", predicate: { name: "path", terms } }) as const;

it("recognizes reverse binary closure only with a matching base edge", () => {
  const definition = buildDefinitions({
    rules: [
      { head: path(x, y).predicate, body: edge(y, x) },
      { head: path(x, y).predicate, body: { kind: "and", conditions: [path(z, y), edge(z, x)] } },
    ],
  }).get("path/2")!;
  const step = linearStep(definition)!;
  expect(step).toMatchObject({ moving: 0, from: 1, edge: "edge/2" });
  expect(strictClosure(definition, step)).toBe(true);
});

it("keeps a ternary action fixed only when the seed agrees", () => {
  const action = constant("read");
  const definition = buildDefinitions({
    rules: [
      { head: path(x, action, y).predicate, body: edge(x, y) },
      {
        head: path(x, action, y).predicate,
        body: { kind: "and", conditions: [edge(y, z), path(x, action, z)] },
      },
    ],
  }).get("path/3")!;
  expect(linearStep(definition)).toMatchObject({ moving: 2, from: 0 });
  definition.clauses[0].head.terms[1] = constant("write");
  expect(linearStep(definition)).toBeUndefined();
});

it("rejects two working references", () => {
  const definition = buildDefinitions({
    rules: [
      { head: path(x, y).predicate, body: { kind: "and", conditions: [path(x, z), path(z, y)] } },
    ],
  }).get("path/2")!;
  expect(linearStep(definition)).toBeUndefined();
});
