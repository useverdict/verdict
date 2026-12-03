import { describe, expect, it } from "vitest";
import { createSqliteEngine, type Fact, type Query, type Rule } from "@useverdict/engine";
import { NodeSqliteAdapter } from "@useverdict/engine/sqlite";
import { executeProgram } from "./index.js";

const c = (value: string | number | bigint | boolean) => ({ kind: "constant" as const, value });
const id = (type: string, value: string) => ({ kind: "identity" as const, type, id: value });
const variable = (name: string) => ({ kind: "variable" as const, name });
const span = { start: 0, end: 1 };

function run(
  facts: Fact[],
  rules: Rule[],
  queries: { query: Query; projection: string[]; label?: string; span: typeof span }[],
) {
  const adapter = new NodeSqliteAdapter();
  try {
    const engine = createSqliteEngine({ adapter });
    const output = executeProgram(
      {
        profile: "general",
        facts,
        rules,
        queries,
        assertions: [],
        mutations: [],
        queryBlocks: [],
        tests: [],
      },
      {
        ...engine,
        fork: () => {
          throw new Error("Unexpected query scope");
        },
      },
    );
    expect(adapter.query("SELECT count(*) AS count FROM facts")[0].count).toBe(facts.length);
    return output;
  } finally {
    adapter.close();
  }
}

describe("program results", () => {
  const facts: Fact[] = [
    { name: "grant", terms: [id("User", "alice"), c("read"), id("Document", "report")] },
    { name: "grant", terms: [id("User", "alice"), c("edit"), id("Document", "report")] },
  ];
  const rule: Rule = {
    head: { name: "allow", terms: [variable("u"), variable("a"), variable("d")] },
    body: {
      kind: "predicate",
      predicate: { name: "grant", terms: [variable("u"), variable("a"), variable("d")] },
    },
  };

  it("reconstructs full ground tuples and keeps anonymous argument values and bound matches", () => {
    const output = run(
      facts,
      [rule, rule],
      [
        {
          query: {
            name: "allow",
            terms: [id("User", "alice"), variable("anonymous"), variable("document")],
          },
          projection: [],
          label: "all",
          span,
        },
        { query: facts[0], projection: [], span },
        {
          query: {
            name: "grant",
            terms: [id("User", "absent"), c("read"), id("Document", "report")],
          },
          projection: [],
          span,
        },
      ],
    );
    expect(output).toEqual({
      results: [
        {
          label: "all",
          predicate: "allow",
          rows: [
            [{ type: "User", id: "alice" }, "edit", { type: "Document", id: "report" }],
            [{ type: "User", id: "alice" }, "read", { type: "Document", id: "report" }],
          ],
        },
        {
          label: "1",
          predicate: "grant",
          rows: [[{ type: "User", id: "alice" }, "read", { type: "Document", id: "report" }]],
        },
        { label: "2", predicate: "grant", rows: [] },
      ],
    });
  });

  it("deduplicates after demand projection rather than exposing unmarked join variables", () => {
    expect(
      run(
        facts,
        [rule],
        [
          {
            query: {
              name: "allow",
              terms: [id("User", "alice"), variable("action"), variable("document")],
            },
            projection: ["document"],
            span,
          },
        ],
      ),
    ).toEqual({
      results: [{ label: "0", bindings: [{ document: { type: "Document", id: "report" } }] }],
    });
  });

  it("preserves distinct typed values and exact int64 values", () => {
    const values = [c("1"), c(1), id("Counter", "1"), c(true), c(9223372036854775807n)];
    const output = run(
      values.map((term) => ({ name: "value", terms: [term] })),
      [],
      [
        {
          query: { name: "value", terms: [variable("v")] },
          projection: ["v"],
          span,
        },
      ],
    );
    expect(output.results[0]).toHaveProperty("bindings");
    const result = output.results[0];
    if (!("bindings" in result)) throw new Error("Expected projected bindings");
    const bindings = result.bindings;
    expect(bindings).toHaveLength(5);
    expect(bindings).toEqual(
      expect.arrayContaining(
        values.map((term) => ({
          v: term.kind === "constant" ? term.value : { type: term.type, id: term.id },
        })),
      ),
    );
  });
});
