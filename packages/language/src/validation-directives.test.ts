import { describe, expect, it } from "vitest";
import { parseProgram, resolveValidationOptions, type ProgramValidationOptions } from "./index.js";

describe("validation mode and profile resolution", () => {
  it.each<{
    source: string;
    options?: ProgramValidationOptions;
    mode: "program" | "script";
    profile: "authorization" | "general";
    sources?: readonly ["option" | "directive" | "detected", "option" | "directive" | "detected"];
  }>([
    { source: "p(1); p(x)?;", mode: "script", profile: "general" },
    {
      source: '@profile("authorization") p(1); p(x)?;',
      mode: "script",
      profile: "authorization",
      sources: ["detected", "directive"],
    },
    {
      source: '@profile("general") p(1);',
      mode: "program",
      profile: "general",
      sources: ["detected", "directive"],
    },
    {
      source: '@profile("general") p(1);',
      options: { profile: "general" },
      mode: "program",
      profile: "general",
      sources: ["detected", "directive"],
    },
    { source: 'p(1); test "example" { p(x)?; }', mode: "program", profile: "authorization" },
    { source: '@database("sqlite") p(1); p(x)?;', mode: "program", profile: "authorization" },
    {
      source:
        '@profile("authorization")\n// @verdict:validate mode=script\n@database("sqlite") p(1);',
      mode: "script",
      profile: "authorization",
      sources: ["directive", "directive"],
    },
    {
      source: "// @verdict:validate mode=script\np(1); p(x)?;",
      options: { mode: "program", profile: "general" },
      mode: "program",
      profile: "general",
      sources: ["option", "option"],
    },
  ])(
    "resolves $mode with $profile for $source",
    ({ source, options, mode, profile, sources = ["detected", "detected"] }) => {
      const parsed = parseProgram(source);
      if (!parsed.ok) throw parsed.error;
      expect(resolveValidationOptions(parsed.program, options)).toMatchObject({
        errors: [],
        mode,
        profile,
        modeSource: sources[0],
        profileSource: sources[1],
      });
    },
  );
});

it.each([
  ["general", ""],
  ["authorization", ""],
  ["general", '@profile("general")\n'],
  ["authorization", '@profile("authorization")\n'],
] as const)("rejects the removed %s comment profile with header %j", (profile, header) => {
  const option = `profile=${profile}`;
  const parsed = parseProgram(`${header}// @verdict:validate ${option}\np(1);`);
  if (!parsed.ok) throw parsed.error;
  expect(resolveValidationOptions(parsed.program, { profile }).errors).toEqual([
    expect.objectContaining({
      code: "invalid-validation-directive",
      message: `Unknown or malformed validation option: '${option}'`,
    }),
  ]);
});

describe("top-level assumption admission", () => {
  it("defaults to a hard error without a directive or option", () => {
    const parsed = parseProgram("p(1);");
    if (!parsed.ok) throw parsed.error;
    expect(resolveValidationOptions(parsed.program)).toMatchObject({
      errors: [],
      topLevelAssumptions: "error",
    });
  });

  it.each(["allow", "error"] as const)("parses top_level_assumptions=%s", (value) => {
    const parsed = parseProgram(`// @verdict:validate top_level_assumptions=${value}\np(1);`);
    if (!parsed.ok) throw parsed.error;
    expect(resolveValidationOptions(parsed.program)).toMatchObject({
      errors: [],
      topLevelAssumptions: value,
    });
  });

  it("prefers the host option over the directive", () => {
    const parsed = parseProgram("// @verdict:validate top_level_assumptions=allow\np(1);");
    if (!parsed.ok) throw parsed.error;
    expect(
      resolveValidationOptions(parsed.program, { topLevelAssumptions: "error" }),
    ).toMatchObject({ errors: [], topLevelAssumptions: "error" });
  });

  it("rejects an invalid top_level_assumptions value", () => {
    const parsed = parseProgram("// @verdict:validate top_level_assumptions=maybe\np(1);");
    if (!parsed.ok) throw parsed.error;
    expect(resolveValidationOptions(parsed.program).errors).toEqual([
      expect.objectContaining({
        code: "invalid-validation-directive",
        message: "Invalid top_level_assumptions validation value: 'maybe'",
      }),
    ]);
  });
});
