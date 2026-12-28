import { afterEach, describe, expect, it, vi } from "vitest";
import { commandRegistry } from "./command-registry.js";
import { parseArgs } from "citty";
import type { CatalogueResult, CommandInspection, SearchResult } from "./command-catalogue.js";
import { runCli } from "./command-runner.js";
import type { RegisteredFinite } from "./command-definition.js";

async function discover<Result>(command: string, positional?: string, flags: string[] = []) {
  const definition = commandRegistry.get([command]);
  expect(definition, `Discovery command ${command} is registered`).toBeDefined();
  const shared = definition as RegisteredFinite;
  const args = parseArgs([...(positional ? [positional] : []), ...flags, "--json"], shared.args);
  return (await (await shared.prepare(args))({})).json as Result;
}

afterEach(() => {
  vi.restoreAllMocks();
  process.exitCode = 0;
});

describe("installed command discovery", () => {
  it("lists canonical commands and describes aliases without loading execution handlers", async () => {
    const loaders = commandRegistry.definitions
      .filter(
        (definition): definition is Exclude<typeof definition, { kind: "group" }> =>
          definition.kind !== "group" &&
          !["commands", "describe", "search"].includes(definition.path[0]),
      )
      .map((definition) =>
        vi.spyOn(definition, "prepare").mockRejectedValue(new Error("Discovery loaded a handler")),
      );
    const log = vi.spyOn(console, "log").mockImplementation(() => {});
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    await runCli(["commands", "--json"], commandRegistry, "test");
    expect(process.exitCode).toBe(0);
    const listed = JSON.parse(String(log.mock.calls[0]?.[0])) as CatalogueResult;
    expect(listed.commands.map((command) => command.path.join(" ")).sort()).toEqual([
      "commands",
      "describe",
      "diff",
      "docs",
      "docs get",
      "docs list",
      "docs search",
      "fmt",
      "generate",
      "lsp",
      "run",
      "search",
      "test",
      "validate",
    ]);
    const described = await discover<CommandInspection>("describe", "validate");
    expect(described.path).toEqual(["validate"]);
    expect((await discover<CommandInspection>("describe", "docs")).children).toEqual([
      ["docs", "list"],
      ["docs", "search"],
      ["docs", "get"],
    ]);
    expect(error).not.toHaveBeenCalled();
    for (const loader of loaders) expect(loader).not.toHaveBeenCalled();
  });

  it.each([["format files", "fmt"]])(
    "ranks the relevant command first for %s",
    async (query, expected) => {
      const result = await discover<SearchResult>("search", query);
      expect(result.matches[0].command.path.join(" ")).toBe(expected);
    },
  );

  it("returns an explicit empty result for unmatched intent", async () => {
    expect(await discover<SearchResult>("search", "quasarteleportation")).toEqual({
      query: "quasarteleportation",
      matches: [],
    });
  });
});
