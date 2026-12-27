---
"@useverdict/engine": patch
"@useverdict/postgres": patch
---

Compile acyclic delegation between literal actions on the same resource type without a recursive CTE. Cyclic inheritance still uses a fixedpoint.
