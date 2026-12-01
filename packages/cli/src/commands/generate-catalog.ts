import { readFile, writeFile } from "node:fs/promises";
import { isDeepStrictEqual } from "node:util";
import { CommandFailure, defineStreamDefinition } from "../command-definition.js";

export const generateCatalogDefinition = defineStreamDefinition({
  path: ["generate", "catalog"],
  aliases: [],
  summary: "Compile table mappings to JSON",
  description: "Validate a program and emit its table and column mappings.",
  examples: [
    "verdict generate catalog policy.vd > verdict.catalog.json",
    "verdict generate catalog policy.vd --output verdict.catalog.json",
    "verdict generate catalog policy.vd --check verdict.catalog.json",
  ],
  kind: "raw",
  scope: "local",
  effects: ["write catalog when --output is supplied"],
  availability: { status: "available" },
  input: {
    file: true,
    stdin: false,
    description: "A program file with @table declarations.",
    constraints: ["--output and --check are mutually exclusive."],
  },
  stdout: "JSON array of table mappings unless --output or --check is supplied.",
  lifecycle: "Completes after generation or comparison.",
  result: { kind: "source", description: "JSON array of table mappings." },
  args: {
    file: { type: "positional", required: true, description: "Policy file" },
    output: { type: "string", description: "Write catalog to this path" },
    check: { type: "string", description: "Compare with a saved catalog without writing" },
  },
  normalize(args) {
    if (args.output && args.check)
      throw new CommandFailure("invalid-arguments", "--output and --check are mutually exclusive");
    return args;
  },
  async handler(args) {
    const { createFactSources } = await import("@useverdict/language");
    const sources = createFactSources(await readFile(args.file!, "utf8"), {
      sourceProvenance: true,
    });
    if (args.check) {
      let matches = false;
      try {
        matches = isDeepStrictEqual(sources, JSON.parse(await readFile(args.check, "utf8")));
      } catch (error) {
        if (!(error instanceof SyntaxError) && (error as NodeJS.ErrnoException).code !== "ENOENT")
          throw error;
      }
      return {
        records: matches
          ? []
          : [
              {
                stream: "stderr" as const,
                text: `${args.check}: source catalog differs or is missing`,
              },
            ],
        exitCode: matches ? (0 as const) : (1 as const),
      };
    }
    const text = JSON.stringify(sources, null, 2) + "\n";
    if (args.output) await writeFile(args.output, text);
    return {
      records: args.output ? [] : [{ stream: "stdout" as const, text, newline: false }],
      exitCode: 0,
    };
  },
});
