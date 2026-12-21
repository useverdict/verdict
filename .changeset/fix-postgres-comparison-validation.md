---
"@useverdict/postgres": patch
---

Fixed PostgreSQL comparison validation to use its original relation definitions even when the optimized query removes those definitions, including deny-only enumeration and runtime bindings.
