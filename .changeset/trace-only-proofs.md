---
"@useverdict/engine": minor
"@useverdict/postgres": patch
"@useverdict/sqlite": patch
---

Removed authorization result caches, signed dependency analysis, and maintained closures from the engine.

- Reduced `ProofEvidence` to `{ readonly trace: TraceEvidence }`. The fields `scope`, `invalidation`, `present`, and `absent` were removed.
- Removed `PositiveAuthorizationCache`, `PositiveAuthorizationCacheStats`, `PatternAuthorizationCache`, `PatternAuthorizationCacheStats`, and `buildResultCacheKey`.
- Removed `BoundFactDependency`, `BoundDependencySelection`, `DependencyCacheOptions`, and `DependencyCacheStats`. Engine evaluators dropped `dependencies()` and `dependencyCacheStats()`. PostgreSQL evaluators dropped `dependencies()`.
- Removed `RuntimeOptions.dependencies` and `RuntimeOptions.maintainedClosure`. PostgreSQL and SQLite started using `RuntimeOptions` directly.
- Removed the SQLite fact store methods for building, reconciling, inspecting, and reclaiming maintained closures, along with `StoreCapabilities.maintainedClosures`.
