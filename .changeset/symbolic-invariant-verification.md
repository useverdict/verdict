---
"@useverdict/verify": minor
"@useverdict/language": minor
"@useverdict/fmt": minor
"@useverdict/lsp": minor
"@useverdict/tree-sitter": minor
"@useverdict/cli": minor
---

Added symbolic invariant verification across the Verdict language, toolchain, and CLI:

- **`@useverdict/verify`**: Added a new package providing `verifyProgram`, `verifySource`, `Z3Solver`, and `SmtSolver` to verify `invariant` blocks across all valid fact states and `$runtime` scalar values using a bundled Z3 WebAssembly solver. Failing assertions return greedily minimized counterexamples, implicated rule locations, and ready-to-paste regression `test` blocks.
- **`@useverdict/language`**: Added parser, AST, and validation support for `invariant` blocks and `assume` statements. Top-level `assume` statements emit a `top-level-assumption` validation error by default unless opted in via `// @verdict:validate top_level_assumptions=allow` or the `topLevelAssumptions: "allow"` option.
- **`@useverdict/tree-sitter`, `@useverdict/fmt`, and `@useverdict/lsp`**: Added grammar rules, formatting, and semantic diagnostics support for `invariant` blocks and `assume` statements.
- **`@useverdict/cli`**: Updated `verdict test` to run inline `invariant` blocks alongside concrete `test` blocks and report invariant statuses, counterexamples, implicated rules, and regression tests in both human-readable and `--json` output.
