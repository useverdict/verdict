import { describe, expect, it } from "vitest";
import {
  parseProgram,
  validateProgramDeclarations,
  validateProgramProfiles,
  validateForTooling,
  compileProgram,
  compileScript,
  parseAndCompileProgramRules,
  parseAndCompileScript,
  ProgramValidationError,
} from "./index.js";

function errors(source: string, options = {}) {
  const parsed = parseProgram(source);
  if (!parsed.ok) throw parsed.error;
  return validateProgramDeclarations(parsed.program, options);
}

describe("authorization validation profiles", () => {
  it.each([
    "helper(x) if allow(x);",
    "helper(x) if member(x) and (other(x) or deny(x));",
    "helper(x) if not not (allow(x) or other(x));",
    "helper(x, y) if deny(x, y);",
    "helper(x, y, z) if allow(x, y, z);",
  ])("rejects terminal authorization references with predicate spans: %s", (source) => {
    const found = errors(source, { negation: "unrestricted" }).filter(
      ({ code }) => code === "authorization-predicate-reference",
    );
    expect(found).toEqual([expect.objectContaining({ code: "authorization-predicate-reference" })]);
    expect(source.slice(found[0].span.start, found[0].span.end)).toMatch(/^(allow|deny)\(/);
  });

  it.each([
    "authorize(User:alice);",
    "authorize(x) if member(x);",
    "declare authorize(User);",
    "helper(x) if authorize(x);",
    'test "reserved" { authorize(User:alice); }',
  ])("reserves authorize at user definition and rule reference sites: %s", (source) => {
    expect(errors(source)).toContainEqual(
      expect.objectContaining({ code: "reserved-authorization-predicate" }),
    );
  });

  it("accepts independent terminal heads and inline assertions", () => {
    expect(() =>
      parseAndCompileProgramRules(
        'declare member(User); declare blocked(User); allow(x) if member(x); deny(x) if blocked(x); test "terminal" { assert allow(User:alice); assert not deny(User:alice); }',
      ),
    ).not.toThrow();
  });

  it("applies the general profile to user-defined authorization predicates", () => {
    const source = "allow(User:alice); helper(x) if allow(x); authorize(User:alice);";
    expect(() => parseAndCompileProgramRules(source)).toThrow(ProgramValidationError);
    expect(() => parseAndCompileProgramRules(source, { profile: "general" })).not.toThrow();
    expect(() => parseAndCompileProgramRules('@profile("general")\n' + source)).not.toThrow();
  });

  it("defaults negation from the effective profile while preserving explicit overrides", () => {
    const derived = "declare member(User); helper(x) if member(x); result(x) if not helper(x);";
    expect(() => parseAndCompileProgramRules(derived, { profile: "general" })).not.toThrow();
    expect(() => parseAndCompileProgramRules(derived, { profile: "authorization" })).toThrow(
      ProgramValidationError,
    );
    expect(() => parseAndCompileProgramRules('@profile("general")\n' + derived)).not.toThrow();
    expect(() =>
      parseAndCompileProgramRules(
        '@profile("general")\n// @verdict:validate negation=fact_only\n' + derived,
      ),
    ).toThrow(ProgramValidationError);
    expect(() =>
      parseAndCompileProgramRules("// @verdict:validate negation=fact_only\n" + derived, {
        profile: "general",
      }),
    ).toThrow(ProgramValidationError);
    expect(() =>
      parseAndCompileProgramRules(
        '@profile("general")\n// @verdict:validate negation=unrestricted\n' + derived,
        { negation: "fact_only" },
      ),
    ).toThrow(ProgramValidationError);
    expect(() =>
      parseAndCompileProgramRules(
        '@profile("general")\n// @verdict:validate negation=fact_only\n' + derived,
        {
          negation: "unrestricted",
        },
      ),
    ).not.toThrow();
    expect(() =>
      parseAndCompileProgramRules(derived, { profile: "authorization", negation: "unrestricted" }),
    ).not.toThrow();
  });

  it("retains semantic safety under general unrestricted negation", () => {
    expect(() => parseAndCompileProgramRules("unsafe(x);", { profile: "general" })).toThrow(
      ProgramValidationError,
    );
    expect(() =>
      parseAndCompileProgramRules("helper(x) if member(x) and not (y > 1);", {
        profile: "general",
      }),
    ).toThrow(ProgramValidationError);
  });
});

it.each(["authorization", "general"] as const)(
  "accepts independent arities across declarations, rules, and tests in %s",
  (profile) => {
    const source = `declare member(User, Organization);
      declare member(User, string, Organization);
      member(user, org) if member(user, "editor", org);
      test "arities" {
        member(User:alice, "editor", Organization:acme);
        assert member(User:alice, Organization:acme);
      }`;
    expect(() => parseAndCompileProgramRules(source, { profile })).not.toThrow();
  },
);

it.each([
  '@profile("unknown")',
  '@profile("general") @profile("authorization")',
  'p(1); @profile("general")',
  'test "local" { @profile("general") }',
  'query { @profile("general") }',
  'commit { @profile("general") }',
])("rejects invalid profile headers: %s", (source) => {
  expect(parseProgram(source).ok).toBe(false);
});

it.each([
  "authorize(User:alice)?;",
  "assert not authorize(User:alice);",
  "assert authorize(a, b, c) contains { authorize(User:alice) };",
])("requires three authorize arguments in queries and assertions: %s", (statement) => {
  expect(errors(`@profile("authorization") test "arity" { ${statement} }`)).toContainEqual(
    expect.objectContaining({ code: "invalid-authorization-arity" }),
  );
});

it("inherits the selected script profile in nested queries", () => {
  const source =
    'test "local" { query { assert not authorize(User:alice, "read", Document:spec); } }';
  expect(parseAndCompileScript(source).profile).toBe("authorization");
  const script = "item(x)?;\n" + source;
  expect(parseAndCompileScript(script).profile).toBe("general");
  const explicit = parseAndCompileScript('@profile("authorization")\n' + script);
  expect(explicit.tests[0].program.queryBlocks[0].program.profile).toBe("authorization");
  expect(parseAndCompileScript(script, { profile: "authorization" }).profile).toBe("authorization");
});

it.each([
  ["authorization", "general"],
  ["general", "authorization"],
] as const)("rejects a %s header when the host requests %s", (declared, profile) => {
  const source = `// policy\n@profile("${declared}")\np(1); test "local" { p(x)?; }`;
  const parsed = parseProgram(source);
  if (!parsed.ok) throw parsed.error;
  const program = parsed.program;
  const mismatch = {
    code: "profile-mismatch",
    message: `File declares @profile("${declared}"), which conflicts with the requested '${profile}' profile`,
    span: program.profileSpan,
  };

  expect(validateProgramProfiles(program, { profile })).toEqual([mismatch]);
  expect(validateForTooling(program, { profile })).toEqual([mismatch]);
  expect(validateForTooling(program, { mode: "script", profile })).toEqual([mismatch]);
  for (const compile of [
    () => compileProgram(program, { profile }),
    () => compileScript(program, source, { profile }),
  ]) {
    expect(compile).toThrow(ProgramValidationError);
    expect(compile).toThrow(expect.objectContaining({ errors: [mismatch] }));
  }
});
