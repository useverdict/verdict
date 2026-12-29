import { parseAndCompileProgram, createFactSources } from "@useverdict/language";
import { expect, it } from "vitest";
import { createPostgresCompiler } from "../compile.js";
import { p, c, v, rule, pred, and } from "../../../../test/test-fixtures/src/compiler/corpus.js";

it("preserves repeated policy literals without bind slots", () => {
  const compiler = createPostgresCompiler(
    {
      rules: [
        rule(p("literal", v("x")), pred("eq", v("x"), c("same"))),
        rule(p("literal", v("y")), pred("eq", v("y"), c("same"))),
      ],
    },
    { sources: [] },
  );
  const statement = compiler.compile(p("literal", v("x"))).statements[0];
  expect(statement.parameters).toEqual([]);
  expect(statement.sql).toContain("UNION ALL");
  expect(statement.sql).not.toContain("SELECT DISTINCT");
});

it("pushes native restrictions into the source membership scan", () => {
  const compiler = createPostgresCompiler(
    { rules: [] },
    {
      sources: [
        {
          predicate: "value",
          schema: "public",
          table: "values",
          terms: [
            {
              column: "value",
              type: { kind: "constant", valueType: "number" },
              physicalType: "bigint",
            },
          ],
        },
      ],
    },
  );
  const sql = compiler.compile(p("value", c(10)), { result: "check" }).statements[0].sql;
  expect(sql).toContain("::bigint");
  expect(sql).not.toContain("SELECT DISTINCT");
});

it("uses one recursive working relation for membership and bindings", () => {
  const rules = [
    rule(p("permission", v("actor"), v("node")), pred("grant", v("actor"), v("node"))),
    rule(
      p("permission", v("actor"), v("node")),
      and(pred("parent", v("node"), v("next")), pred("permission", v("actor"), v("next"))),
    ),
  ];
  const compiler = createPostgresCompiler(
    { rules },
    {
      sources: [],
      contextDeclarations: [
        { predicate: "grant", terms: [{ kind: "any" }, { kind: "any" }] },
        { predicate: "parent", terms: [{ kind: "any" }, { kind: "any" }] },
      ],
    },
  );
  expect(
    compiler.compile(p("permission", c("alice"), c("doc")), { result: "check" }).statements[0].sql,
  ).toContain("WITH RECURSIVE");
  expect(compiler.compile(p("permission", v("actor"), v("node"))).statements[0].sql).toContain(
    "WITH RECURSIVE",
  );
});

it("keeps literal identity qualifier and ID boundaries distinct when inlining literals", () => {
  const first = { kind: "identity" as const, type: "User", id: "Team:a" };
  const second = { kind: "identity" as const, type: "User:Team", id: "a" };
  const compiler = createPostgresCompiler(
    { rules: [rule(p("literal", first)), rule(p("literal", second))] },
    { sources: [] },
  );
  const { sql, parameters } = compiler.compile(p("literal", v("x"))).statements[0];
  expect(parameters).toEqual([]);
  expect(sql).toContain("'identity:User'");
  expect(sql).toContain("'Team:a'");
  expect(sql).toContain("'identity:User:Team'");
  expect(sql).toContain("'a'");
});

it.each([
  ['item(d, "a") or item(d, "b")', 1, 0],
  ['item(d, "a") or item(d, "a") or item(d, "b")', 0, 2],
  ['item(d, "a") or item(d, 1)', 0, 0],
  ['item(d, "a") or other(d, "b")', 0, 1],
  ['(item(d, "a") and n > 1) or (item(d, "b") and n > 2)', 0, 1],
  ['item(d, "a") or item(d, "b") or item(d, "c")', 1, 0],
] as const)("preserves binding alternatives for %s", (body, sets, unions) => {
  const compiled = parseAndCompileProgram(
    `@database("postgres")
     @table("score", id: "text", value: "integer") declare score(Document, int);
     @table("item", id: "text", value: "text") declare item(Document, string);
     @table("item_int", id: "text", value: "integer") declare item(Document, int);
     @table("other", id: "text", value: "text") declare other(Document, string);
     visible(d: Document) if score(d, n: int) and (${body});`,
  );
  const sources = createFactSources(compiled, "postgres").filter((s) => s.table !== "item_int");
  const compiler = createPostgresCompiler({ rules: compiled.clauses }, { sources });
  const statement = compiler.compile(p("visible", v("d"))).statements[0].sql;
  expect(statement.match(/ IN \(/g) ?? []).toHaveLength(sets);
  expect(statement.match(/UNION ALL/g) ?? []).toHaveLength(unions);
  if (body.includes('item(d, "a") or item(d, "a")'))
    expect(statement.match(/'a'/g)).toHaveLength(2);
});

it("rejects nonlinear recursion with a reversed seed", () => {
  const compiler = createPostgresCompiler(
    {
      rules: [
        rule(p("path", v("x"), v("y")), pred("edge", v("y"), v("x"))),
        rule(
          p("path", v("x"), v("y")),
          and(pred("path", v("x"), v("z")), pred("path", v("z"), v("y"))),
        ),
      ],
    },
    { sources: [] },
  );
  expect(() => compiler.compile(p("path", c("a"), c("a")), { result: "check" })).toThrow(
    expect.objectContaining({ code: "nonlinear-recursion" }),
  );
});
