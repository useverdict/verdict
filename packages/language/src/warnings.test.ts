import { describe, expect, it } from "vitest";
import { parseProgram, validateProgramDeclarations, validateProgramWarnings } from "./index.js";
import type { ProgramValidationOptions } from "./index.js";

const source = "member(User:alice); member(User:alice, Organization:acme);";

/** Collect warnings using the same complete policy and host options as validation. */
function warnings(text: string, options: ProgramValidationOptions = {}) {
  const parsed = parseProgram(text);
  if (!parsed.ok) throw parsed.error;
  return validateProgramWarnings(parsed.program, options);
}

describe("mixed-arity warnings", () => {
  it("warns once per additional signature at its first source occurrence", () => {
    const text =
      "member(User:alice); declare member(User, Organization); member(User:bob, Organization:acme);";
    expect(warnings(text)).toEqual([
      {
        code: "mixed-arity",
        message:
          "Predicate 'member' is used with both 1 and 2 arguments; these are separate predicates",
        span: { start: text.indexOf("declare "), end: text.indexOf(";", text.indexOf("declare ")) },
      },
    ]);
  });

  it.each([
    ["// @verdict:validate profile=general", { profile: "authorization" }, 1],
    ["// @verdict:validate profile=authorization", { profile: "general" }, 0],
    ["// @verdict:validate strict_arity=off", { strictArity: "warn" }, 1],
    ["// @verdict:validate strict_arity=warn", { strictArity: "off" }, 0],
  ] as const)("honors host overrides for %s", (directive, options, count) => {
    expect(warnings(source + "\n" + directive, options)).toHaveLength(count);
  });

  it.each(["strict_arity=invalid", "strict_arity=off strict_arity=warn"])(
    "retains invalid directive errors under suppression: %s",
    (directive) => {
      const parsed = parseProgram("// @verdict:validate " + directive + "\n" + source);
      if (!parsed.ok) throw parsed.error;
      expect(validateProgramDeclarations(parsed.program, { strictArity: "off" })).toEqual([
        expect.objectContaining({
          code: directive.includes(" ")
            ? "duplicate-validation-directive"
            : "invalid-validation-directive",
        }),
      ]);
    },
  );
});
