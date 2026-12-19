---
"@useverdict/language": minor
"@useverdict/engine": minor
"@useverdict/postgres": minor
---

Added `"timestamptz:s"` and `"timestamptz:ms"` physical column mappings to PostgreSQL `@table(...)` declarations so rules can compare native `timestamptz` columns as Unix epoch seconds or milliseconds while keeping B-tree indexes usable and verifying `timestamptz` columns in `verifyTables()`.
