import type { Fact } from "../../types.js";
import { DatabaseSync } from "node:sqlite";
import { expect, it } from "vitest";
import { compileProgram, specialize } from "../goal-ir/index.js";
import type { StoreCapabilities } from "../experiments/contracts.js";
import { lowerRelational } from "./lower.js";
import { renderSqlite } from "./sqlite.js";
import type { Column, Operator } from "./types.js";

const capabilities: StoreCapabilities = {
  identityCodec: { encoding: "compact-v1", allocationVersion: 1, nextCode: 16, entries: [] },
  key: "unary-cardinality",
  sqlite: { version: "3.50", sourceId: "test" },
  schemaRevision: "1",
  layout: { kind: "split-table", tables: [] },
  recursiveCte: {
    supported: true,
    maxRecursiveReferences: 1,
    recursiveReferenceInSubquery: false,
    mutualRecursion: false,
    compoundRecursiveTerms: true,
  },
  limits: { maxParameters: 100, maxCompoundTerms: 5, maxSqlBytes: 100_000 },
};
const first: Column = { id: "first", type: { kind: "any" } };
const second: Column = { id: "second", type: { kind: "any" } };

function execute(
  inputSemantics: "bag" | "set",
  outputSemantics: "bag" | "set",
  unaryFusion: boolean,
  joinShape: "none" | "unit-left" | "unit-right" | "rows" = "none",
) {
  const rows: Operator[] = ["a", "b", "a"].map((_, index) => ({
    id: `row-${index}`,
    origins: [],
    kind: "project",
    semantics: inputSemantics,
    columns: [first, second],
    input: {
      id: `unit-${index}`,
      origins: [],
      kind: "unit",
      semantics: inputSemantics,
      columns: [],
    },
    values: [
      { column: first, value: { kind: "policy-literal", literal: "common" } },
      { column: second, value: { kind: "policy-literal", literal: `value-${index}` } },
    ],
  }));
  let input: Operator = {
    id: "distinct-input",
    origins: [],
    kind: "union",
    semantics: inputSemantics,
    columns: [first, second],
    inputs: rows,
  };
  if (joinShape !== "none") {
    const extra: Column = { id: "extra", type: { kind: "any" } };
    const unit: Operator = {
      id: "neutral",
      origins: [],
      kind: "unit",
      semantics: "bag",
      columns: [],
    };
    const side: Operator =
      joinShape === "rows"
        ? {
            id: "non-neutral",
            origins: [],
            kind: "union",
            semantics: "bag",
            columns: [extra],
            inputs: [0, 1].map((index) => ({
              id: `extra-${index}`,
              origins: [],
              kind: "project",
              semantics: "bag",
              columns: [extra],
              input: unit,
              values: [
                { column: extra, value: { kind: "policy-literal", literal: `value-${index}` } },
              ],
            })),
          }
        : unit;
    input = {
      id: "joined-input",
      origins: [],
      kind: "join",
      semantics: "bag",
      columns: [...input.columns, ...side.columns],
      left: joinShape === "unit-left" ? side : input,
      right: joinShape === "unit-left" ? input : side,
    };
  }
  const projected: Operator = {
    id: "lossy-projection",
    origins: [],
    kind: "project",
    semantics: outputSemantics,
    columns: [first],
    input,
    values: [{ column: first, value: { kind: "column", column: first.id } }],
  };
  const root: Operator = {
    id: "filtered-projection",
    origins: [],
    kind: "select",
    semantics: outputSemantics,
    columns: [first],
    input: projected,
    predicate: {
      kind: "type",
      value: { kind: "column", column: first.id },
      type: { kind: "constant", valueType: "string" },
    },
  };
  const outcome = specialize(
    compileProgram({ programId: "unary-cardinality", rules: [] }),
    { query: { name: "unused", terms: [{ kind: "variable", name: "x" }] }, result: "bindings" },
    capabilities,
  );
  if (outcome.kind !== "ok") throw Error(outcome.reason);
  const base = lowerRelational(outcome.plan);
  const rendered = renderSqlite(
    {
      ...base,
      root,
      definitions: [],
      semantic: {
        ...base.semantic,
        literals: ["common", "value-0", "value-1", "value-2"].map((id, index) => ({
          id,
          value: { kind: "constant", value: index === 0 ? "same" : ["a", "b", "a"][index - 1] },
        })),
      },
    },
    capabilities,
    undefined,
    undefined,
    { unaryFusion },
  );
  const bindings = Object.fromEntries(
    rendered.parameters.map((parameter, index) => {
      if (parameter.kind !== "policy-literal" || parameter.policyLiteral.value.kind !== "constant")
        throw Error("Expected constant");
      return [
        String(index + 1),
        parameter.encodedComponent === "typeCode" ? 1 : String(parameter.policyLiteral.value.value),
      ];
    }),
  );
  const db = new DatabaseSync(":memory:");
  try {
    return db
      .prepare(rendered.sql)
      .all(bindings)
      .map((row) => row.t0_val);
  } finally {
    db.close();
  }
}

