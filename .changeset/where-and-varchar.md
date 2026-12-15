---
"@useverdict/engine": minor
"@useverdict/language": minor
"@useverdict/fmt": minor
"@useverdict/tree-sitter": minor
"@useverdict/lsp": minor
"@useverdict/cli": minor
"@useverdict/postgres": minor
"@useverdict/sqlite": minor
"@useverdict/verdict": minor
"@useverdict/runtime": minor
---

Added `@where(...)` filters to PostgreSQL and SQLite table mappings. Policies can now select rows by comparing columns with null, scalar literals, or policy constants. Added PostgreSQL `varchar` support for string and identity columns.
