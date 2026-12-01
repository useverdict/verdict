import type { SQLiteAdapter } from "./store/adapter.js";
import type { SqlAdapterAsync } from "./store/adapter-async.js";
import { createEngine } from "./engine.js";
import type { Engine } from "./engine.js";
import { createSqliteBackend, createSqliteBackendAsync } from "./sqlite-backend.js";
import type { SqliteBackendOptions, SqliteBackendAsyncOptions } from "./sqlite-backend.js";
import type { ProgramEvaluator, ProgramEvaluatorAsync } from "./evaluation/program-types.js";
import type { SqliteSplitFactStore } from "./store/sqlite-split.js";
import type { SqliteFactStore } from "./store/sqlite.js";
import type { SqliteSplitFactStoreAsync } from "./store/sqlite-split-async.js";
import type { SqliteFactStoreAsync } from "./store/sqlite-async.js";

/**
 * Creates a synchronous SQLite engine; split storage is the default.
 * @param options Borrowed adapter, layout, and optional existing matching store.
 * @returns An engine with live facts; neither closes the adapter nor writes static facts.
 */
export function createSqliteEngine<A extends SQLiteAdapter>(
  options: SqliteBackendOptions<SqliteSplitFactStore<A>, A> & { readonly layout?: "split" },
): Engine<ProgramEvaluator, SqliteSplitFactStore<A>>;
export function createSqliteEngine<A extends SQLiteAdapter>(
  options: SqliteBackendOptions<SqliteFactStore<A>, A> & { readonly layout: "unified" },
): Engine<ProgramEvaluator, SqliteFactStore<A>>;
export function createSqliteEngine<A extends SQLiteAdapter>(
  options: SqliteBackendOptions<SqliteSplitFactStore<A> | SqliteFactStore<A>, A> & {
    readonly layout: "split" | "unified";
  },
): Engine<ProgramEvaluator, SqliteSplitFactStore<A> | SqliteFactStore<A>>;
export function createSqliteEngine<A extends SQLiteAdapter>(
  options: SqliteBackendOptions<SqliteSplitFactStore<A> | SqliteFactStore<A>, A> & {
    readonly layout?: "split" | "unified";
  },
): Engine<ProgramEvaluator, SqliteSplitFactStore<A> | SqliteFactStore<A>> {
  return createEngine(createSqliteBackend({ ...options, layout: options.layout ?? "split" }));
}

/**
 * Initializes an asynchronous SQLite engine; split storage is the default.
 * @param options Borrowed async adapter, layout, and optional initialized matching store.
 * @returns An engine with promise-based operations; program activation remains explicit.
 */
export function createSqliteEngineAsync<A extends SqlAdapterAsync>(
  options: SqliteBackendAsyncOptions<SqliteSplitFactStoreAsync<A>, A> & {
    readonly layout?: "split";
  },
): Promise<Engine<ProgramEvaluatorAsync, SqliteSplitFactStoreAsync<A>>>;
export function createSqliteEngineAsync<A extends SqlAdapterAsync>(
  options: SqliteBackendAsyncOptions<SqliteFactStoreAsync<A>, A> & { readonly layout: "unified" },
): Promise<Engine<ProgramEvaluatorAsync, SqliteFactStoreAsync<A>>>;
export function createSqliteEngineAsync<A extends SqlAdapterAsync>(
  options: SqliteBackendAsyncOptions<SqliteSplitFactStoreAsync<A> | SqliteFactStoreAsync<A>, A> & {
    readonly layout: "split" | "unified";
  },
): Promise<Engine<ProgramEvaluatorAsync, SqliteSplitFactStoreAsync<A> | SqliteFactStoreAsync<A>>>;
export async function createSqliteEngineAsync<A extends SqlAdapterAsync>(
  options: SqliteBackendAsyncOptions<SqliteSplitFactStoreAsync<A> | SqliteFactStoreAsync<A>, A> & {
    readonly layout?: "split" | "unified";
  },
): Promise<Engine<ProgramEvaluatorAsync, SqliteSplitFactStoreAsync<A> | SqliteFactStoreAsync<A>>> {
  return createEngine(
    await createSqliteBackendAsync({ ...options, layout: options.layout ?? "split" }),
  );
}
