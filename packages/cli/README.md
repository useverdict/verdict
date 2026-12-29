# `@useverdict/cli`

Command-line tooling for authoring, validating, formatting, testing, and running [Verdict](https://github.com/useverdict/verdict#readme) programs and scripts, and for generating typed clients, inlined SQL, and table catalogs.

## Installation

Install `verdict` with Homebrew or the shell installer (macOS Apple Silicon, Linux x64, and Linux arm64):

```sh
# Homebrew
brew install useverdict/tap/verdict

# Shell installer (installs to ~/.local/bin by default)
curl -fsSL https://useverdict.dev/install.sh | sh
```

The shell installer supports `VERDICT_VERSION` to pin a specific version (for example `VERDICT_VERSION=0.1.1`) and `VERDICT_INSTALL_DIR` to choose the target directory.

To install as a project dependency with npm (requires Node.js 24 or later):

```sh
npm install -D @useverdict/cli
```

## Commands

| Command                      | Purpose                                                                                         |
| :--------------------------- | :---------------------------------------------------------------------------------------------- |
| `verdict validate [file]`    | Check syntax, semantic validity, and static lint warnings (defaults to `policy.vd`).            |
| `verdict test <file>`        | Execute inline `test "..." { ... }` blocks in an isolated in-memory runtime.                    |
| `verdict run <file>`         | Execute a Verdict script locally.                                                               |
| `verdict fmt [files...]`     | Format `.vd` files (reads stdin by default; supports `--write` / `-w` and `--check`).           |
| `verdict generate`           | Generate TypeScript clients, inlined SQL templates, and table catalogs from `verdict.gen.yaml`. |
| `verdict lsp --stdio`        | Start the Verdict Language Server over stdio for editor integrations.                           |
| `verdict commands`           | List available CLI commands.                                                                    |
| `verdict describe <command>` | Inspect a command's arguments, schemas, effects, and examples.                                  |
| `verdict search <query>`     | Search CLI commands by intent.                                                                  |

## Generate clients, SQL, and catalogs

`verdict generate` reads `verdict.gen.yaml` from the current directory by default. It writes TypeScript ahead-of-time clients, expanded SQL templates, and JSON table catalogs. Run `verdict generate --check` in CI to fail when committed generated files drift from the policy and configuration.

| Flag               | Purpose                                                                                                 |
| :----------------- | :------------------------------------------------------------------------------------------------------ |
| `--config <path>`  | Select a configuration file (default `verdict.gen.yaml`). Paths inside the file resolve relative to it. |
| `--check`          | Compare existing generated files without writing.                                                       |
| `--allow-warnings` | Print SQL lint warnings without failing generation. Errors still fail.                                  |
| `--target <names>` | Generate only the named targets: `typescript`, `sql`, `catalog`, `go`. Repeatable or comma-separated.   |
| `--skip <names>`   | Omit the named targets. Repeatable or comma-separated; mutually exclusive with `--target`.              |

```sh
# Generate every configured target
verdict generate

# Verify generated files in CI
verdict generate --check

# Generate only the TypeScript client and catalog
verdict generate --target typescript,catalog

# Skip SQL inlining and allow lint warnings
verdict generate --skip sql --allow-warnings

# Use a different configuration file
verdict generate --config config/verdict.gen.yaml
```

### `verdict.gen.yaml` v1

A single configuration can drive all targets. Set `authorize` and `queries` at the root to share defaults across TypeScript targets; a target can override either key.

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
  lint:
    unguarded-projection-only: off
```

`catalog:` accepts a path string, an `{ out: path }` mapping, or a list of either. `sql.inline:` accepts a list of `{ src, out }` entries; `src` may be a glob, and `out` may be a directory or a single `.gen.sql` file.

The `typescript:` target accepts one mapping or a list of mappings:

| Key                   | Meaning                                                                               |
| :-------------------- | :------------------------------------------------------------------------------------ |
| `out`                 | Output directory; default `src/generated/verdict`.                                    |
| `id_types`            | `raw` (default) or `branded` entity ID types.                                         |
| `integer_mode`        | `bigint` (default), `number`, or `adaptive`.                                          |
| `sql_variants`        | `specialized` (default) or `shared`.                                                  |
| `max_variants`        | Maximum specialized SQL variants per entry point; default `64`.                       |
| `sql_comments`        | Include rule provenance comments in generated SQL; default `false`.                   |
| `defensive_collation` | Emit `COLLATE "C"` byte-equality text comparisons; default `false`.                   |
| `use_search_path`     | Resolve unqualified table names through PostgreSQL `search_path`; default `false`.    |
| `emit_test_fake`      | Emit an isolated `fake.gen.ts`; default `false`.                                      |
| `authorize`           | Map resource types to `actions` (`"*"` or a list) and `operations`.                   |
| `queries`             | Custom query methods with `name`, `query`, `inputs`, and `mode` (`check` or `query`). |

The `operations` values are `authorize`, `enforce`, `enumerate`, `filter`, `sql.is_authorized`, and `sql.authorized_ids`.

### Generated TypeScript clients

The TypeScript target writes `verdict.gen.ts`, `templates.gen.ts`, `sql/*.gen.sql`, and optionally `fake.gen.ts`. The generated `verdict.gen.ts` exports `createVerdict(adapter)` and `createVerdictSql()`:

```ts
import { createVerdict, createVerdictSql } from "./generated/verdict/verdict.gen.js";
import { createNodePostgresAdapter } from "@useverdict/postgres/adapters/node-postgres";

const client = createVerdict(createNodePostgresAdapter(pool));

const allowed = await client.document.authorize("alice", "read", "handbook");
const ids = await client.document.enumerate("alice", "read");
const visible = await client.document.filter("alice", "read", rows, (row) => row.id);

const fragment = client.document.sql.isAuthorized("alice", "read", "d.id");

const sql = createVerdictSql();
const connectionless = sql.document.sql.isAuthorized("alice", "read", "d.id");
```

When the policy declares runtime bindings such as `declare $org_id: Organization;`, call `.bind({ orgId: "acme" })` on the root returned by `createVerdict(adapter)` or `createVerdictSql()`. Generated clients import only the compiler-free `@useverdict/verdict/aot` runtime.

With `emit_test_fake: true`, `fake.gen.ts` exports `createFakeVerdict(...)` and stub helpers such as `allowDocument(...)`, `denyDocument(...)`, and `onDocumentAuthorize(...)`. It is intentionally not re-exported from `verdict.gen.ts`.

### Adapter-typed ORM integrations

Bind the ORM once at `createVerdict(...)`. `withTx(tx)` and `client.<resource>.sql.isAuthorized(...)` return native ORM SQL types:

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

## Inline authorization into SQL templates

The `sql:` target expands `verdict.is_authorized(...)`, `verdict.authorized_ids(...)`, and `verdict.filter_ids(...)` in raw `.sql`, PgTyped (`:name!` / `:name?`), and Prisma TypedSQL templates. Configure `sql.inline` with source globs and output paths:

```yaml
sql:
  inline:
    - src: "queries/*.sql"
      out: "src/generated/sql"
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

For custom build pipelines, `@useverdict/verdict/sqlgen` exposes `createSqlGenerator({ policy })` and `generator.inlineSql(filename, sqlText)` with the same expansion and lint behavior.

### Host-SQL composition checks

`verdict generate` and `createSqlGenerator(...).inlineSql(...)` analyze the surrounding SQL and report `file:line:col` diagnostics for eight checks:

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

Suppress intentional exceptions with a comment before the statement:

```sql
-- verdict-sql: allow(unguarded-projection-only)
SELECT d.id, verdict.is_authorized(User($1), 'read', Document(d.id)) AS can_read
FROM documents AS d;
```

Override severities under `sql.lint` with `error`, `warn`, or `off`. Errors and warnings fail generation by default; pass `--allow-warnings` to let warnings pass.

## PostgreSQL timestamp mappings

Catalogs preserve `"timestamptz:s"` and `"timestamptz:ms"` `@table` mappings for `int` values stored as native PostgreSQL `timestamptz` epoch seconds or milliseconds. `verifyTables()` checks that the underlying column is `timestamptz`.

## Authoring workflows

```sh
# Validate, format-check, and test in CI
verdict fmt --check policy.vd
verdict validate policy.vd --json
verdict test script.vd --json
```

Use `verdict validate file.vd --mode script --profile general` to set validation options from the command line. `--profile` selects the profile for files without an `@profile(...)` header, and fails with `profile-mismatch` when it conflicts with an explicit `@profile(...)` header. When flags are omitted, validation uses the same [directives and defaults](../language/README.md#validation-settings-for-tools) as the editor. `verdict run`, `verdict test`, `vdrt`, and `createClient` also honor `@profile(...)` headers and report `profile-mismatch` when a caller requests a conflicting profile.

Validation output includes the resolved mode and profile. With `--json`, `modeSource` and `profileSource` report how the corresponding setting was chosen. Values are `flag` for a CLI flag, `directive` for an `@profile(...)` header (`profileSource`) or a `// @verdict:validate mode=...` comment (`modeSource`), and `detected` for an inferred setting. All four fields are `null` if the file could not be read or parsed.

Lint warnings fail validation by default. Pass `--allow-warnings` to report lint warnings with exit status `0`, or `--skip-warnings` to omit them. When `--mode` overrides a different value in a `// @verdict:validate mode=...` comment, the CLI reports an operational warning on stderr or in the JSON `warnings` array. Operational warnings leave validation and the exit status unchanged.

## License

Apache-2.0
