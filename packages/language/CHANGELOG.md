# @useverdict/language

## 0.5.0-alpha.4

### Minor Changes

- 75cb592: Added data invariant optimizations and proof citations, isolated context overloads and cardinalities, and added invariant audits and context modes to SQL compilation.
- dbf5efc: Use `#key` and `#key:value` on facts and rules, or apply tags to a group with nested `@tag` blocks. The parser and formatter support these tags, pattern deletes and tag-only deletes. Language validation now accepts a host mode for checking database mappings and script statements.

  In scripts and tests, `delete #sync;` removes that tag across all facts. A fact stays visible while another tag or an untagged insert owns it. Bare facts remain removable. All tags are mutable by default, including `#policy` and `#program`. To protect root facts and rules tagged `#_program`, pass `protectedTags: ["_program"]` to `runSource` or `runProgram`. With protection enabled, mutation tags cannot start with an underscore or match a protected tag.

  Use `<`, `<=`, `>`, and `>=` in `@where` filters and the engine’s `WhereExpr` type to compare integers and strings. Managed and test modes retain context declarations and omit physical table mappings. Set `ignoreDatabaseDirectives: true` to accept database directives in managed mode.

  Label declarations, assumptions, verification blocks, tests, and script operations with `name:`. Use `@data_invariant` before a root assumption to validate its fact signatures and include its canonical rule in `describeProgram`.

  Each `delete` accepts at most one tag. A tag-only delete removes that tag from facts and rules. A rule stays active while it has another owner.

  Use `ProgramFactSource`, `ProgramPreparation`, and `PostgresProgramEvaluator` for program inputs and evaluation. The corresponding `Policy` names remain available as deprecated aliases.

### Patch Changes

- b9467f0: Reported `@data_invariant` test-fixture violations as errors and added distinct LSP hover text for data invariants.
- Updated dependencies [75cb592]
- Updated dependencies [53a0bf6]
- Updated dependencies [b5d6114]
- Updated dependencies [dbf5efc]
  - @useverdict/engine@0.4.0-alpha.4

## 0.5.0-alpha.3

### Patch Changes

- Updated dependencies [b80d506]
  - @useverdict/engine@0.4.0-alpha.3

## 0.5.0-alpha.2

### Patch Changes

- Updated dependencies [c5199a9]
  - @useverdict/engine@0.4.0-alpha.2

## 0.5.0-alpha.1

### Patch Changes

- Updated dependencies [5ae2e40]
- Updated dependencies [1808c13]
  - @useverdict/engine@0.4.0-alpha.1

## 0.5.0-alpha.0

### Minor Changes

- 49dc4c6: Added optional `@primary_key("<col>")` annotations on `@table` declarations, root self-table scan elision for PostgreSQL SQL template inlining, and the `self-table-in-locking-query` lint warning when a locking or mutating statement retains an inner scan of a locked or modified table.
- 36681d4: Renamed `invariant "..." { ... }` blocks to `verify "..." { ... }` across the Verdict language, verifier, CLI, formatter, LSP, and tree-sitter grammar, and enabled top-level `assume` statements by default without a validation pragma.
  - **`@useverdict/language`**: Replaced `invariant` block syntax with `verify` (kept contextual so predicates and labels named `verify` remain valid), renamed `InvariantBlockNode` / `InvariantStatement` / `ProgramNode.invariants` to `VerifyBlockNode` / `VerifyStatement` / `ProgramNode.verifications`, renamed the `empty-invariant` diagnostic code to `empty-verify`, and removed `top-level-assumption`, `TopLevelAssumptionsValidation`, `ProgramValidationOptions.topLevelAssumptions`, and the `top_level_assumptions` comment directive.
  - **`@useverdict/verify`**: Renamed `InvariantResult` to `VerifyResult` and `VerificationReport.invariants` to `VerificationReport.verifications`.
  - **`@useverdict/cli`**: Updated `verdict test` human-readable output and `--json` schema from `invariants` to `verifications`.
  - **`@useverdict/tree-sitter` and `@useverdict/fmt`**: Renamed `invariant_block` / `invariant_assertion` grammar rules to `verify_block` / `verify_assertion` and updated highlighting and formatter output.
  - **`@useverdict/lsp`**: Updated semantic diagnostics for `verify_block` and added hover documentation on top-level `assume` keywords noting that file-scoped assumptions apply only to `verify` blocks and `verdict diff` and are not enforced at runtime.

  **Breaking change in 0.x.** Rename `invariant "..." { ... }` blocks to `verify "..." { ... }` in `.vd` files, remove any `// @verdict:validate top_level_assumptions=...` pragmas, and update programmatic TypeScript or `verdict test --json` consumers from `invariants` / `InvariantResult` to `verifications` / `VerifyResult`.

### Patch Changes

