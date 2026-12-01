import { CommandFailure, defineCommandDefinition } from "../command-definition.js";
import {
  formatSummary,
  searchCommands,
  searchResultSchema,
  type SearchResult,
} from "../command-catalogue.js";
import { jsonArg } from "../config.js";
import type { CommandRegistry } from "../command-registry.js";

export function createSearchDefinition(getRegistry: () => CommandRegistry) {
  return defineCommandDefinition({
    kind: "finite",
    path: ["search"],
    aliases: [],
    summary: "Find installed commands by intent",
    description:
      "Find installed commands for a task. Return up to five matches by default; use --limit to request more. Results include unavailable commands and their reasons. No matches returns an empty list and exits successfully.",
    examples: ['verdict search "generate catalog" --json', 'verdict search "format policy"'],
    scope: "local",
    effects: [],
    availability: { status: "available" },
    args: {
      query: {
        type: "positional",
        required: true,
        description: "Search intent; quote phrases containing spaces",
      },
      limit: {
        type: "string",
        default: "5",
        description: "Maximum matches, a positive integer (default: 5)",
      },
      json: jsonArg,
    },
    input: {
      file: false,
      stdin: false,
      description: "Required search phrase.",
      constraints: ["Search phrase must not be empty.", "limit must be a positive integer."],
    },
    result: { kind: "json-schema", schema: searchResultSchema },
    normalize: (args) => {
      if (!args.query.trim())
        throw new CommandFailure("invalid-arguments", "Search phrase must not be empty");
      if (!/^\d+$/.test(args.limit) || Number(args.limit) < 1)
        throw new CommandFailure("invalid-arguments", "--limit must be a positive integer");
      return { query: args.query, limit: Number(args.limit) };
    },
    handler: ({ query, limit }) => ({
      result: searchCommands(getRegistry(), query, limit),
      exitCode: 0,
    }),
    project: (result: SearchResult) => result,
    human: (result: SearchResult) => [
      {
        stream: "stdout",
        text: result.matches.length
          ? result.matches.map((match) => formatSummary(match.command)).join("\n")
          : `No commands match ${JSON.stringify(result.query)}.`,
      },
    ],
  });
}
