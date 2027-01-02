# @useverdict/cli

## 0.5.0-alpha.5

### Patch Changes

- b9467f0: Reported `@data_invariant` test-fixture violations as errors and added distinct LSP hover text for data invariants.
- Updated dependencies [b9467f0]
- Updated dependencies [75cb592]
- Updated dependencies [53a0bf6]
- Updated dependencies [b5d6114]
- Updated dependencies [dbf5efc]
  - @useverdict/language@0.5.0-alpha.4
  - @useverdict/runtime@0.4.0-alpha.4
  - @useverdict/lsp@0.5.0-alpha.5
  - @useverdict/engine@0.4.0-alpha.4
  - @useverdict/postgres@0.4.0-alpha.4
  - @useverdict/verdict@0.4.0-alpha.4
  - @useverdict/fmt@0.6.0-alpha.1
  - @useverdict/verify@0.5.0-alpha.5

## 0.5.0-alpha.4

### Patch Changes

- Updated dependencies [b80d506]
  - @useverdict/engine@0.4.0-alpha.3
  - @useverdict/postgres@0.4.0-alpha.3
  - @useverdict/language@0.5.0-alpha.3
  - @useverdict/runtime@0.4.0-alpha.3
  - @useverdict/verdict@0.4.0-alpha.3
  - @useverdict/fmt@0.6.0-alpha.0
  - @useverdict/lsp@0.5.0-alpha.4
  - @useverdict/verify@0.5.0-alpha.4

## 0.5.0-alpha.3

### Patch Changes

- c96387d: Fixed `verdict diff` and `verdict test` (with `verify` blocks) in standalone `verdict` binaries. The compiled CLI now embeds Z3's WebAssembly assets, and `Z3Solver` loads them from the bundle instead of expecting `node_modules` at runtime.
- Updated dependencies [c96387d]
  - @useverdict/verify@0.5.0-alpha.3
  - @useverdict/lsp@0.5.0-alpha.3

## 0.5.0-alpha.2

### Patch Changes

- Updated dependencies [c5199a9]
  - @useverdict/engine@0.4.0-alpha.2
  - @useverdict/language@0.5.0-alpha.2
  - @useverdict/postgres@0.4.0-alpha.2
  - @useverdict/runtime@0.4.0-alpha.2
  - @useverdict/verdict@0.4.0-alpha.2
  - @useverdict/fmt@0.6.0-alpha.0
  - @useverdict/lsp@0.5.0-alpha.2
  - @useverdict/verify@0.5.0-alpha.2

## 0.5.0-alpha.1

### Patch Changes

- 5ae2e40: Improve ahead-of-time TypeScript SDK generation when `sql_variants` is set to `"shared"`. Actions written as string literals in policy rules keep dedicated compiled queries while open actions share one parameterized query, and generated dispatch returns `false` or empty results for unmatched actions.
- Updated dependencies [5ae2e40]
- Updated dependencies [5ae2e40]
- Updated dependencies [5ae2e40]
- Updated dependencies [1808c13]
  - @useverdict/engine@0.4.0-alpha.1
  - @useverdict/postgres@0.4.0-alpha.1
  - @useverdict/verdict@0.4.0-alpha.1
  - @useverdict/language@0.5.0-alpha.1
  - @useverdict/runtime@0.4.0-alpha.1
  - @useverdict/fmt@0.6.0-alpha.0
  - @useverdict/lsp@0.5.0-alpha.1
  - @useverdict/verify@0.5.0-alpha.1

## 0.5.0-alpha.0

### Minor Changes

