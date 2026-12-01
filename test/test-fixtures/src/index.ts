/**
 * Fixture loader for shared validation test cases.
 *
 * Loads `.vd` fixture files with inline diagnostic annotations and returns
 * the clean source (annotations stripped) alongside expected diagnostics.
 *
 * Annotation format — a comment starting with `^` markers on the line below the target:
 *
 *     role(User:bob);
 *     //^ error: Predicate 'role' used with 1 argument(s), but previously defined with 2
 *
 * A single `^` is sufficient — it marks which line the diagnostic applies to.
 * The severity is `error` or `warning`, followed by the expected message.
 */

import { readFileSync, readdirSync } from "node:fs";
import { join, resolve } from "node:path";

export type ExpectedDiagnostic = {
  /** 0-indexed line of the annotated source (the line above the annotation). */
  line: number;
  severity: "error" | "warning";
  message: string;
};

export type Fixture = {
  /** The `.vd` source with annotation comments stripped. */
  source: string;
  /** Expected diagnostics parsed from annotation comments. */
  expected: ExpectedDiagnostic[];
};

/**
 * Matches annotation comments: `//` followed by optional whitespace, one or
 * more `^` carets, a space, severity colon, and message.
 */
const ANNOTATION_RE = /^\s*\/\/\s*\^+\s+(error|warning):\s+(.+)$/;

/**
 * Load and parse a `.vd` fixture file.
 *
 * Strips annotation comments from the source and extracts the expected
 * diagnostics from them. The returned source can be fed directly to a parser.
 */
export function loadFixture(path: string): Fixture {
  const content = readFileSync(resolve(path), "utf-8");
  const rawLines = content.split("\n");

  const sourceLines: string[] = [];
  const expected: ExpectedDiagnostic[] = [];

  for (const rawLine of rawLines) {
    const match = rawLine.match(ANNOTATION_RE);
    if (match) {
      const [, severity, message] = match as [string, "error" | "warning", string];
      // The annotation refers to the source line immediately above it.
      // Since we skip annotation lines when building sourceLines, the
      // target line is the last one we appended.
      const targetLine = sourceLines.length - 1;
      expected.push({ line: targetLine, severity, message });
    } else {
      sourceLines.push(rawLine);
    }
  }

  return { source: sourceLines.join("\n"), expected };
}

/**
 * Discover all `.vd` fixture files under a directory (non-recursive).
 *
 * @returns Absolute paths to each `.vd` file, sorted alphabetically.
 */
export function discoverFixtures(dir: string): string[] {
  const resolved = resolve(dir);
  return readdirSync(resolved)
    .filter((f) => f.endsWith(".vd"))
    .sort()
    .map((f) => join(resolved, f));
}

/**
 * Convert a byte offset in a source string to a 0-indexed line and column.
 *
 * Useful for mapping verdict-language `Span` byte offsets to the line/col
 * format used by fixture expectations.
 */
export function byteOffsetToLineCol(source: string, offset: number): { line: number; col: number } {
  let line = 0;
  let lineStart = 0;

  for (let i = 0; i < offset && i < source.length; i++) {
    if (source[i] === "\n") {
      line++;
      lineStart = i + 1;
    }
  }

  return { line, col: offset - lineStart };
}
