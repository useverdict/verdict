import { describe, expect, it } from "vitest";
import { compileProgram, verify } from "./index.js";
import { recognizeAuthorizationReachability } from "./hierarchy.js";
import { specializeSource, specializeExecutionSource } from "./specialize.js";
import { constant } from "../../types.js";
import type { Condition, Rule, Query } from "../../types.js";
import type { SemanticPlan } from "./types.js";

const specialize = (...args: Parameters<typeof specializeSource>) => {
  const source = specializeSource(...args);
  return source.kind === "ok" ? specializeExecutionSource(source.plan) : source;
};

const v = (name: string) => ({ kind: "variable" as const, name });
const atom = (name: string, ...terms: Query["terms"]): Condition => ({
  kind: "predicate",
  predicate: { name, terms },
});
const and = (...conditions: Condition[]): Condition => ({ kind: "and", conditions });
const head = { name: "permission", terms: [v("actor"), v("node")] };
function rules(reverse = false): Rule[] {
  const edge = atom("parent", v("node"), v("next"));
  const recurse = atom("permission", v("actor"), v("next"));
  return [
    { head, body: atom("grant", ...head.terms) },
    { head, body: atom("owner", ...head.terms) },
    { head, body: and(...(reverse ? [recurse, edge] : [edge, recurse])) },
  ];
}
function execution(
  source: Rule[],
  result: "check" | "proof" | "bindings" = "check",
  terms: Query["terms"] = [constant("alice"), constant("document")],
): SemanticPlan {
  const outcome = specialize(compileProgram({ rules: source, programId: "hierarchy" }), {
    query: { name: "permission", terms },
    result,
  });
  expect(outcome.kind, JSON.stringify(outcome)).toBe("ok");
  if (outcome.kind !== "ok") throw Error(outcome.reason);
  return outcome.plan;
}
function recognition(plan: SemanticPlan) {
  return plan.authorizationReachability!;
}

