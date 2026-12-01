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
    { source: 'p(1); test "example" { p(x)?; }', mode: "program", profile: "authorization" },
    { source: '@database("sqlite") p(1); p(x)?;', mode: "program", profile: "authorization" },
    {
      source: '// @verdict:validate mode=script profile=authorization\n@database("sqlite") p(1);',
      mode: "script",
      profile: "authorization",
      sources: ["directive", "directive"],
    },
    {
      source: "// @verdict:validate mode=script profile=authorization\np(1); p(x)?;",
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
        mode,
        profile,
        modeSource: sources[0],
        profileSource: sources[1],
        errors: [],
      });
    },
  );
});
