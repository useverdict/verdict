---
"@useverdict/cli": patch
---

Improve ahead-of-time TypeScript SDK generation when `sql_variants` is set to `"shared"`. Actions written as string literals in policy rules keep dedicated compiled queries while open actions share one parameterized query, and generated dispatch returns `false` or empty results for unmatched actions.
