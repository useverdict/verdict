# @useverdict/runtime

## 0.4.0-alpha.4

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
- Updated dependencies [b9467f0]
- Updated dependencies [75cb592]
- Updated dependencies [53a0bf6]
- Updated dependencies [b5d6114]
- Updated dependencies [dbf5efc]
  - @useverdict/language@0.5.0-alpha.4
  - @useverdict/engine@0.4.0-alpha.4

## 0.4.0-alpha.3

### Patch Changes

- Updated dependencies [b80d506]
  - @useverdict/engine@0.4.0-alpha.3
  - @useverdict/language@0.5.0-alpha.3

## 0.4.0-alpha.2

### Patch Changes

- Updated dependencies [c5199a9]
  - @useverdict/engine@0.4.0-alpha.2
  - @useverdict/language@0.5.0-alpha.2

## 0.4.0-alpha.1

### Patch Changes

- Updated dependencies [5ae2e40]
- Updated dependencies [1808c13]
  - @useverdict/engine@0.4.0-alpha.1
  - @useverdict/language@0.5.0-alpha.1

## 0.4.0-alpha.0

### Minor Changes

- 8197cc8: Report a warning when an inline test fixture violates a top-level verification `assume`. Each test reports an assumption at most once, including violations during fact or scalar changes. The CLI shows the source location and includes a `warnings` array in each JSON test result. Warnings preserve the test outcome and exit status.

### Patch Changes

- Updated dependencies [54b970d]
- Updated dependencies [49dc4c6]
- Updated dependencies [36681d4]
  - @useverdict/engine@0.4.0-alpha.0
  - @useverdict/language@0.5.0-alpha.0

## 0.3.2

### Patch Changes

- Updated dependencies [a00a522]
- Updated dependencies [8279dab]
- Updated dependencies [3f17dcf]
  - @useverdict/engine@0.3.2
  - @useverdict/language@0.4.0

## 0.3.1

### Patch Changes

- Updated dependencies [f6b2088]
- Updated dependencies [bf04993]
  - @useverdict/engine@0.3.1
  - @useverdict/language@0.3.1

## 0.3.0

### Minor Changes

- a4eae08: Added `@where(...)` filters to PostgreSQL and SQLite table mappings. Policies can now select rows by comparing columns with null, scalar literals, or policy constants. Added PostgreSQL `varchar` support for string and identity columns.

### Patch Changes

- Updated dependencies [dd1dd59]
- Updated dependencies [5821354]
- Updated dependencies [d1cd2e6]
- Updated dependencies [e262594]
- Updated dependencies [fa9bd6d]
- Updated dependencies [fa28a7f]
- Updated dependencies [a4eae08]
  - @useverdict/engine@0.3.0
  - @useverdict/language@0.3.0

## 0.3.0-alpha.1

### Patch Changes

- Updated dependencies [dd1dd59]
- Updated dependencies [5821354]
- Updated dependencies [fa9bd6d]
- Updated dependencies [fa28a7f]
  - @useverdict/engine@0.3.0-alpha.1
  - @useverdict/language@0.3.0-alpha.1

## 0.3.0-alpha.0

### Minor Changes

- a4eae08: Added `@where(...)` filters to PostgreSQL and SQLite table mappings. Policies can now select rows by comparing columns with null, scalar literals, or policy constants. Added PostgreSQL `varchar` support for string and identity columns.

### Patch Changes

- Updated dependencies [d1cd2e6]
- Updated dependencies [e262594]
- Updated dependencies [a4eae08]
  - @useverdict/engine@0.3.0-alpha.0
  - @useverdict/language@0.3.0-alpha.0

## 0.2.0

### Minor Changes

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
  - @useverdict/engine@0.2.0
  - @useverdict/language@0.2.0
