// Keep the original asset names so the formatter, LSP, and verifier can resolve them beside the bundle.
import treeSitterWasm from "../../fmt/node_modules/web-tree-sitter/tree-sitter.wasm" with { type: "file" };
import verdictWasm from "../../tree-sitter/tree-sitter-verdict.wasm" with { type: "file" };
import z3Script from "../../verify/node_modules/z3-solver/build/z3-built.js" with { type: "file" };
import z3Wasm from "../../verify/node_modules/z3-solver/build/z3-built.wasm" with { type: "file" };
import { existsSync } from "node:fs";

if (!existsSync(treeSitterWasm) || !existsSync(verdictWasm)) {
  throw new Error("Missing embedded Tree-sitter assets");
}
if (!existsSync(z3Script) || !existsSync(z3Wasm)) {
  throw new Error("Missing embedded Z3 assets");
}

await import("./cli.js");
