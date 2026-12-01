import { CommandFailure, defineStreamDefinition } from "../command-definition.js";

export const lspDefinition = defineStreamDefinition({
  path: ["lsp"],
  aliases: [],
  summary: "Start the Verdict Language Server (stdio)",
  description: "Start the language server over stdio.",
  examples: ["verdict lsp --stdio"],
  kind: "process",
  exitStatuses: ["Shutdown follows the editor-managed LSP shutdown/exit protocol."],
  scope: "local",
  effects: [],
  availability: {
    status: "available",
  },
  input: {
    file: false,
    stdin: true,
    description: "LSP-framed messages over stdio; stdout is reserved for protocol responses.",
  },
  stdout: "LSP protocol framing; no CLI JSON result.",
  lifecycle: "Editor-managed LSP shutdown/exit protocol.",
  args: {
    stdio: {
      type: "boolean",
      default: true,
      description: "Use standard input and output for the language-server protocol",
    },
  },
  result: { kind: "process", description: "LSP protocol framing; no CLI JSON result." },
  normalize: (args) => {
    if (!args.stdio)
      throw new CommandFailure(
        "invalid-arguments",
        "The language server requires stdio transport.",
      );
    return args;
  },
  async handler() {
    const { startServer, resolveDefaultParserPaths } = await import("@useverdict/lsp");
    startServer({
      parserPaths: resolveDefaultParserPaths(),
      stdio: true,
    });
  },
});
