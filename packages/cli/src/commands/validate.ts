import { readFile } from "node:fs/promises";
import type { ExecutionMode, ValidationProfile } from "@useverdict/language";
import type { JSONSchemaType } from "ajv";
import { CommandFailure, defineCommandDefinition } from "../command-definition.js";
import { adaptCommand } from "../command-runner.js";

export type Position = { line: number; character: number };
export type Diagnostic = {
  code: string;
  severity: "error" | "warning";
  message: string;
  range: { start: Position; end: Position } | null;
};
const cliResolutionSources = {
  option: "flag",
  directive: "directive",
  detected: "detected",
} as const;
type ValidationSource = (typeof cliResolutionSources)[keyof typeof cliResolutionSources];

export type ValidationResult = {
  file: string;
  valid: boolean;
  mode: ExecutionMode | null;
  profile: ValidationProfile | null;
  modeSource: ValidationSource | null;
  profileSource: ValidationSource | null;
  ruleCount: number | null;
  diagnostics: Diagnostic[];
  warnings: string[];
};
const positionSchema = {
  type: "object",
  required: ["line", "character"],
  additionalProperties: false,
  properties: { line: { type: "integer" }, character: { type: "integer" } },
} as const;
const validationSourceSchema = {
  anyOf: [
    { type: "string", enum: ["flag", "directive", "detected"] },
    { type: "null", nullable: true },
  ],
} as const;
export const validationResultSchema: JSONSchemaType<ValidationResult> = {
  type: "object",
  required: [
    "file",
    "valid",
    "mode",
    "profile",
    "modeSource",
    "profileSource",
    "ruleCount",
    "diagnostics",
    "warnings",
  ],
  additionalProperties: false,
  properties: {
    file: { type: "string" },
    valid: { type: "boolean" },
    mode: {
      anyOf: [
        { type: "string", enum: ["program", "script"] },
        { type: "null", nullable: true },
      ],
    },
    profile: {
      anyOf: [
        { type: "string", enum: ["authorization", "general"] },
        { type: "null", nullable: true },
      ],
    },
    modeSource: validationSourceSchema,
    profileSource: validationSourceSchema,
    ruleCount: { anyOf: [{ type: "integer" }, { type: "null", nullable: true }] },
    warnings: { type: "array", items: { type: "string" } },
    diagnostics: {
      type: "array",
      items: {
        type: "object",
        required: ["code", "severity", "message", "range"],
        additionalProperties: false,
        properties: {
          code: { type: "string" },
          severity: { type: "string", enum: ["error", "warning"] },
          message: { type: "string" },
          range: {
            anyOf: [
              {
                type: "object",
                required: ["start", "end"],
                additionalProperties: false,
                properties: { start: positionSchema, end: positionSchema },
              },
              { type: "null", nullable: true },
            ],
          },
        },
      },
    },
  },
};

