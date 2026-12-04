# @useverdict/cli

## 0.2.0

### Minor Changes

- d6a77d6: Added anonymous `_` wildcards, type-qualified wildcards (such as `_: Document` and `_: string`), and underscore-prefixed variable names (such as `_action` and `_resource`) in rule heads and body predicates.

  Updated the formatter, Tree-sitter grammar, and editor/CLI diagnostics to preserve wildcards and underscore-prefixed names, suppress `singleton-variable` and `unsafe-head-variable` for intentionally unused bindings, and warn with `used-underscore-variable` when an underscore-prefixed variable is referenced elsewhere in the rule.

- b7b5528: Replaced the `profile=` option in `// @verdict:validate` comments with `@profile("authorization")` and `@profile("general")` file headers. Added an `invalid-validation-directive` error for the removed option and a `profile-mismatch` error when a host option or CLI `--profile` flag conflicts with the file header.

  Added support for `authorize(subject, action, resource)` in authorization scripts and tests. An explicit deny takes precedence over an allow. General scripts can define their own `authorize` rules.

  Added support for profile declarations in the formatter, editor diagnostics, and Tree-sitter grammar.

### Patch Changes

- Updated dependencies [d6a77d6]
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
