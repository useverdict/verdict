/**
 * Shared tree-sitter parser singleton for the Verdict language.
 *
 * Uses web-tree-sitter (WASM) for parsing. Both the formatter and LSP share
 * the same SyntaxNode types re-exported from here, so consumers don't need
 * to import from web-tree-sitter directly.
 */

import { createRequire } from "node:module";
import { existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { Parser as WebParser, Language } from "web-tree-sitter";

const require = createRequire(import.meta.url);

// Re-export the SyntaxNode-like interface that consumers use.
export type SyntaxNode = {
  type: string;
  text: string;
  children: SyntaxNode[];
  namedChildren: SyntaxNode[];
  parent: SyntaxNode | null;
  startPosition: { row: number; column: number };
  endPosition: { row: number; column: number };
  isMissing: boolean;
  hasError: boolean;
  isNamed: boolean;
};

export type Tree = {
  rootNode: SyntaxNode;
  edit(edit: TreeEdit): void;
  delete(): void;
};

export type TreeEdit = {
  startIndex: number;
  oldEndIndex: number;
  newEndIndex: number;
  startPosition: { row: number; column: number };
  oldEndPosition: { row: number; column: number };
  newEndPosition: { row: number; column: number };
};

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type Parser = { parse(source: string, oldTree?: any): Tree };

/**
 * Absolute paths to the WASM files needed by the parser.
 */
export interface ParserPaths {
  /** Absolute path to the tree-sitter.wasm runtime file. */
  treeSitterWasm: string;
  /** Absolute path to the tree-sitter-verdict.wasm language file. */
  languageWasm: string;
}

let parserPromise: Promise<Parser> | null = null;

/**
 * Returns the shared tree-sitter parser configured for the Verdict language.
 *
 * The parser is created once on first call and reused for all subsequent calls.
 * Callers provide explicit paths to the WASM files so the parser works in both
 * installed dependencies and bundled CLI assets.
 *
 * @param paths - Absolute paths to the tree-sitter WASM files.
 */
export function getParser(paths: ParserPaths): Promise<Parser> {
  if (!parserPromise) {
    parserPromise = initParser(paths);
  }
  return parserPromise;
}

/**
 * Resolves WASM paths from installed packages or files beside the bundled CLI.
 */
export function resolveDefaultParserPaths(): ParserPaths {
  const bundledTreeSitterWasm = fileURLToPath(new URL("./tree-sitter.wasm", import.meta.url));
  const bundledLanguageWasm = fileURLToPath(new URL("./tree-sitter-verdict.wasm", import.meta.url));
  return {
    treeSitterWasm: existsSync(bundledTreeSitterWasm)
      ? bundledTreeSitterWasm
      : join(dirname(require.resolve("web-tree-sitter")), "tree-sitter.wasm"),
    languageWasm: existsSync(bundledLanguageWasm)
      ? bundledLanguageWasm
      : require.resolve("@useverdict/tree-sitter/wasm"),
  };
}

async function initParser(paths: ParserPaths): Promise<Parser> {
  // locateFile tells the Emscripten module loader where to find tree-sitter.wasm.
  // Without this, it looks relative to the JS file which breaks in bundled contexts.
  await WebParser.init({
    locateFile: () => paths.treeSitterWasm,
  });
  const Verdict = await Language.load(paths.languageWasm);
  const parser = new WebParser();
  parser.setLanguage(Verdict);
  return parser as unknown as Parser;
}
