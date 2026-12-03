---
"@useverdict/language": minor
"@useverdict/fmt": minor
"@useverdict/lsp": minor
"@useverdict/tree-sitter": minor
---

Added anonymous `_` wildcard support in rule-body predicate arguments so each `_` matches independently without binding a named variable.

Updated the formatter, Tree-sitter grammar, and editor diagnostics to preserve wildcard arguments and suggest `_` for singleton variables in rule-body predicate arguments.