- Updated dependencies [54b970d]
- Updated dependencies [49dc4c6]
  - @useverdict/engine@0.4.0-alpha.0

## 0.4.0

### Minor Changes

- 3f17dcf: Added symbolic invariant verification across the Verdict language, toolchain, and CLI:
  - **`@useverdict/verify`**: Added a new package providing `verifyProgram`, `verifySource`, `Z3Solver`, and `SmtSolver` to verify `invariant` blocks across all valid fact states and `$runtime` scalar values using a bundled Z3 WebAssembly solver. Failing assertions return greedily minimized counterexamples, implicated rule locations, and ready-to-paste regression `test` blocks.
  - **`@useverdict/language`**: Added parser, AST, and validation support for `invariant` blocks and `assume` statements. Top-level `assume` statements emit a `top-level-assumption` validation error by default unless opted in via `// @verdict:validate top_level_assumptions=allow` or the `topLevelAssumptions: "allow"` option.
  - **`@useverdict/tree-sitter`, `@useverdict/fmt`, and `@useverdict/lsp`**: Added grammar rules, formatting, and semantic diagnostics support for `invariant` blocks and `assume` statements.
  - **`@useverdict/cli`**: Updated `verdict test` to run inline `invariant` blocks alongside concrete `test` blocks and report invariant statuses, counterexamples, implicated rules, and regression tests in both human-readable and `--json` output.

### Patch Changes

- Updated dependencies [a00a522]
- Updated dependencies [8279dab]
  - @useverdict/engine@0.3.2

## 0.3.1

### Patch Changes

- Updated dependencies [f6b2088]
- Updated dependencies [bf04993]
  - @useverdict/engine@0.3.1

## 0.3.0

### Minor Changes

- 5821354: Optimized Datalog IR specialization and PostgreSQL SQL lowering with declared `$runtime` scalar ordering specialization, non-recursive static-fact and literal-set folding, actor-gate hoisting, actor-first and resource-first reachability walks, native `$N::uuid` and `unnest($N::uuid[])` parameter bindings, storage-variant splitting (`maxStorageVariants`), fixpoint dead-projection pruning, opt-in `defensiveCollation` and `useSearchPath`, and optional rule provenance SQL comments (`sqlComments`).
- d1cd2e6: Added `verdict generate sdk` to compile PostgreSQL policies into typed Go clients for pgx and `database/sql`. Added `verdict generate sdk --check` to detect when generated files are out of date.

  Changed PostgreSQL filter and `@context` parameters to bind typed arrays via `unnest`, so the same SQL statement handles different row counts.

- fa9bd6d: Allowed `@database(...)` and `@profile(...)` anywhere at root scope, at most once per file, while keeping declaration annotations attached directly to their `declare` statement.
- fa28a7f: Added `"timestamptz:s"` and `"timestamptz:ms"` physical column mappings to PostgreSQL `@table(...)` declarations so rules can compare native `timestamptz` columns as Unix epoch seconds or milliseconds while keeping B-tree indexes usable and verifying `timestamptz` columns in `verifyTables()`.
- a4eae08: Added `@where(...)` filters to PostgreSQL and SQLite table mappings. Policies can now select rows by comparing columns with null, scalar literals, or policy constants. Added PostgreSQL `varchar` support for string and identity columns.

### Patch Changes

- Updated dependencies [dd1dd59]
- Updated dependencies [5821354]
- Updated dependencies [d1cd2e6]
- Updated dependencies [e262594]
- Updated dependencies [fa28a7f]
- Updated dependencies [a4eae08]
  - @useverdict/engine@0.3.0

## 0.3.0-alpha.1

### Minor Changes

- 5821354: Optimized Datalog IR specialization and PostgreSQL SQL lowering with declared `$runtime` scalar ordering specialization, non-recursive static-fact and literal-set folding, actor-gate hoisting, actor-first and resource-first reachability walks, native `$N::uuid` and `unnest($N::uuid[])` parameter bindings, storage-variant splitting (`maxStorageVariants`), fixpoint dead-projection pruning, opt-in `defensiveCollation` and `useSearchPath`, and optional rule provenance SQL comments (`sqlComments`).
- fa9bd6d: Allowed `@database(...)` and `@profile(...)` anywhere at root scope, at most once per file, while keeping declaration annotations attached directly to their `declare` statement.
- fa28a7f: Added `"timestamptz:s"` and `"timestamptz:ms"` physical column mappings to PostgreSQL `@table(...)` declarations so rules can compare native `timestamptz` columns as Unix epoch seconds or milliseconds while keeping B-tree indexes usable and verifying `timestamptz` columns in `verifyTables()`.

### Patch Changes

- Updated dependencies [dd1dd59]
- Updated dependencies [5821354]
- Updated dependencies [fa28a7f]
  - @useverdict/engine@0.3.0-alpha.1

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
  - @useverdict/engine@0.2.0
