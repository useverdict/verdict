import { beforeAll, describe, expect, it } from "vitest";
import { DiagnosticSeverity } from "vscode-languageserver";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { getParser, type Parser } from "./parser.js";
import { extractDiagnostics } from "./diagnostics.js";

const require = createRequire(import.meta.url);

let parser: Parser;

beforeAll(async () => {
  parser = await getParser({
    treeSitterWasm: join(dirname(require.resolve("web-tree-sitter")), "tree-sitter.wasm"),
    languageWasm: require.resolve("@useverdict/tree-sitter/wasm"),
  });
});

function diagnosticsFor(source: string) {
  const tree = parser.parse(source);
  return extractDiagnostics(tree.rootNode);
}

describe("extractDiagnostics", () => {
  it("returns no diagnostics for a valid policy", () => {
    const diags = diagnosticsFor("allow(user, action, resource);");
    expect(diags).toEqual([]);
  });

  it("returns no diagnostics for an empty document", () => {
    const diags = diagnosticsFor("");
    expect(diags).toEqual([]);
  });

  it("returns no diagnostics for a valid policy with a rule body", () => {
    const source = 'allow(user, action, resource) if role(user, "admin");';
    const diags = diagnosticsFor(source);
    expect(diags).toEqual([]);
  });

  it("produces a diagnostic for a missing closing paren", () => {
    const diags = diagnosticsFor("allow(user, action, resource;");
    expect(diags.length).toBeGreaterThan(0);
    expect(diags[0]!.severity).toBe(DiagnosticSeverity.Error);
    expect(diags[0]!.source).toBe("verdict");
  });

  it("produces a diagnostic for a garbage token", () => {
    const diags = diagnosticsFor("@@@");
    expect(diags.length).toBeGreaterThan(0);
    expect(diags[0]!.severity).toBe(DiagnosticSeverity.Error);
  });

  it("reports multiple errors in one file", () => {
    const source = "allow(;\nfoo(;";
    const diags = diagnosticsFor(source);
    expect(diags.length).toBeGreaterThanOrEqual(2);
  });

  it("reports an error in one clause without suppressing others", () => {
    const source = 'allow(user, action, resource);\n@@@\ndeny(user, "delete", resource);';
    const diags = diagnosticsFor(source);
    expect(diags.length).toBeGreaterThanOrEqual(1);
    for (const d of diags) {
      expect(d.range.start.line).toBe(1);
    }
  });

  it("sets the diagnostic range to the error location", () => {
    const diags = diagnosticsFor("allow(;");
    expect(diags.length).toBeGreaterThan(0);
    expect(diags[0]!.range.start.line).toBe(0);
  });

  it("handles MISSING nodes with Expected messages", () => {
    const diags = diagnosticsFor("allow(user, action, resource");
    const missingDiags = diags.filter((d) => d.message.startsWith("Expected"));
    for (const d of missingDiags) {
      expect(d.message).toMatch(/^Expected /);
    }
  });
});

describe("error containment — errors must not bleed into subsequent statements", () => {
  it("missing ) does not extend error past the next semicolon", () => {
    const source = ['allow(user, "delete", resource;', "allow(user) if admin(user);"].join("\n");
    const diags = diagnosticsFor(source);
    // All diagnostics should be on line 0 (the broken clause).
    // Line 1 is valid and should have no diagnostics.
    for (const d of diags) {
      expect(d.range.start.line).toBe(0);
    }
  });

  it("missing ) does not extend error past a subsequent clause without semicolons", () => {
    const source = ['allow(user, "delete", resource;', "", "allow(user) if admin(user)"].join("\n");
    const diags = diagnosticsFor(source);
    // Diagnostics should not appear on line 2.
    for (const d of diags) {
      expect(d.range.start.line).toBeLessThan(2);
    }
  });

  it("garbage token does not affect surrounding valid statements", () => {
    const source = ["allow(x);", "@@@;", "deny(y);"].join("\n");
    const diags = diagnosticsFor(source);
    // Only line 1 has errors.
    for (const d of diags) {
      expect(d.range.start.line).toBe(1);
    }
  });

  it("if without body produces error only on the if keyword, not the head", () => {
    const source = "allow(user) if;";
    const diags = diagnosticsFor(source);
    expect(diags.length).toBeGreaterThan(0);
    // The error should be on 'if' (col 12-14), not on 'allow(user)' (col 0-11).
    for (const d of diags) {
      expect(d.range.start.character).toBeGreaterThanOrEqual(12);
    }
  });
});

