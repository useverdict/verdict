import { beforeAll, describe, expect, it } from "vitest";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { getParser, type Parser } from "./parser.js";
import { DiagnosticSeverity } from "vscode-languageserver";
import { DocumentState } from "./document-state.js";

const require = createRequire(import.meta.url);

let parser: Parser;

beforeAll(async () => {
  parser = await getParser({
    treeSitterWasm: join(dirname(require.resolve("web-tree-sitter")), "tree-sitter.wasm"),
    languageWasm: require.resolve("@useverdict/tree-sitter/wasm"),
  });
});

// A semantically valid source: ground fact with no variables.
const validSource =
  '@profile("authorization")\nhas_role(User:alice, "admin");\n// @verdict:validate mode=program';

describe("DocumentState", () => {
  it("explains file assumptions only on the top-level assume keyword", () => {
    const state = new DocumentState(
      parser,
      'assume p(a);\nverify "scope" { assume p(a); assert p(a); }',
    );
    expect(state.getHover({ line: 0, character: 2 })?.contents).toMatch(
      /verify.*verdict diff.*not enforced at runtime/,
    );
    expect(state.getHover({ line: 0, character: 7 })).toBeNull();
    expect(state.getHover({ line: 1, character: 18 })).toBeNull();
  });

  it("explains data invariant directives and their assume keywords", () => {
    const state = new DocumentState(parser, '@data_invariant("reason") label:\n  assume p(a);');
    for (const position of [
      { line: 0, character: 3 },
      { line: 1, character: 4 },
    ]) {
      expect(state.getHover(position)?.contents).toBe(
        "@data_invariant declares a guarantee about your data that Verdict relies on to rewrite and optimize compiled queries. Because Verdict does not enforce it at runtime, your application or database must uphold it for results to remain correct.",
      );
    }
    expect(state.getHover({ line: 0, character: 18 })).toBeNull();
  });

  it("clears the inferred-settings diagnostic after the settings are declared", () => {
    const source = 'has_role(User:alice, "admin");';
    const state = new DocumentState(parser, source);
    expect(state.getDiagnostics()).toEqual([
      expect.objectContaining({
        code: "inferred-validation-settings",
        severity: DiagnosticSeverity.Information,
      }),
    ]);

    state.update([{ text: validSource }], validSource);
    expect(state.getDiagnostics()).toEqual([]);
  });

  it("returns diagnostics for an invalid document", () => {
    const state = new DocumentState(parser, "@@@");
    expect(state.getDiagnostics().length).toBeGreaterThan(0);
  });

  it("retains corrective type diagnostics alongside unrelated syntax errors", () => {
    const state = new DocumentState(parser, "p(x: number) if q(x);\n@@@");
    expect(state.getDiagnostics()).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ message: expect.stringMatching(/reserved.*int/) }),
        expect.objectContaining({ message: expect.stringContaining("Syntax error") }),
      ]),
    );
  });

  it("reflects new diagnostics after a full document update", () => {
    const state = new DocumentState(parser, validSource);
    expect(state.getDiagnostics()).toEqual([]);

    state.update([{ text: "@@@" }], "@@@");
    expect(state.getDiagnostics().length).toBeGreaterThan(0);
  });

  it("clears diagnostics when a broken document is fixed", () => {
    const state = new DocumentState(parser, "@@@");
    expect(state.getDiagnostics().length).toBeGreaterThan(0);

    state.update([{ text: validSource }], validSource);
    expect(state.getDiagnostics()).toEqual([]);
  });

  it("handles incremental changes with a range", () => {
    const state = new DocumentState(parser, validSource);
    expect(state.getDiagnostics()).toEqual([]);

    // Replace "admin" with @@@ to introduce a syntax error.
    const newSource = validSource.replace('"admin"', "@@@");
    state.update(
      [
        {
          range: {
            start: { line: 1, character: 21 },
            end: { line: 1, character: 28 },
          },
          text: "@@@",
        },
      ],
      newSource,
    );
    expect(state.getDiagnostics().length).toBeGreaterThan(0);
  });
});

it("validates scalar bindings through the language validator", () => {
  const source = `declare $clock: int;
const $limit = 2;
let $clock = 1;
query { let $clock = 2; let $limit = 3; }`;
  const diagnostics = new DocumentState(parser, source).getDiagnostics();
  expect(diagnostics.filter(({ severity }) => severity === DiagnosticSeverity.Error)).toEqual([
    expect.objectContaining({
      code: "immutable-runtime-variable",
      range: expect.objectContaining({ start: { line: 3, character: 24 } }),
    }),
  ]);
});
