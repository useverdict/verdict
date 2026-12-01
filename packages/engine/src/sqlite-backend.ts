import { createSqliteProgramEvaluation, createSqliteProgramEvaluationAsync } from "./sql-engine.js";
import type { Backend } from "./engine.js";
import type {
  ProgramEvaluator,
  ProgramEvaluatorAsync,
  RuntimeOptions,
} from "./evaluation/program-types.js";
import type { SQLiteAdapter } from "./store/adapter.js";
import type { SqlAdapterAsync } from "./store/adapter-async.js";
import { selectSqliteConnection } from "./store/adapter.js";
import { selectSqliteConnectionAsync } from "./store/adapter-async.js";
import { SqliteSplitFactStore } from "./store/sqlite-split.js";
import { SqliteFactStore } from "./store/sqlite.js";
import { SqliteSplitFactStoreAsync } from "./store/sqlite-split-async.js";
import { SqliteFactStoreAsync } from "./store/sqlite-async.js";
import type { ProgramDefinition } from "./public-contract.js";
import { EngineError } from "./errors.js";

export type SqliteBackend<Store = SqliteSplitFactStore> = Backend<ProgramEvaluator, Store>;
export type SqliteBackendAsync<Store = SqliteSplitFactStoreAsync> = Backend<
  ProgramEvaluatorAsync,
  Store
>;

/** Borrowed adapter and optional store that must match the selected SQLite layout. */
export type SqliteBackendOptions<Store, A extends SQLiteAdapter = SQLiteAdapter> = {
  readonly adapter: A;
  readonly store?: Store;
};
export type SqliteBackendAsyncOptions<Store, A extends SqlAdapterAsync = SqlAdapterAsync> = {
  readonly adapter: A;
  readonly store?: Store;
};

/**
 * Assembles synchronous SQLite evaluation and a matching store; split is the default.
 * @param options Borrowed adapter, physical layout choice, and optional existing matching store.
 * @returns A writable backend bound to that adapter for its lifetime; does not close it.
 */
export function createSqliteBackend<A extends SQLiteAdapter>(
  options: SqliteBackendOptions<SqliteSplitFactStore<A>, A> & { readonly layout?: "split" },
): SqliteBackend<SqliteSplitFactStore<A>>;
export function createSqliteBackend<A extends SQLiteAdapter>(
  options: SqliteBackendOptions<SqliteFactStore<A>, A> & { readonly layout: "unified" },
): SqliteBackend<SqliteFactStore<A>>;
export function createSqliteBackend<A extends SQLiteAdapter>(
  options: SqliteBackendOptions<SqliteSplitFactStore<A> | SqliteFactStore<A>, A> & {
    readonly layout: "split" | "unified";
  },
): SqliteBackend<SqliteSplitFactStore<A> | SqliteFactStore<A>>;
export function createSqliteBackend<A extends SQLiteAdapter>(
  options: SqliteBackendOptions<SqliteSplitFactStore<A> | SqliteFactStore<A>, A> & {
    readonly layout?: "split" | "unified";
  },
): SqliteBackend<SqliteSplitFactStore<A> | SqliteFactStore<A>> {
  const adapter = selectSqliteConnection(options.adapter);
  const layout = options.layout ?? "split";
  const store =
    options.store ??
    (layout === "split" ? new SqliteSplitFactStore(adapter) : new SqliteFactStore(adapter));
  validateStore(store, adapter, layout === "split" ? SqliteSplitFactStore : SqliteFactStore);
  const source = {
    adapter,
    getCapabilities: () => store.getCapabilities(),
    acquireOperationLease: store.acquireOperationLease,
  };
  return Object.freeze({
    store,
    evaluator: {
      createProgram: (definition: ProgramDefinition, runtimeOptions?: RuntimeOptions) =>
        createSqliteProgramEvaluation(definition, source, runtimeOptions),
    },
    capabilities: Object.freeze({
      execution: "sync",
      facts: "writable",
      transactions: "connection-only",
    } as const),
  });
}

/**
 * Initializes asynchronous SQLite evaluation and a matching store; split is the default.
 * @param options Borrowed async adapter, layout, and optional already initialized matching store.
 * @returns A writable async backend; adapter lifetime remains with its owner.
 */
export function createSqliteBackendAsync<A extends SqlAdapterAsync>(
  options: SqliteBackendAsyncOptions<SqliteSplitFactStoreAsync<A>, A> & {
    readonly layout?: "split";
  },
): Promise<SqliteBackendAsync<SqliteSplitFactStoreAsync<A>>>;
export function createSqliteBackendAsync<A extends SqlAdapterAsync>(
  options: SqliteBackendAsyncOptions<SqliteFactStoreAsync<A>, A> & { readonly layout: "unified" },
): Promise<SqliteBackendAsync<SqliteFactStoreAsync<A>>>;
export function createSqliteBackendAsync<A extends SqlAdapterAsync>(
  options: SqliteBackendAsyncOptions<SqliteSplitFactStoreAsync<A> | SqliteFactStoreAsync<A>, A> & {
    readonly layout: "split" | "unified";
  },
): Promise<SqliteBackendAsync<SqliteSplitFactStoreAsync<A> | SqliteFactStoreAsync<A>>>;
export async function createSqliteBackendAsync<A extends SqlAdapterAsync>(
  options: SqliteBackendAsyncOptions<SqliteSplitFactStoreAsync<A> | SqliteFactStoreAsync<A>, A> & {
    readonly layout?: "split" | "unified";
  },
): Promise<SqliteBackendAsync<SqliteSplitFactStoreAsync<A> | SqliteFactStoreAsync<A>>> {
  const adapter = await selectSqliteConnectionAsync(options.adapter);
  const layout = options.layout ?? "split";
  const store =
    options.store ??
    (layout === "split"
      ? await SqliteSplitFactStoreAsync.create(adapter)
      : await SqliteFactStoreAsync.create(adapter));
  validateStore(
    store,
    adapter,
    layout === "split" ? SqliteSplitFactStoreAsync : SqliteFactStoreAsync,
  );
  const source = {
    adapter,
    getCapabilities: () => store.getCapabilities(),
    acquireOperationLease: store.acquireOperationLease,
  };
  return Object.freeze({
    store,
    evaluator: {
      createProgram: (definition: ProgramDefinition, runtimeOptions?: RuntimeOptions) =>
        createSqliteProgramEvaluationAsync(definition, source, runtimeOptions),
    },
    capabilities: Object.freeze({
      execution: "async",
      facts: "writable",
      transactions: "connection-only",
    } as const),
  });
}

/** Rejects mismatched connection/layout assembly before any evaluator can access store. */
function validateStore(
  store: { getBackendAdapter(): SQLiteAdapter | SqlAdapterAsync },
  adapter: SQLiteAdapter | SqlAdapterAsync,
  implementation: Function,
): void {
  if (!(store instanceof implementation) || store.getBackendAdapter() !== adapter)
    throw new EngineError(
      "invalid_input",
      "SQLite backend requires a store with the selected layout and adapter.",
      { code: "backend-store-mismatch" },
    );
}