- 8197cc8: Report a warning when an inline test fixture violates a top-level verification `assume`. Each test reports an assumption at most once, including violations during fact or scalar changes. The CLI shows the source location and includes a `warnings` array in each JSON test result. Warnings preserve the test outcome and exit status.
- 49dc4c6: Added optional `@primary_key("<col>")` annotations on `@table` declarations, root self-table scan elision for PostgreSQL SQL template inlining, and the `self-table-in-locking-query` lint warning when a locking or mutating statement retains an inner scan of a locked or modified table.
- 36681d4: Renamed `invariant "..." { ... }` blocks to `verify "..." { ... }` across the Verdict language, verifier, CLI, formatter, LSP, and tree-sitter grammar, and enabled top-level `assume` statements by default without a validation pragma.
  - **`@useverdict/language`**: Replaced `invariant` block syntax with `verify` (kept contextual so predicates and labels named `verify` remain valid), renamed `InvariantBlockNode` / `InvariantStatement` / `ProgramNode.invariants` to `VerifyBlockNode` / `VerifyStatement` / `ProgramNode.verifications`, renamed the `empty-invariant` diagnostic code to `empty-verify`, and removed `top-level-assumption`, `TopLevelAssumptionsValidation`, `ProgramValidationOptions.topLevelAssumptions`, and the `top_level_assumptions` comment directive.
  - **`@useverdict/verify`**: Renamed `InvariantResult` to `VerifyResult` and `VerificationReport.invariants` to `VerificationReport.verifications`.
  - **`@useverdict/cli`**: Updated `verdict test` human-readable output and `--json` schema from `invariants` to `verifications`.
  - **`@useverdict/tree-sitter` and `@useverdict/fmt`**: Renamed `invariant_block` / `invariant_assertion` grammar rules to `verify_block` / `verify_assertion` and updated highlighting and formatter output.
  - **`@useverdict/lsp`**: Updated semantic diagnostics for `verify_block` and added hover documentation on top-level `assume` keywords noting that file-scoped assumptions apply only to `verify` blocks and `verdict diff` and are not enforced at runtime.

  **Breaking change in 0.x.** Rename `invariant "..." { ... }` blocks to `verify "..." { ... }` in `.vd` files, remove any `// @verdict:validate top_level_assumptions=...` pragmas, and update programmatic TypeScript or `verdict test --json` consumers from `invariants` / `InvariantResult` to `verifications` / `VerifyResult`.

### Patch Changes

- df7806e: Check assumption consistency before verifying assertions or comparing policies. Contradictory assumptions fail verification and prevent `verdict diff` from reporting equivalence. Both commands report solver uncertainty as `unknown`. The language server flags contradictory assumptions on the affected `verify` block.
- Updated dependencies [df7806e]
- Updated dependencies [54b970d]
- Updated dependencies [8197cc8]
- Updated dependencies [49dc4c6]
- Updated dependencies [36681d4]
  - @useverdict/verify@0.5.0-alpha.0
  - @useverdict/lsp@0.5.0-alpha.0
  - @useverdict/engine@0.4.0-alpha.0
  - @useverdict/postgres@0.4.0-alpha.0
  - @useverdict/verdict@0.4.0-alpha.0
  - @useverdict/runtime@0.4.0-alpha.0
  - @useverdict/language@0.5.0-alpha.0
  - @useverdict/fmt@0.6.0-alpha.0

## 0.4.1

### Patch Changes

- Updated dependencies [5048253]
  - @useverdict/fmt@0.5.0
  - @useverdict/lsp@0.4.1

## 0.4.0

### Minor Changes

- ec80ba1: Add the `verdict docs` command group (`list`, `search`, and `get`) to browse, search, and read canonical Verdict Markdown documentation directly from `useverdict.dev` with local disk caching and ETag revalidation.
- 3f17dcf: Added symbolic invariant verification across the Verdict language, toolchain, and CLI:
  - **`@useverdict/verify`**: Added a new package providing `verifyProgram`, `verifySource`, `Z3Solver`, and `SmtSolver` to verify `invariant` blocks across all valid fact states and `$runtime` scalar values using a bundled Z3 WebAssembly solver. Failing assertions return greedily minimized counterexamples, implicated rule locations, and ready-to-paste regression `test` blocks.
  - **`@useverdict/language`**: Added parser, AST, and validation support for `invariant` blocks and `assume` statements. Top-level `assume` statements emit a `top-level-assumption` validation error by default unless opted in via `// @verdict:validate top_level_assumptions=allow` or the `topLevelAssumptions: "allow"` option.
  - **`@useverdict/tree-sitter`, `@useverdict/fmt`, and `@useverdict/lsp`**: Added grammar rules, formatting, and semantic diagnostics support for `invariant` blocks and `assume` statements.
  - **`@useverdict/cli`**: Updated `verdict test` to run inline `invariant` blocks alongside concrete `test` blocks and report invariant statuses, counterexamples, implicated rules, and regression tests in both human-readable and `--json` output.

- 187e7e5: Added symbolic policy refactor equivalence checking (`diffPrograms`, `diffSources`, and `verdict diff`):
  - **`@useverdict/verify`**: Added `diffPrograms` and `diffSources` (along with `DiffOptions`, `DiffReport`, `DiffStatus`, `PredicateDiffResult`, `DiffDirectionResult`, `DiffCounterexample`, and `ImplicatedRule`) to compare two versions of a Verdict policy or program across all valid fact states. Reports whether target predicates are equivalent or surfaces widened and narrowed counterexamples with minimized facts, implicated rules from each side, and ready-to-paste regression `test` blocks.
  - **`@useverdict/cli`**: Added `verdict diff <base> <head>` to compare two `.vd` files (or a git revision against a working file via `--git`) for behavioral equivalence, with `--predicate`, `--recursion-bound`, and `--json` options.

