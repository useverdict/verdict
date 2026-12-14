/**
 * Extracts LSP diagnostics from a tree-sitter CST.
 *
 * Walks the tree looking for ERROR nodes (unparseable regions) and MISSING
 * nodes (tokens that tree-sitter's error recovery inserted). Each is mapped
 * to an LSP Diagnostic with the appropriate range and message.
 *
 * Multi-line ERROR nodes are clamped to the first line containing a semicolon
 * or comment within the error, so that errors from one broken statement don't
 * visually bleed into subsequent statements in the editor.
 */

import { primitiveQualifierType, reservedIdentityTypeMessage } from "@useverdict/language";
import type { SyntaxNode } from "./parser.js";
import { Diagnostic, DiagnosticSeverity } from "vscode-languageserver";

/**
 * Recursively walks a tree-sitter CST and collects diagnostics for syntax errors.
 *
 * - `ERROR` nodes produce `"Syntax error"` diagnostics, clamped to the first
 *   recovery point (`;` or start of a new statement) when they span multiple lines.
 * - `MISSING` nodes produce `"Expected <type>"` diagnostics for tokens that
 *   tree-sitter inserted during error recovery (e.g. `"Expected )"`).
 *
 * Tree-sitter `Point { row, column }` maps 1:1 to LSP `Position { line, character }`
 * — both are 0-indexed, so no conversion is needed.
 *
 * @param root - The root node of the tree-sitter CST to walk.
 * @returns An array of LSP Diagnostic objects for all syntax errors found.
 */
export function extractDiagnostics(root: SyntaxNode): Diagnostic[] {
  const diagnostics: Diagnostic[] = [];
  collectReservedTypes(root, diagnostics);
  walk(root, diagnostics);
  return diagnostics;
}

function collectReservedTypes(node: SyntaxNode, diagnostics: Diagnostic[]): void {
  const parent = node.parent?.type;
  const inTypePosition =
    node.type === "type_name" || (node.type === "identifier" && parent === "declaration_type");
  if (inTypePosition && !node.isMissing) {
    const primitiveAllowed =
      parent === "variable" || parent === "declaration_type" || parent === "runtime_declaration";
    const message = reservedIdentityTypeMessage(node.text);
    if (message && !(primitiveAllowed && primitiveQualifierType(node.text))) {
      diagnostics.push({
        range: {
          start: { line: node.startPosition.row, character: node.startPosition.column },
          end: { line: node.endPosition.row, character: node.endPosition.column },
        },
        severity: DiagnosticSeverity.Error,
        code: "reserved-type-name",
        source: "verdict",
        message:
          parent === "identity"
            ? `Type name "${node.text}" is reserved and cannot be an identity type. Use a string, integer, or boolean literal for a primitive value.`
            : message,
      });
    }
  }
  for (const child of node.namedChildren) collectReservedTypes(child, diagnostics);
}

/**
 * Returns a human-readable context string from the parent node type,
 * used to enrich error messages (e.g. "in clause" or "in body").
 */
function parentContext(parentType: string | undefined): string {
  if (!parentType || parentType === "program") return "";
  const label = parentType.replace(/_/g, " ").replace(/expr$/, "expression");
  return ` in ${label}`;
}

/**
 * Find the first semicolon or comment child inside an ERROR node and
 * return the end position of the last meaningful token before it.
 *
 * This clamps the error highlight to the actual broken content, not
 * the whitespace or recovery token that follows it.
 *
 * Returns the clamped end position, or null if no recovery point found.
 */
function findClampedEnd(node: SyntaxNode): { row: number; column: number } | null {
  let lastMeaningful: { row: number; column: number } | null = null;

  for (const child of node.children) {
    if (child.type === ";" || child.type === "comment") {
      // Clamp to the end of the previous meaningful child.
      // If there's nothing before the recovery token, use the start of
      // the ERROR node itself.
      return lastMeaningful ?? node.startPosition;
    }
    // Recurse into nested ERROR nodes.
    if (child.type === "ERROR") {
      const inner = findClampedEnd(child);
      if (inner) return inner;
    }
    // Track the last token that isn't whitespace (tree-sitter skips
    // whitespace in extras, so all children here are real tokens).
    lastMeaningful = child.endPosition;
  }
  return null;
}

function walk(node: SyntaxNode, diagnostics: Diagnostic[]): void {
  if (node.isMissing) {
    diagnostics.push({
      range: {
        start: {
          line: node.startPosition.row,
          character: node.startPosition.column,
        },
        end: {
          line: node.endPosition.row,
          character: node.endPosition.column,
        },
      },
      severity: DiagnosticSeverity.Error,
      source: "verdict",
      message: `Expected ${node.type}`,
    });
    return;
  }

  if (node.type === "ERROR") {
    const context = parentContext(node.parent?.type);

    // Clamp the error range: if the ERROR contains a semicolon or comment,
    // only highlight up to that recovery point. This prevents errors from
    // one broken statement bleeding across subsequent valid statements.
    const start = node.startPosition;
    let end = node.endPosition;

    const clamped = findClampedEnd(node);
    if (
      clamped &&
      (clamped.row > start.row || (clamped.row === start.row && clamped.column > start.column))
    ) {
      end = clamped;
    }

    diagnostics.push({
      range: {
        start: { line: start.row, character: start.column },
        end: { line: end.row, character: end.column },
      },
      severity: DiagnosticSeverity.Error,
      source: "verdict",
      message: `Syntax error${context}`,
    });

    // After clamping, recurse into children that are past the recovery
    // point — they may contain their own distinct errors (e.g. a garbage
    // token on a later line that tree-sitter folded into this ERROR).
    for (const child of node.children) {
      // Include both ERROR children and non-error children that may
      // contain errors deeper in the tree.
      if (!child.hasError && child.type !== "ERROR") continue;
      // A child is "past the recovery point" if it starts on a later line,
      // or on the same line but at a later column.
      const pastRecovery =
        child.startPosition.row > end.row ||
        (child.startPosition.row === end.row && child.startPosition.column >= end.column);
      if (pastRecovery) {
        walk(child, diagnostics);
      }
    }
    return;
  }

  if (node.hasError) {
    for (const child of node.children) {
      walk(child, diagnostics);
    }
  }
}
