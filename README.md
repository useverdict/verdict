# Verdict

Verdict lets you write fine-grained authorization rules that compile to SQL and run in PostgreSQL or SQLite using your existing tables, connections, and transactions.

## How it works

Start your `.vd` policy with `@database("postgres")` or `@database("sqlite")` to select the database that supplies facts. Use `@table(...)` to map tables to facts and `@context` to declare facts supplied by your application for a request. For example, in a document-sharing app where workspace members and direct share recipients can read documents:

```verdict
@database("postgres")

@table("documents", id: "text", workspace_id: "text")
declare in_workspace(Document, Workspace);

@table("workspace_members", user_id: "text", workspace_id: "text")
declare member(User, Workspace);

@table("document_shares", document_id: "text", user_id: "text")
declare shared_with(Document, User);

allow(user: User, "read", doc: Document) if
  in_workspace(doc, ws) and
  member(user, ws);

allow(user: User, "read", doc: Document) if
  shared_with(doc, user);
```

When your application checks whether a user can read a document, Verdict compiles the policy into a single parameterized SQL query that executes directly on your database:

```sql
SELECT EXISTS (
  SELECT 1
  FROM documents d
  JOIN workspace_members m ON m.workspace_id = d.workspace_id
  WHERE d.id = $1 AND m.user_id = $2
  UNION
  SELECT 1
  FROM document_shares s
  WHERE s.document_id = $1 AND s.user_id = $2
) AS authorized;
```

One policy supports role checks, relationships, recursive hierarchies, attributes, and explicit `deny` overrides.

## Quick start (PostgreSQL)

Requires Node.js 24 or later. Install the SDK, PostgreSQL backend, driver, and CLI in your application:

```sh
npm install @useverdict/verdict @useverdict/postgres pg
npm install -D @useverdict/cli
```

