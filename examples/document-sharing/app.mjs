import { readFileSync } from "node:fs";
import { Pool } from "pg";
import { column, createClient, identity } from "@useverdict/verdict";
import { createPostgresBackend, createNodePostgresAdapter } from "@useverdict/postgres";

const program = readFileSync(new URL("./policy.vd", import.meta.url), "utf8");
const sources = JSON.parse(
  readFileSync(new URL("./verdict.catalog.json", import.meta.url), "utf8"),
);
const pool = new Pool({ connectionString: process.env.DATABASE_URL });
const client = createClient({
  program,
  profile: "authorization",
  backend: createPostgresBackend({
    sources,
    adapter: createNodePostgresAdapter(pool),
  }),
});

try {
  await client.verifyTables();

  const handbook = identity("Document", "handbook");
  const roadmap = identity("Document", "roadmap");
  const alice = identity("User", "alice");
  const bob = identity("User", "bob");
  const carol = identity("User", "carol");

  console.log("Alice can read roadmap:", await client.authorize(alice, "read", roadmap));
  console.log("Bob can read handbook:", await client.authorize(bob, "read", handbook));
  console.log("Bob can read roadmap:", await client.authorize(bob, "read", roadmap));
  console.log("Carol can read handbook:", await client.authorize(carol, "read", handbook));

  const auth = client.sql.isAuthorized(
    identity("User", "bob"),
    "read",
    column("documents.id", "Document"),
  );
  const { rows } = await pool.query(
    `SELECT id, title FROM documents WHERE ${auth.sql} ORDER BY id LIMIT 50`,
    auth.parameters,
  );
  console.log("Documents Bob can read:", rows);
} finally {
  await pool.end();
}
