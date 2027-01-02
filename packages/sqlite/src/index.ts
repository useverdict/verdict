import type {
  EncodedComponent,
  SqlValue,
  SqlitePhysicalType,
  SqlCompositionRequest,
  SqlFragment,
  StoreCapabilities,
} from "@useverdict/engine/internal";
import type { ProgramDefinition } from "@useverdict/engine";
import type {
  Backend,
  ProgramRuntime,
  RuntimeOptions,
  SqliteProgramEvaluationAsync,
} from "@useverdict/engine";
import {
  createSqliteProgramEvaluation,
  compileSqlComposition,
  createSqliteProgramPreparation,
  readCapabilities,
  createSqliteProgramEvaluationAsync,
} from "@useverdict/engine/internal";
import type { SqliteSource, SqliteSourceAsync, SqliteFactSource } from "./source.js";
export { createSqliteSource, createSqliteSourceAsync, SqliteSourceError } from "./source.js";
export type {
  SqliteTerm,
  SqliteFactSource,
  SqliteAdapter,
  SqliteAdapterAsync,
  SqliteSource,
  SqliteSourceAsync,
} from "./source.js";

/**
 * Assembles default synchronous evaluation over a captured, connection-bound SQLite source.
 * @param source Mappings and execution owned by the caller; no store is initialized.
 * @returns A read-only backend. Alternative roots compose an evaluator directly against source.
 */
export function createSqliteBackend<S extends SqliteSource>(
  source: S,
): Backend<
  ProgramRuntime &
    SqliteCompositionProgram & {
      /**
       * Checks tables and views declared with `@table(...)` for existence, declared
       * column types, and read access using `SELECT ... LIMIT 0`.
       * @throws {TableVerificationError} If any check reports a mismatch.
       */
      verifyTables(): void;
      withSnapshot<T>(operation: () => T): T;
    },
  S,
  RuntimeOptions,
  "read-only"
> {
  return Object.freeze({
    source,
    evaluator: {
      createProgram: (definition, options) =>
        Object.assign(createSqliteProgramEvaluation(definition, source, options), {
          ...compositionProgram(definition, options, source.sources, readCapabilities(source)),
          verifyTables: () => source.verifyTables(),
          withSnapshot<T>(operation: () => T): T {
            if (
              !("transaction" in source.adapter) ||
              typeof source.adapter.transaction !== "function"
            )
              return operation();
            let result: T;
            source.adapter.transaction(() => {
              result = operation();
            });
            return result!;
          },
        }),
    },
    capabilities: Object.freeze({
      execution: "sync",
      facts: "read-only",
      transactions: "caller-owned",
    } as const),
  });
}

/**
 * Assembles default asynchronous evaluation over one captured SQLite source.
 * @param source Caller-owned async execution with immutable mapping capabilities.
 * @returns A read-only backend retaining the source's native connection ownership.
 */
export function createSqliteBackendAsync<S extends SqliteSourceAsync>(
  source: S,
): Backend<
  SqliteProgramEvaluationAsync &
    SqliteCompositionProgram & {
      /**
       * Checks tables and views declared with `@table(...)` for existence, declared
       * column types, and read access using `SELECT ... LIMIT 0`.
       * @throws {TableVerificationError} If any check reports a mismatch.
       */
      verifyTables(): Promise<void>;
      withSnapshot<T>(operation: () => Promise<T> | T): Promise<T>;
    },
  S,
  RuntimeOptions,
  "read-only"
> {
  return Object.freeze({
    source,
    evaluator: {
      createProgram: (definition, options) =>
        Object.assign(createSqliteProgramEvaluationAsync(definition, source, options), {
          ...compositionProgram(
            definition,
            options,
            source.sources,
            source.compilationCapabilities,
          ),
          verifyTables: () => source.verifyTables(),
          async withSnapshot<T>(operation: () => Promise<T> | T): Promise<T> {
            return source.adapter.transaction
              ? source.adapter.transaction(async () => operation())
              : operation();
          },
        }),
    },
    capabilities: Object.freeze({
      execution: "async",
      facts: "read-only",
      transactions: "caller-owned",
    } as const),
  });
}

export { TableVerificationError } from "@useverdict/engine";
export type { TableMismatchIssue } from "@useverdict/engine";

export type SqliteCompositionProgram = {
  compileSql(
    request: SqlCompositionRequest<SqlitePhysicalType>,
  ): SqlFragment<SqlitePhysicalType, "sqlite", SqlValue, EncodedComponent>;
};

/** Use captured Direct capabilities for synchronous compilation on either execution adapter. */
function compositionProgram(
  definition: ProgramDefinition,
  options: RuntimeOptions | undefined,
  sources: readonly SqliteFactSource[],
  capabilities: StoreCapabilities,
): SqliteCompositionProgram {
  const mappings = sources.flatMap(({ terms }) =>
    terms.map(({ type }) => ({
      type,
      physicalType: (type.kind === "identity" || type.valueType === "string"
        ? "text"
        : type.valueType === "number"
          ? "integer"
          : "boolean") as SqlitePhysicalType,
    })),
  );
  const hasMappedAllow = sources.some(
    ({ predicate, terms }) => predicate === "allow" && terms.length === 3,
  );
  const captured = {
    ...definition,
    runtimeConstants: definition.runtimeConstants && [...definition.runtimeConstants],
  };
  let preparation: ReturnType<typeof createSqliteProgramPreparation> | undefined;
  return {
    compileSql: (request) =>
      compileSqlComposition(
        (preparation ??= createSqliteProgramPreparation(captured, options)),
        capabilities,
        "sqlite",
        request,
        mappings,
        hasMappedAllow,
      ),
  };
}
