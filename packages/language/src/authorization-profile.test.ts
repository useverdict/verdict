import { describe, expect, it } from "vitest";
import {
  parseProgram,
  validateProgramDeclarations,
  parseAndCompileProgramRules,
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
    'test "reserved" { assert authorize(User:alice); }',
    'test "reserved" { assert not authorize(User:alice); }',
  ])("reserves authorize in all user policy positions: %s", (source) => {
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

  it("applies profile directives file-wide and API options take precedence", () => {
    const source = "allow(User:alice); helper(x) if allow(x); authorize(User:alice);";
    expect(() => parseAndCompileProgramRules(source)).toThrow(ProgramValidationError);
    expect(() => parseAndCompileProgramRules(source, { profile: "authorization" })).toThrow(
      ProgramValidationError,
    );
    expect(() => parseAndCompileProgramRules(source, { profile: "general" })).not.toThrow();
    expect(() =>
      parseAndCompileProgramRules(source + "\n// @verdict:validate profile=general"),
    ).not.toThrow();
    expect(() =>
      parseAndCompileProgramRules("// @verdict:validate profile=general\n" + source, {
        profile: "authorization",
      }),
    ).toThrow(ProgramValidationError);
    expect(() =>
      parseAndCompileProgramRules("// @verdict:validate profile=authorization\n" + source, {
        profile: "general",
      }),
    ).not.toThrow();
  });

  it("defaults negation from the effective profile while preserving explicit overrides", () => {
    const derived = "declare member(User); helper(x) if member(x); result(x) if not helper(x);";
    expect(() => parseAndCompileProgramRules(derived, { profile: "general" })).not.toThrow();
    expect(() =>
      parseAndCompileProgramRules(derived + "\n// @verdict:validate profile=general"),
    ).not.toThrow();
    expect(() => parseAndCompileProgramRules(derived, { profile: "authorization" })).toThrow(
      ProgramValidationError,
    );
    expect(() =>
      parseAndCompileProgramRules("// @verdict:validate profile=general\n" + derived, {
        profile: "authorization",
      }),
    ).toThrow(ProgramValidationError);
    expect(() =>
      parseAndCompileProgramRules("// @verdict:validate profile=authorization\n" + derived, {
        profile: "general",
      }),
    ).not.toThrow();
    expect(() =>
      parseAndCompileProgramRules(
        "// @verdict:validate profile=general negation=fact_only\n" + derived,
      ),
    ).toThrow(ProgramValidationError);
    expect(() =>
      parseAndCompileProgramRules("// @verdict:validate negation=fact_only\n" + derived, {
        profile: "general",
      }),
    ).toThrow(ProgramValidationError);
    expect(() =>
      parseAndCompileProgramRules(
        "// @verdict:validate profile=general negation=unrestricted\n" + derived,
        { negation: "fact_only" },
      ),
    ).toThrow(ProgramValidationError);
    expect(() =>
      parseAndCompileProgramRules(
        "// @verdict:validate profile=general negation=fact_only\n" + derived,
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

  it.each([
    ["profile=unknown", "invalid-validation-directive"],
    ["profile=general profile=authorization", "duplicate-validation-directive"],
    ["profile=general\n// @verdict:validate profile=general", "duplicate-validation-directive"],
  ])("retains directive errors under API overrides: %s", (directive, code) => {
    expect(errors("// @verdict:validate " + directive, { profile: "general" })).toEqual([
      expect.objectContaining({ code }),
    ]);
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
