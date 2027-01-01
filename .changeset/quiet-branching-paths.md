---
"@useverdict/engine": patch
"@useverdict/postgres": patch
---

Recursive proofs now track each reachable tuple once. When a goal matches, the engine reads its supporting rules and facts and selects a shortest acyclic derivation. A failed check skips the support rows.

The SQL planner narrows helper rules to the requested literals, shares common scans, and removes redundant null checks. PostgreSQL compiles correlated authorization checks through the same planner as standalone queries.
