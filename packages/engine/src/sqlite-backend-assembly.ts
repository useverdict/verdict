import { createSqliteBackend } from "./sqlite-backend.js";
import type { SqliteBackend, SqliteBackendOptions } from "./sqlite-backend.js";
import type { Evaluator } from "./engine.js";
import type { ProgramEvaluator, RuntimeContext } from "./evaluation/program-types.js";
import type { SqliteSplitFactStore } from "./store/sqlite-split.js";

/**
 * Assembles an advanced evaluator using the source established by the matching SQLite factory.
 * @param options Adapter and optional existing split store owned by the composition root.
 * @param createEvaluator Factory required to use the supplied source for planning and execution.
 * @returns A backend retaining the factory-validated store and connection identity.
 */
export function assembleSqliteBackend(
  options: SqliteBackendOptions<SqliteSplitFactStore>,
  createEvaluator: (source: RuntimeContext) => Evaluator<ProgramEvaluator>,
): SqliteBackend {
  const backend = createSqliteBackend(options);
  const source: RuntimeContext = {
    adapter: options.adapter,
    getCapabilities: () => backend.store.getCapabilities(),
    acquireOperationLease: backend.store.acquireOperationLease,
  };
  return Object.freeze({ ...backend, evaluator: createEvaluator(source) });
}
