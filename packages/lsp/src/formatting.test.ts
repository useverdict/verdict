import { describe, expect, it } from "vitest";
import { formatDocument } from "./formatting.js";

describe("formatDocument", () => {
  it("returns empty array for empty source", async () => {
    const edits = await formatDocument("", 0);
    expect(edits).toEqual([]);
  });

  it("returns a full-document replacement when formatting changes the source", async () => {
    // Missing trailing newline — the formatter will add one.
    const source = "allow(user, action, resource);";
    const edits = await formatDocument(source, 1);

    expect(edits).toHaveLength(1);
    expect(edits[0].range).toEqual({
      start: { line: 0, character: 0 },
      end: { line: 1, character: 0 },
    });
    expect(edits[0].newText).toBe("allow(user, action, resource);\n");
  });

  it("returns empty array when source is already canonical", async () => {
    const source = "allow(user, action, resource);\n";
    const edits = await formatDocument(source, 1);
    expect(edits).toEqual([]);
  });
});

it("formats invariants as a document replacement", async () => {
  const source = 'invariant "scope" { assume a=b; assert not p(a) if q(a); }';
  const expected = 'invariant "scope" {\n  assume a = b;\n  assert not p(a) if\n    q(a);\n}\n';
  expect(await formatDocument(source, 1)).toEqual([
    {
      range: { start: { line: 0, character: 0 }, end: { line: 1, character: 0 } },
      newText: expected,
    },
  ]);
  expect(await formatDocument(expected, 6)).toEqual([]);
});
