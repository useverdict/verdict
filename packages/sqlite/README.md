# `@useverdict/sqlite`

SQLite backend and `node:sqlite` adapter for [`@useverdict/verdict`](https://github.com/useverdict/verdict/tree/main/packages/verdict#readme). Evaluates Verdict policies over existing SQLite tables and views inside your `DatabaseSync` connection or a custom async SQLite driver.

## Installation

```sh
npm install @useverdict/verdict @useverdict/sqlite
npm install -D @useverdict/cli
```

Requires Node.js 24 or later for `@useverdict/sqlite/node`.

## Usage (`node:sqlite`)

Create `verdict.gen.yaml` with a program that declares `@database("sqlite")`:

```yaml
version: 1
policy: policy.vd
catalog: verdict.catalog.json
```

Run `npx verdict generate`. The JSON file lists the tables and columns that supply facts. Pass the array as `sources` when creating the SQLite source.

```ts
import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { column, createClient, identity } from "@useverdict/verdict";
import { createSqliteBackend, createSqliteSource, type SqliteFactSource } from "@useverdict/sqlite";
import { createNodeSqliteAdapter } from "@useverdict/sqlite/node";
import generatedSources from "./verdict.catalog.json" with { type: "json" };

const sources = generatedSources as readonly SqliteFactSource[];

const db = new DatabaseSync("app.db");

const client = createClient({
  program: readFileSync("policy.vd", "utf8"),
  profile: "authorization",
  backend: createSqliteBackend(
    createSqliteSource({ adapter: createNodeSqliteAdapter(db), sources }),
  ),
});

client.verifyTables();
const allowed = client.authorize(
  identity("User", "alice"),
  "read",
  identity("Document", "handbook"),
);

const auth = client.sql.isAuthorized(
  identity("User", "alice"),
  "read",
  column("documents.id", "Document"),
);
const rows = db
  .prepare(`SELECT id, title FROM documents WHERE ${auth.sql} ORDER BY id LIMIT 50`)
  .all(...auth.parameters);
```

See the [root README](https://github.com/useverdict/verdict#readme) for policy authoring and CLI usage.

## Synchronous and asynchronous sources

| Export                                                 | Usage                                                                           |
| :----------------------------------------------------- | :------------------------------------------------------------------------------ |
| `createSqliteSource` + `createSqliteBackend`           | Synchronous execution over `SqliteAdapter` (such as `createNodeSqliteAdapter`). |
| `createSqliteSourceAsync` + `createSqliteBackendAsync` | Promise-based execution over a custom `SqliteAdapterAsync`.                     |

## Supported column types

| `@table` type | Compatible Verdict type                   | SQLite storage                     |
| :------------ | :---------------------------------------- | :--------------------------------- |
| `"text"`      | Entity identity, `string`, string literal | `TEXT`                             |
| `"integer"`   | `int`, integer literal                    | `INTEGER`                          |
| `"boolean"`   | `boolean`, boolean literal                | `INTEGER` (`0` / `1`) or `BOOLEAN` |

Rows where any mapped column is `NULL` are excluded from evaluation.

Call `client.verifyTables()` at startup or in tests to check the tables and views declared with `@table(...)`. It uses `PRAGMA table_xinfo` to check that the tables, views, and mapped columns exist and that column types match where SQLite reports a declared type. It checks read access to the mapped columns with `SELECT ... LIMIT 0` and throws `TableVerificationError` on a mismatch.

## Filter rows

Place `@where(...)` between `@table(...)` and `declare` to limit which rows supply facts. The filter can reference columns that the fact omits.

```verdict
@table("documents", id: "text")
@where(deleted_at == null and visibility != "private")
declare document(Document);
```

This example excludes rows with a null `visibility`. To include them, use `(visibility == null or visibility != "private")` in the second condition. Regenerate the catalog after changing a filter so your application uses the updated mapping.

## License

Apache-2.0
