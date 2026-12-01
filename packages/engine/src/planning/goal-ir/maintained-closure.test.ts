import { expect, it } from "vitest";
import { compileProgram } from "./index.js";
import { specializeSource, specializeExecutionSource } from "./specialize.js";

const specialize = (...args: Parameters<typeof specializeSource>) => {
  const source = specializeSource(...args);
  return source.kind === "ok" ? specializeExecutionSource(source.plan) : source;
};
import { createMaintainedClosureAnalysis } from "./maintained-closure.js";
import { constant } from "../../types.js";
import type { Condition, Rule, Query } from "../../types.js";

const v = (name: string) => ({ kind: "variable" as const, name });
const atom = (name: string, ...terms: Query["terms"]): Condition => ({
  kind: "predicate",
  predicate: { name, terms },
});
function rules(name = "ancestor", reverse = false): Rule[] {
  const [x, y, z] = [v(reverse ? "a" : "x"), v(reverse ? "b" : "y"), v(reverse ? "c" : "z")];
  const head = { name, terms: [x, y] };
  const parts = [atom("parent", x, z), atom(name, z, y)];
  const clauses: Rule[] = [
    { head, body: atom("parent", x, y) },
    { head, body: { kind: "and", conditions: reverse ? parts.reverse() : parts } },
  ];
  return reverse ? clauses.reverse() : clauses;
}
function analysis(policy: ReturnType<typeof compileProgram>) {
  expect(policy.recursionAnalysis).toBeDefined();
  return createMaintainedClosureAnalysis(policy);
}
it("shares graph meaning across renamed and reordered consumers while retaining source recipes", () => {
  const policy = compileProgram({
    rules: [...rules(), ...rules("group_ancestor", true)],
    programId: "graphs",
  });
  const result = analysis(policy);
  expect(result).toBeDefined();
  expect(result.graphs).toHaveLength(1);
  expect(result.consumers).toHaveLength(2);
  expect(result.consumers.map((c) => c.clauses.map((r) => r.kind))).toEqual([
    ["direct", "step"],
    ["step", "direct"],
  ]);
  expect(result.consumers[0].membership).toBe("closure-or-stored-or-closure-join-stored-v1");
});
it("accounts for fixed edge facts and recursive stored seeds without adding seeds to the graph", () => {
  const policy = compileProgram({
    rules: [
      ...rules(),
      { head: { name: "parent", terms: [constant("a"), constant("b")] } },
      { head: { name: "ancestor", terms: [constant("b"), constant("c")] } },
    ],
    programId: "fixed",
  });
  const result = analysis(policy);
  expect(result).toBeDefined();
  expect(result.consumers[0].clauses.map((r) => r.kind)).toEqual(["direct", "step", "fixed-seed"]);
  expect(result.graphs[0].descriptor.edge).toEqual({ name: "parent", arity: 2 });
  expect(result.consumers[0].storedSeed).toEqual({
    definition: policy.definitions.find((d) => d.predicate.name === "ancestor")!.id,
    prefixPositions: [0, 0],
    joinPositions: [1, 0],
    terminalPositions: [1, 1],
    precedence: "stored-first",
  });
});
it.each(["extra", "derived-edge", "reverse", "qualified"])(
  "retains ordinary evaluation for unsupported %s definitions",
  (kind) => {
    let source = rules();
    if (kind === "extra")
      source.push({ head: source[0].head, body: atom("grant", ...source[0].head.terms) });
    if (kind === "derived-edge")
      source.push({
        head: { name: "parent", terms: [v("x"), v("y")] },
        body: atom("other", v("x"), v("y")),
      });
    if (kind === "reverse")
      source[1].body = {
        kind: "and",
        conditions: [atom("ancestor", v("x"), v("z")), atom("parent", v("z"), v("y"))],
      };
    if (kind === "qualified") source[0].head.terms[0] = { ...v("x"), qualifier: "string" };
    const policy = compileProgram({ rules: source, programId: kind });
    expect(analysis(policy)).toBeDefined();
    expect(analysis(policy).consumers).toEqual([]);
    expect(
      specialize(policy, {
        query: { name: "ancestor", terms: [constant("a"), constant("b")] },
        result: "check",
      }).kind,
    ).toBe("ok");
  },
);
