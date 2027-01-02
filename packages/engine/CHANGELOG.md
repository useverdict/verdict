# @useverdict/engine

## 0.4.0-alpha.4

### Minor Changes

- 75cb592: Added data invariant optimizations and proof citations, isolated context overloads and cardinalities, and added invariant audits and context modes to SQL compilation.
- dbf5efc: Use `#key` and `#key:value` on facts and rules, or apply tags to a group with nested `@tag` blocks. The parser and formatter support these tags, pattern deletes and tag-only deletes. Language validation now accepts a host mode for checking database mappings and script statements.

  In scripts and tests, `delete #sync;` removes that tag across all facts. A fact stays visible while another tag or an untagged insert owns it. Bare facts remain removable. All tags are mutable by default, including `#policy` and `#program`. To protect root facts and rules tagged `#_program`, pass `protectedTags: ["_program"]` to `runSource` or `runProgram`. With protection enabled, mutation tags cannot start with an underscore or match a protected tag.

  Use `<`, `<=`, `>`, and `>=` in `@where` filters and the engine’s `WhereExpr` type to compare integers and strings. Managed and test modes retain context declarations and omit physical table mappings. Set `ignoreDatabaseDirectives: true` to accept database directives in managed mode.

  Label declarations, assumptions, verification blocks, tests, and script operations with `name:`. Use `@data_invariant` before a root assumption to validate its fact signatures and include its canonical rule in `describeProgram`.

  Each `delete` accepts at most one tag. A tag-only delete removes that tag from facts and rules. A rule stays active while it has another owner.

  Use `ProgramFactSource`, `ProgramPreparation`, and `PostgresProgramEvaluator` for program inputs and evaluation. The corresponding `Policy` names remain available as deprecated aliases.

### Patch Changes

- 53a0bf6: Mapped queries now specialize rule alternatives and recursive walks for the requested inputs. Authorization checks can reuse a shared source or skip SQL when the policy rules out a match. PostgreSQL preserves the signed minimum when projecting integer resource IDs.

  Generated clients return a constant denial without querying PostgreSQL when the check has no parameters.

- b5d6114: Recursive proofs now track each reachable tuple once. When a goal matches, the engine reads its supporting rules and facts and selects a shortest acyclic derivation. A failed check skips the support rows.

  The SQL planner narrows helper rules to the requested literals, shares common scans, and removes redundant null checks. PostgreSQL compiles correlated authorization checks through the same planner as standalone queries.

## 0.4.0-alpha.3

### Minor Changes

- b80d506: Removed authorization result caches, signed dependency analysis, and maintained closures from the engine.
  - Reduced `ProofEvidence` to `{ readonly trace: TraceEvidence }`. The fields `scope`, `invalidation`, `present`, and `absent` were removed.
  - Removed `PositiveAuthorizationCache`, `PositiveAuthorizationCacheStats`, `PatternAuthorizationCache`, `PatternAuthorizationCacheStats`, and `buildResultCacheKey`.
  - Removed `BoundFactDependency`, `BoundDependencySelection`, `DependencyCacheOptions`, and `DependencyCacheStats`. Engine evaluators dropped `dependencies()` and `dependencyCacheStats()`. PostgreSQL evaluators dropped `dependencies()`.
  - Removed `RuntimeOptions.dependencies` and `RuntimeOptions.maintainedClosure`. PostgreSQL and SQLite started using `RuntimeOptions` directly.
  - Removed the SQLite fact store methods for building, reconciling, inspecting, and reclaiming maintained closures, along with `StoreCapabilities.maintainedClosures`.

## 0.4.0-alpha.2

### Patch Changes

- c5199a9: Fixed query specialization to propagate `slot-other-value` and non-literal action assumptions through forwarded helper rules, while inspecting negated calls, literal filters, equalities, and comparisons so negated literal denials are preserved.

  Fixed SQLite compound SQL emission to group wide `UNION` and `UNION ALL` chains into balanced `SELECT * FROM (...)` subqueries (keeping recursive CTE steps as direct inputs) so policies with more than 64 live arms stay within SQLite parser depth limits while preserving `maxCompoundTerms` enforcement.

## 0.4.0-alpha.1

### Minor Changes

- 5ae2e40: Replace the internal query compiler with a Clause IR and `SqlPlan` pipeline and a direct SQLite SQL emitter (`emitSqlite`), preserving `@primary_key` outer-row reuse in SQL composition. Query and SQL preparation caches remain active with updated producer and strategy identities that include ordered context type shapes.

  **Migration note (`@useverdict/engine/internal`):** Removed legacy internal planner exports (`ProgramPlan`, `SemanticPlan`, `RelationalPlan`, `lowerRelational`, `renderSqlite`, and related types) in favor of `ClauseProgram`, `PreparedQuery`, `specializeClauses`, `buildSqlPlan`, `emitSqlite`, and `createSqliteLowering`. Top-level exports from `@useverdict/engine` remain backward compatible.

