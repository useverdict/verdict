import { PGlite } from "@electric-sql/pglite";
import { describe, expect, it } from "vitest";
import { createSqlGenerator, formatSql } from "./index.js";

const policy = `
@database("postgres")
@profile("authorization")
declare $org: Organization;
declare $correlated: Organization;
@table("grants", actor_id: "uuid", document_id: "uuid", organization_id: "uuid")
declare grant(User, Document, Organization);
@context declare session(User, Document);
allow(user, "view", document) if grant(user, document, organization);
allow(user, "edit", document) if grant(user, document, $org);
allow(user, "push", document) if grant(user, document, $correlated);
allow(user, "context", document) if session(user, document);
`;

describe("createSqlGenerator", () => {
  it("pushes the caller keys into correlated grants and denials", () => {
    const g = createSqlGenerator({
      policy: `
      @database("postgres")
      @table("readers", actor: "text", doc: "text") declare grant(User, Document);
      @table("editors", actor: "text", doc: "text") declare grant(User, Document);
      @table("blocked", actor: "text", doc: "text") declare blocked(User, Document);
      allow(u, "view", d) if grant(u,d);
      deny(u, "view", d) if grant(u,d) and blocked(u,d);
      `,
    });
    const sql = g.inlineSql(
      "view.sql",
      "SELECT d.id FROM docs d WHERE verdict.is_authorized(User($1), 'view', Document(d.id), correlated => true)",
    );
    expect(sql.match(/"readers"/g)).toHaveLength(1);
    expect(sql.match(/"editors"/g)).toHaveLength(1);
    expect(sql).toContain("AS NOT MATERIALIZED");
    expect(sql.match(/"r\d+"\."v1" = "d"\."id"/g)).toHaveLength(2);
    expect(sql.match(/"r\d+"\."v0" = \$1::text/g)).toHaveLength(2);
    expect(sql).toContain("EXCEPT");
  });

  it.each([
    ["independent", "User($7), 'view', Document(d.id)", '"d"."id" IN (', ""],
    ["correlated", "User($7), 'view', Document(d.id), correlated => true", "EXISTS (", ""],
    ["bound", "User($7), 'view', Document($9)", "$9::uuid", ""],
    [
      "global",
      "User($7), 'edit', Document(d.id), org => d.organization_id",
      '"d"."organization_id"',
      "",
    ],
    [
      "global and option",
      "User($7), 'push', Document(d.id), $correlated => $8, correlated => true",
      "$8::uuid",
      "",
    ],
    [
      "typed option name",
      "User($7), 'push', Document(d.id), correlated => Organization(:org)",
      ":org::uuid",
      "",
    ],
    ["missing global", "User($7), 'edit', Document(d.id)", "", "missing runtime binding $org"],
    ["context", "User($7), 'context', Document(d.id)", "", "@context relation session/2"],
    ["unknown type", "Unknown($7), 'view', Document(d.id)", "", "unknown concrete policy type"],
  ])("validates inline policy dependencies: %s", (_name, call, want, wantErr) => {
    const g = createSqlGenerator({
      policy,
      lint: { "unguarded-projection-only": "off" },
    });
    const template = `SELECT\n  verdict.is_authorized(${call})`;
    if (wantErr) {
      let caught: unknown;
      try {
        g.inlineSql("queries.sql", template);
      } catch (error) {
        caught = error;
      }
      expect(caught).toBeInstanceOf(Error);
      expect((caught as Error).message).toMatch(/^queries\.sql:2:3: /);
      expect((caught as Error).message).toContain(wantErr);
      return;
    }

    const sql = g.inlineSql("queries.sql", template);
    expect(sql).toContain(want);
    expect(sql).not.toContain("verdict_outer");
    expect(sql).toContain("$7::uuid");
    expect(sql).not.toContain(" ~ ");
    expect(sql).not.toContain("$1");
  });

  it("inlines escaped policy literals and preserves caller binds in filterIds", () => {
    const g = createSqlGenerator({
      policy: `
        @database("postgres")
        @table("grants", actor: "uuid", document: "uuid", role: "text")
        declare grant(User, Document, string);
        @table("role_actions", role: "text", action: "text")
        declare role_action(string, string);
        allow(user, action, document) if grant(user, document, "owner's\\\\role $19") and role_action("owner's\\\\role $19", action);
      `,
    });

    const sql = g.filterIds("User(sqlc.arg(actor)::uuid)", "it's\\valid", "Document($9::uuid[])");
    for (const want of [
      "sqlc.arg(actor)::uuid",
      "$9::uuid[]",
      "E'owner''s\\\\role $19'",
      "E'it''s\\\\valid'",
    ]) {
      expect(sql).toContain(want);
    }
    expect(sql).not.toContain("sqlc.arg(actor)::uuid::");
    expect(sql).not.toContain("$1::");
  });

  it("requires explicit cast when reachable storage mixes physical types", () => {
    const g = createSqlGenerator({
      lint: { "unguarded-projection-only": "off" },
      defensiveCollation: true,
      policy:
        policy +
        `
        @table("legacy_grants", actor_id: "uuid", document_id: "text")
        declare legacy_grant(User, Document);
        allow(user, "audit", document) if legacy_grant(user, document);
        allow(user, "audit", document) if grant(user, document, organization);
      `,
    });

    const view = "SELECT verdict.is_authorized(User($1), 'view', Document(d.id))";
    const viewSql = g.inlineSql("view.sql", view);
    expect(viewSql).toContain('"d"."id" IN (');
    expect(viewSql).not.toContain("legacy_grants");

    const audit = view.replace("'view'", "'audit'");
    expect(() => g.inlineSql("mixed.sql", audit)).toThrow(
      /mixed\.sql:1:8: resource: policy type Document has mixed PostgreSQL storage/,
    );

    const uuidSql = g.inlineSql("mixed.sql", audit.replace("d.id", "d.id::uuid"));
    expect(uuidSql).toContain('"d"."id" IN (');
    expect(uuidSql).not.toContain('"d"."id"::');

    const textSql = g.inlineSql("mixed.sql", audit.replace("d.id", "d.id::text"));
    expect(textSql).toContain('"d"."id"::text COLLATE "C" IN (');
  });

  it("generates native timestamptz predicates for timestamptz:s and timestamptz:ms", () => {
    for (const physical of ["timestamptz:s", "timestamptz:ms"] as const) {
      const g = createSqlGenerator({
        policy: `
          @database("postgres")
          @table("grants", actor: "text", stamp: "${physical}")
          declare grant(User, int);
          declare $now: int;
          allow(user, "read", stamp) if grant(user, stamp) and stamp > $now;
        `,
      });
      for (const suffix of ["", ", correlated => true"]) {
        const sql = g.inlineSql(
          "query.sql",
          `SELECT g.stamp FROM grants g WHERE verdict.is_authorized(User($1), 'read', int(g.stamp::${physical}), now => $2${suffix})`,
        );
        expect(sql).toContain("to_timestamp(");
        expect(sql).toContain("$2::bigint");
        expect(sql).not.toContain("::timestamptz:");
      }
    }
  });

  it("supports PgTyped :name! / :name? placeholders and formats SQL", () => {
    const g = createSqlGenerator({ policy });
    const sql = g.inlineSql(
      "pgtyped.sql",
      "SELECT d.id FROM documents d WHERE verdict.is_authorized(User(:userId!), 'edit', Document(d.id), org => :orgId?)",
    );
    expect(sql).toContain(":userId!::uuid");
    expect(sql).toContain(":orgId?::uuid");
    expect(formatSql("SELECT a FROM t WHERE b = 1 AND c = 2")).toBe(
      "SELECT a\nFROM t\nWHERE b = 1\nAND c = 2\n",
    );
  });

  it("executes expanded .gen.sql queries directly on PGlite", async () => {
    const db = new PGlite();
    try {
      await db.exec(`
        CREATE TABLE grants (
          actor_id uuid NOT NULL,
          document_id uuid NOT NULL,
          organization_id uuid NOT NULL
        );
        CREATE TABLE documents (
          id uuid PRIMARY KEY,
          title text NOT NULL,
          organization_id uuid NOT NULL
        );
        CREATE TABLE recipients (
          id uuid PRIMARY KEY,
          name text NOT NULL
        );
      `);

      const alice = "00000000-0000-0000-0000-000000000001";
      const bob = "00000000-0000-0000-0000-000000000002";
      const orgA = "00000000-0000-0000-0000-000000000010";
      const orgB = "00000000-0000-0000-0000-000000000020";
      const doc1 = "00000000-0000-0000-0000-000000000101";
      const doc2 = "00000000-0000-0000-0000-000000000102";
      const doc3 = "00000000-0000-0000-0000-000000000103";

      await db.exec(`
        INSERT INTO documents (id, title, organization_id) VALUES
          ('${doc1}', 'Doc 1', '${orgA}'),
          ('${doc2}', 'Doc 2', '${orgB}'),
          ('${doc3}', 'Doc 3', '${orgA}');
        INSERT INTO recipients (id, name) VALUES
          ('${alice}', 'Alice'),
          ('${bob}', 'Bob');
        INSERT INTO grants (actor_id, document_id, organization_id) VALUES
          ('${alice}', '${doc1}', '${orgA}'),
          ('${alice}', '${doc2}', '${orgA}'),
          ('${bob}', '${doc3}', '${orgA}');
      `);

      const g = createSqlGenerator({ policy });

      // 1. Semi-join is_authorized in WHERE
      const viewSql = g.inlineSql(
        "docs.sql",
        "SELECT d.id, d.title FROM documents d WHERE verdict.is_authorized(User($1), 'view', Document(d.id)) ORDER BY d.title",
      );
      const viewRows = await db.query<{ id: string; title: string }>(viewSql, [alice]);
      expect(viewRows.rows.map((r) => r.id)).toEqual([doc1, doc2]);

      // 2. Correlated is_authorized with outer-column global org => d.organization_id
      const editSql = g.inlineSql(
        "docs.sql",
        "SELECT d.id FROM documents d WHERE verdict.is_authorized(User($1), 'edit', Document(d.id), org => d.organization_id, correlated => true) ORDER BY d.id",
      );
      const editRows = await db.query<{ id: string }>(editSql, [alice]);
      // doc1 has orgA matching alice's grant in orgA; doc2 has orgB so edit is denied!
      expect(editRows.rows.map((r) => r.id)).toEqual([doc1]);

      // 3. Two-column correlation (fanout)
      const fanoutSql = g.inlineSql(
        "fanout.sql",
        "SELECT r.name, d.title FROM documents d JOIN recipients r ON verdict.is_authorized(User(r.id), 'view', Document(d.id)) ORDER BY r.name, d.title",
      );
      const fanoutRows = await db.query<{ name: string; title: string }>(fanoutSql);
      expect(fanoutRows.rows).toEqual([
        { name: "Alice", title: "Doc 1" },
        { name: "Alice", title: "Doc 2" },
        { name: "Bob", title: "Doc 3" },
      ]);

      // 4. authorized_ids
      const idsSql = g.authorizedIds("User($1)", "view", "Document");
      const idsRows = await db.query<{ value: string }>(`${idsSql} ORDER BY "value"`, [alice]);
      expect(idsRows.rows.map((r) => r.value)).toEqual([doc1, doc2]);

      // 5. filter_ids
      const filteredSql = g.filterIds("User($1)", "view", "Document($2::uuid[])");
      const filteredRows = await db.query<{ value: string }>(`${filteredSql} ORDER BY "value"`, [
        alice,
        [doc1, doc3],
      ]);
      expect(filteredRows.rows.map((r) => r.value)).toEqual([doc1]);

      // 6. Bound scalar check
      const checkSql = `SELECT (${g.isAuthorized("User($1)", "view", "Document($2)")}) AS allowed`;
      expect((await db.query<{ allowed: boolean }>(checkSql, [alice, doc1])).rows[0].allowed).toBe(
        true,
      );
      expect((await db.query<{ allowed: boolean }>(checkSql, [alice, doc3])).rows[0].allowed).toBe(
        false,
      );

      // 7. filter_ids must not shadow a host relation aliased AS verdict_candidate
      const aliasSql = g.inlineSql(
        "alias.sql",
        "SELECT verdict_candidate.id FROM documents AS verdict_candidate\n" +
          "WHERE verdict_candidate.id IN (\n" +
          "  verdict.filter_ids(User($1), 'edit', Document($2::uuid[]), org => verdict_candidate.organization_id)\n" +
          ") ORDER BY verdict_candidate.id",
      );
      expect(aliasSql).toContain('AS "verdict_candidate_0"("value")');
      expect(aliasSql).not.toContain('AS "verdict_candidate"("value")');
      const aliasRows = await db.query<{ id: string }>(aliasSql, [alice, [doc1, doc2, doc3]]);
      expect(aliasRows.rows.map((r) => r.id)).toEqual([doc1]);
    } finally {
      await db.close();
    }
  });
});
