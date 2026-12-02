// Keep the original asset names so the formatter and LSP can resolve them beside the bundle.
import treeSitterWasm from "../../fmt/node_modules/web-tree-sitter/tree-sitter.wasm" with { type: "file" };
import verdictWasm from "../../tree-sitter/tree-sitter-verdict.wasm" with { type: "file" };
import { existsSync } from "node:fs";

if (!existsSync(treeSitterWasm) || !existsSync(verdictWasm)) {
  throw new Error("Missing embedded Tree-sitter assets");
}

await import("./cli.js");
