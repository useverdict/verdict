import { parseArgs as strictParseArgs } from "node:util";
import { defineCommand, parseArgs, renderUsage, type ArgsDef } from "citty";
import {
  CommandFailure,
  type CommandDefinition,
  type OperationalError,
  type RegisteredFinite,
  type InvocationArgs,
} from "./command-definition.js";
import type { CommandRegistry } from "./command-registry.js";

function optionNames(name: string, arg: ArgsDef[string]) {
  const camel = name.replace(/-([a-z])/g, (_, letter: string) => letter.toUpperCase());
  const kebab = name.replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`);
  return [
    ...new Set([name, camel, kebab, ...[("alias" in arg ? arg.alias : undefined) ?? []].flat()]),
  ];
}
function optionsFor(args: ArgsDef, multipleStrings = false) {
  const options: Record<
    string,
    { type: "boolean" | "string"; short?: string; multiple?: boolean }
  > = {};
  for (const [name, arg] of Object.entries(args)) {
    if (arg.type === "positional") continue;
    for (const alias of optionNames(name, arg))
      options[alias] = {
        type: arg.type === "boolean" ? "boolean" : "string",
        ...(arg.type !== "boolean" && multipleStrings ? { multiple: true } : {}),
        ...(alias.length === 1 && { short: alias }),
      };
  }
  return options;
}

export function preflight(rawArgs: string[], args: ArgsDef, variadic?: string) {
  const options = optionsFor(args, true);
  const normalized: string[] = [];
  let terminated = false;
  for (const token of rawArgs) {
    if (token === "--") terminated = true;
    if (!terminated && token.startsWith("--no-") && !token.includes("=")) {
      const option = token.slice(5);
      if (options[option]?.type !== "boolean")
        throw new CommandFailure(
          "invalid-arguments",
          "Only declared boolean options can be negated",
        );
      normalized.push(`--${option}`);
    } else normalized.push(token);
  }
  try {
    const parsed = strictParseArgs({
      args: normalized,
      options,
      strict: true,
      allowPositionals: true,
    });
    const positionalCount = Object.values(args).filter((arg) => arg.type === "positional").length;
    if (!variadic && parsed.positionals.length > positionalCount)
      throw new CommandFailure("invalid-arguments", "Too many positional arguments");
    return parsed.values;
  } catch (error) {
    if (error instanceof CommandFailure) throw error;
    throw new CommandFailure("invalid-arguments", "Unknown option or invalid option value");
  }
}

function terminalFlags(rawArgs: string[], args: ArgsDef = {}) {
  const options = optionsFor(args);
  let json = false;
  let help = false;
  for (let index = 0; index < rawArgs.length; index++) {
    const token = rawArgs[index];
    if (token === "--") break;
    if (token === "--json") json = true;
    else if (token === "--no-json") json = false;
    else if (token === "--help" || token === "-h") help = true;
    else if (!token.includes("=")) {
      const name = token.startsWith("--")
        ? token.slice(2)
        : token.startsWith("-")
          ? token.slice(1)
          : "";
      if (options[name]?.type === "string") index++;
    }
  }
  return { json, help };
}
export function jsonRequested(rawArgs: string[], args: ArgsDef = {}) {
  return terminalFlags(rawArgs, args).json;
}

function cleanMessage(message: string, key?: string) {
  let clean = message.replace(/\p{Cc}/gu, " ");
  if (key) clean = clean.split(key).join("[redacted]");
  return clean.replace(
    /(authorization\s*[:=]\s*|bearer\s+|api[-_ ]?key\s*[:=]\s*)[^\s,;]+/gi,
    "$1[redacted]",
  );
}
function operationalError(error: unknown, key?: string): OperationalError {
  if (error instanceof CommandFailure)
    return { error: { code: error.code, message: cleanMessage(error.message, key) } };
  if (error instanceof Error) {
    const known = error as Error & { code?: string; rawMessage?: string };
    if (known.code === "EARG")
      return { error: { code: "invalid-arguments", message: cleanMessage(error.message, key) } };
    if (["ENOENT", "EACCES", "EISDIR", "ENOTDIR", "EPERM"].includes(known.code ?? ""))
      return { error: { code: "io-error", message: "Could not access the requested file" } };
  }
  return { error: { code: "internal-error", message: "Command failed unexpectedly" } };
}
function renderError(error: unknown, json: boolean, key?: string) {
  const result = operationalError(error, key);
  if (json) console.log(JSON.stringify(result));
  else console.error(result.error.message);
  process.exitCode = 1;
}
async function execute(
  definition: RegisteredFinite,
  parsed: InvocationArgs,
  json = Boolean(parsed.json),
) {
  const prepared = await definition.prepare({ ...parsed, json });
  const result = await prepared({});
  if (json) console.log(JSON.stringify(result.json));
  else for (const record of result.human) writeRecord(record);
  process.exitCode = result.exitCode;
}
function writeRecord(record: import("./command-definition.js").HumanRecord) {
  if (record.newline === false) process[record.stream].write(record.text);
  else console[record.stream === "stdout" ? "log" : "error"](record.text);
}
export function adaptGroup(
  name: string,
  description: string,
  subCommands: Record<string, ReturnType<typeof adaptCommand>>,
) {
  return defineCommand({ meta: { name, description }, subCommands });
}
export function adaptCommand(definition: RegisteredFinite) {
  return defineCommand({
    meta: { name: definition.path.at(-1), description: definition.summary },
    args: definition.args,
    async run({ args, rawArgs }) {
      const json = rawArgs ? jsonRequested(rawArgs, definition.args) : Boolean(args.json);
      try {
        await execute(definition, args, json);
      } catch (error) {
        renderError(error, json, undefined);
      }
    },
  });
}
function helpCommand(definition: CommandDefinition, registry: CommandRegistry) {
  return defineCommand({
    meta: { name: definition.path.join(" "), description: definition.summary },
    args: definition.args,
    ...(definition.kind === "group"
      ? {
          subCommands: Object.fromEntries(
            definition.children.map((path) => {
              const child = registry.get(path)!;
              return [
                path.at(-1)!,
                defineCommand({
                  meta: { name: path.at(-1), description: child.summary },
                  args: child.args,
                }),
              ];
            }),
          ),
        }
      : {}),
  });
}
export async function runCli(rawArgs: string[], registry: CommandRegistry, version: string) {
  let definition: CommandDefinition | undefined;
  let remaining = rawArgs;
  try {
    if (rawArgs.length === 1 && rawArgs[0] === "--version") {
      console.log(version);
      process.exitCode = 0;
      return;
    }
    const resolved = registry.resolve(rawArgs);
    definition = resolved.definition;
    remaining = resolved.rawArgs;
    if (terminalFlags(remaining, definition.args).help) {
      console.log((await renderUsage(helpCommand(definition, registry))) + "\n");
      process.exitCode = 0;
      return;
    }
    if (definition.kind === "group")
      throw new CommandFailure("invalid-arguments", "No command specified");
    if (definition.availability.status === "unavailable")
      throw new CommandFailure("unavailable", definition.availability.reason);
    const preflightValues = preflight(remaining, definition.args, definition.variadic);
    const parsed = parseArgs(remaining, definition.args) as InvocationArgs;
    for (const [name, arg] of Object.entries(definition.args)) {
      if (arg.type === "positional" || arg.type === "boolean") continue;
      const repeated: string[] = [];
      for (const alias of optionNames(name, arg)) {
        const value = preflightValues[alias];
        if (Array.isArray(value)) {
          for (const item of value) if (typeof item === "string") repeated.push(item);
        }
      }
      if (repeated.length > 1) parsed[name] = repeated;
    }
    if (definition.kind === "finite") {
      await execute(definition, parsed, jsonRequested(remaining, definition.args));
    } else {
      const prepared = await definition.prepare(parsed);
      const outcome = await prepared({ write: writeRecord });
      if (outcome) {
        for (const record of outcome.records) writeRecord(record);
        process.exitCode = outcome.exitCode;
      }
    }
  } catch (error) {
    renderError(error, jsonRequested(remaining, definition?.args), undefined);
  }
}
