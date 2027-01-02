# @useverdict/sqlite

## 0.4.0-alpha.4

### Minor Changes

- 75cb592: Added data invariant optimizations and proof citations, isolated context overloads and cardinalities, and added invariant audits and context modes to SQL compilation.

### Patch Changes

- Updated dependencies [75cb592]
- Updated dependencies [53a0bf6]
- Updated dependencies [b5d6114]
- Updated dependencies [dbf5efc]
  - @useverdict/engine@0.4.0-alpha.4

## 0.3.3-alpha.3

### Patch Changes

- b80d506: Removed authorization result caches, signed dependency analysis, and maintained closures from the engine.
  - Reduced `ProofEvidence` to `{ readonly trace: TraceEvidence }`. The fields `scope`, `invalidation`, `present`, and `absent` were removed.
  - Removed `PositiveAuthorizationCache`, `PositiveAuthorizationCacheStats`, `PatternAuthorizationCache`, `PatternAuthorizationCacheStats`, and `buildResultCacheKey`.
  - Removed `BoundFactDependency`, `BoundDependencySelection`, `DependencyCacheOptions`, and `DependencyCacheStats`. Engine evaluators dropped `dependencies()` and `dependencyCacheStats()`. PostgreSQL evaluators dropped `dependencies()`.
  - Removed `RuntimeOptions.dependencies` and `RuntimeOptions.maintainedClosure`. PostgreSQL and SQLite started using `RuntimeOptions` directly.
  - Removed the SQLite fact store methods for building, reconciling, inspecting, and reclaiming maintained closures, along with `StoreCapabilities.maintainedClosures`.

- Updated dependencies [b80d506]
  - @useverdict/engine@0.4.0-alpha.3

## 0.3.3-alpha.2

### Patch Changes

- Updated dependencies [c5199a9]
  - @useverdict/engine@0.4.0-alpha.2

## 0.3.3-alpha.1

### Patch Changes

- 5ae2e40: Preserve `@table` source metadata, including `@primary_key`, in SQLite source definitions so generated authorization queries can reuse an outer table row instead of adding a redundant self-join.
- Updated dependencies [5ae2e40]
- Updated dependencies [1808c13]
  - @useverdict/engine@0.4.0-alpha.1

## 0.3.3-alpha.0

### Patch Changes

- Updated dependencies [54b970d]
- Updated dependencies [49dc4c6]
  - @useverdict/engine@0.4.0-alpha.0

## 0.3.2

### Patch Changes

- Updated dependencies [a00a522]
- Updated dependencies [8279dab]
  - @useverdict/engine@0.3.2

## 0.3.1

### Patch Changes

- bf04993: Fixed exact 64-bit integer comparisons with runtime bindings in SQLite and supported SQL composition for comparisons whose operands are known to be scalar values.
- Updated dependencies [f6b2088]
- Updated dependencies [bf04993]
  - @useverdict/engine@0.3.1

## 0.3.0

### Minor Changes

- dd1dd59: Renamed `client.sql.exists` to `client.sql.isAuthorized` and `client.sql.enumerate` to `client.sql.authorizedIds` (leaving `client.enumerate` unchanged), replaced `strategy` with `{ correlated, traversal }`, and added two-column outer actor and resource correlation (`column(...)` in both slots). Update callers of `client.sql.exists(...)` and `client.sql.enumerate(...)` to `client.sql.isAuthorized(...)` and `client.sql.authorizedIds(...)`.
- a4eae08: Added `@where(...)` filters to PostgreSQL and SQLite table mappings. Policies can now select rows by comparing columns with null, scalar literals, or policy constants. Added PostgreSQL `varchar` support for string and identity columns.

### Patch Changes

- Updated dependencies [dd1dd59]
- Updated dependencies [5821354]
- Updated dependencies [d1cd2e6]
- Updated dependencies [e262594]
- Updated dependencies [fa28a7f]
- Updated dependencies [a4eae08]
  - @useverdict/engine@0.3.0

## 0.3.0-alpha.1

### Minor Changes

- dd1dd59: Renamed `client.sql.exists` to `client.sql.isAuthorized` and `client.sql.enumerate` to `client.sql.authorizedIds` (leaving `client.enumerate` unchanged), replaced `strategy` with `{ correlated, traversal }`, and added two-column outer actor and resource correlation (`column(...)` in both slots). Update callers of `client.sql.exists(...)` and `client.sql.enumerate(...)` to `client.sql.isAuthorized(...)` and `client.sql.authorizedIds(...)`.

### Patch Changes

- Updated dependencies [dd1dd59]
- Updated dependencies [5821354]
- Updated dependencies [fa28a7f]
  - @useverdict/engine@0.3.0-alpha.1

## 0.3.0-alpha.0

### Minor Changes

- a4eae08: Added `@where(...)` filters to PostgreSQL and SQLite table mappings. Policies can now select rows by comparing columns with null, scalar literals, or policy constants. Added PostgreSQL `varchar` support for string and identity columns.

### Patch Changes

- Updated dependencies [d1cd2e6]
- Updated dependencies [e262594]
- Updated dependencies [a4eae08]
  - @useverdict/engine@0.3.0-alpha.0

## 0.2.0

### Minor Changes

- 9ec1db9: Added typed runtime input declarations (`declare $name: type;`), inlined scalar constants (`const $name = value;`), and scoped script assignments (`let $name = value;`) across policies, scripts, tests, and tooling.

  Policies must now declare each runtime input (such as `declare $now: int;`) before using `$name` in rules, and continue supplying its value through `runtimeBindings`. Fixed constants defined with `const $name = value;` are inlined during compilation, and evaluation and SQL compilation reject attempts to override them in `runtimeBindings` with `runtime-constant-override`.

  Scripts and inline tests can bind and update declared inputs in source order with `let $name = value;`, with query blocks inheriting and restoring enclosing bindings and test blocks staying isolated. Updated the formatter, Tree-sitter grammar, editor diagnostics, and CLI validation to format and validate scalar declarations, constants, and assignments, treating a top-level `let` as script mode when no `@database` header or explicit mode is set.

### Patch Changes

- Updated dependencies [d6a77d6]
- Updated dependencies [9ec1db9]
  - @useverdict/engine@0.2.0
