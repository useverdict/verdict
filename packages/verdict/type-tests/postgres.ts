import { createNeonAdapter } from "@useverdict/postgres/adapters/neon";
import { createPostgresBackend } from "@useverdict/postgres";
import { createNodePostgresAdapter } from "@useverdict/postgres/adapters/node-postgres";
import { createPostgresJsAdapter } from "@useverdict/postgres/adapters/postgres-js";
import {
  column,
  createClient,
  createPostgresSqlCompiler,
  identity,
  wildcard,
} from "../src/index.js";
import type { PostgresSqlCompilation } from "@useverdict/postgres";

const pg = createNodePostgresAdapter();
const postgresJs = createPostgresJsAdapter();
type PgConnection = NonNullable<Parameters<typeof pg.withConnection>[0]["conn"]>;
type PostgresJsConnection = NonNullable<Parameters<typeof postgresJs.withConnection>[0]["conn"]>;
type PostgresJsTransaction = NonNullable<Parameters<typeof postgresJs.withConnection>[0]["tx"]>;

async function postgresRequestTypes(
  conn: PostgresJsConnection,
  tx: PostgresJsTransaction,
  pgConn: PgConnection,
) {
  const client = createClient({
    backend: createPostgresBackend({ adapter: postgresJs, sources: [] }),
    profile: "authorization",
    program: "",
  });
  const actor = identity("User", "alice");
  const resource = identity("Document", "doc");
  const query = { name: "grant", terms: [actor, resource] };

  await client.verifyTables();
  await client.verifyTables({ conn });
  const allowed: boolean = await client.authorize(actor, "read", resource, { conn });
  void allowed;
  await client.enforce(actor, "read", resource, { tx });
  await client.enumerate(actor, "read", null, { conn });
  await client.filter(actor, "read", [resource], { tx });
  await client.check(query, { conn });
  await client.query(query, { tx });
  await client.prove(query, { conn });

  // @ts-expect-error A reserved Postgres.js connection cannot enter the transaction slot.
  await client.enforce(actor, "read", resource, { tx: conn });
  // @ts-expect-error Filter retains the configured driver's connection type.
  await client.filter(actor, "read", [resource], { conn: pgConn });
  // @ts-expect-error Query options retain the exclusive connection selection.
  await client.query(query, { conn, tx });
  // @ts-expect-error Filter options retain the exclusive connection selection.
  await client.filter(actor, "read", [resource], { conn, tx });
  // @ts-expect-error Query options accept native handles only.
  await client.query(query, { tx, executor: { query: async () => ({ rows: [] }) } });
  // @ts-expect-error Snapshot management is internal to filter.
  await client.withSnapshot(() => true, { tx });
}
void postgresRequestTypes;

const neon = createNeonAdapter();
type NeonConnection = NonNullable<Parameters<typeof neon.withConnection>[0]["conn"]>;

async function otherDriverRequests(pgConn: PgConnection, neonConn: NeonConnection) {
  const program = "";
  const profile = "general" as const;
  const query = { name: "grant", terms: [] };
  const pgClient = createClient({
    program,
    profile,
    backend: createPostgresBackend({ adapter: pg, sources: [] }),
  });
  const neonClient = createClient({
    program,
    profile,
    backend: createPostgresBackend({ adapter: neon, sources: [] }),
  });
  await pgClient.verifyTables({ conn: pgConn });
  await pgClient.check(query, { tx: pgConn });
  await neonClient.verifyTables({ conn: neonConn });
  await neonClient.check(query, { tx: neonConn });
  // @ts-expect-error A Neon handle is not a node-postgres connection.
  await pgClient.verifyTables({ conn: neonConn });
  // @ts-expect-error A node-postgres handle is not a Neon transaction.
  await neonClient.check(query, { tx: pgConn });

  // @ts-expect-error Table verification selects exactly one native handle.
  await pgClient.verifyTables({ conn: pgConn, tx: pgConn });
  // @ts-expect-error Configure an adapter to integrate a database.
  createPostgresBackend({ executor: { query: async () => ({ rows: [] }) } });
  // @ts-expect-error Table verification does not take an executor override.
  await pgClient.verifyTables({ executor: { query: async () => ({ rows: [] }) } });
}
void otherDriverRequests;

function compilationRequests(conn: PgConnection, tx: PostgresJsTransaction) {
  const program = "";
  const backend = createPostgresSqlCompiler({ sources: [] });
  const general = createClient({ program, profile: "general", backend });
  const client = createClient({ program, profile: "authorization", backend });
  const actor = identity("User", "alice");
  const resource = identity("Document", "doc");
  const query = { name: "grant", terms: [actor, resource] };
  const compilation: PostgresSqlCompilation = general.compile(query, { result: "proof" });
  void compilation;
  client.compile(query, { result: "check" });
  client.compile(query, { result: "bindings" });
  client.sql.isAuthorized(actor, "read", column("doc.id", "Document"));
  client.sql.authorizedIds(actor, "read", wildcard("Document"));
  // @ts-expect-error SQL composition helpers require the authorization profile.
  void general.sql;
  // @ts-expect-error Compilation does not take a connection.
  client.compile(query, { conn });
  // @ts-expect-error Compilation does not take a transaction.
  client.compile(query, { tx });
  // @ts-expect-error A compiler cannot authorize.
  client.authorize(actor, "read", resource);
  // @ts-expect-error A compiler cannot enforce.
  client.enforce(actor, "read", resource);
  // @ts-expect-error Enumeration is available through SQL composition.
  client.enumerate(actor, "read", wildcard("Document"));
  // @ts-expect-error A compiler cannot filter by executing SQL.
  client.filter(actor, "read", [resource]);
  // @ts-expect-error Table verification requires an executing backend.
  client.verifyTables();
  // @ts-expect-error The execution backend requires an adapter.
  createPostgresBackend({});
}
void compilationRequests;
