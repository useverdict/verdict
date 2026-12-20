import { CommandFailure, defineStreamDefinition } from "../command-definition.js";

const VALID_TARGETS = new Set(["typescript", "sql", "catalog", "go"]);

function parseTargetList(
  raw: string | readonly string[] | undefined,
  flag: "--target" | "--skip",
): string[] {
  if (raw === undefined) return [];
  const entries = Array.isArray(raw) ? raw : [raw];
  const result: string[] = [];
  const seen = new Set<string>();
  for (const entry of entries) {
    for (const part of entry.split(",")) {
      const trimmed = part.trim();
      if (!trimmed) {
        throw new CommandFailure("invalid-arguments", `${flag} received an empty target name`);
      }
      if (!VALID_TARGETS.has(trimmed)) {
        throw new CommandFailure(
          "invalid-arguments",
          `Unsupported target "${trimmed}". Expected one of: typescript, sql, catalog, go`,
        );
      }
      if (!seen.has(trimmed)) {
        seen.add(trimmed);
        result.push(trimmed);
      }
    }
  }
  return result;
}

export const generateDefinition = defineStreamDefinition({
  path: ["generate"],
  aliases: [],
  summary: "Generate typed clients, SQL templates, and catalogs from verdict.gen.yaml",
  description:
    "Compile Verdict policies according to verdict.gen.yaml for TypeScript AOT clients, inlined SQL templates, table catalogs, and Go delegation.",
  examples: [
    "verdict generate",
    "verdict generate --config verdict.gen.yaml --check",
    "verdict generate --target typescript,catalog",
    "verdict generate --skip go",
  ],
  intentPhrases: ["generate client", "generate sdk", "generate catalog", "generate sql", "codegen"],
  kind: "raw",
  scope: "local",
  effects: ["write generated files unless --check is supplied"],
  availability: { status: "available" },
  input: {
    file: true,
    stdin: false,
    description: "Unified code generation configuration in verdict.gen.yaml.",
    constraints: ["--target and --skip are mutually exclusive."],
  },
  stdout: "No output on success.",
  lifecycle: "Completes after generation or drift check.",
  result: { kind: "source", description: "Generated TypeScript, SQL, catalog, or Go artifacts." },
  args: {
    config: { type: "string", description: "Configuration file path", default: "verdict.gen.yaml" },
    check: { type: "boolean", description: "Compare existing generated files without writing" },
    "allow-warnings": {
      type: "boolean",
      description: "Allow SQL lint warnings without failing generation",
    },
    target: {
      type: "string",
      description:
        "Target(s) to generate (typescript, sql, catalog, go); comma-separated or repeatable",
    },
    skip: {
      type: "string",
      description:
        "Target(s) to skip (typescript, sql, catalog, go); comma-separated or repeatable",
    },
  },
  normalize(args) {
    const targets = parseTargetList(args.target as string | string[] | undefined, "--target");
    const skip = parseTargetList(args.skip as string | string[] | undefined, "--skip");
    if (targets.length > 0 && skip.length > 0) {
      throw new CommandFailure("invalid-arguments", "--target and --skip are mutually exclusive");
    }
    return {
      configPath: args.config!,
      check: args.check === true,
      allowWarnings: args["allow-warnings"] === true,
      targets,
      skip,
    };
  },
  async handler(input, context) {
    const { generate } = await import("../sdk/generate.js");
    try {
      await generate({
        configPath: input.configPath,
        check: input.check,
        allowWarnings: input.allowWarnings,
        targets: input.targets,
        skip: input.skip,
        onWarning: (warning) => {
          context.write({
            stream: "stderr",
            text: warning instanceof Error ? warning.message : String(warning),
          });
        },
      });
    } catch (error) {
      throw new CommandFailure(
        "invalid-arguments",
        error instanceof Error ? error.message : String(error),
      );
    }
    return { records: [], exitCode: 0 };
  },
});
