import { Parser, Language } from "web-tree-sitter";
import { existsSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { formatTree } from "./formatter.js";

const require = createRequire(import.meta.url);

let parserPromise: Promise<Parser> | null = null;

/**
 * Get or create the shared tree-sitter parser instance.
 *
 * The parser is initialized lazily on first use and reused for subsequent
 * calls. WASM init is async, so the parser is returned as a promise.
 */
function getParser(): Promise<Parser> {
  if (!parserPromise) {
    parserPromise = initParser();
  }
  return parserPromise;
}

async function initParser(): Promise<Parser> {
  const bundledRuntimePath = fileURLToPath(new URL("./tree-sitter.wasm", import.meta.url));
  await Parser.init(
    existsSync(bundledRuntimePath) ? { wasmBinary: readFileSync(bundledRuntimePath) } : undefined,
  );
  const bundledWasmPath = fileURLToPath(new URL("./tree-sitter-verdict.wasm", import.meta.url));
  const wasmPath = existsSync(bundledWasmPath)
    ? bundledWasmPath
    : require.resolve("@useverdict/tree-sitter/wasm");
  const Verdict = await Language.load(readFileSync(wasmPath));
  const parser = new Parser();
  parser.setLanguage(Verdict);
  return parser;
}

/**
 * Format a Verdict program source string into canonical style.
 *
 * Parses the source using the tree-sitter CST and re-emits it with canonical
 * spacing, trailing operators, semicolons, and blank lines between statements.
 * Comments are preserved at their structural positions.
 *
 * @param source - Verdict program source text
 * @returns Formatted program text
 */
export async function format(source: string): Promise<string> {
  // Fast path: empty or whitespace-only input
  if (source.trim() === "") return "";

  const parser = await getParser();
  const tree = parser.parse(source);
  if (!tree) throw new Error("Parser did not produce a syntax tree");
  return formatTree(tree);
}
