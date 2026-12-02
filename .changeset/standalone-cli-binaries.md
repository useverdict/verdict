---
"@useverdict/cli": patch
"@useverdict/fmt": patch
"@useverdict/lsp": patch
---

Support standalone compiled Verdict CLI executables with embedded Tree-sitter WASM assets, and read `fmt` stdin asynchronously via `node:stream/consumers` so pipes, subprocess socketpairs, and non-blocking descriptors work reliably across Linux and macOS.
