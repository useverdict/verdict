import { defineCommandDefinition } from "../command-definition.js";
import {
  commandInspectionSchema,
  describeCommand,
  formatSummary,
  type CommandInspection,
} from "../command-catalogue.js";
import { jsonArg } from "../config.js";
import type { CommandRegistry } from "../command-registry.js";

export function createDescribeDefinition(getRegistry: () => CommandRegistry) {
  return defineCommandDefinition({
    kind: "finite",
    path: ["describe"],
    aliases: [],
    summary: "Inspect a command's inputs, results and effects",
    description:
      "Inspect a command or alias without running it. Use separate path arguments or quote paths containing spaces. Report arguments, results, effects, and limitations. File-content schemas appear at input.fileSchema in JSON mode.",
    examples: ['verdict describe "generate catalog" --json', "verdict describe validate --json"],
    scope: "local",
    effects: [],
    availability: { status: "available" },
    args: {
      command: {
        type: "positional",
        required: true,
        description: "Command name, full quoted path or alias",
      },
      subcommand: { type: "positional", required: false, description: "Optional subcommand name" },
      json: jsonArg,
    },
    input: { file: false, stdin: false, description: "Required command path." },
    result: { kind: "json-schema", schema: commandInspectionSchema },
    normalize: (args) => ({
      path: [args.command, args.subcommand].filter((part) => part !== undefined).join(" "),
    }),
    handler: ({ path }) => ({ result: describeCommand(getRegistry(), path), exitCode: 0 }),
    project: (result: CommandInspection) => result,
    human: (result: CommandInspection) => [
      {
        stream: "stdout",
        text: `${formatSummary(result)}\n${result.description}\n\nInput: ${result.input.description}\n${JSON.stringify(result.inputSchema, null, 2)}\n\nResult: ${JSON.stringify(result.result, null, 2)}\nEffects: ${result.effects.join(", ") || "none"}${result.input.constraints?.length ? `\nConstraints: ${result.input.constraints.join("; ")}` : ""}${result.stdout ? `\nstdout: ${result.stdout}` : ""}${result.lifecycle ? `\nLifecycle: ${result.lifecycle}` : ""}${result.examples.length ? `\nExamples:\n${result.examples.join("\n")}` : ""}`,
      },
    ],
  });
}
