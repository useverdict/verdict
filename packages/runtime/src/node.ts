import {
  COMPACT_FACT_ROW_PROJECTION,
  createEvaluationTermCodec,
  decodeCompactFact,
  createSqliteEngine,
} from "@useverdict/engine";
import { NodeSqliteAdapter } from "@useverdict/engine/sqlite";
import { parseAndCompileScript, type ValidationProfile } from "@useverdict/language";
import { executeProgram, executeTests } from "./index.js";
import type { ExecutionOptions, RunResult, TestReport, RuntimeScope } from "./index.js";

/**
 * Compile and execute a standalone file's source against a fresh in-memory SQLite store.
 * @param source Complete Verdict script source; no project configuration is inferred.
 * @param options Host profile and optional protected root tags.
 * @returns Ordered results with native JavaScript integer values; use stringifyValues for JSON.
 * @throws Source diagnostics or evaluation failures. The database closes on every exit path.
 */
export function runSource(
  source: string,
  options?: ExecutionOptions & { profile?: ValidationProfile },
): RunResult {
  const program = parseAndCompileScript(source, options);
  const scope = openScope();
  try {
    return executeProgram(program, scope.dependencies, options);
  } finally {
    scope.close();
  }
}

/**
 * Run isolated inline tests through the same core scope executor as ordinary scripts.
 * @param source Complete file; root imperative statements are validated but never executed.
 * @param options Host profile and optional protected root tags.
 * @returns All test outcomes with source locations and full predicate-set diagnostics.
 */
export function testSource(
  source: string,
  options?: ExecutionOptions & { profile?: ValidationProfile },
): TestReport {
  return executeTests(parseAndCompileScript(source, options), openScope, options);
}

/** Construct matching SQLite dependencies and transfer their lifetime to a scope disposer. */
function openScope(): RuntimeScope {
  const adapter = new NodeSqliteAdapter();
  try {
    const dependencies = createSqliteEngine({ adapter });
    return {
      dependencies: {
        ...dependencies,
        fork: () => {
          const child = openScope();
          try {
            dependencies.store.transaction(() => {
              const codec = createEvaluationTermCodec(
                dependencies.store.getIdentityCodecSnapshot(),
              );
              const rows = adapter.query(`SELECT ${COMPACT_FACT_ROW_PROJECTION} FROM facts`);
              child.dependencies.store.batch(
                rows.map((row) => decodeCompactFact(row, codec)),
                [],
              );
            });
            return child;
          } catch (error) {
            child.close();
            throw error;
          }
        },
      },
      close: () => adapter.close(),
    };
  } catch (error) {
    adapter.close();
    throw error;
  }
}
