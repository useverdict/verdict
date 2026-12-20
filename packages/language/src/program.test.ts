import { describe, expect, it } from "vitest";
import * as language from "./index.js";

describe("parseAndCompileScript", () => {
  it("separates stored ground facts from executable rules and preserves query order", () => {
    const program = language.parseAndCompileScript(`
      first: visible(item)?;
      visible(item) if allow(item);
      allow(Document:one);
      allow(Document:one);
      visible(Document:one)?;
    `);
    expect(program.facts).toEqual([
      { name: "allow", terms: [{ kind: "identity", type: "Document", id: "one" }] },
    ]);
    expect(program.rules).toHaveLength(1);
    expect(program.queries.map(({ label, query }) => [label, query.name])).toEqual([
      ["first", "visible"],
      [undefined, "visible"],
    ]);
    expect(program.queries[0].span.start).toBeGreaterThan(0);
  });

  it("retains demand projection, qualifiers, repeated variables, and anonymous values", () => {
    const program = language.parseAndCompileScript(`
      p(?item:Document, item, _)?;
      p(anonymous0, *, _)?;
      p(?item, ?item, value:*)?;
    `);
    expect(program.queries[0].projection).toEqual(["item"]);
    expect(program.queries[0].query.terms.slice(0, 2)).toEqual([
      { kind: "variable", name: "item", qualifier: "Document" },
      { kind: "variable", name: "item" },
    ]);
    const names = program.queries[1].query.terms.map((term) =>
      term.kind === "variable" ? term.name : "",
    );
    expect(new Set(names).size).toBe(3);
    expect(program.queries[1].projection).toEqual([]);
    expect(program.queries[2].projection).toEqual(["item"]);
  });

  it("rejects invalid validation comments during script compilation", () => {
    expect(() => language.parseAndCompileScript("// @verdict:invalid\np(1);")).toThrow(
      /Expected @verdict:validate/,
    );
  });

  it.each([
    ["p(?_)?;", /anonymous|named/i],
    ["p(?x);", /query|demand/i],
    ["same: p(1); same: p(x)?;", /label/i],
  ])("rejects unsupported constructs and duplicate root labels: %s", (source, message) => {
    expect(() => language.parseAndCompileScript(source)).toThrow(message);
  });

  it("accepts storage annotations alongside local fact declarations in a script", () => {
    const source = `
      @database("sqlite")
      @table("members", id: "text") declare member(User);
      @context declare viewer(User);
      declare local(User);
      member(User:alice);
      viewer(User:alice);
      local(user) if member(user) and viewer(user);
      local(user)?;
    `;
    expect(language.parseAndCompileScript(source).queries).toHaveLength(1);
  });

  it.each([
    '@table("members", id: "text") declare member(User);',
    "@context declare viewer(User);",
  ])("requires a database for storage annotations in a script: %s", (source) => {
    const parsed = language.parseProgram(source);
    if (!parsed.ok) throw parsed.error;
    expect(language.validateScript(parsed.program)).toContainEqual(
      expect.objectContaining({ code: "invalid-database" }),
    );
  });

  it.each([
    ["p($now);", "undeclared-runtime-variable"],
    ["p($now)?;", "undeclared-runtime-variable"],
    ['test "clock" { query { p(1) if $now > 0; } }', "undeclared-runtime-variable"],
  ])("parses script restrictions and reports them during validation: %s", (source, code) => {
    const parsed = language.parseProgram(source);
    if (!parsed.ok) throw parsed.error;
    expect(language.validateScript(parsed.program)).toContainEqual(
      expect.objectContaining({ code }),
    );
    expect(() => language.compileScript(parsed.program, source)).toThrow(
      language.ProgramValidationError,
    );
    expect(() => language.parseAndCompileScript(source)).toThrow(language.ProgramValidationError);
  });

  it.each([
    ["assert p(x);", "Assertions"],
    ["p(x)?;", "Queries"],
    ["commit { p(1); }", "Mutations"],
    ["delete p(1);", "Mutations"],
    ["query {}", "Query blocks"],
  ])(
    "accepts %s in the parser and rejects it during declarative compilation",
    (source, statement) => {
      const parsed = language.parseProgram(source);
      if (!parsed.ok) throw parsed.error;
      expect(language.validateProgramDeclarations(parsed.program)).toContainEqual(
        expect.objectContaining({
          code: "imperative-program-statement",
          message: `${statement} are not allowed at the top level of a declarative program`,
        }),
      );
      expect(() => language.parseAndCompileProgram(source)).toThrow(
        language.ProgramValidationError,
      );
    },
  );

  it("validates query arity and qualifier conflicts without requiring grounded variables", () => {
    expect(() => language.parseAndCompileScript("p(x)?;")).not.toThrow();
    expect(() => language.parseAndCompileScript("p()?;")).toThrow(/three|3/);
    expect(() => language.parseAndCompileScript("p(x:User, x:Document)?;")).toThrow(/conflicting/);
  });
  it("compiles local test scopes without copying root statements", () => {
    const program = language.parseAndCompileScript(`
      base(1);
      root: base(value)?;
      assert not base(2);
      test "local" {
        declare local(int);
        local(value) if base(value);
        local(2);
        seen: local(?value)?;
        assert local(value) equals { local(1), local(2), };
      }
    `);
    expect(program.tests).toHaveLength(1);
    expect(program.tests[0].name).toBe("local");
    expect(program.tests[0].program.facts).toEqual([
      { name: "local", terms: [{ kind: "constant", value: 2 }] },
    ]);
    expect(program.tests[0].program.rules).toHaveLength(1);
    expect(program.tests[0].program.queries.map((query) => query.label)).toEqual(["seen"]);
    expect(program.tests[0].program.assertions).toHaveLength(1);
    expect(program.assertions).toHaveLength(1);
  });

  it("compiles assertion comparisons and source text without applying demand projection", () => {
    const source = `assert p(?value, _)? equals { p(1, User:alice), other(true), };
assert not p(value) contains {};
assert p(value);`;
    const program = language.parseAndCompileScript(source);
    expect(program.assertions.map(({ comparison, negated }) => [comparison, negated])).toEqual([
      ["equals", false],
      ["contains", true],
      ["nonempty", false],
    ]);
    expect(program.assertions[0].query.terms).toHaveLength(2);
    expect(program.assertions[0].expected).toEqual([
      {
        name: "p",
        terms: [
          { kind: "constant", value: 1 },
          { kind: "identity", type: "User", id: "alice" },
        ],
      },
      { name: "other", terms: [{ kind: "constant", value: true }] },
    ]);
    expect(program.assertions[0].text).toBe(source.slice(0, source.indexOf("\n")));
  });

  it.each([
    ["assert p(x) equals { p(x) };", /ground/i],
    ['test "outer" { test "inner" {} }', /nested/i],
    ["assert p(x:User, x:Document);", /conflicting/i],
    ["assert p(x) equals { p() };", /3|three/],
  ])("rejects invalid assertion or test input: %s", (source, message) => {
    expect(() => language.parseAndCompileScript(source)).toThrow(message);
  });

  it("validates inherited and local declarations under the effective policy profile", () => {
    const source =
      'declare local(User); declare source(User); helper(x) if not local(x); test "derived" { local(x) if source(x); assert helper(x); }';
    expect(() => language.parseAndCompileProgramRules(source)).toThrow(/no rule definitions/i);
    expect(() =>
      language.parseAndCompileProgramRules(source, { profile: "general" }),
    ).not.toThrow();
  });
});

