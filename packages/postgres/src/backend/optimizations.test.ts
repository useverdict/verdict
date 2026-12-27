import { pruneEmptyRelations } from "./empty-relations.js";
import { parseAndCompileProgram, createFactSources } from "@useverdict/language";
import { expect, it } from "vitest";
import { compileProgram, specialize, lowerRelational } from "@useverdict/engine/internal";
import type { Query, Rule } from "@useverdict/engine";
import { PostgresRenderer } from "./sql.js";
import { lowerPostgres } from "./backend.js";
import type { PostgresCapabilities } from "./backend.js";
import { p, c, v, rule, pred, and } from "../../../../test/test-fixtures/src/compiler/corpus.js";

const capabilities: PostgresCapabilities = { key: "optimizations", sources: [] };
/** Returns a certified semantic plan using the production compiler contracts. */
function semantic(rules: Rule[], query: Query, result: "check" | "bindings") {
  const selected = specialize(compileProgram({ rules, programId: "optimizations" }), {
    query,
    result,
  });
  if (selected.kind !== "ok") throw new Error(selected.reason);
  return selected.plan;
}
it("inlines compile-time policy literals and emits duplicate-preserving VALUES without bind slots", () => {
  const plan = lowerRelational(
    semantic(
      [rule(p("literal", c("same"))), rule(p("literal", c("same")))],
      p("literal", v("x")),
      "bindings",
    ),
    "public-bag",
  );
  const renderer = new PostgresRenderer(plan, []);
  const sql = renderer.render(plan.root);
  expect(renderer.ctes.join(" ")).toContain("VALUES");
  expect(renderer.ctes.join(" ")).toContain("'same'");
  expect(renderer.parameters.filter((p) => p.kind === "policy-literal")).toHaveLength(0);
  expect(sql).not.toContain("SELECT DISTINCT");
});
it("pushes native fact restrictions while deduplicating only when rows are observed", () => {
  const plan = lowerRelational(semantic([], p("value", c(10)), "check"));
  const renderer = new PostgresRenderer(plan, [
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
  ]);
  const multiple = new PostgresRenderer(plan, [
    ...renderer.sources,
    { ...renderer.sources[0], table: "other_values" },
  ]);
  const multipleSql = multiple.render(plan.root);
  expect([...multiple.ctes, multipleSql].join(" ")).toContain(" UNION ALL ");
  const sql = renderer.render(plan.root);
  const membershipSql = [...renderer.ctes, sql].join(" ");
  expect(membershipSql).toContain('s."value" = $1::bigint');
  expect(membershipSql).not.toContain("SELECT DISTINCT");

  if (plan.root.kind !== "exists") throw new Error("Expected a membership root");
  const rowRenderer = new PostgresRenderer(plan, renderer.sources);
  const rootSql = rowRenderer.render(plan.root.input);
  const rowSql = [...rowRenderer.ctes, rootSql].join(" ");
  expect(rowSql).toContain('s."value" = $1::bigint');
  expect(rowSql).toContain("SELECT DISTINCT");
});
it("selects shared resource-first reachability only for membership contracts", () => {
  const rules = [
    rule(p("permission", v("actor"), v("node")), pred("grant", v("actor"), v("node"))),
    rule(
      p("permission", v("actor"), v("node")),
      and(pred("parent", v("node"), v("next")), pred("permission", v("actor"), v("next"))),
    ),
  ];
  const check = lowerPostgres(
    semantic(rules, p("permission", c("alice"), c("doc")), "check"),
    capabilities,
  );
  expect(check.kind).toBe("ok");
  if (check.kind === "ok") {
    expect(check.executable.sql).toContain("pg_reach_");
    expect(check.executable.strategy.candidate).toBe("postgres-relational-v2");
  }
  const bindings = lowerPostgres(
    semantic(rules, p("permission", v("actor"), v("node")), "bindings"),
    capabilities,
  );
  expect(bindings.kind).toBe("ok");
  if (bindings.kind === "ok") expect(bindings.executable.sql).not.toContain("pg_reach_");
});
it("keeps literal identity qualifier and ID boundaries distinct when inlining literals", () => {
  const first = { kind: "identity" as const, type: "User", id: "Team:a" };
  const second = { kind: "identity" as const, type: "User:Team", id: "a" };
  const plan = lowerRelational(
    semantic(
      [rule(p("literal", first)), rule(p("literal", second))],
      p("literal", v("x")),
      "bindings",
    ),
    "public-bag",
  );
  const renderer = new PostgresRenderer(plan, []);
  const rootSql = renderer.render(plan.root);
  const sql = [...renderer.ctes, rootSql].join(" ");
  expect(renderer.parameters.filter((parameter) => parameter.kind === "policy-literal")).toEqual(
    [],
  );
  expect(sql).toContain("'identity:User'");
  expect(sql).toContain("'Team:a'");
  expect(sql).toContain("'identity:User:Team'");
  expect(sql).toContain("'a'");
});

it.each([
  ['item(d, "a") or item(d, "b")', 1, 0],
  ['item(d, "a") or item(d, "a") or item(d, "b")', 0, 0],
  ['item(d, "a") or item(d, 1)', 0, 1],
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
  const plan = lowerRelational(
    semantic([...compiled.clauses], p("visible", v("d")), "bindings"),
    "public-bag",
  );
  const sources = createFactSources(compiled, "postgres").filter((s) => s.table !== "item_int");
  const pruned = pruneEmptyRelations(plan, sources);
  const renderer = new PostgresRenderer(pruned, sources);
  const sql = renderer.render(pruned.root);
  const statement = [...renderer.ctes, sql].join(" ");

  expect(statement.match(/ IN \(/g) ?? []).toHaveLength(sets);
  expect(statement.match(/ UNION ALL /g) ?? []).toHaveLength(unions);
  if (body.includes('item(d, "a") or item(d, "a")'))
    expect(statement.match(/'a'::text/g)).toHaveLength(2);
});
