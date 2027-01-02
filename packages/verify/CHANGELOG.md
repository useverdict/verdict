# @useverdict/verify

## 0.5.0-alpha.5

### Patch Changes

- Updated dependencies [b9467f0]
- Updated dependencies [75cb592]
- Updated dependencies [dbf5efc]
  - @useverdict/language@0.5.0-alpha.4

## 0.5.0-alpha.4

### Patch Changes

- @useverdict/language@0.5.0-alpha.3

## 0.5.0-alpha.3

### Patch Changes

- c96387d: Fixed `verdict diff` and `verdict test` (with `verify` blocks) in standalone `verdict` binaries. The compiled CLI now embeds Z3's WebAssembly assets, and `Z3Solver` loads them from the bundle instead of expecting `node_modules` at runtime.

## 0.5.0-alpha.2

### Patch Changes

- @useverdict/language@0.5.0-alpha.2

## 0.5.0-alpha.1

### Patch Changes

- @useverdict/language@0.5.0-alpha.1

## 0.5.0-alpha.0

### Minor Changes

- 36681d4: Renamed `invariant "..." { ... }` blocks to `verify "..." { ... }` across the Verdict language, verifier, CLI, formatter, LSP, and tree-sitter grammar, and enabled top-level `assume` statements by default without a validation pragma.
  - **`@useverdict/language`**: Replaced `invariant` block syntax with `verify` (kept contextual so predicates and labels named `verify` remain valid), renamed `InvariantBlockNode` / `InvariantStatement` / `ProgramNode.invariants` to `VerifyBlockNode` / `VerifyStatement` / `ProgramNode.verifications`, renamed the `empty-invariant` diagnostic code to `empty-verify`, and removed `top-level-assumption`, `TopLevelAssumptionsValidation`, `ProgramValidationOptions.topLevelAssumptions`, and the `top_level_assumptions` comment directive.
  - **`@useverdict/verify`**: Renamed `InvariantResult` to `VerifyResult` and `VerificationReport.invariants` to `VerificationReport.verifications`.
  - **`@useverdict/cli`**: Updated `verdict test` human-readable output and `--json` schema from `invariants` to `verifications`.
  - **`@useverdict/tree-sitter` and `@useverdict/fmt`**: Renamed `invariant_block` / `invariant_assertion` grammar rules to `verify_block` / `verify_assertion` and updated highlighting and formatter output.
  - **`@useverdict/lsp`**: Updated semantic diagnostics for `verify_block` and added hover documentation on top-level `assume` keywords noting that file-scoped assumptions apply only to `verify` blocks and `verdict diff` and are not enforced at runtime.

  **Breaking change in 0.x.** Rename `invariant "..." { ... }` blocks to `verify "..." { ... }` in `.vd` files, remove any `// @verdict:validate top_level_assumptions=...` pragmas, and update programmatic TypeScript or `verdict test --json` consumers from `invariants` / `InvariantResult` to `verifications` / `VerifyResult`.

### Patch Changes

- df7806e: Check assumption consistency before verifying assertions or comparing policies. Contradictory assumptions fail verification and prevent `verdict diff` from reporting equivalence. Both commands report solver uncertainty as `unknown`. The language server flags contradictory assumptions on the affected `verify` block.
- Updated dependencies [49dc4c6]
- Updated dependencies [36681d4]
  - @useverdict/language@0.5.0-alpha.0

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
