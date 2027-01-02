# @useverdict/verdict

## 0.4.0-alpha.4

### Minor Changes

- 75cb592: Added data invariant optimizations and proof citations, isolated context overloads and cardinalities, and added invariant audits and context modes to SQL compilation.

### Patch Changes

- 53a0bf6: Mapped queries now specialize rule alternatives and recursive walks for the requested inputs. Authorization checks can reuse a shared source or skip SQL when the policy rules out a match. PostgreSQL preserves the signed minimum when projecting integer resource IDs.

  Generated clients return a constant denial without querying PostgreSQL when the check has no parameters.

- dbf5efc: Use `#key` and `#key:value` on facts and rules, or apply tags to a group with nested `@tag` blocks. The parser and formatter support these tags, pattern deletes and tag-only deletes. Language validation now accepts a host mode for checking database mappings and script statements.

  In scripts and tests, `delete #sync;` removes that tag across all facts. A fact stays visible while another tag or an untagged insert owns it. Bare facts remain removable. All tags are mutable by default, including `#policy` and `#program`. To protect root facts and rules tagged `#_program`, pass `protectedTags: ["_program"]` to `runSource` or `runProgram`. With protection enabled, mutation tags cannot start with an underscore or match a protected tag.

  Use `<`, `<=`, `>`, and `>=` in `@where` filters and the engine’s `WhereExpr` type to compare integers and strings. Managed and test modes retain context declarations and omit physical table mappings. Set `ignoreDatabaseDirectives: true` to accept database directives in managed mode.

  Label declarations, assumptions, verification blocks, tests, and script operations with `name:`. Use `@data_invariant` before a root assumption to validate its fact signatures and include its canonical rule in `describeProgram`.

  Each `delete` accepts at most one tag. A tag-only delete removes that tag from facts and rules. A rule stays active while it has another owner.

  Use `ProgramFactSource`, `ProgramPreparation`, and `PostgresProgramEvaluator` for program inputs and evaluation. The corresponding `Policy` names remain available as deprecated aliases.

- Updated dependencies [b9467f0]
- Updated dependencies [75cb592]
- Updated dependencies [53a0bf6]
- Updated dependencies [b5d6114]
- Updated dependencies [dbf5efc]
  - @useverdict/language@0.5.0-alpha.4
  - @useverdict/engine@0.4.0-alpha.4
  - @useverdict/postgres@0.4.0-alpha.4

## 0.4.0-alpha.3

### Patch Changes

- Updated dependencies [b80d506]
  - @useverdict/engine@0.4.0-alpha.3
  - @useverdict/postgres@0.4.0-alpha.3
  - @useverdict/language@0.5.0-alpha.3

## 0.4.0-alpha.2

### Patch Changes

- Updated dependencies [c5199a9]
  - @useverdict/engine@0.4.0-alpha.2
  - @useverdict/language@0.5.0-alpha.2
  - @useverdict/postgres@0.4.0-alpha.2

## 0.4.0-alpha.1

### Minor Changes

- 5ae2e40: Add `SqlIsAuthorizedOptions.strategy` (`"semi-join"` or `"correlated"`) so callers can select the SQL composition strategy explicitly, and normalize scalar numeric and boolean row values in the ahead-of-time runtime decoder.

### Patch Changes

- Updated dependencies [5ae2e40]
- Updated dependencies [5ae2e40]
- Updated dependencies [1808c13]
  - @useverdict/engine@0.4.0-alpha.1
  - @useverdict/postgres@0.4.0-alpha.1
  - @useverdict/language@0.5.0-alpha.1

## 0.4.0-alpha.0

### Minor Changes

- 54b970d: Added the optional `table` assertion on `column()` for dynamic PostgreSQL `client.sql.isAuthorized` predicates so eligible root checks read directly from the outer row.
- 49dc4c6: Added optional `@primary_key("<col>")` annotations on `@table` declarations, root self-table scan elision for PostgreSQL SQL template inlining, and the `self-table-in-locking-query` lint warning when a locking or mutating statement retains an inner scan of a locked or modified table.

### Patch Changes

- Updated dependencies [54b970d]
- Updated dependencies [49dc4c6]
- Updated dependencies [36681d4]
  - @useverdict/engine@0.4.0-alpha.0
  - @useverdict/postgres@0.4.0-alpha.0
  - @useverdict/language@0.5.0-alpha.0

## 0.3.2

### Patch Changes

- Updated dependencies [a00a522]
- Updated dependencies [8279dab]
- Updated dependencies [3f17dcf]
  - @useverdict/engine@0.3.2
  - @useverdict/postgres@0.3.2
  - @useverdict/language@0.4.0

