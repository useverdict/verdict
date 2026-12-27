import { DatabaseSync } from "node:sqlite";
import { expect, it } from "vitest";
import { compileProgram, specialize } from "../goal-ir/index.js";
import type { StoreCapabilities } from "../contracts.js";
import type { GroundTerm } from "../../types.js";
import { createEvaluationTermCodec } from "../../store/identity-codec.js";
import { lowerRelational } from "./lower.js";
import { renderSqlite } from "./sqlite.js";
import type { Expression, Operator } from "./types.js";

const capabilities: StoreCapabilities = {
  identityCodec: {
    encoding: "compact-v1",
    allocationVersion: 1,
    nextCode: 18,
    entries: [
      { type: "Project", code: 16 },
      { type: "Team", code: 17 },
    ],
  },
  key: "parameter-reuse",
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
  limits: { maxParameters: 100, maxCompoundTerms: 500, maxSqlBytes: 100_000 },
};
const codec = createEvaluationTermCodec(capabilities.identityCodec);
const column = { id: "value", type: { kind: "any" as const } };
const constant = (value: string | number | bigint | boolean): GroundTerm => ({
  kind: "constant",
  value,
});
function plan(values: GroundTerm[], expressions?: Expression[]) {
  const specialized = specialize(
    compileProgram({ programId: "parameter-reuse", rules: [] }),
    { query: { name: "unused", terms: [constant("same"), constant("same")] }, result: "bindings" },
    capabilities,
  );
  if (specialized.kind !== "ok") throw Error(specialized.reason);
  const base = lowerRelational(specialized.plan);
  const rows =
    expressions ??
    values.map((_, index) => ({ kind: "policy-literal" as const, literal: `literal-${index}` }));
  const root: Operator = {
    id: "domain",
    kind: "union",
    columns: [column],
    semantics: "bag",
    origins: [],
    inputs: rows.map((value, index) => ({
      id: `row-${index}`,
      kind: "project",
      columns: [column],
      semantics: "bag",
      origins: [],
      input: { id: `unit-${index}`, kind: "unit", columns: [], semantics: "bag", origins: [] },
      values: [{ column, value }],
    })),
  };
  return {
    ...base,
    definitions: [],
    root,
    semantic: {
      ...base.semantic,
      literals: values.map((value, index) => ({ id: `literal-${index}`, value })),
    },
  };
}
function execute(
  rendered: ReturnType<typeof renderSqlite>,
  slots: Record<string, GroundTerm> = {},
) {
  const parameters = Object.fromEntries(
    rendered.parameters.map((reference, index) => {
      if (reference.kind === "context-term") throw Error("Unexpected context");
      const term =
        reference.kind === "policy-literal"
          ? reference.policyLiteral.value
          : slots[reference.querySlot];
      return [String(index + 1), codec.encode(term)[reference.encodedComponent]];
    }),
  );
  const db = new DatabaseSync(":memory:");
  try {
    return db.prepare(rendered.sql).all(parameters);
  } finally {
    db.close();
  }
}

it("reuses immutable policy components within a tight parameter budget without losing typed bag rows", () => {
  const values = [
    constant(1),
    constant(1n),
    constant(true),
    constant("1"),
    { kind: "identity" as const, type: "Project", id: "1" },
    { kind: "identity" as const, type: "Team", id: "1" },
  ];
  const repeated = [...values, ...values];
  const rendered = renderSqlite(
    plan(repeated),
    { ...capabilities, limits: { ...capabilities.limits, maxParameters: 10 } },
    codec,
    undefined,
    { inlinePolicyLiterals: false },
  );
  expect(rendered.parameters).toHaveLength(5);
  expect(execute(rendered)).toEqual(
    repeated.map((value) => {
      const encoded = codec.encode(value);
      return {
        t0_typeCode: encoded.typeCode,
        t0_val: encoded.typeCode === 3 ? String(encoded.val) : encoded.val,
      };
    }),
  );
});

