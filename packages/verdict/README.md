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

Start your policy with `@database("postgres")` or `@database("sqlite")` to match the backend you pass to `createClient`. Use `@table(...)` to declare the tables that supply facts. Generate `verdict.catalog.json` from your policy with `verdict generate catalog policy.vd --output verdict.catalog.json`. The JSON file contains an array of the tables and columns that supply facts. Pass it to the PostgreSQL backend as `sources`. The authorization profile uses your policy’s `allow` and `deny` rules to decide access.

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

`client.sql.isAuthorized` defaults to a semi-join for nonrecursive PostgreSQL rules. Pass `{ correlated: true }` to force a correlated `EXISTS`, or `{ traversal: "auto" | "resource" | "actor" }` to choose the traversal direction for recursive resource checks. Pass `column(...)` for both actor and resource to correlate two outer columns; use distinct qualified aliases and supply the third `physicalType` argument when a mapping is ambiguous:

```ts
const auth = client.sql.isAuthorized(column("u.id", "User"), "read", column("d.id", "Document"), {
  correlated: true,
  traversal: "resource",
});
```

`client.sql.authorizedIds(actor, action, wildcard("Document"))` returns a one-column fragment of distinct authorized IDs for `IN` or `JOIN` composition.

Inline `test` blocks can assert `authorize(...)` to evaluate `allow` with `deny` precedence (matching `client.authorize` and `client.enforce`), as well as `allow` and `deny` rules individually.

## API summary

- **`createClient(options)`**: Compiles your program source (`program`) against a `backend` (`@useverdict/postgres` or `@useverdict/sqlite`). Use `profile: "authorization"` for `allow`/`deny` authorization checks, or `profile: "general"` for custom non-authorization rules (`check`, `query`, `prove`). If the policy declares `@profile(...)`, it must match `profile` (`profile-mismatch` otherwise).
- **`authorize(actor, action, resource, options?)`**: Evaluates whether access is allowed.
- **`enforce(actor, action, resource, options?)`**: Resolves when allowed, or throws `options.error`, the client default `error`, or `AuthorizationDeniedError`.
- **`enumerate(actor, action, resource, options?)`**: Replaces one position with `wildcard(type?)` or `null` and returns the matching values as a `Set` (supports `{ limit, overflow: "throw" | "truncate" }`).
- **`filter(actor, action, items, options?)`**: Filters a candidate array in input order (pass `{ mapResource, chunkSize }` for domain objects).
- **`sql.isAuthorized(...)` / `sql.authorizedIds(...)`**: Compiles parameterized SQL fragments (`{ sql, parameters }`) using `column(ref, type?, physicalType?)` or `wildcard(type)` for direct query composition.
- **`check` / `query` / `prove`** evaluate general rules (`check`, `query`) and show the matching facts behind a decision (`prove`).
- **`verifyTables`** checks that the tables, views, and mapped columns declared with `@table(...)` exist and that their column types match. PostgreSQL also checks deterministic collations on `text` columns. Both SQL backends check read access with `SELECT ... LIMIT 0` and report mismatches in a `TableVerificationError`.
- **Value helpers**: `identity(type, id)`, `constant(value)`, `fact(name, ...terms)` (for per-request `options.contextFacts`), `wildcard(type?)`, and `column(ref, type?, physicalType?)`.

## License

Apache-2.0
