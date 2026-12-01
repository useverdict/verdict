import MiniSearch from "minisearch";
import type { JSONSchemaType } from "ajv";
import { CommandFailure, type CommandDefinition, type CommandInput } from "./command-definition.js";
import type { CommandRegistry } from "./command-registry.js";

export type CommandSummary = {
  path: string[];
  aliases: string[][];
  summary: string;
  kind: "finite" | "group" | "raw" | "process";
  scope: "local";
  effects: string[];
  availability: { status: "available" | "unavailable"; reason?: string };
};
export type CommandInspection = CommandSummary & {
  description: string;
  examples: string[];
  input: CommandInput;
  arguments: Record<string, unknown>;
  inputSchema: Record<string, unknown>;
  result: Record<string, unknown>;
  stdout?: string;
  lifecycle?: string;
  children?: string[][];
};
export type CatalogueResult = { commands: CommandSummary[] };
export type SearchResult = { query: string; matches: { command: CommandSummary; score: number }[] };
const strings = { type: "array", items: { type: "string" } } as const;
export const commandSummarySchema = {
  type: "object",
  additionalProperties: false,
  required: ["path", "aliases", "summary", "kind", "scope", "effects", "availability"],
  properties: {
    path: strings,
    aliases: { type: "array", items: strings },
    summary: { type: "string" },
    kind: { type: "string", enum: ["finite", "group", "raw", "process"] },
    scope: { type: "string", enum: ["local"] },
    effects: strings,
    availability: {
      type: "object",
      required: ["status"],
      additionalProperties: false,
      properties: {
        status: { type: "string", enum: ["available", "unavailable"] },
        reason: { type: "string", nullable: true },
      },
    },
  },
} satisfies JSONSchemaType<CommandSummary>;
const objectSchema = { type: "object", required: [], additionalProperties: true } as const;
export const commandInspectionSchema: JSONSchemaType<CommandInspection> = {
  ...commandSummarySchema,
  required: [
    ...commandSummarySchema.required,
    "description",
    "examples",
    "input",
    "arguments",
    "inputSchema",
    "result",
  ],
  properties: {
    ...commandSummarySchema.properties,
    description: { type: "string" },
    examples: strings,
    input: {
      type: "object",
      required: ["file", "stdin", "description"],
      additionalProperties: false,
      properties: {
        file: { type: "boolean" },
        stdin: { type: "boolean" },
        description: { type: "string" },
        constraints: { ...strings, nullable: true },
        fileSchema: { ...objectSchema, nullable: true },
      },
    },
    arguments: objectSchema,
    inputSchema: objectSchema,
    result: objectSchema,
    stdout: { type: "string", nullable: true },
    lifecycle: { type: "string", nullable: true },
    children: { type: "array", items: strings, nullable: true },
  },
};
export const catalogueResultSchema: JSONSchemaType<CatalogueResult> = {
  type: "object",
  required: ["commands"],
  additionalProperties: false,
  properties: { commands: { type: "array", items: commandSummarySchema } },
};
export const searchResultSchema: JSONSchemaType<SearchResult> = {
  type: "object",
  required: ["query", "matches"],
  additionalProperties: false,
  properties: {
    query: { type: "string" },
    matches: {
      type: "array",
      items: {
        type: "object",
        required: ["command", "score"],
        additionalProperties: false,
        properties: { command: commandSummarySchema, score: { type: "number" } },
      },
    },
  },
};
function summarize(definition: CommandDefinition): CommandSummary {
  const { path, aliases, summary, kind, scope, effects, availability } = definition;
  return { path, aliases, summary, kind, scope, effects, availability };
}
export function listCommands(registry: CommandRegistry): CatalogueResult {
  return {
    commands: registry.definitions
      .filter((definition) => definition.path.length > 0)
      .map(summarize)
      .sort((a, b) => a.path.join(" ").localeCompare(b.path.join(" "))),
  };
}
export function describeCommand(registry: CommandRegistry, path: string): CommandInspection {
  const definition = registry.get(path.trim().split(/\s+/));
  if (!definition) throw new CommandFailure("invalid-arguments", `Unknown command: ${path}`);
  const properties: Record<string, unknown> = {};
  const required: string[] = [];
  for (const [name, arg] of Object.entries(definition.args)) {
    properties[name] = {
      type: arg.type === "boolean" ? "boolean" : "string",
      ...(arg.description ? { description: arg.description } : {}),
      ...(arg.default !== undefined ? { default: arg.default } : {}),
      "x-cli-kind": arg.type,
      ...("alias" in arg && arg.alias ? { "x-cli-aliases": [arg.alias].flat() } : {}),
    };
    if (arg.required) required.push(name);
  }
  return {
    ...summarize(definition),
    description: definition.description,
    examples: definition.examples,
    input: definition.input,
    arguments: definition.args,
    inputSchema: {
      type: "object",
      properties,
      required,
      additionalProperties: false,
      ...(definition.variadic ? { "x-cli-variadic": definition.variadic } : {}),
    },
    result: definition.result,
    ...(definition.kind === "raw" || definition.kind === "process"
      ? { stdout: definition.stdout, lifecycle: definition.lifecycle }
      : {}),
    ...(definition.kind === "group" ? { children: definition.children } : {}),
  };
}
export function searchCommands(registry: CommandRegistry, query: string, limit = 5): SearchResult {
  const definitions = registry.definitions.filter((definition) => definition.path.length > 0);
  const index = new MiniSearch({
    fields: [
      "path",
      "aliases",
      "summary",
      "description",
      "examples",
      "effects",
      "arguments",
      "parents",
      "intentPhrases",
    ],
    searchOptions: {
      boost: { path: 5, aliases: 5, summary: 3, description: 2 },
      combineWith: "AND",
      prefix: true,
      fuzzy: 0.15,
    },
  });
  index.addAll(
    definitions.map((definition) => ({
      id: definition.path.join(" "),
      path: definition.path.join(" "),
      aliases: definition.aliases.map((alias) => alias.join(" ")).join(" "),
      summary: definition.summary,
      description: definition.description,
      examples: definition.examples.join(" "),
      effects: definition.effects.join(" "),
      arguments: Object.entries(definition.args)
        .map(([name, arg]) => `${name} ${arg.description ?? ""}`)
        .join(" "),
      parents: definition.path
        .slice(0, -1)
        .map((_, position) => registry.get(definition.path.slice(0, position + 1)))
        .filter((parent) => parent !== undefined)
        .map((parent) => `${parent.summary} ${parent.description}`)
        .join(" "),
      intentPhrases: definition.intentPhrases?.join(" ") ?? "",
    })),
  );
  return {
    query,
    matches: index
      .search(query)
      .slice(0, limit)
      .map((match) => ({
        command: summarize(registry.get(match.id.split(" "))!),
        score: match.score,
      })),
  };
}
export function formatSummary(command: CommandSummary) {
  const availability =
    command.availability.status === "unavailable"
      ? ` [unavailable: ${command.availability.reason}]`
      : "";
  return `${command.path.join(" ")} (${command.scope})${availability}\n  ${command.summary}`;
}
