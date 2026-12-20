# `@useverdict/postgres`

PostgreSQL backend and native driver adapters for [`@useverdict/verdict`](https://github.com/useverdict/verdict/tree/main/packages/verdict#readme). Evaluates Verdict policies directly over your existing PostgreSQL tables and views inside your application's own connections and transactions.

## Installation

```sh
npm install @useverdict/verdict @useverdict/postgres pg
npm install -D @useverdict/cli
```

## Usage

Start your program with `@database("postgres")` and use `@table(...)` to specify which tables and columns supply facts. Run `verdict generate catalog policy.vd --output verdict.catalog.json` to generate a JSON array of the tables and columns that supply facts. Pass the array as `sources` alongside the driver adapter. The authorization profile uses your policy’s `allow` and `deny` rules to decide access.

```ts
import { readFileSync } from "node:fs";
import { Pool } from "pg";
import { createClient, identity } from "@useverdict/verdict";
import {
  createPostgresBackend,
  createNodePostgresAdapter,
  type PostgresFactSource,
} from "@useverdict/postgres";
import generatedSources from "./verdict.catalog.json" with { type: "json" };

const sources = generatedSources as readonly PostgresFactSource[];

const pool = new Pool({ connectionString: process.env.DATABASE_URL });

const client = createClient({
  program: readFileSync("policy.vd", "utf8"),
  profile: "authorization",
  backend: createPostgresBackend({ sources, adapter: createNodePostgresAdapter(pool) }),
});

await client.verifyTables();
const user = identity("User", "alice");
const doc = identity("Document", "handbook");
const allowed = await client.authorize(user, "read", doc);
```

Pass `{ conn }` to use an existing connection. If your application has started a transaction on a connection, pass that connection as `tx` to read its uncommitted writes. For example, `await client.authorize(user, "read", doc, { tx })` uses the caller’s transaction. See the [root README](https://github.com/useverdict/verdict#readme) for the full walkthrough.

## Inspect generated SQL

Use `createPostgresSqlCompiler({ sources })` as the client’s backend to inspect SQL without a database connection. Pass a query to `client.compile(query, { result: "check" })` to get the SQL and its bound parameters. Use `"bindings"` to inspect a query that returns variable values, or `"proof"` to inspect the SQL that retrieves evidence for a fully specified query.

With the authorization profile, use `client.sql.isAuthorized` to build a condition that refers to one or two columns in your SQL query. Use `client.sql.authorizedIds` to build a one-column fragment of allowed values for an authorization argument.

For nonrecursive rules, `client.sql.isAuthorized` defaults to a set-based semi-join (`IN`) so PostgreSQL can choose the join order. A null outer column does not match in a `WHERE` clause. Pass `{ correlated: true }` as the fourth argument for a correlated `EXISTS` lookup. Recursive rules use correlated `EXISTS` automatically; `{ traversal: "auto" | "resource" | "actor" }` selects the recursive traversal direction.

```ts
const auth = client.sql.isAuthorized(user, "read", column("documents.id", "Document"));

const correlated = client.sql.isAuthorized(user, "read", column("documents.id", "Document"), {
  correlated: true,
  traversal: "resource",
});

const permitted = client.sql.authorizedIds(user, "read", wildcard("Document"));
const { rows } = await pool.query(
  `SELECT id, title FROM documents WHERE id IN (${permitted.sql}) ORDER BY id`,
  permitted.parameters,
);
```

Pass `column(...)` for both actor and resource to correlate two outer columns. Each reference must be qualified with a distinct table alias; supply the third `physicalType` argument when the logical type maps to multiple physical types:

```ts
const auth = client.sql.isAuthorized(
  column("u.id", "User"),
  "read",
  column("d.id", "Document", "uuid"),
);
```

## Driver adapters

All adapters run inside your existing pool, client, or transaction and preserve exact 64-bit integer encoding. Each adapter is also re-exported from `@useverdict/postgres` and `@useverdict/postgres/adapters`:

| Adapter                            | Subpath import                                | Driver                                                      |
| :--------------------------------- | :-------------------------------------------- | :---------------------------------------------------------- |
| `createNodePostgresAdapter(pool?)` | `@useverdict/postgres/adapters/node-postgres` | `pg` (`Pool`, `Client`, `PoolClient`)                       |
| `createPostgresJsAdapter(sql?)`    | `@useverdict/postgres/adapters/postgres-js`   | `postgres` (`Sql`, `ReservedSql`, `TransactionSql`)         |
| `createNeonAdapter(pool?)`         | `@useverdict/postgres/adapters/neon`          | `@neondatabase/serverless` (`Pool`, `Client`, `PoolClient`) |
| `createBunSqlAdapter(sql?)`        | `@useverdict/postgres/adapters/bun-sql`       | `bun` (`SQL`, `ReservedSQL`, `TransactionSQL`)              |

When using `createPostgresJsAdapter`, pass a `ReservedSql` handle for `conn` or a `TransactionSql` handle from `sql.begin(...)` for `tx`, without custom column or row transformers on shared sessions. When using `createNeonAdapter`, use Neon's WebSocket-capable `Pool` / `Client` API rather than the HTTP `neon()` helper.

## Supported column types

Declare column types in `@table(...)` using PostgreSQL column type names:

| `@table` type         | PostgreSQL column type                        | Compatible Verdict type                   |
| :-------------------- | :-------------------------------------------- | :---------------------------------------- |
| `"text"`, `"varchar"` | `text` or `varchar` (deterministic collation) | Entity identity, `string`, string literal |
| `"uuid"`              | `uuid`                                        | Entity identity, `string`                 |
| `"integer"`           | `int4` (`INTEGER`)                            | `int`, integer literal                    |
| `"bigint"`            | `int8` (`BIGINT`)                             | `int`, integer literal                    |
| `"boolean"`           | `bool` (`BOOLEAN`)                            | `boolean`, boolean literal                |
| `"timestamptz:s"`     | `timestamptz`                                 | `int` epoch seconds                       |
| `"timestamptz:ms"`    | `timestamptz`                                 | `int` epoch milliseconds                  |

Rules see `timestamptz:s` and `timestamptz:ms` columns as integer Unix epoch timestamps. Comparisons against integer bounds convert the bound to `timestamptz` so existing indexes remain usable, and `verifyTables()` confirms the underlying column is `timestamptz`.

Call `client.verifyTables()` at startup or in tests to check the tables and views declared with `@table(...)`. It checks that the tables, views, and mapped columns exist, the column types match, and `text` and `varchar` columns use deterministic collations. It checks read access to the mapped columns with `SELECT ... LIMIT 0` and throws `TableVerificationError` on a mismatch.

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