Save the document-sharing policy from [How it works](#how-it-works) as `policy.vd`. Create `verdict.gen.yaml` to generate the JSON array of tables and columns declared with `@table(...)`:

```yaml
version: 1
policy: policy.vd
catalog: verdict.catalog.json
```

```sh
npx verdict generate
```

With `profile: "authorization"`, pass the contents of `policy.vd` to `createClient` as `program` to evaluate its `allow` and `deny` rules. The adapter obtains a connection from the pool when a check needs to query the database.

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

// Optional startup or test check for the tables and views declared with @table(...).
await client.verifyTables();

const user = identity("User", userId);
const doc = identity("Document", docId);

// Boolean check or throwing guard
const allowed = await client.authorize(user, "read", doc);
await client.enforce(user, "read", doc);

// Or compose the same policy directly into your own SQL list queries:
const auth = client.sql.isAuthorized(
  identity("User", userId),
  "read",
  column("documents.id", "Document"),
);
const { rows } = await pool.query(
  `SELECT id, title FROM documents WHERE ${auth.sql} ORDER BY id LIMIT 50`,
  auth.parameters,
);
```

The optional `verifyTables()` call checks that the tables, views, and columns declared with `@table(...)` exist and that the column types match. PostgreSQL also checks that `text` columns use deterministic collations. Verdict checks read access to the mapped columns with `SELECT ... LIMIT 0` and reports mismatches in a `TableVerificationError`.

To evaluate against uncommitted writes in an active transaction, pass `{ tx }` (or `{ conn }` for a reserved connection) to the client method, such as `client.enforce(user, "read", doc, { tx })`. Verdict also includes native adapters for `postgres` (`postgres.js`), `@neondatabase/serverless`, and Bun.

PostgreSQL `@table` mappings also accept `"timestamptz:s"` and `"timestamptz:ms"` for `int` values stored as native `timestamptz` epoch seconds or milliseconds. For example, `@table("leases", id: "text", starts_at: "timestamptz:s")` maps `starts_at` to an `int` epoch-seconds value while keeping the column natively indexable. `verifyTables()` checks that the underlying column is `timestamptz`.

See [`examples/document-sharing/`](examples/document-sharing/) for a complete runnable PostgreSQL project with schema and seed data, [`@useverdict/postgres`](packages/postgres/README.md) for adapters and transactions, and [`@useverdict/verdict`](packages/verdict/README.md) for the SDK API.

## Choose where to authorize

Verdict runs over your existing tables and connections alongside whatever drives your business queries. Default to dedicated client calls for single-resource operations and reach for SQL composition when you need set filtering in the database.

| Operation                                                              | Recommended Verdict surface                                  | Why                                                                                                                               |
| :--------------------------------------------------------------------- | :----------------------------------------------------------- | :-------------------------------------------------------------------------------------------------------------------------------- |
| Single-row reads, mutations (`INSERT`, `UPDATE`, `DELETE`), RPC guards | Client `authorize` or `enforce` on the same pool or `{ tx }` | Keeps one auditable authorization boundary, preserves `403` vs. `404` semantics, supports `@context` facts, and leaves CRUD plain |
| Bounded candidate slices already in memory                             | Client `filter` (or generated `filter` / `filterIds`)        | Checks a batch in one query without coupling query files to a SQL preprocessor                                                    |
| Paginated, sorted, or searched lists and multi-entity fan-out joins    | `sql.isAuthorized`, `sql.authorizedIds`, or `sql.inline`     | Filters rows before sorting, pagination, or counting without N+1 round trips                                                      |

`client.sql.isAuthorized` defaults to a set-based semi-join for nonrecursive PostgreSQL rules. Pass `{ correlated: true }` to force a correlated `EXISTS`, or `{ traversal: "auto" | "resource" | "actor" }` to choose the traversal direction for recursive resource checks. Pass `column(...)` for both actor and resource to correlate two outer columns; use distinct qualified aliases and supply the third `physicalType` argument when a mapping is ambiguous:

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

Routing single-resource checks through `authorize` and `enforce` gives your application one place for structured audit logs, denial metrics, and distinguishing a denied request (`403`) from a missing record (`404`). Baking an authorization predicate into single-row `GET`, `UPDATE`, or `DELETE` statements turns denials into silent `0 rows` results, prevents request-scoped `@context` facts, and exposes surrounding `OR`, `LEFT JOIN ... ON`, or `ON CONFLICT DO UPDATE` clauses to SQL precedence mistakes. Treat single-row or mutation SQL inlining as a specialized escape hatch rather than the default pattern.

## Generate a typed TypeScript client

Start with `createClient` when you want runtime policy compilation and no code generation. Step up to `verdict generate` when you want typed entity and action methods, reviewable `sql/*.gen.sql` diffs in git, generated test doubles, and production code that imports only the compiler-free `@useverdict/verdict/aot` runtime.

Save `verdict.gen.yaml` beside `policy.vd`:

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

Run `npx verdict generate`. The TypeScript target writes `verdict.gen.ts`, `templates.gen.ts`, `sql/*.gen.sql`, and, with `emit_test_fake: true`, an isolated `fake.gen.ts`. The `catalog:` target writes the table mappings used by runtime clients.

Set `authorize` and `queries` at the root to share defaults across TypeScript targets; a target can override either key. `queries` declares custom methods with `name`, `query`, `inputs`, and `mode` (`check` or `query`):

```yaml
queries:
  - name: readableDocuments
    query: "readable_documents(user: User, doc: Document)"
    inputs: [user]
    mode: query
```

Use the generated client with any Verdict adapter:

```ts
import { createVerdict, createVerdictSql } from "./generated/verdict/verdict.gen.js";
import { createNodePostgresAdapter } from "@useverdict/postgres/adapters/node-postgres";

const client = createVerdict(createNodePostgresAdapter(pool));

const allowed = await client.document.authorize("alice", "read", "handbook");
const ids = await client.document.enumerate("alice", "read");
const visible = await client.document.filter("alice", "read", rows, (row) => row.id);

const fragment = client.document.sql.isAuthorized("alice", "read", "d.id");
```

If the policy declares runtime bindings such as `declare $org_id: Organization;`, `createVerdict(adapter)` returns a root whose `bind({ orgId: "acme" })` supplies them. `createVerdictSql()` builds connectionless SQL fragments without a database handle; pass a formatter such as `drizzleSqlFormatter` to return ORM-native types, and call `.bind(...)` first when the policy has bindings.

```ts
const sql = createVerdictSql();
const fragment = sql.document.sql.isAuthorized("alice", "read", "d.id");
```

Generated `verdict.gen.ts` and `fake.gen.ts` files import only `@useverdict/verdict/aot`, so production bundles do not include the policy compiler. In unit tests, import `fake.gen.ts` to stub decisions without a database:

```ts
import { allowDocument, createFakeVerdict, denyDocument } from "./generated/verdict/fake.gen.js";

const fake = createFakeVerdict(
  allowDocument("alice", "read", "handbook"),
  denyDocument("alice", "delete", "handbook"),
);
```

Run `npx verdict generate --check` in CI to verify that committed generated files match the policy and configuration. Use `--config path/to/verdict.gen.yaml` to select another configuration; paths inside the YAML file resolve relative to that file. `--target` and `--skip` accept `typescript`, `sql`, `catalog`, or `go`, and are mutually exclusive.

### Adapter-typed ORM integrations

Bind your ORM once with `createVerdict(...)`. The generated `withTx(tx)` and `client.<resource>.sql.isAuthorized(...)` methods then return the ORM's native SQL types:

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
const kyselyClient = createVerdict(verdictKysely(kysely));
const prismaClient = createVerdict(verdictPrisma(prisma, Prisma.sql));

const drizzlePredicate = drizzleClient.document.sql.isAuthorized("alice", "read", "d.id");
// drizzlePredicate: SQL<boolean>

await db.transaction(async (tx) => {
  const txClient = drizzleClient.withTx(tx);
  await txClient.document.enforce("alice", "read", "handbook");
});
```

The same adapters work with `createVerdictSql(formatter)` for connectionless fragments through `drizzleSqlFormatter`, `kyselySqlFormatter`, and `prismaSqlFormatter(Prisma.sql)`.

## Inline authorization into SQL templates

For paginated list queries, counts, and fan-out joins, write `verdict.is_authorized(...)` and `verdict.authorized_ids(...)` directly in `.sql` templates and let `verdict generate` expand them. The `sql:` target works with raw `.sql` files, PgTyped templates (`:name!` / `:name?`), and Prisma TypedSQL:

```yaml
version: 1
policy: policy.vd
sql:
  inline:
    - src: "queries/*.sql"
      out: "src/generated/sql"
```

```sql
-- queries/list.sql
SELECT d.id, d.title
FROM documents AS d
WHERE verdict.is_authorized(User($1), 'read', Document(d.id))
ORDER BY d.id
LIMIT 50;
```

`verdict.is_authorized` expands to a boolean expression. With one outer column, Verdict usually defaults to a set-based semi-join check. Set `correlated => true` to emit an `EXISTS` check against the current row, or pass two outer columns for automatic two-column correlation in fan-out joins:

```sql
SELECT d.id
FROM documents AS d
JOIN users AS u ON u.id = d.owner_id
WHERE verdict.is_authorized(User(u.id), 'read', Document(d.id));
```

`verdict.authorized_ids` expands to a one-column subquery of distinct IDs. Use a bare entity type in the slot to project:

```sql
SELECT d.id
FROM documents AS d
JOIN verdict.authorized_ids(User($1), 'read', Document) AS permitted(id)
  ON permitted.id = d.id;
```

Bind policy `$globals` with `name => expression` at each call that reaches them, such as `org_id => $2`. Calls that reach an `@context` relation fail generation with a source location.

### Authorization after a row lock

Use `@primary_key("id")` on a mapping only when `id` is the table's single-column primary key. For example, this policy reads the assignee from the task being locked.

```verdict
@database("postgres")
@table("public.tasks", id: "uuid", assignee_id: "uuid")
@primary_key("id")
declare assigned(Task, User);
allow(u, "edit", t) if assigned(t, u);
```

```sql
SELECT t.id FROM public.tasks AS t
WHERE t.id = $2 AND verdict.is_authorized(User($1), 'edit', Task(t.id))
FOR NO KEY UPDATE;
```

When the resource column matches the declared key on a direct table reference, SQL inlining reads that row's columns, including foreign keys and `@where` filters. This works with or without `correlated => true`. Match the mapping's schema qualification, or use unqualified tables on both sides with `use_search_path: true`. CTEs, derived tables, and standalone SQL fragments retain their lookups.

Under PostgreSQL `READ COMMITTED`, a lock wait can expose a newer target row while a separate scan still reads the statement's original snapshot. `self-table-in-locking-query` warns when an expanded call still scans the locked table. Other tables can also return older data. For a fresh check across tables, lock the target in one statement and authorize in the next within the same transaction. Alternatively, use `REPEATABLE READ` and retry serialization failures.

For custom build pipelines, `@useverdict/verdict/sqlgen` exposes the same expansion without the CLI:

```ts
import { readFileSync } from "node:fs";
import { createSqlGenerator } from "@useverdict/verdict/sqlgen";

const generator = createSqlGenerator({ policy: readFileSync("policy.vd", "utf8") });
const expanded = generator.inlineSql("queries/list.sql", readFileSync("queries/list.sql", "utf8"));
```

### Host-SQL composition checks

`verdict generate` and `createSqlGenerator(...).inlineSql(...)` analyze the surrounding SQL to catch clause, join, and precedence mistakes that would bypass a valid Verdict predicate. Diagnostics report `file:line:col`, severity, and rule code:

| Code                            | Default | What it catches                                                                                                |
| :------------------------------ | :------ | :------------------------------------------------------------------------------------------------------------- |
| `unparenthesized-or-guard`      | `error` | Unparenthesized `OR` in `WHERE` or `JOIN` that lets sibling branches bypass authorization                      |
| `outer-join-on-primary-entity`  | `error` | `LEFT`/`RIGHT`/`FULL JOIN ... ON` checking a column from the preserved outer table instead of `WHERE`          |
| `self-authorizing-actor-column` | `error` | Actor and resource referencing columns on the same table alias                                                 |
| `partial-upsert-guard`          | `error` | `INSERT ... ON CONFLICT DO UPDATE` guarding only `DO UPDATE WHERE` while leaving the inserted source unguarded |
| `outer-join-missing-correlated` | `warn`  | Outer-join `ON` clause checking a nullable joined alias without `correlated => true`                           |
| `negated-authorization-filter`  | `warn`  | `NOT verdict.is_authorized(...)` (or `= FALSE`) used in a row filter                                           |
| `unguarded-projection-only`     | `warn`  | `SELECT` projecting `verdict.is_authorized(...)` with no authorization row filter                              |
| `self-table-in-locking-query`   | `warn`  | An expanded call reads the table locked by the statement or targeted by `UPDATE` or `DELETE`                   |

For intentional exceptions, place a suppression comment before the statement:

```sql
-- verdict-sql: allow(unguarded-projection-only)
SELECT d.id, verdict.is_authorized(User($1), 'read', Document(d.id)) AS can_read
FROM documents AS d;
```

Override severities project-wide under `sql.lint`:

```yaml
sql:
  lint:
    unguarded-projection-only: off
  inline:
    - src: "queries/*.sql"
      out: "src/generated/sql"
```

Both errors and warnings fail generation by default. Pass `--allow-warnings` to print warnings without failing the build.

## Testing policies locally

To test SQL-backed rules locally, add inline `test` blocks to the policy and supply sample facts for the rules to query. `verdict test` runs each block in memory using the supplied facts.

```verdict
test "membership and direct sharing" {
  in_workspace(Document:handbook, Workspace:acme);
  in_workspace(Document:roadmap, Workspace:acme);
  member(User:alice, Workspace:acme);
  shared_with(Document:handbook, User:bob);

  assert allow(User:alice, "read", Document:roadmap);
  assert allow(User:bob, "read", Document:handbook);
  assert not allow(User:bob, "read", Document:roadmap);
  assert not allow(User:carol, "read", Document:handbook);
}
```

```sh
npx verdict validate policy.vd
npx verdict test policy.vd
```

The CLI also provides formatting and an editor language server. To install `verdict` without Node.js (macOS Apple Silicon, Linux x64, and Linux arm64), use Homebrew (`brew install useverdict/tap/verdict`) or the shell installer (`curl -fsSL https://useverdict.dev/install.sh | sh`). See [`@useverdict/cli`](packages/cli/README.md) for all commands and install options.

## SQLite support

For local testing or SQLite applications, [`@useverdict/sqlite`](packages/sqlite/README.md) evaluates policies against your SQLite tables over Node.js `node:sqlite` (`DatabaseSync`) or custom async SQLite adapters.

## Verdict for general logic programming

Verdict is a general-purpose, typed logic language whose ergonomics were shaped for authorization. You can also use it for non-authorization workloads:

- **SQL-backed rules:** Use the general profile in `@useverdict/verdict` to compile custom rules to PostgreSQL or SQLite and run checks, queries, and proofs against your existing tables.
- **Logic scripting:** Run `.vd` scripts directly with `verdict run` or `vdrt` (`@useverdict/runtime`) with no database setup required:

```verdict
depends_on(Service:api, Service:auth);
depends_on(Service:auth, Service:db);

reaches(a, b) if depends_on(a, b);
reaches(a, c) if depends_on(a, b) and reaches(b, c);

reaches(Service:api, ?target)?;
```

```sh
npx verdict run script.vd
# or with @useverdict/runtime:
npx vdrt script.vd
```

## Packages

| Package                                                     | Role                                                                                                |
| :---------------------------------------------------------- | :-------------------------------------------------------------------------------------------------- |
| [`@useverdict/verdict`](packages/verdict/README.md)         | Authorization client (`authorize`, `enforce`, `enumerate`, `filter`, `sql`), AOT and SQL generation |
| [`@useverdict/postgres`](packages/postgres/README.md)       | PostgreSQL backend, driver adapters, and Drizzle/Kysely/Prisma integrations                         |
| [`@useverdict/sqlite`](packages/sqlite/README.md)           | SQLite backend and `node:sqlite` / async adapters                                                   |
| [`@useverdict/cli`](packages/cli/README.md)                 | `verdict` CLI (`validate`, `test`, `run`, `fmt`, `lsp`, `generate`)                                 |
| [`@useverdict/runtime`](packages/runtime/README.md)         | Program and test execution library with `vdrt` runner                                               |
| [`@useverdict/language`](packages/language/README.md)       | Lexer, parser, validator, and table-mapping compiler                                                |
| [`@useverdict/engine`](packages/engine/README.md)           | Declarative logic-to-SQL compiler and evaluation core                                               |
| [`@useverdict/fmt`](packages/fmt/README.md)                 | Code formatter (`verdict-fmt`)                                                                      |
| [`@useverdict/lsp`](packages/lsp/README.md)                 | Language Server Protocol server and static linter (`verdict-lsp`)                                   |
| [`@useverdict/tree-sitter`](packages/tree-sitter/README.md) | Tree-sitter grammar and WebAssembly parser                                                          |
| [`@useverdict/values`](packages/values/README.md)           | Signed 64-bit integer normalization and JSON serialization helpers                                  |

## License

Verdict is licensed under the [Apache License, Version 2.0](LICENSE).

**Trademarks:** Verdict™ and the Verdict logos and wordmarks (in any color or configuration) are product names and trademarks of Marc Porciuncula (trading as Strange Computer). The Apache-2.0 license does not grant permission to use the Verdict name, wordmarks, or logos to endorse, promote, or brand derivative works or third-party services; see [NOTICE](NOTICE) and Section 6 of the [LICENSE](LICENSE).
