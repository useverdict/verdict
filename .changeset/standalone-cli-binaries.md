---
"@useverdict/cli": patch
"@useverdict/fmt": patch
"@useverdict/lsp": patch
---

Added standalone compiled Verdict CLI binary support with embedded Tree-sitter WASM assets, and fixed `fmt` stdin reading by using asynchronous `node:stream/consumers` streams so pipes, subprocess socketpairs, and non-blocking descriptors work reliably on Linux and macOS.
