# `@useverdict/tree-sitter`

Tree-sitter grammar and WebAssembly parser for [Verdict](https://github.com/useverdict/verdict#readme) programs and scripts.

## Installation

```sh
npm install @useverdict/tree-sitter web-tree-sitter
```

## Usage

Load the exported WASM grammar via `@useverdict/tree-sitter/wasm` with `web-tree-sitter`:

```ts
import { createRequire } from "node:module";
import { Language, Parser } from "web-tree-sitter";

const require = createRequire(import.meta.url);

await Parser.init();
const language = await Language.load(require.resolve("@useverdict/tree-sitter/wasm"));

const parser = new Parser();
parser.setLanguage(language);

const tree = parser.parse('allow(u: User, "read", d: Document) if is_owner(u, d);');
console.log(tree?.rootNode.toString());
```

## License

Apache-2.0
