import { generateDefinition } from "./commands/generate.js";
import { CommandFailure, type CommandDefinition } from "./command-definition.js";
import { createCommandsDefinition } from "./commands/commands.js";
import { createDescribeDefinition } from "./commands/describe.js";
import { docsGetDefinition, docsListDefinition, docsSearchDefinition } from "./commands/docs.js";
import { createSearchDefinition } from "./commands/search.js";
import { validateDefinition } from "./commands/validate.js";

import { fmtDefinition } from "./commands/fmt.js";
import { runDefinition } from "./commands/run.js";
import { testDefinition } from "./commands/test.js";
import { diffDefinition } from "./commands/diff.js";
import { lspDefinition } from "./commands/lsp.js";
const group = (
  path: string[],
  summary: string,
  children: string[][],
  description = summary,
): CommandDefinition => ({
  path,
  aliases: [],
  summary,
  description,
  examples: [],
  scope: "local",
  effects: [],
  availability: { status: "available" },
  args: {},
  input: { file: false, stdin: false, description: "Requires a subcommand." },
  result: { kind: "group", description: "Requires a subcommand." },
  kind: "group",
  children,
});
export const commandDefinitions: CommandDefinition[] = [
  validateDefinition,
  generateDefinition,
  fmtDefinition,
  testDefinition,
  diffDefinition,
  runDefinition,
  lspDefinition,
  createCommandsDefinition(() => commandRegistry),
  createDescribeDefinition(() => commandRegistry),
  createSearchDefinition(() => commandRegistry),
  docsListDefinition,
  docsSearchDefinition,
  docsGetDefinition,
  group(
    ["docs"],
    "Search and read Verdict documentation",
    [
      ["docs", "list"],
      ["docs", "search"],
      ["docs", "get"],
    ],
    "Search, list, and read canonical Verdict documentation pages as clean Markdown directly from useverdict.dev.",
  ),
  group([], "Command-line tools for Verdict", [
    ["generate"],
    ["commands"],
    ["describe"],
    ["search"],
    ["docs"],
    ["fmt"],
    ["validate"],
    ["test"],
    ["diff"],
    ["run"],
    ["lsp"],
  ]),
];
export type CommandRegistry = {
  definitions: readonly CommandDefinition[];
  get: (path: readonly string[]) => CommandDefinition | undefined;
  resolve: (rawArgs: string[]) => { definition: CommandDefinition; rawArgs: string[] };
};
export function createCommandRegistry(definitions: readonly CommandDefinition[]): CommandRegistry {
  const paths = new Map<string, CommandDefinition>();
  for (const definition of definitions) {
    for (const path of [definition.path, ...definition.aliases]) {
      const key = path.join(" ");
      if (paths.has(key)) throw new Error(`Duplicate command registration: ${key}`);
      paths.set(key, definition);
    }
  }
  for (const definition of definitions)
    if (definition.kind === "group") {
      for (const child of definition.children)
        if (!paths.has(child.join(" ")))
          throw new Error(`Unregistered group child: ${child.join(" ")}`);
    }
  return {
    definitions,
    get: (path) => paths.get(path.join(" ")),
    resolve(rawArgs) {
      let definition = paths.get("")!;
      let index = 0;
      while (definition.kind === "group") {
        const token = rawArgs[index];
        if (token === undefined || token.startsWith("-")) break;
        const next = paths.get([...definition.path, token].join(" "));
        if (!next) throw new CommandFailure("invalid-arguments", "Unknown command");
        definition = next;
        index++;
      }
      return { definition, rawArgs: rawArgs.slice(index) };
    },
  };
}
export const commandRegistry = createCommandRegistry(commandDefinitions);