### Patch Changes

- 1808c13: Fixed SQLite query lowering to linearize single-edge transitive closures or return a `nonlinear-recursion` unsupported result, and updated `linearizeClosure` across SQLite and PostgreSQL to recognize positive plain-variable `eq` aliases while retaining comparison proof steps.

  Fixed negated predicate probes in SQL plan construction to include stored, mapped, and request facts alongside rules with unbound head positions, and fixed SQLite lowering to include request context facts during planning for context-only relations and mixed stored/context types across both single-table and split-table layouts.

  Extended `createSqliteLowering` in `@useverdict/engine/internal` to accept a `SqliteLoweringOptions` object (alongside the existing enumeration string argument) with optional `enumeration`, `renderer`, and `transformPlan` fields so callers can transform `SqlPlan` values before SQLite emission with distinct SQL cache identities.

  Fixed `compileProgram` validation to reject conflicting variable qualifiers in direct rules with a `conflicting-variable-types` diagnostic, checking variables captured across negations while keeping sibling negation scopes independent.

## 0.4.0-alpha.0

### Minor Changes

- 54b970d: Added the optional `table` assertion on `column()` for dynamic PostgreSQL `client.sql.isAuthorized` predicates so eligible root checks read directly from the outer row.
- 49dc4c6: Added optional `@primary_key("<col>")` annotations on `@table` declarations, root self-table scan elision for PostgreSQL SQL template inlining, and the `self-table-in-locking-query` lint warning when a locking or mutating statement retains an inner scan of a locked or modified table.

## 0.3.2

### Patch Changes

- a00a522: Changed relational lowering, SQLite rendering, and PostgreSQL lowering (including mapped join alternatives) to fold sibling inline literal-equality disjunctions into `IN (...)` filters, avoiding duplicate helper joins and redundant `WITH` definitions while annotating folded PostgreSQL values (`[var: "a" | "b"]`) when `sqlComments` is enabled.
- 8279dab: Changed SQLite lowering to inline compile-time policy literals directly into generated SQL by default (falling back to bound parameters for strings containing NUL bytes), and added `inlinePolicyLiterals` to `RuntimeOptions` and `SqliteLoweringOptions` so callers can opt back into parameter binding when tighter SQL byte budgets are needed.

## 0.3.1

### Patch Changes

- f6b2088: Fixed lexical branch scopes when specializing recursive authorization policies with disjunctive rules by retaining the original plan when a magic guard would require lifting a branch-local prefix.
- bf04993: Fixed exact 64-bit integer comparisons with runtime bindings in SQLite and supported SQL composition for comparisons whose operands are known to be scalar values.

## 0.3.0

### Minor Changes

- dd1dd59: Renamed `client.sql.exists` to `client.sql.isAuthorized` and `client.sql.enumerate` to `client.sql.authorizedIds` (leaving `client.enumerate` unchanged), replaced `strategy` with `{ correlated, traversal }`, and added two-column outer actor and resource correlation (`column(...)` in both slots). Update callers of `client.sql.exists(...)` and `client.sql.enumerate(...)` to `client.sql.isAuthorized(...)` and `client.sql.authorizedIds(...)`.
- 5821354: Optimized Datalog IR specialization and PostgreSQL SQL lowering with declared `$runtime` scalar ordering specialization, non-recursive static-fact and literal-set folding, actor-gate hoisting, actor-first and resource-first reachability walks, native `$N::uuid` and `unnest($N::uuid[])` parameter bindings, storage-variant splitting (`maxStorageVariants`), fixpoint dead-projection pruning, opt-in `defensiveCollation` and `useSearchPath`, and optional rule provenance SQL comments (`sqlComments`).
- d1cd2e6: Added `verdict generate sdk` to compile PostgreSQL policies into typed Go clients for pgx and `database/sql`. Added `verdict generate sdk --check` to detect when generated files are out of date.

  Changed PostgreSQL filter and `@context` parameters to bind typed arrays via `unnest`, so the same SQL statement handles different row counts.

