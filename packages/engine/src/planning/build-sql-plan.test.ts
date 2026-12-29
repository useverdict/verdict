import { expect, it } from "vitest";
import { buildDefinitions } from "./clause-ir/definitions.js";
import { specializeClauses } from "./clause-ir/specialize.js";
import { buildSqlPlan } from "./build-sql-plan.js";
import { sqliteProfile } from "./sqlite-emitter.js";

it("projects a native mapped column through a single-use forwarding rule", () => {
  const x = { kind: "variable", name: "x" } as const;
  const definitions = buildDefinitions({
    rules: [
      {
        head: { name: "visible", terms: [x] },
        body: { kind: "predicate", predicate: { name: "doc", terms: [x] } },
      },
    ],
    sources: [
      {
        predicate: "doc",
        table: "docs",
        terms: [
          { column: "id", physicalType: "text", type: { kind: "identity", type: "Document" } },
        ],
      },
    ],
  });
  const plan = buildSqlPlan(
    specializeClauses(definitions, "visible/1", [{ slot: 0, tag: "identity:Document" }]),
    {
      profile: sqliteProfile,
      mode: "check",
      scans: new Map(),
      context: [],
      arguments: [{ slot: 0, tag: "identity:Document" }],
    },
  );
  expect(plan.ctes).toEqual([]);
  expect(plan.origins).toEqual(["query:0"]);
  expect(plan.body).toMatchObject({
    op: "select",
    block: {
      from: [{ source: { op: "table", name: "docs" } }],
      tests: expect.arrayContaining([
        expect.objectContaining({
          op: "compare",
          left: {
            op: "collate",
            input: expect.objectContaining({ op: "mappedColumn", name: "id" }),
          },
          right: { op: "bind", index: 1 },
        }),
      ]),
    },
  });
});

it("uses structured array inputs for a dialect with native array scans", () => {
  const definitions = buildDefinitions({
    rules: [],
    context: [{ predicate: "member", terms: [{ kind: "identity", type: "User" }] }],
  });
  const plan = buildSqlPlan(specializeClauses(definitions, "member/1", []), {
    profile: { ...sqliteProfile, arrayUnnest: true },
    mode: "bindings",
    scans: new Map(),
    context: [
      { name: "member", tags: ["identity:User"] },
      { name: "member", tags: ["identity:User"] },
    ],
    arguments: [{ variable: "member" }],
  });
  expect(plan.body).toMatchObject({
    op: "select",
    block: {
      from: [{ source: { op: "arrayUnnest", columns: [{ name: "v0", physical: "text" }] } }],
    },
  });
  expect(plan.origins).toEqual(["context-array:member/1:0:value"]);
});

it("bounds storage variants before expanding mapped alternatives", () => {
  const definitions = buildDefinitions({
    rules: [],
    sources: ["uuid", "text"].map((physicalType) => ({
      predicate: "member",
      table: "users",
      terms: [{ column: "id", physicalType, type: { kind: "identity" as const, type: "User" } }],
    })),
  });
  expect(() =>
    buildSqlPlan(specializeClauses(definitions, "member/1", []), {
      profile: { ...sqliteProfile, nativeTypes: new Set(["text", "uuid"]) },
      mode: "bindings",
      scans: new Map(),
      context: [],
      arguments: [{ variable: "member" }],
      maxStorageVariants: 1,
    }),
  ).toThrow(/storage variant limit/);
});

it.each([false, true])(
  "starts a strict reverse walk at the first neighbor (lateral: %s)",
  (lateralInRecursiveStep) => {
    const variable = (name: string) => ({ kind: "variable" as const, name });
    const x = variable("x"),
      y = variable("y"),
      z = variable("z");
    const call = (name: string, a: typeof x, b: typeof x) => ({
      kind: "predicate" as const,
      predicate: { name, terms: [a, b] },
    });
    const definitions = buildDefinitions({
      sources: [
        {
          predicate: "edge",
          table: "edges",
          terms: ["from", "to"].map((column) => ({
            column,
            physicalType: "text",
            type: { kind: "identity" as const, type: "Node" },
          })),
        },
      ],
      rules: [
        { head: call("path", x, y).predicate, body: call("edge", x, y) },
        {
          head: call("path", x, y).predicate,
          body: { kind: "and", conditions: [call("edge", x, z), call("path", z, y)] },
        },
      ],
    });
    const input = [{ slot: 0, tag: "identity:Node" }, {}];
    const plan = buildSqlPlan(specializeClauses(definitions, "path/2", input), {
      profile: { ...sqliteProfile, lateralInRecursiveStep },
      mode: "bindings",
      scans: new Map(),
      context: [],
      arguments: [input[0], { variable: "y" }],
    });
    expect(plan.ctes[0].body).toMatchObject({
      op: "recursive",
      seeds: [{ body: { block: { from: [{ source: { op: "table", name: "edges" } }] } } }],
      steps: [
        {
          body: {
            block: {
              from: [
                { source: { op: "table" } },
                { source: { op: lateralInRecursiveStep ? "lateral" : "table" } },
              ],
            },
          },
        },
      ],
    });
  },
);
