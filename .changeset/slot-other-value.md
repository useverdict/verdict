---
"@useverdict/engine": patch
---

Fixed query specialization to propagate `slot-other-value` and non-literal action assumptions through forwarded helper rules, while inspecting negated calls, literal filters, equalities, and comparisons so negated literal denials are preserved.

Fixed SQLite compound SQL emission to group wide `UNION` and `UNION ALL` chains into balanced `SELECT * FROM (...)` subqueries (keeping recursive CTE steps as direct inputs) so policies with more than 64 live arms stay within SQLite parser depth limits while preserving `maxCompoundTerms` enforcement.
