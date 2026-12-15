---
"@useverdict/cli": minor
"@useverdict/engine": minor
"@useverdict/language": minor
"@useverdict/postgres": minor
"@useverdict/verdict": patch
---

Added `verdict generate sdk` to compile PostgreSQL policies into typed Go clients for pgx and `database/sql`. Added `verdict generate sdk --check` to detect when generated files are out of date.

Changed PostgreSQL filter and `@context` parameters to bind typed arrays via `unnest`, so the same SQL statement handles different row counts.
