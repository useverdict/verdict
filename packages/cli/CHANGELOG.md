# @useverdict/cli

## 0.1.1

### Patch Changes

- 60b7189: Added standalone compiled Verdict CLI binary support with embedded Tree-sitter WASM assets, and fixed `fmt` stdin reading by using asynchronous `node:stream/consumers` streams so pipes, subprocess socketpairs, and non-blocking descriptors work reliably on Linux and macOS.
- Updated dependencies [60b7189]
  - @useverdict/fmt@0.1.1
  - @useverdict/lsp@0.1.1
