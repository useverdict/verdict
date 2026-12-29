---
"@useverdict/engine": minor
---

Replace the internal query compiler with a Clause IR and `SqlPlan` pipeline and a direct SQLite SQL emitter (`emitSqlite`), preserving `@primary_key` outer-row reuse in SQL composition. Query and SQL preparation caches remain active with updated producer and strategy identities that include ordered context type shapes.

**Migration note (`@useverdict/engine/internal`):** Removed legacy internal planner exports (`ProgramPlan`, `SemanticPlan`, `RelationalPlan`, `lowerRelational`, `renderSqlite`, and related types) in favor of `ClauseProgram`, `PreparedQuery`, `specializeClauses`, `buildSqlPlan`, `emitSqlite`, and `createSqliteLowering`. Top-level exports from `@useverdict/engine` remain backward compatible.