export const validateDefinition = defineCommandDefinition({
  kind: "finite",
  path: ["validate"],
  aliases: [],
  summary: "Validate and lint a Verdict program or script",
  description:
    "Check syntax, semantics, and lint warnings. Mode and profile can be set by flags or source comments.",
  examples: ["verdict validate policy.vd --json", "verdict validate policy.vd --allow-warnings"],
  exitStatuses: [
    "0: no errors and no disallowed lint warnings.",
    "1: errors, or lint warnings without --allow-warnings. --skip-warnings omits lint warnings.",
  ],
  scope: "local",
  effects: [],
  availability: { status: "available" },
  input: {
    file: true,
    stdin: false,
    description: "Optional UTF-8 file path; defaults to policy.vd. '-' is an ordinary path.",
  },
  result: {
    kind: "json-schema",
    schema: validationResultSchema,
    example: {
      file: "policy.vd",
      valid: true,
      mode: "program",
      profile: "authorization",
      modeSource: "detected",
      profileSource: "detected",
      ruleCount: 1,
      diagnostics: [],
      warnings: [],
    },
  },
  args: {
    file: {
      type: "positional",
      required: false,
      description: "Verdict source path relative to the current directory",
    },
    mode: {
      type: "string",
      description: "Validate as a program or script",
    },
    profile: {
      type: "string",
      description: "Use the authorization or general validation profile",
    },
    json: {
      type: "boolean",
      description: "Print a machine-readable validation result",
      default: false,
    },
    "skip-warnings": {
      type: "boolean",
      description: "Omit lint warnings and exclude them from the exit status",
      default: false,
    },
    "allow-warnings": {
      type: "boolean",
      description: "Report lint warnings without failing validation",
      default: false,
    },
  },
  normalize: (args) => {
    const { mode, profile } = args;
    if (mode !== undefined && mode !== "program" && mode !== "script")
      throw new CommandFailure("invalid-arguments", "--mode must be program or script");
    if (profile !== undefined && profile !== "authorization" && profile !== "general")
      throw new CommandFailure("invalid-arguments", "--profile must be authorization or general");
    return { ...args, mode, profile } as const;
  },
  async handler(args) {
    const { parseProgram, resolveValidationOptions, validateForTooling, ParseError, LexError } =
      await import("@useverdict/language");
    const diagnostics: Diagnostic[] = [];
    const warnings: string[] = [];
    let source = "";
    const file = args.file ?? "policy.vd";
    let ruleCount: number | null = null;
    let resolved: ReturnType<typeof resolveValidationOptions> | undefined;
    const options = { mode: args.mode, profile: args.profile };
    const position = (offset: number): Position => {
      const lines = source.slice(0, offset).split(/\r\n|\r|\n/);
      return { line: lines.length - 1, character: lines.at(-1)!.length };
    };
    const range = (start: number, end: number) => ({ start: position(start), end: position(end) });

    try {
      source = await readFile(file, "utf8");
    } catch (error) {
      diagnostics.push({
        code: "policy-read",
        severity: "error",
        message: (error as Error).message,
        range: null,
      });
    }
    if (diagnostics.length === 0) {
      try {
        const parsed = parseProgram(source);
        if (!parsed.ok) throw parsed.error;
        resolved = resolveValidationOptions(parsed.program, options);
        if (options.mode !== undefined || options.profile !== undefined) {
          const fileSettings = resolveValidationOptions(parsed.program);
          for (const setting of ["mode", "profile"] as const) {
            const flag = options[setting];
            const directive = fileSettings[setting];
            if (
              flag !== undefined &&
              fileSettings[`${setting}Source`] === "directive" &&
              flag !== directive
            )
              warnings.push(
                `--${setting} ${flag} overrides the comment directive (${directive}) in ${file}.`,
              );
          }
        }
        const errors = validateForTooling(parsed.program, options);
        if (errors.length === 0) ruleCount = parsed.program.clauses.length;
        for (const diagnostic of errors)
          diagnostics.push({
            code: diagnostic.code ?? "policy-semantic",
            severity: "error",
            message: diagnostic.message,
            range: range(diagnostic.span.start, diagnostic.span.end),
          });
      } catch (error) {
        if (error instanceof ParseError || error instanceof LexError) {
          diagnostics.push({
            code: "policy-syntax",
            severity: "error",
            message: error.message,
            range: range(error.position, Math.min(error.position + 1, source.length)),
          });
        } else {
          throw error;
        }
      }
      if (resolved && !args["skip-warnings"]) {
        const { lintProgramWarnings } = await import("@useverdict/lsp/lint");
        for (const diagnostic of await lintProgramWarnings(source, options))
          diagnostics.push({
            code: String(diagnostic.code ?? "policy-warning"),
            severity: "warning",
            message: diagnostic.message,
            range: diagnostic.range,
          });
      }
    }
    const valid = !diagnostics.some((diagnostic) => diagnostic.severity === "error");
    const hasLintWarnings = diagnostics.some((diagnostic) => diagnostic.severity === "warning");
    return {
      result: {
        file,
        valid,
        mode: resolved?.mode ?? null,
        profile: resolved?.profile ?? null,
        modeSource: resolved ? cliResolutionSources[resolved.modeSource] : null,
        profileSource: resolved ? cliResolutionSources[resolved.profileSource] : null,
        ruleCount,
        diagnostics,
        warnings,
      },
      exitCode: !valid || (hasLintWarnings && !args["allow-warnings"]) ? 1 : 0,
    };
  },
  project: (result: ValidationResult) => result,
  human: (result: ValidationResult) => {
    const records: { stream: "stdout" | "stderr"; text: string }[] = result.diagnostics.map(
      (diagnostic) => {
        const start = diagnostic.range?.start;
        const location = start
          ? `${result.file}:${start.line + 1}:${start.character + 1}`
          : result.file;
        return {
          stream: "stderr",
          text: `${location}: ${diagnostic.severity} [${diagnostic.code}]: ${diagnostic.message}`,
        };
      },
    );
    records.unshift(
      ...result.warnings.map((warning) => ({
        stream: "stderr" as const,
        text: `Warning: ${warning}`,
      })),
    );
    if (result.mode && result.profile) {
      let source = "";
      if (result.modeSource === "detected" && result.profileSource === "detected")
        source = " (detected)";
      else if (result.modeSource === "detected") source = " (mode detected)";
      else if (result.profileSource === "detected") source = " (profile inferred)";
      records.unshift({
        stream: "stdout",
        text: `Validating ${result.file} as a ${result.mode} with the ${result.profile} profile${source}.`,
      });
    }
    if (result.valid)
      records.push({
        stream: "stdout",
        text: `Valid: ${result.ruleCount} rule${result.ruleCount === 1 ? "" : "s"}`,
      });
    return records;
  },
});
export default adaptCommand(validateDefinition);
