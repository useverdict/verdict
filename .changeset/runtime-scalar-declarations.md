---
"@useverdict/engine": minor
"@useverdict/language": minor
"@useverdict/sqlite": minor
"@useverdict/postgres": minor
"@useverdict/verdict": minor
"@useverdict/runtime": minor
"@useverdict/fmt": minor
"@useverdict/lsp": minor
"@useverdict/tree-sitter": minor
"@useverdict/cli": minor
---

Added typed runtime input declarations (`declare $name: type;`), inlined scalar constants (`const $name = value;`), and scoped script assignments (`let $name = value;`) across policies, scripts, tests, and tooling.

Policies must now declare each runtime input (such as `declare $now: int;`) before using `$name` in rules, and continue supplying its value through `runtimeBindings`. Fixed constants defined with `const $name = value;` are inlined during compilation, and evaluation and SQL compilation reject attempts to override them in `runtimeBindings` with `runtime-constant-override`.

Scripts and inline tests can bind and update declared inputs in source order with `let $name = value;`, with query blocks inheriting and restoring enclosing bindings and test blocks staying isolated. Updated the formatter, Tree-sitter grammar, editor diagnostics, and CLI validation to format and validate scalar declarations, constants, and assignments, treating a top-level `let` as script mode when no `@database` header or explicit mode is set.
