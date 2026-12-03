---
"@useverdict/language": minor
"@useverdict/runtime": minor
"@useverdict/verdict": minor
"@useverdict/cli": minor
"@useverdict/fmt": minor
"@useverdict/lsp": minor
"@useverdict/tree-sitter": minor
---

Replaced the `profile=` option in `// @verdict:validate` comments with `@profile("authorization")` and `@profile("general")` file headers. Added an `invalid-validation-directive` error for the removed option and a `profile-mismatch` error when a host option or CLI `--profile` flag conflicts with the file header.

Added support for `authorize(subject, action, resource)` in authorization scripts and tests. An explicit deny takes precedence over an allow. General scripts can define their own `authorize` rules.

Added support for profile declarations in the formatter, editor diagnostics, and Tree-sitter grammar.
