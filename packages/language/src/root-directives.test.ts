import { describe, expect, it } from "vitest";
import { parseProgram } from "./index.js";

it.each([
  "declare p(int);",
  "p(x) if q(x);",
  "p(1);",
  "declare $count: int;",
  "const $count = 1;",
  'test "local" { p(1); }',
])("accepts file directives after %s", (statement) => {
  for (const [directives, database, profile] of [
    ['@database("sqlite"); @profile("general")', "sqlite", "general"],
    ['@profile("authorization"); @database("postgres")', "postgres", "authorization"],
  ]) {
    expect(parseProgram(`${statement}\n${directives}\np(2);`)).toMatchObject({
      ok: true,
      program: { database, profile },
    });
  }
});

describe.each(['@database("sqlite")', '@profile("general")'])("%s", (directive) => {
  it("rejects a duplicate after a statement", () => {
    expect(parseProgram(`${directive}\np(1);\n${directive}`).ok).toBe(false);
  });

  it.each(['test "local"', "query", "commit"])("rejects placement inside %s", (block) => {
    expect(parseProgram(`${block} { ${directive} }`).ok).toBe(false);
  });

  it.each(['@table("records", id: "int")', '@table("records") @where(id == 1)', "@context"])(
    "rejects placement between %s and declare",
    (annotation) => {
      expect(parseProgram(`${annotation}\n${directive}\ndeclare p(int);`).ok).toBe(false);
    },
  );
});