it("retains query slot origins when equal policy values are pooled", () => {
  const source = plan([constant("same"), constant("same")]);
  const slots = source.semantic.parameters;
  expect(slots).toHaveLength(2);
  const expressions: Expression[] = [
    { kind: "policy-literal", literal: "literal-0" },
    { kind: "policy-literal", literal: "literal-1" },
    ...slots.map((slot) => ({ kind: "query-slot" as const, slot: slot.id })),
  ];
  const rendered = renderSqlite(
    plan([constant("same"), constant("same")], expressions),
    capabilities,
    codec,
    undefined,
    { inlinePolicyLiterals: false },
  );
  expect(rendered.parameters.filter((reference) => reference.kind === "query-slot")).toHaveLength(
    2,
  );
  const changed = { [slots[0].id]: constant("alice"), [slots[1].id]: constant("bob") };
  expect(execute(rendered, changed).map((row) => row.t0_val)).toEqual([
    "same",
    "same",
    "alice",
    "bob",
  ]);
});

it("can disable policy literal reuse to retain origin parameter allocation", () => {
  const source = plan([constant("same"), constant("same")]);
  const rendered = renderSqlite(source, capabilities, codec, undefined, {
    inlinePolicyLiterals: false,
    policyLiteralParameterReuse: false,
  });
  expect(rendered.parameters).toHaveLength(2);
  expect(execute(rendered).map((row) => row.t0_val)).toEqual(["same", "same"]);
  expect(() =>
    renderSqlite(
      source,
      { ...capabilities, limits: { ...capabilities.limits, maxParameters: 1 } },
      codec,
      undefined,
      { inlinePolicyLiterals: false, policyLiteralParameterReuse: false },
    ),
  ).toThrow("SQLite parameter limit");
});

it("inlines encoded values and preserves typed rows in both SQLite modes", () => {
  const values = [
    constant("it's \\ 東京 __relational_parameter_0__"),
    constant(-9223372036854775808n),
    constant(9223372036854775807n),
    constant(true),
    constant(false),
    { kind: "identity" as const, type: "Project", id: "team's" },
    { kind: "identity" as const, type: "Team", id: "team's" },
  ];
  const source = plan(values);
  const inline = renderSqlite(source, capabilities, codec);
  const bound = renderSqlite(source, capabilities, codec, undefined, {
    inlinePolicyLiterals: false,
  });
  expect(inline.parameters).toHaveLength(0);
  expect(bound.parameters).toHaveLength(values.length);
  expect(inline.sql).toContain("'it''s \\ 東京 __relational_parameter_0__'");
  expect(inline.sql).toContain("'team''s'");
  expect(inline.sql).toContain("-9223372036854775808");
  expect(inline.sql).toContain("9223372036854775807");
  expect(execute(inline)).toEqual(execute(bound));
  expect(execute(inline)).toEqual(
    values.map((value) => {
      const encoded = codec.encode(value);
      return { t0_typeCode: encoded.typeCode, t0_val: encoded.val };
    }),
  );
});

it("binds only NUL-containing text and reuses equal fallback parameters", () => {
  const value = constant("a\0b");
  const rendered = renderSqlite(plan([value, constant("safe"), value]), capabilities, codec);
  expect(rendered.sql).not.toContain("\0");
  expect(rendered.sql).toContain("'safe'");
  expect(rendered.parameters).toHaveLength(1);
  expect(rendered.sql.match(/\?1/g)).toHaveLength(2);
  const db = new DatabaseSync(":memory:");
  try {
    const rows = db
      .prepare("SELECT hex(t0_val) AS bytes FROM (" + rendered.sql + ")")
      .all({ "1": "a\0b" });
    expect(rows.map((row) => row.bytes)).toEqual(["610062", "73616665", "610062"]);
  } finally {
    db.close();
  }
});
