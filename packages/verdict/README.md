# `@useverdict/verdict`

TypeScript SDK for [Verdict](https://github.com/useverdict/verdict#readme). Compile declarative authorization policies and evaluate decisions, filtered collections, SQL query fragments, and proofs directly against your PostgreSQL or SQLite database.

## Installation

Install `@useverdict/verdict` alongside a database backend (and optionally the CLI):

```sh
npm install @useverdict/verdict @useverdict/postgres pg
npm install -D @useverdict/cli
```

For local testing or SQLite applications, install [`@useverdict/sqlite`](https://github.com/useverdict/verdict/tree/main/packages/sqlite#readme) instead of `@useverdict/postgres`. Requires Node.js 24 or later.

## Usage

Start with the [PostgreSQL quickstart](https://github.com/useverdict/verdict#quick-start-postgresql) for the policy and application snippet, or run the [document-sharing example](https://github.com/useverdict/verdict/tree/main/examples/document-sharing) for the database schema, seed data, and complete project.

Start your policy with `@database("postgres")` or `@database("sqlite")` to match the backend you pass to `createClient`. Use `@table(...)` to declare the tables that supply facts. Generate `verdict.catalog.json` from a `verdict.gen.yaml` file:

```yaml
version: 1
policy: policy.vd
catalog: verdict.catalog.json
```

```sh
npx verdict generate
```

The JSON file contains an array of the tables and columns that supply facts. Pass it to the PostgreSQL backend as `sources`. The authorization profile uses your policy's `allow` and `deny` rules to decide access.

```ts
import { readFileSync } from "node:fs";
import { Pool } from "pg";
import { column, createClient, identity } from "@useverdict/verdict";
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

try {
  const user = identity("User", "bob");
  const doc = identity("Document", "handbook");

  const allowed = await client.authorize(user, "read", doc);
  await client.enforce(user, "read", doc);

  // Compose authorization into an existing SQL query
  const auth = client.sql.isAuthorized(user, "read", column("documents.id", "Document"));
  const { rows } = await pool.query(
    `SELECT id, title FROM documents WHERE ${auth.sql} ORDER BY id LIMIT 50`,
    auth.parameters,
  );
} finally {
  await pool.end();
}
```

Pass `{ conn }` to use an existing connection or `{ tx }` to read uncommitted writes in an active transaction.

PostgreSQL `@table` mappings accept `"timestamptz:s"` and `"timestamptz:ms"` for `int` values stored as native `timestamptz` epoch seconds or milliseconds. `verifyTables()` checks the underlying column is `timestamptz`.

## Request facts with `@context`

Use `@context` to declare facts your application supplies for a single check or SQL query. Add this declaration and rule to the document-sharing `policy.vd` to allow a document review granted by your application.

```verdict
@context declare review_grant(User, Document);

allow(user: User, "review", doc: Document) if review_grant(user, doc);
```

With a client created from the updated policy, pass the grant using `fact`. Use grants your application has verified. The supplied facts apply only to that call and leave the database unchanged.

```ts
import { column, fact, identity } from "@useverdict/verdict";

const user = identity("User", "bob");
const doc = identity("Document", "handbook");
const contextFacts = [fact("review_grant", user, doc)];

const allowed = await client.authorize(user, "review", doc, { contextFacts });
const auth = client.sql.isAuthorized(user, "review", column("documents.id", "Document"), {
  contextFacts,
});
const { rows } = await pool.query(
  `SELECT id, title FROM documents WHERE ${auth.sql}`,
  auth.parameters,
);
```

Inline `test` blocks can assert `authorize(...)` to evaluate `allow` with `deny` precedence (matching `client.authorize` and `client.enforce`), as well as `allow` and `deny` rules individually.

## Choose where to authorize

| Operation                                                    | Recommended surface                                   | Why                                                                                       |
| :----------------------------------------------------------- | :---------------------------------------------------- | :---------------------------------------------------------------------------------------- |
| Single-row reads, mutations, and RPC guards                  | `authorize` / `enforce` on the same pool or `{ tx }`  | One auditable boundary, `403` vs. `404` semantics, `@context` support, and plain CRUD SQL |
| Bounded candidate slices already in memory                   | `filter` (or generated `filter` / `filterIds`)        | One set-based check without coupling query files to a SQL preprocessor                    |
| Paginated, sorted, searched lists, counts, and fan-out joins | `sql.isAuthorized`, `sql.authorizedIds`, `sql.inline` | Filters rows before sorting, pagination, or counting without N+1 round trips              |

`client.sql.isAuthorized` defaults to a semi-join for nonrecursive PostgreSQL rules. Pass `{ correlated: true }` to force a correlated `EXISTS`, or `{ traversal: "auto" | "resource" | "actor" }` to choose the traversal direction for recursive resource checks. Pass `column(...)` for both actor and resource to correlate two outer columns; use distinct qualified aliases and supply the third `physicalType` argument when a mapping is ambiguous:

```ts
const auth = client.sql.isAuthorized(column("u.id", "User"), "read", column("d.id", "Document"), {
  correlated: true,
  traversal: "resource",
});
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

The assertion selects a correlated check. Verdict can read the current row's foreign keys and `@where` columns directly. In a locking query at `READ COMMITTED`, PostgreSQL can recheck those columns after a lock wait. Remaining scans, including recursive lookups, still use the statement's original snapshot.

`client.sql.authorizedIds(actor, action, wildcard("Document"))` returns a one-column fragment of distinct authorized IDs for `IN` or `JOIN` composition.

## Generate a typed client

`verdict generate` reads `verdict.gen.yaml` v1. Configure `typescript:` for ahead-of-time clients, `catalog:` for runtime table mappings, and `sql:` for static SQL inlining. Root `authorize` and `queries` provide defaults that each TypeScript target can override.

```yaml
version: 1
policy: policy.vd
authorize:
  Document:
    actions: "*"
    operations: [authorize, enforce, enumerate, filter, sql.is_authorized, sql.authorized_ids]
queries:
  - name: readableDocuments
    query: "readable_documents(user: User, doc: Document)"
    inputs: [user]
    mode: query
catalog: verdict.catalog.json
typescript:
  out: src/generated/verdict
  emit_test_fake: true
sql:
  inline:
    - src: "queries/*.sql"
      out: "src/generated/sql"
```

```sh
npx verdict generate
npx verdict generate --check
```

The generated `verdict.gen.ts` exports `createVerdict(adapter)` and `createVerdictSql()`, typed entity constructors such as `User(id)` when a resource or query accepts polymorphic entity unions, and resource clients with `authorize`, `enforce`, `enumerate`, `filter`, `filterIds`, and `sql` methods. `createVerdict(adapter)` returns a client, or a root with `.bind({ orgId: "acme" })` when the policy declares runtime bindings. `createVerdictSql()` builds connectionless fragments; pass a formatter for ORM-native types.

```ts
import { createVerdict, createVerdictSql } from "./generated/verdict/verdict.gen.js";
import { createNodePostgresAdapter } from "@useverdict/postgres/adapters/node-postgres";

const client = createVerdict(createNodePostgresAdapter(pool));
const allowed = await client.document.authorize("alice", "read", "handbook");
const ids = await client.document.enumerate("alice", "read");

const sql = createVerdictSql();
const fragment = sql.document.sql.isAuthorized("alice", "read", "d.id");
```

With `emit_test_fake: true`, `fake.gen.ts` exports `createFakeVerdict(...)` and stub helpers such as `allowDocument(...)`, `denyDocument(...)`, and `onDocumentAuthorize(...)`. It is intentionally not re-exported from `verdict.gen.ts`. Generated clients import only `@useverdict/verdict/aot`, keeping the policy compiler out of production bundles.

`--target` and `--skip` select `typescript`, `sql`, `catalog`, or `go`; they are mutually exclusive and accept comma-separated or repeated values. `--allow-warnings` lets SQL lint warnings pass without failing generation.

## Adapter-typed ORM integrations

Bind the ORM once at `createVerdict(...)`; `withTx(tx)` and `client.<resource>.sql.isAuthorized(...)` keep the ORM's native SQL types:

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

const kyselyClient = createVerdict(verdictKysely(kysely));
const prismaClient = createVerdict(verdictPrisma(prisma, Prisma.sql));
```

For connectionless fragments, pass `drizzleSqlFormatter`, `kyselySqlFormatter`, or `prismaSqlFormatter(Prisma.sql)` to `createVerdictSql(formatter)`.

## Inline authorization into SQL templates

`@useverdict/verdict/sqlgen` expands `verdict.is_authorized(...)`, `verdict.authorized_ids(...)`, and `verdict.filter_ids(...)` in raw `.sql`, PgTyped, and Prisma TypedSQL templates. Configure it with `sql.inline`:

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

Suppress intentional exceptions with `-- verdict-sql: allow(<code>)` before the statement, or set `sql.lint.<code>` to `error`, `warn`, or `off`. Errors and warnings fail generation by default; pass `--allow-warnings` to allow warnings.

## API summary

- **`createClient(options)`**: Compiles your program source (`program`) against a `backend` (`@useverdict/postgres` or `@useverdict/sqlite`). Use `profile: "authorization"` for `allow`/`deny` authorization checks, or `profile: "general"` for custom non-authorization rules (`check`, `query`, `prove`). If the policy declares `@profile(...)`, it must match `profile` (`profile-mismatch` otherwise).
- **`authorize(actor, action, resource, options?)`**: Evaluates whether access is allowed.
- **`enforce(actor, action, resource, options?)`**: Resolves when allowed, or throws `options.error`, the client default `error`, or `AuthorizationDeniedError`.
- **`enumerate(actor, action, resource, options?)`**: Replaces one position with `wildcard(type?)` or `null` and returns the matching values as a `Set` (supports `{ limit, overflow: "throw" | "truncate" }`).
- **`filter(actor, action, items, options?)`**: Filters a candidate array in input order (pass `{ mapResource, chunkSize }` for domain objects).
- **`sql.isAuthorized(...)`**: Compiles a boolean SQL fragment (`{ sql, parameters }`) from one or two `column(ref, type?, physicalTypeOrOptions?)` references. Supports `{ correlated, traversal }`.
- **`sql.authorizedIds(...)`**: Compiles a one-column distinct ID fragment using `wildcard(type)` for `IN` or `JOIN` composition.
- **`check` / `query` / `prove`** evaluate general rules (`check`, `query`) and show the matching facts behind a decision (`prove`).
- **`verifyTables`** checks that the tables, views, and mapped columns declared with `@table(...)` exist and that their column types match. PostgreSQL also checks deterministic collations on `text` columns and native `timestamptz` columns for `timestamptz:s` / `timestamptz:ms`. Both SQL backends check read access with `SELECT ... LIMIT 0` and report mismatches in a `TableVerificationError`.
- **Value helpers**: `identity(type, id)`, `constant(value)`, `fact(name, ...terms)` (for per-request `options.contextFacts`), `wildcard(type?)`, and `column(ref, type?, physicalTypeOrOptions?)`.
- **AOT and SQL generation**: `@useverdict/verdict/aot` provides the compiler-free runtime used by generated clients; `@useverdict/verdict/sqlgen` provides `createSqlGenerator`, `formatSql`, and host-SQL lint types.

## License

Apache-2.0