- fa28a7f: Added `"timestamptz:s"` and `"timestamptz:ms"` physical column mappings to PostgreSQL `@table(...)` declarations so rules can compare native `timestamptz` columns as Unix epoch seconds or milliseconds while keeping B-tree indexes usable and verifying `timestamptz` columns in `verifyTables()`.
- a4eae08: Added `@where(...)` filters to PostgreSQL and SQLite table mappings. Policies can now select rows by comparing columns with null, scalar literals, or policy constants. Added PostgreSQL `varchar` support for string and identity columns.

### Patch Changes

- e262594: Improved PostgreSQL authorization filters generated by `client.sql.exists`. For nonrecursive rules, Verdict now uses `IN` so PostgreSQL can plan a semi-join and check permissions across many rows at once. Added `strategy: "correlated"` to request a correlated `EXISTS` filter.

  Fixed action filtering through rules with comparisons and wildcard deny rules that could prevent enumeration.

## 0.3.0-alpha.1

### Minor Changes

- dd1dd59: Renamed `client.sql.exists` to `client.sql.isAuthorized` and `client.sql.enumerate` to `client.sql.authorizedIds` (leaving `client.enumerate` unchanged), replaced `strategy` with `{ correlated, traversal }`, and added two-column outer actor and resource correlation (`column(...)` in both slots). Update callers of `client.sql.exists(...)` and `client.sql.enumerate(...)` to `client.sql.isAuthorized(...)` and `client.sql.authorizedIds(...)`.
- 5821354: Optimized Datalog IR specialization and PostgreSQL SQL lowering with declared `$runtime` scalar ordering specialization, non-recursive static-fact and literal-set folding, actor-gate hoisting, actor-first and resource-first reachability walks, native `$N::uuid` and `unnest($N::uuid[])` parameter bindings, storage-variant splitting (`maxStorageVariants`), fixpoint dead-projection pruning, opt-in `defensiveCollation` and `useSearchPath`, and optional rule provenance SQL comments (`sqlComments`).
- fa28a7f: Added `"timestamptz:s"` and `"timestamptz:ms"` physical column mappings to PostgreSQL `@table(...)` declarations so rules can compare native `timestamptz` columns as Unix epoch seconds or milliseconds while keeping B-tree indexes usable and verifying `timestamptz` columns in `verifyTables()`.

## 0.3.0-alpha.0

### Minor Changes

- d1cd2e6: Added `verdict generate sdk` to compile PostgreSQL policies into typed Go clients for pgx and `database/sql`. Added `verdict generate sdk --check` to detect when generated files are out of date.

  Changed PostgreSQL filter and `@context` parameters to bind typed arrays via `unnest`, so the same SQL statement handles different row counts.

- a4eae08: Added `@where(...)` filters to PostgreSQL and SQLite table mappings. Policies can now select rows by comparing columns with null, scalar literals, or policy constants. Added PostgreSQL `varchar` support for string and identity columns.

### Patch Changes

- e262594: Improved PostgreSQL authorization filters generated by `client.sql.exists`. For nonrecursive rules, Verdict now uses `IN` so PostgreSQL can plan a semi-join and check permissions across many rows at once. Added `strategy: "correlated"` to request a correlated `EXISTS` filter.

  Fixed action filtering through rules with comparisons and wildcard deny rules that could prevent enumeration.

## 0.2.0

### Minor Changes

- 9ec1db9: Added typed runtime input declarations (`declare $name: type;`), inlined scalar constants (`const $name = value;`), and scoped script assignments (`let $name = value;`) across policies, scripts, tests, and tooling.

  Policies must now declare each runtime input (such as `declare $now: int;`) before using `$name` in rules, and continue supplying its value through `runtimeBindings`. Fixed constants defined with `const $name = value;` are inlined during compilation, and evaluation and SQL compilation reject attempts to override them in `runtimeBindings` with `runtime-constant-override`.

  Scripts and inline tests can bind and update declared inputs in source order with `let $name = value;`, with query blocks inheriting and restoring enclosing bindings and test blocks staying isolated. Updated the formatter, Tree-sitter grammar, editor diagnostics, and CLI validation to format and validate scalar declarations, constants, and assignments, treating a top-level `let` as script mode when no `@database` header or explicit mode is set.

### Patch Changes

- d6a77d6: Added anonymous `_` wildcards, type-qualified wildcards (such as `_: Document` and `_: string`), and underscore-prefixed variable names (such as `_action` and `_resource`) in rule heads and body predicates.

  Updated the formatter, Tree-sitter grammar, and editor/CLI diagnostics to preserve wildcards and underscore-prefixed names, suppress `singleton-variable` and `unsafe-head-variable` for intentionally unused bindings, and warn with `used-underscore-variable` when an underscore-prefixed variable is referenced elsewhere in the rule.
