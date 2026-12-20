---
"@useverdict/language": minor
"@useverdict/engine": minor
"@useverdict/postgres": minor
"@useverdict/verdict": minor
---

Optimized Datalog IR specialization and PostgreSQL SQL lowering with declared `$runtime` scalar ordering specialization, non-recursive static-fact and literal-set folding, actor-gate hoisting, actor-first and resource-first reachability walks, native `$N::uuid` and `unnest($N::uuid[])` parameter bindings, storage-variant splitting (`maxStorageVariants`), fixpoint dead-projection pruning, opt-in `defensiveCollation` and `useSearchPath`, and optional rule provenance SQL comments (`sqlComments`).
