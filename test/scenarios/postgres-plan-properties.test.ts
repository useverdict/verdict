import { PGlite } from "@electric-sql/pglite";
import type { Query } from "@useverdict/engine";
import { createFactSources, parseAndCompileProgram } from "@useverdict/language";
import { createPostgresBackend, createPostgresSqlCompiler } from "@useverdict/postgres";
import { column, createClient, identity } from "@useverdict/verdict";
import { expect, test } from "vitest";
import {
  evaluateReference,
  normalizeBindings,
} from "../test-fixtures/src/compiler/reference-evaluator.js";

import { observingPostgresAdapter, openPostgresDatabase } from "./postgres-fixture.js";
import type { Statement } from "./sql-target.js";

type ExplainNode = {
  "Node Type": string;
  "Relation Name"?: string;
  "Index Name"?: string;
  "Index Cond"?: string;
  "Join Type"?: string;
  Filter?: string;
  Plans?: ExplainNode[];
};

function collectPlanNodes(plan: ExplainNode): ExplainNode[] {
  const nodes: ExplainNode[] = [plan];
  for (const child of plan.Plans ?? []) {
    nodes.push(...collectPlanNodes(child));
  }
  return nodes;
}

async function explainPlan(
  db: PGlite,
  sql: string,
  parameters: readonly unknown[],
): Promise<ExplainNode[]> {
  await db.exec("SET enable_seqscan = off");
  try {
    const { rows } = await db.query<{ "QUERY PLAN": Array<{ Plan: ExplainNode }> }>(
      `EXPLAIN (FORMAT JSON, COSTS OFF) ${sql}`,
      [...parameters],
    );
    return collectPlanNodes(rows[0]["QUERY PLAN"][0].Plan);
  } finally {
    await db.exec("SET enable_seqscan = on");
  }
}

function isIndexScan(node: ExplainNode): boolean {
  return (
    node["Node Type"] === "Index Scan" ||
    node["Node Type"] === "Index Only Scan" ||
    node["Node Type"] === "Bitmap Index Scan"
  );
}

