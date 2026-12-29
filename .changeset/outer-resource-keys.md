---
"@useverdict/engine": minor
"@useverdict/language": minor
"@useverdict/tree-sitter": minor
"@useverdict/fmt": minor
"@useverdict/lsp": minor
"@useverdict/postgres": minor
"@useverdict/verdict": minor
"@useverdict/cli": minor
---

Added optional `@primary_key("<col>")` annotations on `@table` declarations, root self-table scan elision for PostgreSQL SQL template inlining, and the `self-table-in-locking-query` lint warning when a locking or mutating statement retains an inner scan of a locked or modified table.
