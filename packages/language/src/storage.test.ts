import { expect, it } from "vitest";
import { parseAndCompileProgram } from "./index.js";

it("accepts script declarations and compiles alternative table signatures into a stable catalog", () => {
  expect(parseAndCompileProgram("declare member(User, Team);").database).toBeUndefined();
  const document = parseAndCompileProgram(`
    @database("postgres")
    @table("teams", user_id: "uuid", team_id: "uuid")
    declare member(user: User, team: Team);
    @table("orgs", user_id: "uuid", org_id: "uuid")
    declare member(user: User, organization: Organization);
    @context
    declare authenticated(User);
  `);
  expect(document.sources).toHaveLength(2);
  expect(document.contextDeclarations).toHaveLength(1);
  expect(document.database).toBe("postgres");
});

it("requires source coverage and validates each mapping against its declaration", () => {
  expect(() => parseAndCompileProgram(`@database("sqlite") declare missing(User);`)).toThrow(
    /source|mapping/i,
  );
  expect(() =>
    parseAndCompileProgram(`@database("sqlite") @table("users", id: "uuid") declare user(User);`),
  ).toThrow(/physical|uuid/i);
  expect(() =>
    parseAndCompileProgram(
      `@database("postgres") @table("users", id: "integer") declare user(User);`,
    ),
  ).toThrow(/compatible|type/i);
});

it("uses dollar runtime bindings while reserving at identifiers for metadata", () => {
  expect(
    parseAndCompileProgram('declare $now: int; allow(User:"a", "read", Document:"d") if $now > 0;')
      .clauses,
  ).toHaveLength(1);
});

it.each(["sqlite", "postgres"] as const)(
  "compiles quoted column identifiers for %s without changing their spelling",
  (dialect) => {
    const document = parseAndCompileProgram(
      `@database("${dialect}") @table("audit_log", "user-id":"text", "select":"text", "createdAt":"text") declare audit(User,string,string);`,
    );
    expect(document.database).toBe(dialect);
    expect(document.sources[0].terms.map((term) => term.column)).toEqual([
      "user-id",
      "select",
      "createdAt",
    ]);
  },
);
it.each(['@database("mysql")', '@storage("open")', '@storage("mapped", dialect: "sqlite")'])(
  "rejects unsupported directives: %s",
  (source) => {
    expect(() => parseAndCompileProgram(source)).toThrow(/dialect|unknown directive/i);
  },
);

it.each([
  ["@context declare member(User);", "@context"],
  ['@table("users", id: "text") declare member(User);', "@table"],
])("rejects a source annotation in a script: %s", (source, annotation) => {
  expect(() => parseAndCompileProgram(source)).toThrow(`${annotation} requires @database`);
});

it.each(["", '@database("sqlite")'])(
  "rejects an undefined rule-body predicate: %s",
  (directive) => {
    expect(() =>
      parseAndCompileProgram(`${directive} result(true) if missing(true);`, {
        profile: "general",
      }),
    ).toThrow(/missing\/1/);
  },
);

it("recognizes functional comparisons at their built-in arity", () => {
  expect(() =>
    parseAndCompileProgram("result(x) if eq(x, 1);", { profile: "general" }),
  ).not.toThrow();
  expect(() => parseAndCompileProgram("result(x) if eq(x);", { profile: "general" })).toThrow(
    /eq\/1/,
  );
});
