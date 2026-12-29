---
"@useverdict/engine": minor
"@useverdict/postgres": minor
"@useverdict/verdict": minor
---

Added the optional `table` assertion on `column()` for dynamic PostgreSQL `client.sql.isAuthorized` predicates so eligible root checks read directly from the outer row.
