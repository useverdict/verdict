# @useverdict/verdict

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
  - @useverdict/postgres@0.2.0
