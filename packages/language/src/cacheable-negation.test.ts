import { describe, expect, it } from "vitest";
import { parseAndCompileProgramRules, ProgramValidationError } from "./index.js";

describe("stored-only negation", () => {
  it.each([
    "declare blocked(User); allow(x) if not blocked(x);",
    "declare blocked(User); allow(x) if not blocked(x); blocked(User:alice);",
    "declare blocked(User); allow(x) if not (blocked(x));",
    "declare banned(User); blocked(x) if banned(x); allow(x) if not not blocked(x);",
    "declare blocked(User); declare banned(User); allow(x) if not not (blocked(x) or banned(x));",
    'declare blocked(User); allow(x) if not blocked(x); test "absence" { assert not allow(User:alice); }',
  ])("accepts cache-compatible negation: %s", (source) => {
    expect(() => parseAndCompileProgramRules(source)).not.toThrow();
  });

  it.each([
    [
      "allow(x) if not blocked(x); declare banned(User); blocked(x) if banned(x);",
      "negated-derived-predicate",
    ],
    [
      "declare blocked(User); declare banned(User); allow(x) if not (blocked(x) or banned(x));",
      "negated-compound-expression",
    ],
    ["allow(x) if not (x = User:alice);", "negated-compound-expression"],
    ["allow(x) if not eq(x, User:alice);", "negated-compound-expression"],
    [
      "allow(x) if not not not blocked(x); declare banned(User); blocked(x) if banned(x);",
      "negated-derived-predicate",
    ],
  ])("rejects unsupported negation across the complete policy: %s", (source, code) => {
    let error: unknown;
    try {
      parseAndCompileProgramRules(source);
    } catch (caught) {
      error = caught;
    }
    expect(error).toBeInstanceOf(ProgramValidationError);
    expect(error).toMatchObject({ errors: [expect.objectContaining({ code })] });
  });
});

describe("validation directives", () => {
  const derived = "declare banned(User); blocked(x) if banned(x); allow(x) if not blocked(x);";
  it.each([
    "// @verdict:validate negation=unrestricted\n" + derived,
    derived + "\n// @verdict:validate negation=unrestricted",
    "declare banned(User); blocked(x) if // @verdict:validate negation=unrestricted\nbanned(x); allow(x) if not blocked(x);",
  ])("applies the directive throughout the file: %s", (source) => {
    expect(() => parseAndCompileProgramRules(source)).not.toThrow();
  });
  it.each([
    "// @verdict:unknown negation=unrestricted",
    "// @verdict:validate unknown_option=unrestricted",
    "// @verdict:validate negation=invalid",
    "// @verdict:validate negation=unrestricted\n// @verdict:validate negation=fact_only",
  ])("rejects invalid directives: %s", (directive) => {
    expect(() => parseAndCompileProgramRules(directive + "\nallow(User:alice);")).toThrow(
      ProgramValidationError,
    );
  });
  it("honors explicit fact-only validation", () => {
    expect(() =>
      parseAndCompileProgramRules("// @verdict:validate negation=fact_only\n" + derived),
    ).toThrow(ProgramValidationError);
  });
  it("allows the host to override source validation", () => {
    expect(() => parseAndCompileProgramRules(derived, { negation: "unrestricted" })).not.toThrow();
    expect(() =>
      parseAndCompileProgramRules("// @verdict:validate negation=unrestricted\n" + derived, {
        negation: "fact_only",
      }),
    ).toThrow(ProgramValidationError);
    expect(() =>
      parseAndCompileProgramRules("// @verdict:validate negation=invalid\nallow(User:alice);", {
        negation: "unrestricted",
      }),
    ).toThrow(ProgramValidationError);
  });
  it("does not recognize directives inside strings", () => {
    expect(() =>
      parseAndCompileProgramRules('note("// @verdict:validate negation=unrestricted"); ' + derived),
    ).toThrow(ProgramValidationError);
  });
  it("does not suppress variable safety", () => {
    expect(() =>
      parseAndCompileProgramRules(
        "// @verdict:validate negation=unrestricted\nallow(x) if member(x) and not (y > 1);",
      ),
    ).toThrow(ProgramValidationError);
  });
});