it("inlines constants declared after their use", () => {
  const policy = language.parseAndCompileProgram("p($id); const $id = User:alice;");
  expect(policy.clauses[0].head.terms).toEqual([{ kind: "identity", type: "User", id: "alice" }]);
});

it.each([
  ["declare $x: int; declare $x: string;", "conflicting-runtime-variable"],
  ["declare $x: int; const $x = 1;", "conflicting-runtime-variable"],
  ["const $x = 1; const $x = 1;", "conflicting-runtime-variable"],
  ["declare $x: Int;", "reserved-type-name"],
  ["let $x = 1;", "undeclared-runtime-variable"],
  ["const $x = 1; let $x = 2;", "immutable-runtime-variable"],
  ["declare $x: User; let $x = Org:acme;", "runtime-variable-type-mismatch"],
  ["declare $x: int; let $x = true;", "runtime-variable-type-mismatch"],
])("reports scalar validation errors in %s", (source, code) => {
  expect(() => language.parseAndCompileScript(source)).toThrow(
    expect.objectContaining({
      errors: expect.arrayContaining([expect.objectContaining({ code })]),
    }),
  );
});

it("retains declared runtime terms but rejects policy assignments", () => {
  const policy = language.parseAndCompileProgram("p($x); declare $x: int; declare $x: int;");
  expect(policy.clauses[0].head.terms).toEqual([{ kind: "runtime", name: "x", qualifier: "int" }]);
  expect(() => language.parseAndCompileProgram("declare $x: int; let $x = 1;")).toThrow(
    expect.objectContaining({
      errors: [expect.objectContaining({ code: "imperative-program-statement" })],
    }),
  );
});

it.each([
  ["const $x = value;", /ground scalar literal/],
  ["declare $x: primitive;", /scalar type/],
  ["query { const $x = true; }", /not allowed in query blocks/],
])("rejects scalar statement syntax outside its contract: %s", (source, message) => {
  expect(() => language.parseAndCompileScript(source)).toThrow(message);
});
