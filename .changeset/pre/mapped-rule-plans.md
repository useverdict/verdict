---
"@useverdict/engine": patch
"@useverdict/postgres": patch
"@useverdict/verdict": patch
---

Mapped queries now specialize rule alternatives and recursive walks for the requested inputs. Authorization checks can reuse a shared source or skip SQL when the policy rules out a match. PostgreSQL preserves the signed minimum when projecting integer resource IDs.

Generated clients return a constant denial without querying PostgreSQL when the check has no parameters.
