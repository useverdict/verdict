---
"@useverdict/postgres": minor
"@useverdict/verdict": minor
---

Added `@useverdict/verdict/sqlgen` (`createSqlGenerator`, `formatSql`) and symbolic static PostgreSQL compilation in `@useverdict/postgres/compile` to expand `verdict.is_authorized(...)`, `verdict.authorized_ids(...)`, and `verdict.filter_ids(...)` inside SQL templates and check enclosing queries with seven configurable host-SQL composition diagnostics.