describe("authorization reachability recognition", () => {
  it.each([false, true])(
    "retains complete terminals and both recursive clause orders (%s)",
    (reverse) => {
      const plan = execution(rules(reverse));
      const analysis = recognition(plan);
      expect(analysis).toBeDefined();
      const candidate = analysis.candidates[0];
      expect(candidate.kind).toBe("recognized");
      if (candidate.kind !== "recognized") throw Error("Expected recognition");
      expect(candidate.nodePosition).toBe(1);
      expect(candidate.contextPositions).toEqual([0]);
      expect(candidate.terminals.map((terminal) => terminal.kind)).toEqual([
        "stored",
        "clause",
        "clause",
      ]);
      expect(candidate.edges).toHaveLength(1);
      expect(candidate.dependencies).toHaveLength(3);
      expect(verify(plan)).toEqual([]);
    },
  );
  it("rejects incomplete inventories and inconsistent positions", () => {
    const plan = execution(rules());
    const analysis = recognition(plan);
    const candidate = analysis.candidates[0];
    if (candidate.kind !== "recognized") throw Error("Expected recognition");
    for (const corrupt of [
      { ...candidate, terminals: candidate.terminals.slice(1) },
      { ...candidate, nodePosition: 0 },
    ]) {
      expect(
        verify({ ...plan, authorizationReachability: { ...analysis, candidates: [corrupt] } }).map(
          (d) => d.code,
        ),
      ).toContain("reachability-descriptor");
    }
  });
  it("preserves invocation mappings through demand clones", () => {
    const source = [
      { head: { name: "entry", terms: head.terms }, body: atom("permission", ...head.terms) },
      ...rules(),
    ];
    const outcome = specialize(compileProgram({ rules: source, programId: "nested" }), {
      query: { name: "entry", terms: [constant("alice"), constant("doc")] },
      result: "check",
    });
    if (outcome.kind !== "ok") throw Error(outcome.reason);
    const analysis = recognition(outcome.plan);
    const invocation = analysis.invocations[0];
    expect(invocation.kind).toBe("bound");
    const mappings = analysis.mappings.filter((mapping) => mapping.source === invocation.call);
    expect(mappings.length).toBeGreaterThan(0);
    expect(
      mappings.every((mapping) => outcome.plan.goals.some((goal) => goal.id === mapping.execution)),
    ).toBe(true);
  });

  it.each(["different arguments", "equal arguments"])(
    "rejects a mapping to a sibling invocation: %s",
    (shape) => {
      const source: Rule[] = [
        {
          head: { name: "entry", terms: head.terms },
          body: and(
            atom("permission", ...head.terms),
            atom(
              "permission",
              v("actor"),
              shape === "different arguments" ? constant("other") : v("node"),
            ),
          ),
        },
        ...rules(),
      ];
      const outcome = specialize(compileProgram({ rules: source, programId: "sibling-mappings" }), {
        query: { name: "entry", terms: [constant("alice"), constant("doc")] },
        result: "check",
      });
      if (outcome.kind !== "ok") throw Error(outcome.reason);
      expect(verify(outcome.plan)).toEqual([]);
      const analysis = recognition(outcome.plan);
      const [first, sibling] = analysis.invocations;
      const siblingMapping = analysis.mappings.find((mapping) => mapping.source === sibling.call)!;
      const corrupted = {
        ...outcome.plan,
        authorizationReachability: {
          ...analysis,
          mappings: analysis.mappings.map((mapping) =>
            mapping.source === first.call
              ? { ...mapping, execution: siblingMapping.execution }
              : mapping,
          ),
        },
      };
      expect(verify(corrupted).map((diagnostic) => diagnostic.code)).toContain(
        "reachability-descriptor",
      );
    },
  );

  it.each([
    [
      "context mutation",
      "context-change",
      (source: Rule[]) => {
        source[2] = {
          head,
          body: and(atom("parent", v("node"), v("next")), atom("permission", v("next"), v("next"))),
        };
      },
    ],
    [
      "nonlinear references",
      "multiple-recursive-references",
      (source: Rule[]) => {
        source[2] = {
          head,
          body: and(
            atom("permission", v("actor"), v("next")),
            atom("permission", v("actor"), v("node")),
          ),
        };
      },
    ],
    [
      "feedback",
      "mutual-recursion",
      (source: Rule[]) => {
        source.push({
          head: { name: "grant", terms: head.terms },
          body: atom("permission", ...head.terms),
        });
      },
    ],
    [
      "recursive input",
      "recursive-input",
      (source: Rule[]) => {
        source.push({
          head: { name: "parent", terms: [v("node"), v("next")] },
          body: atom("parent", v("next"), v("node")),
        });
      },
    ],
    [
      "comparison",
      "comparison-input",
      (source: Rule[]) => {
        source[0] = {
          head,
          body: and(atom("grant", ...head.terms), atom("neq", v("actor"), v("node"))),
        };
      },
    ],
    [
      "negation",
      "nonpositive-input",
      (source: Rule[]) => {
        source[0] = {
          head,
          body: and(atom("grant", ...head.terms), {
            kind: "not",
            condition: atom("blocked", v("node")),
          }),
        };
      },
    ],
  ] as const)(
    "rejects unsupported graph inputs with stable reasons: %s",
    (_name, reason, mutate) => {
      const source = rules();
      mutate(source);
      const plan = execution(source);
      expect(
        recognition(plan).candidates.find(
          (candidate) =>
            recognition(plan).source.definitions.find((d) => d.id === candidate.definition)
              ?.predicate.name === "permission",
        ),
      ).toMatchObject({ kind: "fallback", reason });
      expect(verify(plan)).toEqual([]);
    },
  );
  it("requires complete independent invocation inputs", () => {
    function outer(independent: boolean) {
      const query = { name: "entry", terms: [] };
      const source: Rule[] = [
        {
          head: query,
          body: and(
            ...(independent ? [atom("requests", ...head.terms)] : []),
            atom("permission", ...head.terms),
          ),
        },
        ...rules(),
      ];
      const outcome = specialize(compileProgram({ rules: source, programId: "invocations" }), {
        query,
        result: "check",
      });
      if (outcome.kind !== "ok") throw Error(outcome.reason);
      return recognition(outcome.plan).invocations[0];
    }
    const bound = outer(true);
    expect(bound.kind).toBe("bound");
    if (bound.kind === "bound")
      expect(bound.inputs.map((input) => input.origin.kind)).toEqual(["relational", "relational"]);
    expect(outer(false)).toMatchObject({
      kind: "fallback",
      reason: "incomplete-invocation-binding",
    });
  });
  it("keeps unsupported result contracts on the existing path", () => {
    expect(recognition(execution(rules(), "bindings")).candidates[0]).toMatchObject({
      kind: "fallback",
      reason: "unsupported-result",
    });
  });

  it("preserves source metadata order and duplicates across template goals", () => {
    const policy = rules();
    policy[2] = {
      head,
      body: and(
        atom("parent", v("node"), v("next")),
        atom("tag", v("node"), v("next")),
        atom("permission", v("actor"), v("next")),
      ),
    };
    const source = recognition(execution(policy, "proof")).source;
    const presentationNodes = source.goals.flatMap((goal) =>
      goal.kind === "relation"
        ? [
            {
              id: `source-${goal.id}`,
              goal: goal.id,
              clause: null,
              scope: goal.scope,
              kind: "call" as const,
              definition: goal.reference.definition,
              arguments: goal.arguments.map((term) =>
                term.kind === "variable" ? { ...term, name: term.variable, qualifier: null } : term,
              ),
              recipe: "relation-call-v1" as const,
            },
          ]
        : [],
    );

    const repeatReversed = <T>(entries: readonly T[]) =>
      entries.toReversed().flatMap((entry) => [entry, entry]);
    const plan: SemanticPlan = {
      ...source,
      presentation: {
        version: "source-presentation-v1",
        root: "source-root",
        query: { version: "query-presentation-v1", arguments: [] },
        definitions: [],
        synthesized: [],
        nodes: repeatReversed(presentationNodes),
      },
      normalization: {
        strategy: "equalities-v1",
        clauses: [],
        definitions: [],
        goals: repeatReversed(
          presentationNodes.map((node) => ({
            goal: node.goal,
            sourceGoal: node.goal,
            sourceOccurrences: [node.id, node.id],
          })),
        ),
      },
      provenance: repeatReversed(source.provenance),
    };
    const candidate = recognizeAuthorizationReachability(plan).candidates[0];
    if (candidate.kind !== "recognized") throw Error("Expected recognition");
    const edge = candidate.edges[0];
    expect(edge.goals).toHaveLength(2);
    const ids = new Set(edge.goals);
    const presentation = plan.presentation!.nodes.filter((node) => ids.has(node.goal));
    const normalized = plan.normalization!.goals.filter((mapping) => ids.has(mapping.goal));
    expect(edge.sourceOccurrences).toEqual([
      ...presentation.map((node) => node.id),
      ...normalized.flatMap((mapping) => mapping.sourceOccurrences),
    ]);
    const provenance = plan.provenance.filter((entry) => ids.has(entry.node));
    expect(edge.provenance).toEqual(provenance);
    edge.provenance.forEach((entry, index) => expect(entry).toBe(provenance[index]));
    expect(presentation.map((node) => node.id)).not.toEqual(
      edge.goals.flatMap((goal) =>
        presentation.filter((node) => node.goal === goal).map((node) => node.id),
      ),
    );
  });

  it("retains positive branch arms and normalized source occurrences", () => {
    const source = rules();
    source[2] = {
      head,
      body: {
        kind: "or",
        conditions: [
          and(atom("parent", v("node"), v("next")), atom("permission", v("actor"), v("next"))),
          and(atom("linked", v("node"), v("next")), atom("permission", v("actor"), v("next"))),
        ],
      },
    };
    const candidate = recognition(execution(source)).candidates[0];
    expect(candidate.kind).toBe("recognized");
    if (candidate.kind === "recognized") expect(candidate.edges).toHaveLength(2);
    source[2] = {
      head,
      body: and(
        atom("parent", v("node"), v("next")),
        atom("eq", v("next"), v("alias")),
        atom("permission", v("actor"), v("alias")),
      ),
    };
    const normalized = recognition(execution(source, "proof")).candidates[0];
    expect(normalized.kind).toBe("recognized");
    if (normalized.kind === "recognized") {
      expect(normalized.edges[0].sourceOccurrences.length).toBeGreaterThan(0);
      for (const terminal of normalized.terminals)
        if (terminal.kind === "clause")
          expect(terminal.sourceOccurrences.length).toBeGreaterThan(0);
      expect(normalized.edges[0].bindings.map((binding) => binding.name)).toContain("alias");
    }
  });
});