it.each([
  ["set", "set"],
  ["bag", "bag"],
  ["set", "bag"],
  ["bag", "set"],
] as const)(
  "unary fusion preserves %s input multiplicity through a lossy %s projection",
  (input, output) => {
    const baseline = execute(input, output, false);
    expect(baseline).toEqual(Array.from({ length: input === "set" ? 2 : 3 }, () => "same"));
    expect(execute(input, output, true)).toEqual(baseline);
  },
);

it("unary fusion absorbs nullary units and retains non-neutral join multiplicity", () => {
  for (const shape of ["unit-left", "unit-right", "rows"] as const) {
    const baseline = execute("set", "bag", false, shape);
    expect(baseline).toEqual(Array.from({ length: shape === "rows" ? 4 : 2 }, () => "same"));
    expect(execute("set", "bag", true, shape)).toEqual(baseline);
  }
});

it("prunes absent mapped alternatives and anti-joins without dropping context facts", () => {
  const selected = specialize(
    compileProgram({ programId: "empty-mapped", rules: [] }),
    { query: { name: "absent", terms: [{ kind: "variable", name: "x" }] }, result: "bindings" },
    capabilities,
  );
  if (selected.kind !== "ok") throw Error(selected.reason);
  const base = lowerRelational(selected.plan);
  const definition = selected.plan.definitions.find((d) => d.predicate.name === "absent")!;
  const scan: Operator = {
    id: "absent-scan",
    origins: [],
    kind: "scan",
    definition: definition.id,
    demand: null,
    specialization: null,
    columns: [first],
    semantics: "set",
  };
  const reference: Operator = { ...scan, kind: "reference", id: "absent-reference" };
  const row: Operator = {
    id: "row",
    origins: [],
    kind: "project",
    columns: [first],
    semantics: "bag",
    input: { id: "one", origins: [], kind: "unit", columns: [], semantics: "bag" },
    values: [{ column: first, value: { kind: "policy-literal", literal: "value" } }],
  };
  const alternatives: Operator = {
    id: "alternatives",
    origins: [],
    kind: "union",
    columns: [first],
    semantics: "bag",
    inputs: [row, reference],
  };
  const root: Operator = {
    id: "anti",
    origins: [],
    kind: "anti",
    columns: [first],
    semantics: "bag",
    input: alternatives,
    inner: reference,
    correlation: [],
  };
  const plan = {
    ...base,
    root,
    definitions: [{ ...base.definitions.find((d) => d.id === definition.id)!, input: scan }],
    semantic: {
      ...base.semantic,
      literals: [{ id: "value", value: { kind: "constant" as const, value: "kept" } }],
    },
  };
  const render = (contextFacts: Fact[] = []) =>
    renderSqlite(plan, { ...capabilities, contextFacts });
  const empty = render();
  expect(empty.sql).not.toContain("NOT EXISTS");
  expect(empty.sql).not.toContain('"relation_0"');
  const db = new DatabaseSync(":memory:");
  const execute = (rendered: ReturnType<typeof renderSqlite>, contextFacts: Fact[] = []) => {
    const bindings = Object.fromEntries(
      rendered.parameters.map((p, i) => {
        const term =
          p.kind === "policy-literal"
            ? p.policyLiteral.value
            : p.kind === "context-term"
              ? contextFacts[p.factIndex].terms[p.argumentPosition]
              : undefined;
        if (!term || term.kind !== "constant") throw Error("Expected string constant");
        return [String(i + 1), p.encodedComponent === "typeCode" ? 1 : term.value];
      }),
    );
    return db.prepare(rendered.sql).all(bindings);
  };
  try {
    expect(execute(empty).map((row) => row.t0_val)).toEqual(["kept"]);
    const facts: Fact[] = [{ name: "absent", terms: [{ kind: "constant", value: "blocked" }] }];
    expect(render(facts).sql).toContain("NOT EXISTS");
    expect(execute(render(facts), facts)).toEqual([]);
  } finally {
    db.close();
  }
});
