import { expect, it } from "vitest";
import pg from "pg";
import { createFactSources, parseAndCompileProgram } from "@useverdict/language";
import { createPostgresBackend } from "@useverdict/postgres";
import { createNodePostgresAdapter } from "@useverdict/postgres/adapters/node-postgres";
import { createClient, identity, column, wildcard } from "./index.js";

it.runIf(Boolean(process.env.VERDICT_PG_TEST_URL)).each([false, true])(
  "filters grants, recursive edges, proofs and composed SQL with deny rules %s",
  async (withDeny) => {
    const tx = new pg.Client({ connectionString: process.env.VERDICT_PG_TEST_URL });
    await tx.connect();
    try {
      await tx.query(`
        BEGIN;
        CREATE TEMP TABLE grants(
          actor varchar(64), doc varchar(64), deleted_at timestamptz,
          archive_time timestamptz DEFAULT now(), role varchar(64),
          visible bool DEFAULT true, rank bigint DEFAULT -1
        );
        INSERT INTO grants(actor, doc, role) VALUES
          ('alice','root','editor'), ('alice','null',NULL), ('alice','excluded','client'),
          ('alice','deleted','editor'), ('alice','hidden','editor'),
          ('alice','recent','editor'), ('alice','special','owner''s');
        UPDATE grants SET deleted_at = now() WHERE doc = 'deleted';
        UPDATE grants SET visible = false WHERE doc = 'hidden';
        UPDATE grants SET archive_time = NULL WHERE doc = 'recent';
        UPDATE grants SET rank = 1 WHERE doc = 'special';
        CREATE TEMP TABLE edges(child varchar(64), parent varchar(64), hidden boolean);
        INSERT INTO edges VALUES ('child','root',false), ('blocked','child',true), ('orphan','deleted',false);
        CREATE TEMP TABLE denials(actor varchar(64), doc varchar(64), revoked boolean);
        INSERT INTO denials VALUES ('alice','root',true), ('alice','special',false);
      `);
      const deny = `
        @table("pg_temp.denials", actor: "text", doc: "varchar")
        @where(revoked == false)
        declare blocked(User, Document);
        deny(actor, "read", doc) if blocked(actor, doc);`;
      const program = `@database("postgres")
        const $excluded = "client";
        @table("pg_temp.grants", actor: "varchar", doc: "text")
        @where(deleted_at == null and archive_time != null and visible == true
          and role != $excluded and (rank == -1 or role == "owner's"))
        declare grant(User, Document);
        @table("pg_temp.edges", child: "varchar", parent: "varchar")
        @where(hidden != true)
        declare edge(Document, Document);
        access(actor, doc) if grant(actor, doc);
        access(actor, doc) if edge(doc, parent) and access(actor, parent);
        allow(actor, "read", doc) if access(actor, doc);
        ${withDeny ? deny : ""}`;
      const client = createClient({
        profile: "authorization",
        program,
        backend: createPostgresBackend({
          adapter: createNodePostgresAdapter(),
          sources: createFactSources(parseAndCompileProgram(program), "postgres"),
        }),
      });
      await client.verifyTables({ tx });
      const actor = identity("User", "alice");
      const doc = (id: string) => identity("Document", id);
      const ids = withDeny ? ["child", "root"] : ["child", "root", "special"];
      const candidates = [
        "child",
        "root",
        "special",
        "null",
        "excluded",
        "deleted",
        "hidden",
        "recent",
        "blocked",
        "orphan",
      ];
      for (const id of candidates)
        expect(await client.authorize(actor, "read", doc(id), { tx }), id).toBe(ids.includes(id));
      expect(await client.filter(actor, "read", candidates.map(doc), { tx })).toEqual(ids.map(doc));
      expect(await client.enumerate(actor, "read", wildcard("Document"), { tx })).toEqual(
        new Set(ids.map(doc)),
      );
      if (!withDeny)
        for (const id of ["child", "blocked", "orphan"]) {
          const proof = await client.prove({ name: "access", terms: [actor, doc(id)] }, { tx });
          expect(proof.evidence !== null, id).toBe(id === "child");
        }
      const exists = client.sql.isAuthorized(actor, "read", column("d.id", "Document"));
      const enumeration = client.sql.authorizedIds(actor, "read", wildcard("Document"));
      expect(
        (
          await tx.query(
            `SELECT id FROM (SELECT doc AS id FROM grants UNION SELECT child FROM edges) d WHERE ${exists.sql} ORDER BY id`,
            [...exists.parameters],
          )
        ).rows,
      ).toEqual(ids.map((id) => ({ id })));
      expect(
        (
          await tx.query(`SELECT * FROM (${enumeration.sql}) d ORDER BY value`, [
            ...enumeration.parameters,
          ])
        ).rows,
      ).toEqual(ids.map((value) => ({ value })));
      await tx.query(
        "ALTER TABLE grants DROP COLUMN deleted_at, ALTER COLUMN archive_time TYPE text, ALTER COLUMN visible TYPE text",
      );
      await expect(client.verifyTables({ tx })).rejects.toMatchObject({
        issues: [
          { kind: "missing-column", column: "deleted_at" },
          { kind: "type-mismatch", column: "visible" },
        ],
      });
    } finally {
      await tx.query("ROLLBACK");
      await tx.end();
    }
  },
);

it.runIf(Boolean(process.env.VERDICT_PG_TEST_URL))(
  "checks varchar collations and read permission on filter-only columns",
  async () => {
    const tx = new pg.Client({ connectionString: process.env.VERDICT_PG_TEST_URL });
    await tx.connect();
    try {
      await tx.query(`
        BEGIN;
        CREATE SCHEMA verdict_where;
        CREATE COLLATION verdict_where.insensitive (provider = icu, locale = 'und', deterministic = false);
        CREATE TABLE verdict_where.documents (
          id varchar(64), title varchar(64) COLLATE verdict_where.insensitive, restricted boolean
        );
        CREATE ROLE verdict_where_reader;
        GRANT USAGE ON SCHEMA verdict_where TO verdict_where_reader;
        GRANT SELECT (id, title) ON verdict_where.documents TO verdict_where_reader;
        SET LOCAL ROLE verdict_where_reader;
      `);
      const program = `@database("postgres")
        @table("verdict_where.documents", title: "varchar") declare heading(string);
        @table("verdict_where.documents", id: "text") @where(title == "draft") declare draft(Document);
        @table("verdict_where.documents", id: "text") @where(title != null) declare titled(Document);
        @table("verdict_where.documents", id: "text") @where(restricted != true) declare visible(Document);`;
      const client = createClient({
        profile: "general",
        program,
        backend: createPostgresBackend({
          adapter: createNodePostgresAdapter(),
          sources: createFactSources(parseAndCompileProgram(program), "postgres"),
        }),
      });
      await expect(client.verifyTables({ tx })).rejects.toMatchObject({
        issues: [
          { predicate: "draft", kind: "non-deterministic-collation" },
          { predicate: "heading", kind: "non-deterministic-collation" },
          { predicate: "visible", kind: "unreadable-relation" },
        ],
      });
      expect(
        await client.check({ name: "titled", terms: [identity("Document", "one")] }, { tx }),
      ).toBe(false);
    } finally {
      await tx.query("ROLLBACK");
      await tx.end();
    }
  },
);