## 0.3.1

### Patch Changes

- Updated dependencies [f6b2088]
- Updated dependencies [8d84189]
- Updated dependencies [4bff20c]
- Updated dependencies [bf04993]
  - @useverdict/engine@0.3.1
  - @useverdict/postgres@0.3.1
  - @useverdict/language@0.3.1

## 0.3.0

### Minor Changes

- dd1dd59: Renamed `client.sql.exists` to `client.sql.isAuthorized` and `client.sql.enumerate` to `client.sql.authorizedIds` (leaving `client.enumerate` unchanged), replaced `strategy` with `{ correlated, traversal }`, and added two-column outer actor and resource correlation (`column(...)` in both slots). Update callers of `client.sql.exists(...)` and `client.sql.enumerate(...)` to `client.sql.isAuthorized(...)` and `client.sql.authorizedIds(...)`.
- 9f1b67f: Added the compiler-free `@useverdict/verdict/aot` runtime for ahead-of-time generated clients (including single-chunk stateless `filter` execution, 64-bit integer decoding modes, and `verifyTables()`) and optional-peer PostgreSQL ORM adapters at `@useverdict/postgres/drizzle` (`verdictDrizzle`), `@useverdict/postgres/kysely` (`verdictKysely`), and `@useverdict/postgres/prisma` (`verdictPrisma`).
- 5821354: Optimized Datalog IR specialization and PostgreSQL SQL lowering with declared `$runtime` scalar ordering specialization, non-recursive static-fact and literal-set folding, actor-gate hoisting, actor-first and resource-first reachability walks, native `$N::uuid` and `unnest($N::uuid[])` parameter bindings, storage-variant splitting (`maxStorageVariants`), fixpoint dead-projection pruning, opt-in `defensiveCollation` and `useSearchPath`, and optional rule provenance SQL comments (`sqlComments`).
- d5a3dc4: Added `@useverdict/verdict/sqlgen` (`createSqlGenerator`, `formatSql`) and symbolic static PostgreSQL compilation in `@useverdict/postgres/compile` to expand `verdict.is_authorized(...)`, `verdict.authorized_ids(...)`, and `verdict.filter_ids(...)` inside SQL templates and check enclosing queries with seven configurable host-SQL composition diagnostics.
- a4eae08: Added `@where(...)` filters to PostgreSQL and SQLite table mappings. Policies can now select rows by comparing columns with null, scalar literals, or policy constants. Added PostgreSQL `varchar` support for string and identity columns.

### Patch Changes

- d1cd2e6: Added `verdict generate sdk` to compile PostgreSQL policies into typed Go clients for pgx and `database/sql`. Added `verdict generate sdk --check` to detect when generated files are out of date.

  Changed PostgreSQL filter and `@context` parameters to bind typed arrays via `unnest`, so the same SQL statement handles different row counts.

- e262594: Improved PostgreSQL authorization filters generated by `client.sql.exists`. For nonrecursive rules, Verdict now uses `IN` so PostgreSQL can plan a semi-join and check permissions across many rows at once. Added `strategy: "correlated"` to request a correlated `EXISTS` filter.

  Fixed action filtering through rules with comparisons and wildcard deny rules that could prevent enumeration.

- Updated dependencies [dd1dd59]
- Updated dependencies [9f1b67f]
- Updated dependencies [5821354]
- Updated dependencies [d1cd2e6]
- Updated dependencies [e262594]
- Updated dependencies [fa9bd6d]
- Updated dependencies [d5a3dc4]
- Updated dependencies [fa28a7f]
- Updated dependencies [a4eae08]
  - @useverdict/engine@0.3.0
  - @useverdict/postgres@0.3.0
  - @useverdict/language@0.3.0

## 0.3.0-alpha.1

### Minor Changes

