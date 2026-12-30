---
"@useverdict/engine": patch
---

Fixed SQLite query lowering to linearize single-edge transitive closures or return a `nonlinear-recursion` unsupported result, and updated `linearizeClosure` across SQLite and PostgreSQL to recognize positive plain-variable `eq` aliases while retaining comparison proof steps.

Fixed negated predicate probes in SQL plan construction to include stored, mapped, and request facts alongside rules with unbound head positions, and fixed SQLite lowering to include request context facts during planning for context-only relations and mixed stored/context types across both single-table and split-table layouts.

Extended `createSqliteLowering` in `@useverdict/engine/internal` to accept a `SqliteLoweringOptions` object (alongside the existing enumeration string argument) with optional `enumeration`, `renderer`, and `transformPlan` fields so callers can transform `SqlPlan` values before SQLite emission with distinct SQL cache identities.

Fixed `compileProgram` validation to reject conflicting variable qualifiers in direct rules with a `conflicting-variable-types` diagnostic, checking variables captured across negations while keeping sibling negation scopes independent.
