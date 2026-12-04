---
"@useverdict/engine": patch
"@useverdict/language": minor
"@useverdict/fmt": minor
"@useverdict/lsp": minor
"@useverdict/tree-sitter": minor
"@useverdict/cli": minor
---

Added anonymous `_` wildcards, type-qualified wildcards (such as `_: Document` and `_: string`), and underscore-prefixed variable names (such as `_action` and `_resource`) in rule heads and body predicates.

Updated the formatter, Tree-sitter grammar, and editor/CLI diagnostics to preserve wildcards and underscore-prefixed names, suppress `singleton-variable` and `unsafe-head-variable` for intentionally unused bindings, and warn with `used-underscore-variable` when an underscore-prefixed variable is referenced elsewhere in the rule.