### Patch Changes

- f8be610: Changed standalone CLI packaging to Bun 1.5 with `--trim`, reducing binary size and startup latency, and replaced the runtime Ajv config validator with a handwritten validator.
- Updated dependencies [498c7a4]
- Updated dependencies [a00a522]
- Updated dependencies [a0f2107]
- Updated dependencies [8279dab]
- Updated dependencies [3f17dcf]
- Updated dependencies [187e7e5]
  - @useverdict/fmt@0.4.0
  - @useverdict/engine@0.3.2
  - @useverdict/postgres@0.3.2
  - @useverdict/lsp@0.4.0
  - @useverdict/verify@0.4.0
  - @useverdict/language@0.4.0
  - @useverdict/runtime@0.3.2
  - @useverdict/verdict@0.3.2

## 0.3.1

### Patch Changes

- Updated dependencies [f6b2088]
- Updated dependencies [8d84189]
- Updated dependencies [4bff20c]
- Updated dependencies [bf04993]
  - @useverdict/engine@0.3.1
  - @useverdict/postgres@0.3.1
  - @useverdict/language@0.3.1
  - @useverdict/runtime@0.3.1
  - @useverdict/verdict@0.3.1
  - @useverdict/fmt@0.3.0
  - @useverdict/lsp@0.3.1

## 0.3.0

### Minor Changes

- d1cd2e6: Added `verdict generate sdk` to compile PostgreSQL policies into typed Go clients for pgx and `database/sql`. Added `verdict generate sdk --check` to detect when generated files are out of date.

  Changed PostgreSQL filter and `@context` parameters to bind typed arrays via `unnest`, so the same SQL statement handles different row counts.

- 7479597: Replaced `verdict generate catalog` and `verdict generate sdk` with `verdict generate` (`--config`, `--check`, `--allow-warnings`, `--target`, `--skip`) driven by `verdict.gen.yaml` v1, adding TypeScript ahead-of-time client and `fake.gen.ts` generation (`typescript:`), static SQL template expansion (`sql:`), JSON catalog generation (`catalog:`), and `go tool verdict-gen` delegation (`go:`). Migrate CLI scripts from `verdict generate catalog policy.vd --output verdict.catalog.json` to `verdict.gen.yaml` (`catalog: ./verdict.catalog.json`) with `verdict generate` and `verdict generate --check`.
- a4eae08: Added `@where(...)` filters to PostgreSQL and SQLite table mappings. Policies can now select rows by comparing columns with null, scalar literals, or policy constants. Added PostgreSQL `varchar` support for string and identity columns.

### Patch Changes

- d2acdeb: Fixed standalone CLI bundling so `verdict generate` resolves `@useverdict/verdict/sqlgen` directly.
- Updated dependencies [dd1dd59]
- Updated dependencies [9f1b67f]
- Updated dependencies [5821354]
- Updated dependencies [d1cd2e6]
- Updated dependencies [e262594]
- Updated dependencies [fa9bd6d]
- Updated dependencies [d5a3dc4]
- Updated dependencies [fa28a7f]
- Updated dependencies [a4eae08]
  - @useverdict/engine@0.3.0
  - @useverdict/postgres@0.3.0
  - @useverdict/verdict@0.3.0
  - @useverdict/language@0.3.0
  - @useverdict/fmt@0.3.0
  - @useverdict/lsp@0.3.0
  - @useverdict/runtime@0.3.0

## 0.3.0-alpha.1

### Minor Changes

- 7479597: Replaced `verdict generate catalog` and `verdict generate sdk` with `verdict generate` (`--config`, `--check`, `--allow-warnings`, `--target`, `--skip`) driven by `verdict.gen.yaml` v1, adding TypeScript ahead-of-time client and `fake.gen.ts` generation (`typescript:`), static SQL template expansion (`sql:`), JSON catalog generation (`catalog:`), and `go tool verdict-gen` delegation (`go:`). Migrate CLI scripts from `verdict generate catalog policy.vd --output verdict.catalog.json` to `verdict.gen.yaml` (`catalog: ./verdict.catalog.json`) with `verdict generate` and `verdict generate --check`.

### Patch Changes

