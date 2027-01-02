/**
 * Per-document state for the LSP server.
 *
 * Holds the current tree-sitter parse tree for a document and supports
 * incremental updates. Diagnostics are extracted on demand from the
 * current tree.
 */

import type { Parser, Tree } from "./parser.js";
import type { Hover, Position, TextDocumentContentChangeEvent } from "vscode-languageserver";
import { Diagnostic } from "vscode-languageserver";
import { extractDiagnostics } from "./diagnostics.js";
import { extractSemanticDiagnostics } from "./semantic-diagnostics.js";

/**
 * Manages the tree-sitter parse tree for a single open document.
 *
 * Constructed with the initial source text, then updated incrementally
 * as the editor sends content changes. Diagnostics are computed from
 * the current tree on demand via {@link getDiagnostics}.
 */
export class DocumentState {
  private tree: Tree;
  private parser: Parser;

  /**
   * @param parser - The shared tree-sitter parser (must already have the Verdict language set).
   * @param source - The full initial source text of the document.
   */
  constructor(parser: Parser, source: string) {
    this.parser = parser;
    this.tree = parser.parse(source);
  }

  /**
   * Applies a batch of content changes and re-parses the document.
   *
   * For incremental changes (those with a `range`), the existing tree is
   * edited in place with byte-offset edits before re-parsing, enabling
   * tree-sitter's incremental parsing. For full-document changes (no `range`),
   * the tree is replaced with a fresh full parse.
   *
   * @param changes - The content change events from the LSP client.
   * @param newSource - The full document text after all changes are applied.
   */
  update(changes: TextDocumentContentChangeEvent[], newSource: string): void {
    let hasIncremental = false;

    for (const change of changes) {
      if (!("range" in change) || !change.range) {
        // Full document replacement — skip incremental edit, just re-parse.
        continue;
      }

      hasIncremental = true;
      const { range, text } = change;

      // Convert LSP positions to byte offsets. LSP sends character offsets
      // within lines; tree-sitter uses absolute byte offsets. We approximate
      // by treating the old source as the text before this batch (which is
      // correct for single-change batches and close enough for multi-change).
      const startIndex = positionToByteOffset(
        this.tree.rootNode.text,
        range.start.line,
        range.start.character,
      );
      const oldEndIndex = positionToByteOffset(
        this.tree.rootNode.text,
        range.end.line,
        range.end.character,
      );
      const newEndIndex = startIndex + Buffer.byteLength(text, "utf8");

      this.tree.edit({
        startIndex,
        oldEndIndex,
        newEndIndex,
        startPosition: { row: range.start.line, column: range.start.character },
        oldEndPosition: { row: range.end.line, column: range.end.character },
        newEndPosition: byteOffsetToPosition(newSource, newEndIndex),
      });
    }

    if (hasIncremental) {
      this.tree = this.parser.parse(newSource, this.tree);
    } else {
      // Full document change — discard old tree entirely.
      this.tree = this.parser.parse(newSource);
    }
  }

  /** Explain file-wide assumptions only when hovering over their keyword. */
  getHover(position: Position): Hover | null {
    for (const statement of this.tree.rootNode.namedChildren) {
      if (statement.type === "data_invariant") {
        for (const child of statement.children) {
          if (child.type !== "@data_invariant" && child.type !== "assume") continue;
          const { row, column } = child.startPosition;
          if (
            position.line === row &&
            position.character >= column &&
            position.character < column + child.text.length
          ) {
            return {
              contents:
                "@data_invariant declares a guarantee about your data that Verdict relies on to rewrite and optimize compiled queries. Because Verdict does not enforce it at runtime, your application or database must uphold it for results to remain correct.",
            };
          }
        }
        continue;
      }
      if (statement.type !== "assume_statement") continue;
      const { row, column } = statement.startPosition;
      if (
        position.line === row &&
        position.character >= column &&
        position.character < column + "assume".length
      ) {
        return {
          contents:
            "Top-level assume applies only to verify blocks and verdict diff. It is not enforced at runtime.",
        };
      }
    }
    return null;
  }

  /**
   * Extracts LSP diagnostics from the current parse tree.
   *
   * @returns An array of Diagnostic objects for all syntax errors in the document.
   */
  getDiagnostics(): Diagnostic[] {
    const syntaxDiags = extractDiagnostics(this.tree.rootNode);
    // Skip semantic analysis when syntax errors exist — tree-sitter's error
    // recovery can produce misleading tree shapes that cause false positives.
    if (syntaxDiags.length > 0) return syntaxDiags;
    return extractSemanticDiagnostics(this.tree.rootNode);
  }
}

/**
 * Converts a line/character position to an absolute byte offset in the source.
 *
 * Iterates through newlines to find the target line, then adds the character
 * offset. Treats each character as one byte (sufficient for ASCII-dominated
 * policy files; a full implementation would use proper UTF-8 accounting).
 *
 * @param source - The full source text.
 * @param line - The 0-based line number.
 * @param character - The 0-based character offset within the line.
 * @returns The byte offset into the source string.
 */
function positionToByteOffset(source: string, line: number, character: number): number {
  let offset = 0;
  let currentLine = 0;
  for (let i = 0; i < source.length; i++) {
    if (currentLine === line) {
      return offset + Buffer.byteLength(source.slice(i, i + character), "utf8");
    }
    if (source[i] === "\n") {
      currentLine++;
    }
    offset += Buffer.byteLength(source[i]!, "utf8");
  }
  return offset;
}

/**
 * Converts a byte offset back to a tree-sitter Point (row/column).
 *
 * @param source - The full source text (after edits).
 * @param targetOffset - The byte offset to convert.
 * @returns A Point with 0-based row and column values.
 */
function byteOffsetToPosition(
  source: string,
  targetOffset: number,
): { row: number; column: number } {
  let row = 0;
  let lastLineStart = 0;
  let byteOffset = 0;

  for (let i = 0; i < source.length; i++) {
    if (byteOffset >= targetOffset) {
      return { row, column: byteOffset - lastLineStart };
    }
    if (source[i] === "\n") {
      row++;
      byteOffset += Buffer.byteLength(source[i]!, "utf8");
      lastLineStart = byteOffset;
    } else {
      byteOffset += Buffer.byteLength(source[i]!, "utf8");
    }
  }
  return { row, column: byteOffset - lastLineStart };
}
