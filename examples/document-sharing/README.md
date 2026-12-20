# Document sharing

A runnable PostgreSQL example modeling a simple document-sharing app: workspace members can read every document in their workspace, and a direct share grants another user access to an individual document.

The example uses one policy for both individual authorization checks (`client.authorize`) and a SQL list query (`client.sql.isAuthorized`). With the seeded data in [`schema.sql`](schema.sql) (two documents, `handbook` and `roadmap`, in the `acme` workspace):

| User  | Relationship                 | Read access          |
| :---- | :--------------------------- | :------------------- |
| Alice | Member of the Acme workspace | Handbook and roadmap |
| Bob   | Direct share on the handbook | Handbook only        |
| Carol | No membership or share       | Neither document     |

## Run

Requires Node.js 24 or later, PostgreSQL, and the `psql` command. Copy this directory outside the Verdict checkout, then run the commands from that copy.

Install the SDK, PostgreSQL backend, driver, and CLI:

```sh
npm install
```

Set `DATABASE_URL` to an empty development database. Create and seed the example tables:

```sh
export DATABASE_URL=postgresql://localhost/verdict_example
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f schema.sql
```

Generate `verdict.catalog.json` from [`verdict.gen.yaml`](verdict.gen.yaml) (`verdict generate`), which describes the policy's table mappings for the backend, then run the application:

```sh
npm run catalog
npm start
```

To check that `verdict.catalog.json` matches the policy and configuration without writing changes:

```sh
npm run catalog:check
```

Expected application output:

```text
Alice can read roadmap: true
Bob can read handbook: true
Bob can read roadmap: false
Carol can read handbook: false
Documents Bob can read: [ { id: 'handbook', title: 'Team handbook' } ]
```

Run the inline policy test without a database connection:

```sh
npm test
```

## Files

- [`schema.sql`](schema.sql) creates the application tables and seeds two documents, one workspace membership, and one direct share.
- [`policy.vd`](policy.vd) maps those tables to facts, defines the two read rules, and includes an inline test.
- [`verdict.gen.yaml`](verdict.gen.yaml) configures `verdict generate` to emit `verdict.catalog.json`.
- [`app.mjs`](app.mjs) checks access and composes the same policy into a SQL document query.
