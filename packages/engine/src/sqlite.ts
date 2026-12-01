// Node.js-only entry point for NodeSqliteAdapter. Import from
// "@useverdict/engine/sqlite" in Node environments to get the adapter.
// Do not import this in environments that do not support node:sqlite.
//
// SqliteFactStore and SqliteSplitFactStore are exported from the main
// "@useverdict/engine" entry point (they are adapter-agnostic and safe to use
// in any environment that provides a SQLiteAdapter).
export { NodeSqliteAdapter, createNodeAdapter } from "./store/node-adapter.js";
