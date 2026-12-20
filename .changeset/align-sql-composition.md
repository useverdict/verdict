---
"@useverdict/engine": minor
"@useverdict/postgres": minor
"@useverdict/sqlite": minor
"@useverdict/verdict": minor
---

Renamed `client.sql.exists` to `client.sql.isAuthorized` and `client.sql.enumerate` to `client.sql.authorizedIds` (leaving `client.enumerate` unchanged), replaced `strategy` with `{ correlated, traversal }`, and added two-column outer actor and resource correlation (`column(...)` in both slots). Update callers of `client.sql.exists(...)` and `client.sql.enumerate(...)` to `client.sql.isAuthorized(...)` and `client.sql.authorizedIds(...)`.
