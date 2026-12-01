import { describe, expect, it } from "vitest";
import type { Immutable, SemanticPlan } from "./types.js";
import { verify } from "./verify.js";
import { compileProgram } from "./compile-program.js";

type Mutable<T> = T extends object ? { -readonly [K in keyof T]: Mutable<T[K]> } : T;

function fixture(): Mutable<SemanticPlan> {
  const result = { kind: "check" } as const;
  const slots: Mutable<SemanticPlan["parameters"]> = [
    { id: "slot", argumentPosition: 0, type: { kind: "constant", valueType: "string" } },
  ];
  return structuredClone({
    version: 1,
    producerVersion: "test",
    presentation: null,
    programId: "test",
    root: "root",
    specializationKey: "test",
    specialization: {
      key: "test",
      query: { name: "p", arity: 1 },
      arguments: [{ kind: "query-slot", slot: "slot" }],
      variables: [],
      slots,
      assumptions: [],
      result,
      capabilityKey: null,
      presentation: null,
    },
    scopes: [
      { id: "query", parent: null, variables: [], captures: [] },
      { id: "definition", parent: null, variables: ["formal"], captures: [] },
    ],
    variables: [{ id: "formal", scope: "definition", type: { kind: "any" } }],
    literals: [],
    goals: [
      {
        id: "root",
        scope: "query",
        kind: "relation",
        reference: { definition: "p", specialization: "all", demand: "demand" },
        arguments: [{ kind: "query-slot", slot: "slot" }],
      },
    ],
    definitions: [
      {
        id: "p",
        predicate: { name: "p", arity: 1 },
        scope: "definition",
        formals: ["formal"],
        edb: "include",
        clauses: [],
        stratum: 0,
        region: null,
      },
    ],
    regions: [],
    demands: [
      {
        id: "demand",
        definition: "p",
        specialization: "all",
        inputs: [{ position: 0, source: { kind: "query-slot", slot: "slot" }, boundBy: [] }],
        consumers: ["root"],
        propagation: [],
        unionWith: [],
      },
    ],
    parameters: slots,
    result,
    provenance: [{ node: "root", ruleIndex: null, clause: null, role: "query" }],
  } satisfies Immutable<SemanticPlan>) as Mutable<SemanticPlan>;
}

