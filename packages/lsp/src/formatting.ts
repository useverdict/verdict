/**
 * Document formatting handler for the LSP server.
 *
 * Wraps the verdict-fmt formatter to produce LSP TextEdits.
 */

import { TextEdit, Range } from "vscode-languageserver";

/**
 * Formats a Verdict document and returns the edits needed.
 *
 * If the formatted result differs from the input, returns a single TextEdit
 * that replaces the entire document. If the source is already canonical,
 * returns an empty array.
 *
 * @param source - The full source text of the document.
 * @param lineCount - The number of lines in the document (used to compute the replacement range).
 * @returns An array of TextEdits (0 or 1 elements).
 */
export async function formatDocument(source: string, lineCount: number): Promise<TextEdit[]> {
  let formatted: string;
  try {
    // Dynamic import so the server still starts even if verdict-fmt isn't installed.
    const { format } = await import("@useverdict/fmt");
    formatted = await format(source);
  } catch {
    // verdict-fmt not available yet — silently return no edits.
    return [];
  }

  if (formatted === source) return [];

  // Replace the entire document with the formatted version.
  return [TextEdit.replace(Range.create(0, 0, lineCount, 0), formatted)];
}
