import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { Parser, Language } from "web-tree-sitter";
import { expect, it } from "vitest";
import { formatTree } from "./browser.js";

it("formats invariant and assume from a parsed tree", async () => {
  await Parser.init();
  const language = await Language.load(
    readFileSync(createRequire(import.meta.url).resolve("@useverdict/tree-sitter/wasm")),
  );
  const parser = new Parser();
  parser.setLanguage(language);
  const tree = parser.parse(
    'invariant "safe" { assume allowed(User:alice); assert allowed(User:alice); }',
  )!;
  expect(formatTree(tree)).toBe(
    'invariant "safe" {\n  assume allowed(User:alice);\n  assert allowed(User:alice);\n}\n',
  );
});

it("compiles the published highlight query and captures Verdict syntax", async () => {
  const { Query } = await import("web-tree-sitter");
  await Parser.init();
  const require = createRequire(import.meta.url);
  const language = await Language.load(
    readFileSync(require.resolve("@useverdict/tree-sitter/wasm")),
  );
  const query = new Query(
    language,
    readFileSync(require.resolve("@useverdict/tree-sitter/highlights"), "utf8"),
  );
  const parser = new Parser();
  parser.setLanguage(language);
  const tree = parser.parse(
    '@profile("general")\n// comment\n@table("users", id: "text") @where(active == true) declare p(User, _, *);\nconst $runtime = "value";\ninvariant "safe" { assume allowed(User:alice); assert allowed(User:"alice"); }',
  )!;
  expect(tree.rootNode.hasError).toBe(false);
  const captures = query
    .captures(tree.rootNode)
    .map((capture) => [capture.node.text, capture.name]);
  for (const pair of [
    ["invariant", "keyword"],
    ["assume", "keyword"],
    ["@profile", "attribute"],
    ["// comment", "comment"],
    ['"value"', "string"],
    ["alice", "constant"],
    ["$runtime", "constant"],
  ]) {
    expect(captures).toContainEqual(pair);
  }
  for (const [text, expected] of [
    ["id", ["property"]],
    ["active", ["property"]],
    ["_", ["variable.builtin"]],
    ["*", ["variable.builtin"]],
    ['"alice"', ["string"]],
    ["alice", ["constant"]],
  ] as const) {
    expect(captures.filter(([value]) => value === text).map(([, name]) => name)).toEqual(expected);
  }
});