test("postgres plan uses native timestamptz index without casting indexed column", async () => {
  const db = new PGlite();
  try {
    await db.exec(`
      CREATE TABLE documents (
        id text PRIMARY KEY
      );
      CREATE TABLE leases (
        doc_id text NOT NULL REFERENCES documents(id),
        expires_at timestamptz NOT NULL
      );
      CREATE INDEX leases_expires_at_idx ON leases (expires_at);
      INSERT INTO documents VALUES ('doc-expired'), ('doc-active');
      INSERT INTO leases VALUES
        ('doc-expired', to_timestamp(1700000000)),
        ('doc-active', to_timestamp(1700007200));
    `);

    const program = `
      @database("postgres")

      @table("leases", doc_id: "text", expires_at: "timestamptz:s")
      declare lease(Document, int);

      allow(user: User, "read", doc: Document) if
        lease(doc, expires_at) and
        expires_at > 1700003600;
    `;

    const sources = createFactSources(parseAndCompileProgram(program), "postgres");
    const client = createClient({
      program,
      profile: "authorization",
      backend: createPostgresSqlCompiler({ sources }),
    });

    const fragment = client.sql.isAuthorized(
      identity("User", "alice"),
      "read",
      column("d.id", "Document"),
    );
    const sql = `SELECT d.id FROM documents d WHERE ${fragment.sql} ORDER BY d.id`;
    const { rows } = await db.query<{ id: string }>(sql, [...fragment.parameters]);
    expect(rows).toEqual([{ id: "doc-active" }]);
    expect(fragment.sql).not.toMatch(/EXTRACT\s*\(\s*EPOCH/i);

    const nodes = await explainPlan(db, sql, fragment.parameters);
    const leaseIndexScan = nodes.find(
      (node) => isIndexScan(node) && node["Index Name"] === "leases_expires_at_idx",
    );
    expect(leaseIndexScan).toBeDefined();
    expect(leaseIndexScan?.["Index Cond"]).toContain("expires_at >");
  } finally {
    await db.close();
  }
}, 30_000);

test("postgres plan uses native uuid index on direct authorize lookup", async () => {
  const db = new PGlite();
  try {
    const userId = "00000000-0000-0000-0000-000000000010";
    const docId = "00000000-0000-0000-0000-000000000020";
    await db.exec(`
      CREATE TABLE document_grants (
        user_id uuid NOT NULL,
        document_id uuid NOT NULL,
        role text NOT NULL,
        PRIMARY KEY (user_id, document_id)
      );
      INSERT INTO document_grants VALUES ('${userId}', '${docId}', 'editor');
    `);

    const program = `
      @database("postgres")

      @table("document_grants", user_id: "uuid", document_id: "uuid", role: "text")
      declare grant_role(User, Document, string);

      allow(user: User, "edit", doc: Document) if
        grant_role(user, doc, "editor");
    `;

    const sources = createFactSources(parseAndCompileProgram(program), "postgres");
    const statements: Statement[] = [];
    const client = createClient({
      program,
      profile: "authorization",
      backend: createPostgresBackend({
        sources,
        adapter: observingPostgresAdapter(db, statements),
      }),
    });

    const allowed = await client.authorize(
      identity("User", userId),
      "edit",
      identity("Document", docId),
    );
    expect(allowed).toBe(true);
    expect(statements).toHaveLength(1);
    expect(statements[0].sql).toContain("::uuid");
    expect(statements[0].sql).not.toContain("^[0-9a-f]{8}");

    const nodes = await explainPlan(db, statements[0].sql, statements[0].parameters);
    const pkScan = nodes.find(
      (node) => isIndexScan(node) && node["Index Name"] === "document_grants_pkey",
    );
    expect(pkScan).toBeDefined();
    expect(pkScan?.["Index Cond"]).toContain("user_id");
    expect(pkScan?.["Index Cond"]).toContain("document_id");
  } finally {
    await db.close();
  }
}, 30_000);

test("postgres plan uses indexed semi-join membership for sql.isAuthorized", async () => {
  const db = new PGlite();
  try {
    const userId = "00000000-0000-0000-0000-000000000031";
    const itemA = "00000000-0000-0000-0000-000000000041";
    const itemB = "00000000-0000-0000-0000-000000000042";
    await db.exec(`
      CREATE TABLE items (
        id uuid PRIMARY KEY,
        title text NOT NULL
      );
      CREATE TABLE item_shares (
        user_id uuid NOT NULL,
        item_id uuid NOT NULL REFERENCES items(id)
      );
      CREATE INDEX item_shares_user_item_idx ON item_shares (user_id, item_id);
      INSERT INTO items VALUES
        ('${itemA}', 'Visible'),
        ('${itemB}', 'Hidden');
      INSERT INTO item_shares VALUES ('${userId}', '${itemA}');
    `);

    const program = `
      @database("postgres")

      @table("item_shares", user_id: "uuid", item_id: "uuid")
      declare shared_with(User, Item);

      allow(user: User, "read", item: Item) if
        shared_with(user, item);
    `;

    const sources = createFactSources(parseAndCompileProgram(program), "postgres");
    const client = createClient({
      program,
      profile: "authorization",
      backend: createPostgresSqlCompiler({ sources }),
    });

    const fragment = client.sql.isAuthorized(
      identity("User", userId),
      "read",
      column("i.id", "Item"),
    );
    const sql = `SELECT i.id::text AS id FROM items i WHERE ${fragment.sql} ORDER BY i.id`;
    const { rows } = await db.query<{ id: string }>(sql, [...fragment.parameters]);
    expect(rows).toEqual([{ id: itemA }]);

    const nodes = await explainPlan(db, sql, fragment.parameters);
    const shareIndexScan = nodes.find(
      (node) => isIndexScan(node) && node["Index Name"] === "item_shares_user_item_idx",
    );
    expect(shareIndexScan).toBeDefined();
    expect(shareIndexScan?.["Index Cond"]).toContain("user_id");
  } finally {
    await db.close();
  }
}, 30_000);

test.each([false, true])(
  "postgres evaluates literal delegation with recursive folder inheritance set to %s",
  async (recursive) => {
    const policy = parseAndCompileProgram(`
      @database("postgres")
      @table("grants", actor: "text", folder: "text")
      declare folder_grant(User, Folder);
      @table("parents", child: "text", parent: "text")
      declare parent(Folder, Folder);

      permission(u: User, "admin", f: Folder) if folder_grant(u, f);
      permission(u: User, "read", f: Folder) if can_read(u, f);
      can_read(u: User, f: Folder) if permission(u, "admin", f);
      ${recursive ? 'permission(u: User, "read", f: Folder) if parent(f, p) and permission(u, "read", p);' : ""}
    `);
    const actor = identity("User", "alice");
    const root = identity("Folder", "root");
    const child = identity("Folder", "child");
    const facts = [
      { name: "folder_grant", terms: [actor, root] },
      { name: "parent", terms: [child, root] },
      { name: "parent", terms: [root, child] },
    ];
    const query: Query = {
      name: "permission",
      terms: [
        actor,
        { kind: "variable", name: "action" },
        { kind: "variable", name: "folder", qualifier: "Folder" },
      ],
    };
    const sources = createFactSources(policy, "postgres");
    const db = await openPostgresDatabase(sources, facts);
    try {
      const statements: Statement[] = [];
      const backend = createPostgresBackend({
        sources,
        adapter: observingPostgresAdapter(db, statements),
      });
      const actual = await backend.evaluator.createProgram({ rules: policy.clauses }).query(query);
      const reference = evaluateReference({
        rules: policy.clauses,
        facts,
        query,
        result: "bindings",
        limits: { maxIterations: 100, maxTuples: 5000 },
      });
      expect(reference.kind).toBe("success");
      if (reference.kind !== "success" || reference.answer.kind !== "bindings")
        throw new Error("Expected reference bindings");
      expect(normalizeBindings(actual)).toEqual(normalizeBindings(reference.answer.bindings));
      expect(actual).toHaveLength(reference.answer.bindings.length);
      expect(statements).toHaveLength(1);
      expect(/\bWITH RECURSIVE\b/i.test(statements[0].sql)).toBe(recursive);
    } finally {
      await db.close();
    }
  },
  30_000,
);
