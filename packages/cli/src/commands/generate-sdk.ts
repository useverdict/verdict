import { CommandFailure, defineStreamDefinition } from "../command-definition.js";

export const generateSdkDefinition = defineStreamDefinition({
  path: ["generate", "sdk"],
  aliases: [],
  summary: "Generate a typed Go SDK",
  description: "Compile PostgreSQL policy queries into a Go package.",
  examples: ["verdict generate sdk", "verdict generate sdk --check"],
  kind: "raw",
  scope: "local",
  effects: ["write generated Go source unless --check is supplied"],
  availability: { status: "available" },
  input: { file: true, stdin: false, description: "SDK configuration in verdict.gen.yaml." },
  stdout: "No output on success.",
  lifecycle: "Completes after generation or comparison.",
  result: { kind: "source", description: "Generated Go source files." },
  args: {
    config: { type: "string", description: "Configuration file path", default: "verdict.gen.yaml" },
    check: { type: "boolean", description: "Compare existing Go source without writing" },
  },
  normalize: (args) => args,
  async handler(args) {
    const { generateSdk } = await import("../sdk/generate.js");
    try {
      await generateSdk(args.config!, args.check === true);
    } catch (error) {
      throw new CommandFailure(
        "invalid-arguments",
        error instanceof Error ? error.message : String(error),
      );
    }
    return { records: [], exitCode: 0 };
  },
});
