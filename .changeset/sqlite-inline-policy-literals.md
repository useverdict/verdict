---
"@useverdict/engine": patch
---

Changed SQLite lowering to inline compile-time policy literals directly into generated SQL by default (falling back to bound parameters for strings containing NUL bytes), and added `inlinePolicyLiterals` to `RuntimeOptions` and `SqliteLoweringOptions` so callers can opt back into parameter binding when tighter SQL byte budgets are needed.
