# @useverdict/verify

## 0.4.0

### Minor Changes

- 3f17dcf: Added symbolic invariant verification across the Verdict language, toolchain, and CLI:
  - **`@useverdict/verify`**: Added a new package providing `verifyProgram`, `verifySource`, `Z3Solver`, and `SmtSolver` to verify `invariant` blocks across all valid fact states and `$runtime` scalar values using a bundled Z3 WebAssembly solver. Failing assertions return greedily minimized counterexamples, implicated rule locations, and ready-to-paste regression `test` blocks.
  - **`@useverdict/language`**: Added parser, AST, and validation support for `invariant` blocks and `assume` statements. Top-level `assume` statements emit a `top-level-assumption` validation error by default unless opted in via `// @verdict:validate top_level_assumptions=allow` or the `topLevelAssumptions: "allow"` option.
  - **`@useverdict/tree-sitter`, `@useverdict/fmt`, and `@useverdict/lsp`**: Added grammar rules, formatting, and semantic diagnostics support for `invariant` blocks and `assume` statements.
  - **`@useverdict/cli`**: Updated `verdict test` to run inline `invariant` blocks alongside concrete `test` blocks and report invariant statuses, counterexamples, implicated rules, and regression tests in both human-readable and `--json` output.

- 187e7e5: Added symbolic policy refactor equivalence checking (`diffPrograms`, `diffSources`, and `verdict diff`):
  - **`@useverdict/verify`**: Added `diffPrograms` and `diffSources` (along with `DiffOptions`, `DiffReport`, `DiffStatus`, `PredicateDiffResult`, `DiffDirectionResult`, `DiffCounterexample`, and `ImplicatedRule`) to compare two versions of a Verdict policy or program across all valid fact states. Reports whether target predicates are equivalent or surfaces widened and narrowed counterexamples with minimized facts, implicated rules from each side, and ready-to-paste regression `test` blocks.
  - **`@useverdict/cli`**: Added `verdict diff <base> <head>` to compare two `.vd` files (or a git revision against a working file via `--git`) for behavioral equivalence, with `--predicate`, `--recursion-bound`, and `--json` options.

### Patch Changes

- Updated dependencies [3f17dcf]
  - @useverdict/language@0.4.0
