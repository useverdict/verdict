# @useverdict/cli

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
