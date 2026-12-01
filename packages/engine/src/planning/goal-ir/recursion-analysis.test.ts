import { expect, it } from "vitest";
import { compileProgram, verify } from "./index.js";
import { selectSource, specializeSource, specializeExecutionSource } from "./specialize.js";

const specialize = (...args: Parameters<typeof specializeSource>) => {
  const source = specializeSource(...args);
  return source.kind === "ok" ? specializeExecutionSource(source.plan) : source;
};
import { attachRecursionMappings } from "./recursion-analysis.js";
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
it.each([false, true])(
  "verifies complete recipes and preserves source calls through demand specialization (normalized=%s)",
  (normalized) => {
    const policy = compileProgram({
      rules: [
        {
          head: { name: "entry", terms: [v("x"), v("y")] },
          body: normalized
            ? {
                kind: "and",
                conditions: [atom("ancestor", v("x"), v("z")), atom("eq", v("z"), v("y"))],
              }
            : atom("ancestor", v("x"), v("y")),
        },
        ...rules(),
      ],
      programId: "mapped",
    });
    const outcome = specialize(policy, {
      query: { name: "entry", terms: [constant("a"), constant("b")] },
      result: "proof",
    });
    expect(outcome.kind, JSON.stringify(outcome)).toBe("ok");
    if (outcome.kind !== "ok") throw Error(outcome.reason);
    const metadata = outcome.plan.recursionAnalysis!;
    expect(metadata).toBeDefined();
    expect(metadata.mappings.length).toBeGreaterThan(0);
    if (normalized) expect(outcome.plan.normalization?.clauses.length).toBeGreaterThan(0);
    expect(
      metadata.mappings.every((m) =>
        outcome.plan.goals.some((g) => g.id === m.execution && g.kind === "relation"),
      ),
    ).toBe(true);
    expect(verify(outcome.plan)).toEqual([]);
    const corrupt = {
      ...metadata,
      analysis: {
        ...metadata.analysis,
        patterns: metadata.analysis.patterns.map((c) => ({ ...c, clauses: c.clauses.slice(1) })),
      },
    };
    expect(verify({ ...outcome.plan, recursionAnalysis: corrupt }).map((d) => d.code)).toContain(
      "recursion-analysis-contract",
    );
  },
);

it("rejects regenerated mappings that attribute a direct edge to the recursive source clause", () => {
  const policy = compileProgram({ rules: rules(), programId: "corrupt-provenance" });
  const outcome = selectSource(policy, {
    query: { name: "ancestor", terms: [constant("a"), constant("b")] },
    result: "check",
  });
  if (outcome.kind !== "ok") throw Error(outcome.reason);
  const consumer = policy.recursionAnalysis!.patterns[0];
  const direct = consumer.clauses.find((clause) => clause.kind === "direct")!;
  const step = consumer.clauses.find((clause) => clause.kind === "step")!;
  if (direct.kind !== "direct" || step.kind !== "step") throw Error("Expected closure recipes");
  const corrupt = attachRecursionMappings({
    ...outcome.plan,
    provenance: outcome.plan.provenance.map((entry) =>
      entry.node === direct.edgeCall ? { ...entry, sourceNode: step.edgeCall } : entry,
    ),
  });
  expect(verify(corrupt).map((diagnostic) => diagnostic.code)).toContain(
    "recursion-analysis-contract",
  );
});

it.each([false, true])(
  "preserves surrounding OR source ownership with equality (negated branch=%s)",
  (negated) => {
    const grant = atom("grant", v("x"), v("z"));
    const policy = compileProgram({
      rules: [
        {
          head: { name: "entry", terms: [v("x"), v("y")] },
          body: {
            kind: "and",
            conditions: [
              {
                kind: "or",
                conditions: [
                  atom("ancestor", v("x"), v("z")),
                  negated
                    ? {
                        kind: "and",
                        conditions: [
                          grant,
                          { kind: "not", condition: atom("blocked", v("x"), v("z")) },
                        ],
                      }
                    : grant,
                ],
              },
              atom("eq", v("z"), v("y")),
            ],
          },
        },
        ...rules(),
      ],
      programId: "surrounding-branches",
    });
    const outcome = specialize(policy, {
      query: { name: "entry", terms: [constant("a"), constant("b")] },
      result: "proof",
    });
    expect(outcome.kind, JSON.stringify(outcome)).toBe("ok");
    if (outcome.kind !== "ok") throw Error(outcome.reason);
    expect(verify(outcome.plan)).toEqual([]);
    if (!negated) expect(outcome.plan.normalization?.clauses.length).toBeGreaterThan(0);
  },
);
