import { defineCommandDefinition } from "../command-definition.js";
import {
  catalogueResultSchema,
  formatSummary,
  listCommands,
  type CatalogueResult,
} from "../command-catalogue.js";
import { jsonArg } from "../config.js";
import type { CommandRegistry } from "../command-registry.js";

export function createCommandsDefinition(getRegistry: () => CommandRegistry) {
  return defineCommandDefinition({
    kind: "finite",
    path: ["commands"],
    aliases: [],
    summary: "List installed commands and their availability",
    description:
      "List commands available in this CLI version, their aliases, effects, and availability.",
    examples: ["verdict commands --json"],
    scope: "local",
    effects: [],
    availability: { status: "available" },
    args: { json: jsonArg },
    input: { file: false, stdin: false, description: "No payload input." },
    result: { kind: "json-schema", schema: catalogueResultSchema },
    normalize: () => ({}),
    handler: () => ({ result: listCommands(getRegistry()), exitCode: 0 }),
    project: (result: CatalogueResult) => result,
    human: (result: CatalogueResult) => [
      { stream: "stdout", text: result.commands.map(formatSummary).join("\n") },
    ],
  });
}