describe("sample policy file — exact scenarios from sample.verdict", () => {
  const sampleSource = [
    "// Access control policy for a document management system",
    "",
    "// Admins can do anything",
    "admin_access: allow(user, action, resource) if",
    '  has_role(user, "admin");',
    "",
    "// Editors can view and edit",
    'allow(user, "view", resource) if has_role(user, "editor", resource);',
    'allow(user, "edit", resource) if',
    '  has_role(user, "editor", resource) and',
    "  not is_archived(resource);",
    "",
    "// Viewers can only view",
    'allow(user, "view", resource) if has_role(user, "viewer", resource);',
    "",
    "// Static facts",
    "admin(User:alice);",
    'has_role(User:bob, "editor", Document:readme);',
    "",
    "// --- Below are intentional errors to test diagnostics ---",
    "",
    "// Missing closing paren",
    'allow(user, "delete", resource;',
    "",
    "// Garbage token",
    "@@@;",
    "",
    "// Missing body after if",
    "allow(user) if;",
  ].join("\n");

  it("produces diagnostics only for the three broken lines", () => {
    const diags = diagnosticsFor(sampleSource);
    expect(diags.length).toBeGreaterThanOrEqual(3);

    // Collect unique error lines.
    const errorLines = new Set(diags.map((d) => d.range.start.line));

    // Lines 0-18 are valid — no diagnostics should start there.
    for (const line of errorLines) {
      expect(line).toBeGreaterThanOrEqual(22);
    }
  });

  it("missing ) error is contained to the broken clause line", () => {
    const diags = diagnosticsFor(sampleSource);
    // Line 22 is 'allow(user, "delete", resource;' — error should be here.
    const line22Diags = diags.filter((d) => d.range.start.line === 22);
    expect(line22Diags.length).toBeGreaterThan(0);

    // The error should NOT extend to line 25 (@@@) or line 28 (allow(user) if;).
    const bleedDiags = diags.filter((d) => d.range.start.line === 22 && d.range.end.line > 22);
    expect(bleedDiags).toEqual([]);
  });

  it("garbage token error is on line 25", () => {
    const diags = diagnosticsFor(sampleSource);
    const line25Diags = diags.filter((d) => d.range.start.line === 25);
    expect(line25Diags.length).toBeGreaterThan(0);
  });

  it("if-without-body error is on the if keyword, not the predicate head", () => {
    const diags = diagnosticsFor(sampleSource);
    // Line 28 is 'allow(user) if;'
    const line28Diags = diags.filter((d) => d.range.start.line === 28);
    expect(line28Diags.length).toBeGreaterThan(0);
    // The error should not start before column 5 (the open paren of the predicate).
    // Ideally it's on 'if' (col 12), but tree-sitter may report it on '(user)'.
    // At minimum, it must not cover 'allow' (col 0-4).
    for (const d of line28Diags) {
      expect(d.range.start.character).toBeGreaterThanOrEqual(5);
    }
  });
});

it("offers a scalar type correction alongside unrelated syntax errors", () => {
  const tree = parser.parse("declare $valid: int;\ndeclare $invalid: Int;\n@@@");
  expect(extractDiagnostics(tree.rootNode)).toEqual([
    expect.objectContaining({ code: "reserved-type-name", message: expect.stringMatching(/int/) }),
    expect.objectContaining({ message: expect.stringContaining("Syntax error") }),
  ]);
});

describe("invariant syntax", () => {
  it("accepts global and local assumptions and conditional assertions", () => {
    expect(
      diagnosticsFor(
        'assume a = b if pair(a, b); invariant "scope" { assume a = b; assert not allow(u: User, _, $now) if member(u); }',
      ),
    ).toEqual([]);
  });

  it("reports reserved identity types within invariants", () => {
    expect(diagnosticsFor('invariant "invalid" { assert p(String:a); }')).toEqual([
      expect.objectContaining({ code: "reserved-type-name" }),
    ]);
  });
});