- Updated dependencies [dd1dd59]
- Updated dependencies [9f1b67f]
- Updated dependencies [5821354]
- Updated dependencies [fa9bd6d]
- Updated dependencies [d5a3dc4]
- Updated dependencies [fa28a7f]
  - @useverdict/engine@0.3.0-alpha.1
  - @useverdict/postgres@0.3.0-alpha.1
  - @useverdict/verdict@0.3.0-alpha.1
  - @useverdict/language@0.3.0-alpha.1
  - @useverdict/fmt@0.3.0-alpha.1
  - @useverdict/lsp@0.3.0-alpha.1
  - @useverdict/runtime@0.3.0-alpha.1

## 0.3.0-alpha.0

### Minor Changes

- d1cd2e6: Added `verdict generate sdk` to compile PostgreSQL policies into typed Go clients for pgx and `database/sql`. Added `verdict generate sdk --check` to detect when generated files are out of date.

  Changed PostgreSQL filter and `@context` parameters to bind typed arrays via `unnest`, so the same SQL statement handles different row counts.

- a4eae08: Added `@where(...)` filters to PostgreSQL and SQLite table mappings. Policies can now select rows by comparing columns with null, scalar literals, or policy constants. Added PostgreSQL `varchar` support for string and identity columns.

### Patch Changes

- Updated dependencies [d1cd2e6]
- Updated dependencies [e262594]
- Updated dependencies [a4eae08]
  - @useverdict/engine@0.3.0-alpha.0
  - @useverdict/language@0.3.0-alpha.0
  - @useverdict/postgres@0.3.0-alpha.0
  - @useverdict/fmt@0.3.0-alpha.0
  - @useverdict/lsp@0.3.0-alpha.0
  - @useverdict/runtime@0.3.0-alpha.0

## 0.2.0

### Minor Changes

- d6a77d6: Added anonymous `_` wildcards, type-qualified wildcards (such as `_: Document` and `_: string`), and underscore-prefixed variable names (such as `_action` and `_resource`) in rule heads and body predicates.

  Updated the formatter, Tree-sitter grammar, and editor/CLI diagnostics to preserve wildcards and underscore-prefixed names, suppress `singleton-variable` and `unsafe-head-variable` for intentionally unused bindings, and warn with `used-underscore-variable` when an underscore-prefixed variable is referenced elsewhere in the rule.

- 9ec1db9: Added typed runtime input declarations (`declare $name: type;`), inlined scalar constants (`const $name = value;`), and scoped script assignments (`let $name = value;`) across policies, scripts, tests, and tooling.

  Policies must now declare each runtime input (such as `declare $now: int;`) before using `$name` in rules, and continue supplying its value through `runtimeBindings`. Fixed constants defined with `const $name = value;` are inlined during compilation, and evaluation and SQL compilation reject attempts to override them in `runtimeBindings` with `runtime-constant-override`.

  Scripts and inline tests can bind and update declared inputs in source order with `let $name = value;`, with query blocks inheriting and restoring enclosing bindings and test blocks staying isolated. Updated the formatter, Tree-sitter grammar, editor diagnostics, and CLI validation to format and validate scalar declarations, constants, and assignments, treating a top-level `let` as script mode when no `@database` header or explicit mode is set.

- b7b5528: Replaced the `profile=` option in `// @verdict:validate` comments with `@profile("authorization")` and `@profile("general")` file headers. Added an `invalid-validation-directive` error for the removed option and a `profile-mismatch` error when a host option or CLI `--profile` flag conflicts with the file header.

  Added support for `authorize(subject, action, resource)` in authorization scripts and tests. An explicit deny takes precedence over an allow. General scripts can define their own `authorize` rules.

  Added support for profile declarations in the formatter, editor diagnostics, and Tree-sitter grammar.

### Patch Changes

- Updated dependencies [d6a77d6]
- Updated dependencies [9ec1db9]
- Updated dependencies [b7b5528]
  - @useverdict/language@0.2.0
  - @useverdict/fmt@0.2.0
  - @useverdict/lsp@0.2.0
  - @useverdict/runtime@0.2.0

## 0.1.1

### Patch Changes

- 60b7189: Added standalone compiled Verdict CLI binary support with embedded Tree-sitter WASM assets, and fixed `fmt` stdin reading by using asynchronous `node:stream/consumers` streams so pipes, subprocess socketpairs, and non-blocking descriptors work reliably on Linux and macOS.
- Updated dependencies [60b7189]
  - @useverdict/fmt@0.1.1
  - @useverdict/lsp@0.1.1