- dd1dd59: Renamed `client.sql.exists` to `client.sql.isAuthorized` and `client.sql.enumerate` to `client.sql.authorizedIds` (leaving `client.enumerate` unchanged), replaced `strategy` with `{ correlated, traversal }`, and added two-column outer actor and resource correlation (`column(...)` in both slots). Update callers of `client.sql.exists(...)` and `client.sql.enumerate(...)` to `client.sql.isAuthorized(...)` and `client.sql.authorizedIds(...)`.
- 9f1b67f: Added the compiler-free `@useverdict/verdict/aot` runtime for ahead-of-time generated clients (including single-chunk stateless `filter` execution, 64-bit integer decoding modes, and `verifyTables()`) and optional-peer PostgreSQL ORM adapters at `@useverdict/postgres/drizzle` (`verdictDrizzle`), `@useverdict/postgres/kysely` (`verdictKysely`), and `@useverdict/postgres/prisma` (`verdictPrisma`).
- 5821354: Optimized Datalog IR specialization and PostgreSQL SQL lowering with declared `$runtime` scalar ordering specialization, non-recursive static-fact and literal-set folding, actor-gate hoisting, actor-first and resource-first reachability walks, native `$N::uuid` and `unnest($N::uuid[])` parameter bindings, storage-variant splitting (`maxStorageVariants`), fixpoint dead-projection pruning, opt-in `defensiveCollation` and `useSearchPath`, and optional rule provenance SQL comments (`sqlComments`).
- d5a3dc4: Added `@useverdict/verdict/sqlgen` (`createSqlGenerator`, `formatSql`) and symbolic static PostgreSQL compilation in `@useverdict/postgres/compile` to expand `verdict.is_authorized(...)`, `verdict.authorized_ids(...)`, and `verdict.filter_ids(...)` inside SQL templates and check enclosing queries with seven configurable host-SQL composition diagnostics.

### Patch Changes

- Updated dependencies [dd1dd59]
- Updated dependencies [9f1b67f]
- Updated dependencies [5821354]
- Updated dependencies [fa9bd6d]
- Updated dependencies [d5a3dc4]
- Updated dependencies [fa28a7f]
  - @useverdict/engine@0.3.0-alpha.1
  - @useverdict/postgres@0.3.0-alpha.1
  - @useverdict/language@0.3.0-alpha.1

## 0.3.0-alpha.0

### Minor Changes

- a4eae08: Added `@where(...)` filters to PostgreSQL and SQLite table mappings. Policies can now select rows by comparing columns with null, scalar literals, or policy constants. Added PostgreSQL `varchar` support for string and identity columns.

### Patch Changes

- d1cd2e6: Added `verdict generate sdk` to compile PostgreSQL policies into typed Go clients for pgx and `database/sql`. Added `verdict generate sdk --check` to detect when generated files are out of date.

  Changed PostgreSQL filter and `@context` parameters to bind typed arrays via `unnest`, so the same SQL statement handles different row counts.

- e262594: Improved PostgreSQL authorization filters generated by `client.sql.exists`. For nonrecursive rules, Verdict now uses `IN` so PostgreSQL can plan a semi-join and check permissions across many rows at once. Added `strategy: "correlated"` to request a correlated `EXISTS` filter.

  Fixed action filtering through rules with comparisons and wildcard deny rules that could prevent enumeration.

- Updated dependencies [d1cd2e6]
- Updated dependencies [e262594]
- Updated dependencies [a4eae08]
  - @useverdict/engine@0.3.0-alpha.0
  - @useverdict/language@0.3.0-alpha.0
  - @useverdict/postgres@0.3.0-alpha.0

## 0.2.0

### Minor Changes

- 9ec1db9: Added typed runtime input declarations (`declare $name: type;`), inlined scalar constants (`const $name = value;`), and scoped script assignments (`let $name = value;`) across policies, scripts, tests, and tooling.

  Policies must now declare each runtime input (such as `declare $now: int;`) before using `$name` in rules, and continue supplying its value through `runtimeBindings`. Fixed constants defined with `const $name = value;` are inlined during compilation, and evaluation and SQL compilation reject attempts to override them in `runtimeBindings` with `runtime-constant-override`.

  Scripts and inline tests can bind and update declared inputs in source order with `let $name = value;`, with query blocks inheriting and restoring enclosing bindings and test blocks staying isolated. Updated the formatter, Tree-sitter grammar, editor diagnostics, and CLI validation to format and validate scalar declarations, constants, and assignments, treating a top-level `let` as script mode when no `@database` header or explicit mode is set.

- b7b5528: Replaced the `profile=` option in `// @verdict:validate` comments with `@profile("authorization")` and `@profile("general")` file headers. Added an `invalid-validation-directive` error for the removed option and a `profile-mismatch` error when a host option or CLI `--profile` flag conflicts with the file header.

  Added support for `authorize(subject, action, resource)` in authorization scripts and tests. An explicit deny takes precedence over an allow. General scripts can define their own `authorize` rules.

  Added support for profile declarations in the formatter, editor diagnostics, and Tree-sitter grammar.

### Patch Changes

- Updated dependencies [d6a77d6]
- Updated dependencies [9ec1db9]
- Updated dependencies [b7b5528]
  - @useverdict/engine@0.2.0
  - @useverdict/language@0.2.0
  - @useverdict/postgres@0.2.0
