---
"@useverdict/verify": patch
"@useverdict/cli": patch
---

Fixed `verdict diff` and `verdict test` (with `verify` blocks) in standalone `verdict` binaries. The compiled CLI now embeds Z3's WebAssembly assets, and `Z3Solver` loads them from the bundle instead of expecting `node_modules` at runtime.