describe("semantic verifier", () => {
  it("preserves propagation diagnostic order and multiplicity for shared paths", () => {
    const p = fixture();
    const through = ["absent", "root", "absent"];
    p.demands[0].propagation = [
      { from: "demand", through },
      { from: "missing-source", through: ["other-absent"] },
      { from: "demand", through },
    ];
    p.demands.push({
      ...p.demands[0],
      id: "other-demand",
      consumers: [],
      propagation: [{ from: "demand", through }],
    });
    const missingGoal = (id: string) => ({
      code: "missing-goal",
      reason: "Demand propagation path contains an absent goal",
      nodeIds: [id],
    });
    expect(verify(p)).toEqual([
      missingGoal("demand"),
      missingGoal("demand"),
      {
        code: "missing-demand",
        reason: "Demand propagation source does not exist",
        nodeIds: ["demand"],
      },
      missingGoal("demand"),
      missingGoal("demand"),
      missingGoal("demand"),
      missingGoal("other-demand"),
      missingGoal("other-demand"),
    ]);
  });

  it.each([
    "missing",
    "incomplete",
    "duplicate-name",
    "duplicate-variable",
    "foreign-variable",
    "invalid-name",
  ])("rejects %s source-variable provenance", (mutation) => {
    const p = fixture();
    p.scopes.push({ id: "foreign", parent: null, variables: ["foreign-variable"], captures: [] });
    p.variables.push({ id: "foreign-variable", scope: "foreign", type: { kind: "any" } });
    p.scopes[1].variables.push("local");
    p.variables.push({ id: "local", scope: "definition", type: { kind: "any" } });
    p.goals.push({ id: "body", scope: "definition", kind: "true" });
    p.provenance.push({ node: "body", ruleIndex: 0, clause: "clause", role: "body" });
    const mapping = [
      { name: "x", variable: "formal" },
      { name: "y", variable: "local" },
    ];
    p.definitions[0].clauses.push({
      id: "clause",
      scope: "definition",
      head: [{ kind: "variable", variable: "formal" }],
      goal: "body",
      sourceVariables: mapping,
    });
    expect(verify(p)).toEqual([]);
    const malformed =
      mutation === "missing"
        ? undefined
        : mutation === "incomplete"
          ? [mapping[0]]
          : mutation === "duplicate-name"
            ? [mapping[0], { name: "x", variable: "local" }]
            : mutation === "duplicate-variable"
              ? [mapping[0], { name: "y", variable: "formal" }]
              : mutation === "foreign-variable"
                ? [{ name: "x", variable: "foreign-variable" }, mapping[1]]
                : [{ name: null, variable: "formal" }, mapping[1]];
    p.definitions[0].clauses[0].sourceVariables = malformed as unknown as typeof mapping;
    expect(verify(p).map((d) => d.code)).toContain("invalid-source-variables");
  });

  it.each(["omitted", "split"])("recursive components cannot have %s regions", (mutation) => {
    const p = fixture();
    p.definitions[0].region = "region";
    p.definitions[0].clauses = [
      {
        id: "p-clause",
        scope: "definition",
        head: [{ kind: "variable", variable: "formal" }],
        goal: "p-step",
        sourceVariables: [{ name: "x", variable: "formal" }],
      },
    ];
    p.scopes.push({ id: "q-scope", parent: null, variables: ["q-formal"], captures: [] });
    p.variables.push({ id: "q-formal", scope: "q-scope", type: { kind: "any" } });
    p.definitions.push({
      id: "q",
      predicate: { name: "q", arity: 1 },
      scope: "q-scope",
      formals: ["q-formal"],
      edb: "include",
      stratum: 0,
      region: "region",
      clauses: [
        {
          id: "q-clause",
          scope: "q-scope",
          head: [{ kind: "variable", variable: "q-formal" }],
          goal: "q-step",
          sourceVariables: [{ name: "x", variable: "q-formal" }],
        },
      ],
    });
    p.goals.push(
      {
        id: "p-step",
        scope: "definition",
        kind: "relation",
        reference: { definition: "q", specialization: "all", demand: null },
        arguments: [{ kind: "variable", variable: "formal" }],
      },
      {
        id: "q-step",
        scope: "q-scope",
        kind: "relation",
        reference: { definition: "p", specialization: "all", demand: null },
        arguments: [{ kind: "variable", variable: "q-formal" }],
      },
    );
    p.provenance.push(
      { node: "p-step", ruleIndex: 0, clause: "p-clause", role: "body" },
      { node: "q-step", ruleIndex: 1, clause: "q-clause", role: "body" },
    );
    p.regions.push({
      id: "region",
      stratum: 0,
      semantics: "least-fixedpoint-typed-set",
      externalDependencies: [],
      members: [
        { definition: "p", seedClauses: [], stepClauses: ["p-clause"], tupleKeyPositions: [0] },
        { definition: "q", seedClauses: [], stepClauses: ["q-clause"], tupleKeyPositions: [0] },
      ],
    });
    expect(verify(p)).toEqual([]);
    if (mutation === "omitted") {
      p.regions = [];
      p.definitions.forEach((d) => {
        d.region = null;
      });
    } else {
      const original = p.regions[0];
      p.regions = original.members.map((member) => ({
        ...original,
        id: `region:${member.definition}`,
        members: [{ ...member, seedClauses: member.stepClauses, stepClauses: [] }],
        externalDependencies: [
          {
            reference: {
              definition: member.definition === "p" ? "q" : "p",
              specialization: "all",
              demand: null,
            },
            polarity: "positive",
            stratum: 0,
          },
        ],
      }));
      p.definitions.forEach((d) => {
        d.region = `region:${d.id}`;
      });
    }
    expect(verify(p).map((d) => d.code)).toContain(
      mutation === "omitted" ? "missing-region" : "region-membership",
    );
  });

  it("fabricated demand cannot establish a clause comparison input", () => {
    const p = fixture();
    p.variables.push(
      { id: "free", scope: "query", type: { kind: "any" } },
      { id: "x", scope: "clause", type: { kind: "any" } },
    );
    p.scopes[0].variables.push("free");
    p.scopes.push({ id: "clause", parent: null, variables: ["x"], captures: [] });
    const root = p.goals[0];
    if (root.kind !== "relation") throw new Error("Expected relation");
    root.arguments = [{ kind: "variable", variable: "free" }];
    p.demands[0].inputs[0].source = root.arguments[0];
    p.definitions[0].clauses = [
      {
        id: "clause",
        scope: "clause",
        head: [{ kind: "variable", variable: "x" }],
        goal: "comparison",
        sourceVariables: [{ name: "x", variable: "x" }],
      },
    ];
    p.literals.push({ id: "one", value: { kind: "constant", value: 1 } });
    p.goals.push({
      id: "comparison",
      scope: "clause",
      kind: "compare",
      operator: "gt",
      left: { kind: "variable", variable: "x" },
      right: { kind: "policy-literal", literal: "one" },
      requiredBindings: ["x"],
      semantics: "tagged-comparison-v2",
    });
    p.provenance.push({ node: "comparison", ruleIndex: 0, clause: "clause", role: "body" });
    expect(verify(p).map((d) => d.code)).toContain("unsafe-comparison");
  });

  it("recursive step cannot be labeled a seed", () => {
    const p = fixture();
    p.definitions[0].region = "region";
    p.definitions[0].clauses = [
      {
        id: "clause",
        scope: "definition",
        head: [{ kind: "variable", variable: "formal" }],
        goal: "step",
        sourceVariables: [{ name: "x", variable: "formal" }],
      },
    ];
    p.goals.push({
      id: "step",
      scope: "definition",
      kind: "relation",
      reference: { definition: "p", specialization: "all", demand: null },
      arguments: [{ kind: "variable", variable: "formal" }],
    });
    p.provenance.push({ node: "step", ruleIndex: 0, clause: "clause", role: "body" });
    p.regions.push({
      id: "region",
      stratum: 0,
      semantics: "least-fixedpoint-typed-set",
      members: [
        { definition: "p", seedClauses: ["clause"], stepClauses: [], tupleKeyPositions: [0] },
      ],
      externalDependencies: [],
    });
    expect(verify(p).map((d) => d.code)).toContain("region-clause-partition");
  });

  it("unbound result projection", () => {
    const p = fixture();
    p.variables.push({ id: "free", scope: "query", type: { kind: "any" } });
    p.scopes[0].variables.push("free");
    p.result = {
      kind: "bindings",
      outputs: [
        { name: "x", value: { kind: "variable", variable: "free" }, type: { kind: "any" } },
      ],
    };
    p.specialization.result = structuredClone(p.result);
    expect(verify(p).map((d) => d.code)).toContain("unbound-output");
  });

  it("missing repeated-variable identity", () => {
    const p = fixture();
    p.specialization.arguments[0] = { kind: "variable", variable: "missing" };
    p.specialization.slots = [];
    p.parameters = [];
    const root = p.goals[0];
    if (root.kind !== "relation") throw new Error("Expected relation");
    root.arguments = [{ kind: "variable", variable: "missing" }];
    p.demands[0].inputs = [];
    expect(verify(p).map((d) => d.code)).toContain("specialization-identity");
  });

  it("nonrecursive negation requires a lower completed stratum", () => {
    const p = fixture();
    const policy = compileProgram({
      programId: "test",
      rules: [
        {
          head: { name: "p", terms: [] },
          body: {
            kind: "not",
            condition: { kind: "predicate", predicate: { name: "q", terms: [] } },
          },
        },
      ],
    });
    p.scopes.push(...(structuredClone(policy.scopes) as Mutable<typeof policy.scopes>));
    p.variables.push(...(structuredClone(policy.variables) as Mutable<typeof policy.variables>));
    p.goals.push(...(structuredClone(policy.goals) as Mutable<typeof policy.goals>));
    p.definitions.push(
      ...(structuredClone(policy.definitions) as Mutable<typeof policy.definitions>),
    );
    p.provenance.push(...(structuredClone(policy.provenance) as Mutable<typeof policy.provenance>));
    const owner = p.definitions.find((d) => d.id !== "p" && d.predicate.name === "p")!;
    owner.stratum = 0;
    expect(verify(p).map((d) => d.code)).toContain("invalid-stratum");
  });

  it("unsafe negation cannot hide a required capture", () => {
    const p = fixture();
    p.variables.push({ id: "free", scope: "query", type: { kind: "any" } });
    p.scopes[0].variables.push("free");
    p.scopes.push({ id: "inner", parent: "query", variables: [], captures: ["free"] });
    p.goals.push({
      id: "inner-goal",
      kind: "relation",
      scope: "inner",
      arguments: [{ kind: "variable", variable: "free" }],
      reference: { definition: "p", specialization: "all", demand: null },
    });
    p.goals[0] = {
      id: "root",
      scope: "query",
      kind: "not",
      goal: "inner-goal",
      innerScope: "inner",
      requiredBindings: [],
      completedDependencies: [{ definition: "p", specialization: "all", demand: null }],
    };
    p.demands = [];
    p.provenance.push({ node: "inner-goal", ruleIndex: null, clause: null, role: "query" });
    expect(verify(p).map((d) => d.code)).toContain("unsafe-negation");
  });

  it("escaping variable", () => {
    const p = fixture();
    expect(verify(p)).toEqual([]);
    const root = p.goals[0];
    if (root.kind !== "relation") throw new Error("Expected relation");
    root.arguments[0] = { kind: "variable", variable: "formal" };
    expect(verify(p).map((d) => d.code)).toContain("escaping-variable");
  });
  it("missing dependency", () => {
    const p = fixture();
    p.definitions = [];
    expect(verify(p).map((d) => d.code)).toContain("missing-definition");
  });
  it("unsafe bound input", () => {
    const p = fixture();
    p.variables.push({ id: "free", scope: "query", type: { kind: "any" } });
    p.scopes[0].variables.push("free");
    p.demands[0].inputs[0].source = { kind: "variable", variable: "free" };
    expect(verify(p).map((d) => d.code)).toContain("unsafe-demand-input");
  });
  it("lost slot origin", () => {
    const p = fixture();
    p.parameters[0].argumentPosition = 1;
    expect(verify(p).map((d) => d.code)).toContain("lost-slot-origin");
  });
});
