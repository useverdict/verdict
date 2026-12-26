---
"@useverdict/engine": patch
"@useverdict/postgres": patch
---

Changed relational lowering, SQLite rendering, and PostgreSQL lowering (including mapped join alternatives) to fold sibling inline literal-equality disjunctions into `IN (...)` filters, avoiding duplicate helper joins and redundant `WITH` definitions while annotating folded PostgreSQL values (`[var: "a" | "b"]`) when `sqlComments` is enabled.
