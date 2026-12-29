import { describe, expect, it } from "vitest";
import { rewriteTemplate } from "./template.js";
import type { TemplateCall } from "./template.js";

describe("rewriteTemplate", () => {
  it("preserves surrounding SQL and parses typed calls with comments, literals, and quoted identifiers", () => {
    const prefix = `-- verdict.missing()
SELECT 'verdict.missing()', E'verdict.missing()\\'',
       $body$verdict.missing()$body$,
       /* verdict.missing() /* nested */ */ `;
    const call = `"verdict"."is_authorized"(
  User(sqlc.arg(user_id)::UUID),
  'it''s ready',
  Document(App."Document Table"."quoted""id"::text),
  $correlated => Organization(:org),
  correlated => true
)`;
    const suffix = " AS allowed;";
    const calls: TemplateCall[] = [];
    const got = rewriteTemplate("query.sql", prefix + call + suffix, (parsed) => {
      calls.push(parsed);
      return "SELECT allowed";
    });

    expect(got).toBe(`${prefix}(SELECT allowed)${suffix}`);
    expect(calls).toEqual([
      {
        operation: "is_authorized",
        actor: {
          typ: "User",
          expr: "sqlc.arg(user_id)",
          physical: "uuid",
          qualifier: "",
          column: false,
        },
        resource: {
          typ: "Document",
          expr: '"app"."Document Table"."quoted""id"',
          physical: "text",
          qualifier: "Document Table",
          schema: "app",
          columnName: 'quoted"id',
          column: true,
        },
        action: "it's ready",
        named: [
          {
            name: "correlated",
            explicitGlobal: true,
            value: {
              typ: "Organization",
              expr: ":org",
              physical: "",
              qualifier: "",
              column: false,
            },
          },
          {
            name: "correlated",
            explicitGlobal: false,
            value: {
              typ: "",
              expr: "true",
              physical: "",
              qualifier: "",
              column: false,
            },
          },
        ],
      },
    ]);
  });

  it("parses PgTyped :name! and :name? placeholders and filter_ids array casts", () => {
    const calls: TemplateCall[] = [];
    const sql =
      "SELECT * FROM (verdict.filter_ids(User(:actor!::uuid), 'view', Document(:docIds?::uuid[]), org => :org?)) t";
    rewriteTemplate("pgtyped.sql", sql, (parsed) => {
      calls.push(parsed);
      return "SELECT NULL::uuid AS value WHERE FALSE";
    });
    expect(calls).toHaveLength(1);
    expect(calls[0].operation).toBe("filter_ids");
    expect(calls[0].actor.expr).toBe(":actor!");
    expect(calls[0].actor.physical).toBe("uuid");
    expect(calls[0].resource.expr).toBe(":docIds?");
    expect(calls[0].resource.physical).toBe("uuid");
    expect(calls[0].named[0].value.expr).toBe(":org?");
  });

  it.each([
    ["unknown operation", "verdict.missing()", "unknown Verdict SQL function"],
    [
      "unclosed call",
      "verdict.is_authorized(User($1), 'view', Document(d.id)",
      "missing closing parenthesis",
    ],
    [
      "nonliteral action",
      "verdict.is_authorized(User($1), $2, Document(d.id))",
      "action must be a single-quoted string literal",
    ],
    [
      "computed entity argument",
      "verdict.is_authorized(User(upper(u.id)), 'view', Document(d.id))",
      "expected a SQL placeholder or qualified column",
    ],
    [
      "two unbound slots",
      "verdict.authorized_ids(User, 'view', Document)",
      "requires exactly one unbound entity type",
    ],
    [
      "failed expansion",
      "verdict.authorized_ids(User(@user_id), 'view', Document)",
      "missing runtime global",
    ],
  ])("reports exact call position for %s", (_name, call, want) => {
    expect(() =>
      rewriteTemplate("query.sql", `SELECT 1;\nSELECT ${call}`, () => {
        throw new Error("missing runtime global");
      }),
    ).toThrow(new RegExp(`^query\\.sql:2:8: .*${want.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`));
  });
});
