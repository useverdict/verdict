# `@useverdict/postgres`

PostgreSQL backend and native driver adapters for [`@useverdict/verdict`](https://github.com/useverdict/verdict/tree/main/packages/verdict#readme). Evaluates Verdict policies directly over your existing PostgreSQL tables and views inside your application's own connections and transactions.

## Installation

```sh
npm install @useverdict/verdict @useverdict/postgres pg
npm install -D @useverdict/cli
```

## Usage

Start your program with `@database("postgres")` and use `@table(...)` to specify which tables and columns supply facts. Generate the table-mapping catalog with a `verdict.gen.yaml` file:

```yaml
version: 1
policy: policy.vd
catalog: verdict.catalog.json
```

```sh
npx verdict generate
```

Pass the array as `sources` alongside the driver adapter. The authorization profile uses your policy's `allow` and `deny` rules to decide access.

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

Pass `{ conn }` to use an existing connection. If your application has started a transaction on a connection, pass that connection as `tx` to read its uncommitted writes. For example, `await client.authorize(user, "read", doc, { tx })` uses the caller's transaction. See the [root README](https://github.com/useverdict/verdict#readme) for the full walkthrough.

## Choose where to authorize

| Operation                                                    | Recommended surface                                   | Why                                                                                       |
| :----------------------------------------------------------- | :---------------------------------------------------- | :---------------------------------------------------------------------------------------- |
| Single-row reads, mutations, and RPC guards                  | `authorize` / `enforce` on the same pool or `{ tx }`  | One auditable boundary, `403` vs. `404` semantics, `@context` support, and plain CRUD SQL |
| Bounded candidate slices already in memory                   | `filter` (or generated `filter` / `filterIds`)        | One set-based check without coupling query files to a SQL preprocessor                    |
| Paginated, sorted, searched lists, counts, and fan-out joins | `sql.isAuthorized`, `sql.authorizedIds`, `sql.inline` | Filters rows before sorting, pagination, or counting without N+1 round trips              |

Keep single-row and mutation checks on `authorize` / `enforce`. Inlining them turns denials into silent `0 rows` results, prevents request-scoped `@context` facts, and exposes surrounding SQL to precedence mistakes.

## Compose authorization into SQL

Use `createPostgresSqlCompiler({ sources })` as the client's backend to inspect SQL without a database connection. Pass a query to `client.compile(query, { result: "check" })` to get the SQL and its bound parameters. Use `"bindings"` to inspect a query that returns variable values, or `"proof"` to inspect the SQL that retrieves evidence for a fully specified query.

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

For a PostgreSQL query that reads `public.tasks AS t`, pass the table name on the resource column.

```ts
const canEdit = client.sql.isAuthorized(
  user,
  "edit",
  column("t.id", "Task", { table: "public.tasks" }),
);
```

This asserts that `t` refers directly to `public.tasks` with its original column names. Verdict cannot inspect the surrounding query. Use this option only for a direct table reference. The policy must map the same table and types with `@primary_key("id")` on the single-column primary key. With `useSearchPath: true`, use `{ table: "tasks" }` for a mapping resolved through the search path.

Write `ref` as unquoted, dot-separated identifiers. A three-part reference such as `public.tasks.id` must match the asserted schema and table. When the schema comes from the search path, use a two-part reference such as `t.id`.

The `table` option follows PostgreSQL identifier rules. Unquoted ASCII capitals fold to lowercase. Double quotes preserve case, and two consecutive double quotes represent one literal quote. For example, use `column("t.id", "Task", { table: '"Work"."Tasks"' })` for `"Work"."Tasks" AS t`.

The assertion selects a correlated check. Verdict can read the current row's foreign keys and `@where` columns directly. In a locking query at `READ COMMITTED`, PostgreSQL can recheck those columns after a lock wait. Remaining scans, including recursive lookups, still use the statement's original snapshot.

## Generate a typed client

`verdict generate` reads `verdict.gen.yaml` v1 and can emit runtime catalogs (`catalog:`), ahead-of-time TypeScript clients (`typescript:`), and inlined SQL (`sql:`) from one file. Root `authorize` and `queries` defaults apply to every TypeScript target unless the target overrides them.

```yaml
version: 1
policy: policy.vd
authorize:
  Document:
    actions: "*"
    operations: [authorize, enforce, enumerate, filter, sql.is_authorized, sql.authorized_ids]
catalog: verdict.catalog.json
typescript:
  out: src/generated/verdict
  emit_test_fake: true
```

```sh
npx verdict generate
npx verdict generate --check
```

The generated `verdict.gen.ts` exports `createVerdict(adapter)` and `createVerdictSql()`. `createVerdict(adapter)` returns a typed client, or a root with `.bind({ orgId: "acme" })` when the policy declares runtime bindings. Generated files import only the compiler-free `@useverdict/verdict/aot` runtime. With `emit_test_fake: true`, `fake.gen.ts` provides `createFakeVerdict(...)` and stub helpers without a database connection.

Use `--config`, `--check`, `--allow-warnings`, `--target` (`typescript`, `sql`, `catalog`, `go`), and `--skip` to control generation in CI and multi-target repositories.

### Adapter-typed ORM integrations

Bind the ORM once at `createVerdict(...)`. `withTx(tx)` and `client.<resource>.sql.isAuthorized(...)` then return native ORM SQL types:

| ORM     | Adapter                             | `isAuthorized(...)`   | `authorizedIds(...)`  |
| :------ | :---------------------------------- | :-------------------- | :-------------------- |
| Drizzle | `verdictDrizzle(db)`                | `SQL<boolean>`        | `SQL`                 |
| Kysely  | `verdictKysely(db)`                 | `Expression<SqlBool>` | `RawBuilder<unknown>` |
| Prisma  | `verdictPrisma(prisma, Prisma.sql)` | `Prisma.Sql`          | `Prisma.Sql`          |

```ts
import { Prisma } from "@prisma/client";
import { createVerdict } from "./generated/verdict/verdict.gen.js";
import { verdictDrizzle } from "@useverdict/postgres/drizzle";
import { verdictKysely } from "@useverdict/postgres/kysely";
import { verdictPrisma } from "@useverdict/postgres/prisma";

const drizzleClient = createVerdict(verdictDrizzle(db));
const predicate = drizzleClient.document.sql.isAuthorized("alice", "read", "d.id");
// predicate: SQL<boolean>

await db.transaction(async (tx) => {
  await drizzleClient.withTx(tx).document.enforce("alice", "read", "handbook");
});

const kyselyClient = createVerdict(verdictKysely(kysely));
const prismaClient = createVerdict(verdictPrisma(prisma, Prisma.sql));
```

For connectionless fragments, pass `drizzleSqlFormatter`, `kyselySqlFormatter`, or `prismaSqlFormatter(Prisma.sql)` to `createVerdictSql(formatter)`.

## Driver adapters

All adapters run inside your existing pool, client, or transaction and preserve exact 64-bit integer encoding. Each adapter is also re-exported from `@useverdict/postgres` and `@useverdict/postgres/adapters`:

| Adapter                            | Subpath import                                | Driver                                                      |
| :--------------------------------- | :-------------------------------------------- | :---------------------------------------------------------- |
| `createNodePostgresAdapter(pool?)` | `@useverdict/postgres/adapters/node-postgres` | `pg` (`Pool`, `Client`, `PoolClient`)                       |
| `createPostgresJsAdapter(sql?)`    | `@useverdict/postgres/adapters/postgres-js`   | `postgres` (`Sql`, `ReservedSql`, `TransactionSql`)         |
| `createNeonAdapter(pool?)`         | `@useverdict/postgres/adapters/neon`          | `@neondatabase/serverless` (`Pool`, `Client`, `PoolClient`) |
| `createBunSqlAdapter(sql?)`        | `@useverdict/postgres/adapters/bun-sql`       | `bun` (`SQL`, `ReservedSQL`, `TransactionSQL`)              |

When using `createPostgresJsAdapter`, pass a `ReservedSql` handle for `conn` or a `TransactionSql` handle from `sql.begin(...)` for `tx`, without custom column or row transformers on shared sessions. When using `createNeonAdapter`, use Neon's WebSocket-capable `Pool` / `Client` API rather than the HTTP `neon()` helper.

## Inline authorization into SQL templates

`@useverdict/verdict/sqlgen` expands `verdict.is_authorized(...)`, `verdict.authorized_ids(...)`, and `verdict.filter_ids(...)` in raw `.sql`, PgTyped (`:name!` / `:name?`), and Prisma TypedSQL templates. Configure the `sql:` target in `verdict.gen.yaml`:

```yaml
sql:
  inline:
    - src: "queries/*.sql"
      out: "src/generated/sql"
  lint:
    unguarded-projection-only: off
```

```sql
SELECT d.id, d.title
FROM documents AS d
WHERE verdict.is_authorized(User($1), 'read', Document(d.id))
ORDER BY d.id
LIMIT 50;
```

One outer column usually defaults to a semi-join; `correlated => true` emits `EXISTS`. Two outer columns, such as `verdict.is_authorized(User(u.id), 'read', Document(d.id))`, correlate both automatically. `verdict.authorized_ids(User($1), 'read', Document)` produces a one-column ID subquery for `IN` or `JOIN`. Bind `$globals` with `name => expression` at each call; calls reaching `@context` fail generation.

For an inlined resource key such as `Task(t.id)`, add `@primary_key("id")` to the matching `@table` declaration when `id` is the single-column primary key. With a direct table reference and matching schema, Verdict reads the row's columns with or without `correlated => true`. Use unqualified table names on both sides when resolving through the search path.

In PostgreSQL `READ COMMITTED`, a lock wait can refresh the target row while inner scans still see the original snapshot. For fresh authorization across tables, lock the row first and authorize in a second statement in the same transaction. Alternatively, use `REPEATABLE READ` and retry serialization failures.

For custom build pipelines:

```ts
import { readFileSync } from "node:fs";
import { createSqlGenerator } from "@useverdict/verdict/sqlgen";

const generator = createSqlGenerator({ policy: readFileSync("policy.vd", "utf8") });
const expanded = generator.inlineSql("queries/list.sql", readFileSync("queries/list.sql", "utf8"));
```

The host-SQL composition lint reports `file:line:col` diagnostics for eight checks:

| Code                            | Default | What it catches                                                                              |
| :------------------------------ | :------ | :------------------------------------------------------------------------------------------- |
| `unparenthesized-or-guard`      | `error` | `OR` that lets sibling branches bypass authorization                                         |
| `outer-join-on-primary-entity`  | `error` | Outer-join `ON` checking the preserved table instead of filtering `WHERE`                    |
| `self-authorizing-actor-column` | `error` | Actor and resource columns on the same table alias                                           |
| `partial-upsert-guard`          | `error` | Upsert guarding only `DO UPDATE WHERE`                                                       |
| `outer-join-missing-correlated` | `warn`  | Nullable joined alias checked without `correlated => true`                                   |
| `negated-authorization-filter`  | `warn`  | `NOT verdict.is_authorized(...)` in a row filter                                             |
| `unguarded-projection-only`     | `warn`  | Authorization projected without a row filter                                                 |
| `self-table-in-locking-query`   | `warn`  | An expanded call reads the table locked by the statement or targeted by `UPDATE` or `DELETE` |

Suppress intentional exceptions with `-- verdict-sql: allow(<code>)` before the statement, or set `sql.lint.<code>` to `error`, `warn`, or `off`. Errors and warnings fail generation by default; pass `verdict generate --allow-warnings` to allow warnings.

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

Call `client.verifyTables()` at startup or in tests to check the tables and views declared with `@table(...)`.

It checks that the tables, views, and mapped columns exist, the column types match, and `text` and `varchar` columns use deterministic collations. It checks read access to the mapped columns with `SELECT ... LIMIT 0` and throws `TableVerificationError` on a mismatch.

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
