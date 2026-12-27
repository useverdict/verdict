import { DatabaseSync } from "node:sqlite";
import { createSqliteBackend, createSqliteSource } from "@useverdict/sqlite";
import { createNodeSqliteAdapter } from "@useverdict/sqlite/node";
import { expect, it } from "vitest";
import pg from "pg";
import { createFactSources, parseAndCompileProgram } from "@useverdict/language";
import { createPostgresBackend } from "@useverdict/postgres";
import { createNodePostgresAdapter } from "@useverdict/postgres/adapters/node-postgres";
import { createClient, identity, column, wildcard } from "./index.js";

const program = `@database("postgres")
  declare $org_id: Organization;
  declare $other_role: string;
  @table("pg_temp.folders", id: "uuid", org_id: "uuid")
  declare belongs_to(Folder, Organization);
  @table("pg_temp.users", id: "uuid", role: "varchar")
  declare user_role(User, string);
  @table("pg_temp.suspensions", user_id: "uuid")
  declare is_suspended(User);
  @table("pg_temp.shares", user_id: "uuid", folder_id: "uuid", role: "varchar")
  @where(deleted_at == null and active == true)
  declare share(User, Folder, string);
  @table("pg_temp.limits", folder_id: "uuid", distance: "integer", depth: "integer")
  declare limits(Folder, int, int);
  staff_role("admin");
  staff_role("member");
  role_grants("viewer", "view");
  role_grants("editor", "view");
  role_grants("editor", "edit");
  has_permission(user, action, folder) if
    share(user, folder, role) and limits(folder, distance, depth) and distance < depth and
    user_role(user, staff) and staff_role(staff) and role_grants(role, action);
  allow(user: User, action: string, folder: Folder) if
    belongs_to(folder, $org_id) and has_permission(user, action, folder);
  allow(user: User, "manage", org: Organization) if user_role(user, $other_role) and org = $org_id;
  deny(user: User, _, _) if is_suspended(user);`;
function clientFor(source = program) {
  return createClient({
    profile: "authorization",
    program: source,
    backend: createPostgresBackend({
      adapter: createNodePostgresAdapter(),
      sources: createFactSources(parseAndCompileProgram(source), "postgres"),
    }),
  });
}
const actor = identity("User", "00000000-0000-0000-0000-000000000001");
const options = {
  runtimeBindings: { org_id: identity("Organization", "00000000-0000-0000-0000-000000000002") },
};
const folder = column("f.id", "Folder");

it("specializes forwarded actions and keeps membership comparisons native", () => {
  const client = clientFor();
  const edit = client.sql.isAuthorized(actor, "edit", folder, options);
  const enumeration = client.sql.authorizedIds(actor, "edit", wildcard("Folder"), options);
  expect(edit.sql).toContain('"f"."id" IN (SELECT');
  expect(edit.sql).not.toMatch(/\bWITH\b|DISTINCT|to_jsonb|#>>|UNION(?! ALL)/);
  expect(edit.sql).toContain(" < ");
  expect(edit.sql).toContain("'editor'");
  expect(edit.parameters).not.toContain("editor");
  expect(edit.sql).toContain("VALUES");
  expect(edit.sql).not.toContain("'view'");
  expect(edit.sql).not.toContain("'viewer'");
  expect(client.sql.isAuthorized(actor, "view", folder, options).sql).toContain("'viewer'");
  expect(
    client.sql.isAuthorized(actor, "edit", folder, { ...options, correlated: true }).sql,
  ).toContain("EXISTS (");
  expect(enumeration.sql.match(/SELECT DISTINCT/g)).toHaveLength(1);
});

it("supports two-column outer correlation with distinct-alias validation and collision avoidance", () => {
  const client = clientFor();
  const correlated = client.sql.isAuthorized(
    column("s.id", "User"),
    "edit",
    column("d.id", "Folder"),
    options,
  );
  expect(correlated.sql).toContain('"s"."id" IS NOT NULL AND "d"."id" IS NOT NULL');
  expect(correlated.sql).toContain('"s"."id"');
  expect(correlated.sql).toContain('"d"."id"');
  // Internal scan alias must not shadow the caller's "s" alias.
  expect(correlated.sql).not.toMatch(/\bAS s\b/);
  expect(correlated.sql).toContain("AS verdict_s");

  expect(() =>
    client.sql.isAuthorized(
      column("u.actor_id", "User"),
      "edit",
      column("u.folder_id", "Folder"),
      options,
    ),
  ).toThrow(/distinct table aliases/i);
  expect(() =>
    client.sql.isAuthorized(column("id", "User"), "edit", column("d.id", "Folder"), options),
  ).toThrow(/qualified outer columns/i);
  expect(() =>
    client.sql.isAuthorized(column("u.id", "User"), "edit", column("d.id", "Folder"), {
      ...options,
      physicalType: "uuid",
    }),
  ).toThrow(/physical types on each column/i);
  expect(() =>
    client.sql.isAuthorized(actor, "edit", folder, {
      ...options,
      traversal: "invalid" as "auto",
    }),
  ).toThrow(/traversal/i);

  // Outer aliases p0 and f must never collide with internal aliases p0 / f.
  const aliasCheck = client.sql.isAuthorized(
    column("p0.id", "User"),
    "edit",
    column("f.id", "Folder"),
    options,
  );
  expect(aliasCheck.sql).not.toMatch(/\bAS p0\b/);
  expect(aliasCheck.sql).not.toMatch(/\bAS f\b/);
});

it("preserves doc comments in sqlComments output through createClient and supports actor traversal on recursive hierarchies", async () => {
  const { PGlite } = await import("@electric-sql/pglite");
  const db = new PGlite();
  try {
    await db.exec(`
      CREATE TABLE rec_grants (user_id uuid NOT NULL, folder_id uuid NOT NULL);
      CREATE TABLE rec_parents (child_id uuid NOT NULL, parent_id uuid NOT NULL);
      CREATE TABLE rec_folders (id uuid NOT NULL);
      INSERT INTO rec_folders VALUES
        ('00000000-0000-0000-0000-000000000101'),
        ('00000000-0000-0000-0000-000000000102'),
        ('00000000-0000-0000-0000-000000000103');
      INSERT INTO rec_parents VALUES
        ('00000000-0000-0000-0000-000000000102', '00000000-0000-0000-0000-000000000101');
      INSERT INTO rec_grants VALUES
        ('00000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000101');
    `);
    const recSource = `@database("postgres")
      @table("rec_grants", user_id: "uuid", folder_id: "uuid") declare grant(User, Folder);
      @table("rec_parents", child_id: "uuid", parent_id: "uuid") declare parent(Folder, Folder);
      // Direct or inherited folder read access.
      can_read(u: User, f: Folder) if grant(u, f);
      can_read(u: User, f: Folder) if parent(f, p) and can_read(u, p);
      // Allow read on reachable folders.
      allow(u: User, "read", f: Folder) if can_read(u, f);`;
    const client = createClient({
      profile: "authorization",
      program: recSource,
      backend: createPostgresBackend({
        adapter: createNodePostgresAdapter(),
        sources: createFactSources(parseAndCompileProgram(recSource), "postgres"),
        sqlComments: true,
      }),
    });

    const actorFrag = client.sql.isAuthorized(actor, "read", column("f.id", "Folder"), {
      traversal: "actor",
    });
    // Actor-first traversal seeds from terminal grants rather than invocation start.
    expect(actorFrag.sql).toContain("FROM pg_reach_");
    expect(actorFrag.sql).toContain("_terminal0");
    expect(actorFrag.sql).toContain("SELECT terminal.");
    const rows = (
      await db.query<{ id: string }>(
        `SELECT f.id FROM rec_folders f WHERE ${actorFrag.sql} ORDER BY f.id`,
        [...actorFrag.parameters],
      )
    ).rows;
    expect(rows.map((r) => r.id)).toEqual([
      "00000000-0000-0000-0000-000000000101",
      "00000000-0000-0000-0000-000000000102",
    ]);

    // createClient preserves preceding `//` doc comments for sqlComments: true.
    const nonRecSource = `@database("postgres")
      @table("rec_grants", user_id: "uuid", folder_id: "uuid") declare grant(User, Folder);
      // Direct folder grant allows reading.
      allow(u: User, "read", f: Folder) if grant(u, f);`;
    const commentClient = createClient({
      profile: "authorization",
      program: nonRecSource,
      backend: createPostgresBackend({
        adapter: createNodePostgresAdapter(),
        sources: createFactSources(parseAndCompileProgram(nonRecSource), "postgres"),
        sqlComments: true,
      }),
    });
    const frag = commentClient.sql.isAuthorized(actor, "read", column("f.id", "Folder"), {
      correlated: true,
    });
    expect(frag.sql).toContain("Direct folder grant allows reading.");
    expect(frag.sql).not.toContain("-- " + "Via" + ":");
  } finally {
    await db.close();
  }
});

it.runIf(Boolean(process.env.VERDICT_PG_TEST_URL))(
  "plans a semi-join and probes users through the primary key under row security",
  async () => {
    const tx = new pg.Client({ connectionString: process.env.VERDICT_PG_TEST_URL });
    await tx.connect();
    try {
      await tx.query(`BEGIN;
      CREATE TEMP TABLE folders(id uuid, org_id uuid);
      CREATE TEMP TABLE users(id uuid PRIMARY KEY, role varchar, visible boolean DEFAULT true);
      CREATE TEMP TABLE suspensions(user_id uuid);
      CREATE TEMP TABLE shares(user_id uuid, folder_id uuid, role varchar, deleted_at timestamptz, active boolean DEFAULT true);
      CREATE TEMP TABLE limits(folder_id uuid, distance integer, depth integer);
      INSERT INTO users SELECT lpad(i::text,32,'0')::uuid, 'member' FROM generate_series(1,10000) i;
      INSERT INTO folders SELECT id, '00000000-0000-0000-0000-000000000002' FROM users;
      INSERT INTO limits SELECT id, 1, 2 FROM folders;
      INSERT INTO shares SELECT '00000000-0000-0000-0000-000000000001', id, 'editor' FROM folders ORDER BY id LIMIT 100;
      INSERT INTO folders VALUES (NULL, NULL);
      INSERT INTO shares SELECT * FROM shares;
      UPDATE shares SET role = 'viewer' WHERE folder_id = '00000000-0000-0000-0000-000000000002';
      UPDATE shares SET deleted_at = now() WHERE folder_id = '00000000-0000-0000-0000-000000000003';
      UPDATE limits SET depth = 1 WHERE folder_id = '00000000-0000-0000-0000-000000000004';
      ALTER TABLE users ENABLE ROW LEVEL SECURITY;
      CREATE POLICY visible_users ON users USING (visible);
      ANALYZE users; ANALYZE folders; ANALYZE shares; ANALYZE limits; ANALYZE suspensions;
      SET LOCAL ROLE pg_read_all_data;`);
      const client = clientFor();
      const edit = client.sql.isAuthorized(actor, "edit", folder, options);
      const sql = `SELECT count(*)::int AS n FROM folders f WHERE ${edit.sql}`;
      const count = async () => (await tx.query(sql, [...edit.parameters])).rows[0].n;
      expect(await count()).toBe(97);
      const plan = (await tx.query("EXPLAIN (FORMAT JSON) " + sql, [...edit.parameters])).rows[0][
        "QUERY PLAN"
      ][0].Plan;
      type Node = { Plans?: Node[]; [key: string]: unknown };
      const nodes: Node[] = [plan];
      for (const node of nodes) nodes.push(...(node.Plans ?? []));
      expect(nodes).toContainEqual(expect.objectContaining({ "Join Type": "Semi" }));
      expect(nodes).toContainEqual(
        expect.objectContaining({
          "Parent Relationship": "InitPlan",
          "Relation Name": "suspensions",
        }),
      );
      expect(nodes).not.toContainEqual(
        expect.objectContaining({ "Parent Relationship": "SubPlan" }),
      );
      expect(nodes).toContainEqual(
        expect.objectContaining({
          "Index Name": "users_pkey",
          "Index Cond": expect.stringContaining(actor.id),
          Filter: expect.stringContaining("visible"),
        }),
      );
      const correlated = client.sql.isAuthorized(actor, "edit", folder, {
        ...options,
        correlated: true,
      });
      for (const filter of [edit, correlated]) {
        const sample = `SELECT id FROM (VALUES (NULL::uuid), ('00000000-0000-0000-0000-000000000001'::uuid), ('00000000-0000-0000-0000-000000000002'::uuid)) f(id) WHERE ${filter.sql}`;
        expect((await tx.query(sample, [...filter.parameters])).rows).toEqual([
          { id: "00000000-0000-0000-0000-000000000001" },
        ]);
      }
      const enumeration = client.sql.authorizedIds(actor, "edit", wildcard("Folder"), options);
      expect((await tx.query(enumeration.sql, [...enumeration.parameters])).rows).toHaveLength(97);
      await tx.query(
        "RESET ROLE; INSERT INTO suspensions VALUES ('00000000-0000-0000-0000-000000000001'); SET LOCAL ROLE pg_read_all_data",
      );
      expect(await count()).toBe(0);
      await tx.query(
        "RESET ROLE; TRUNCATE suspensions; UPDATE users SET visible = false; SET LOCAL ROLE pg_read_all_data",
      );
      expect(await count()).toBe(0);
    } finally {
      await tx.query("ROLLBACK");
      await tx.end();
    }
  },
);

it("limits expansion of repeated helper references", () => {
  const rules = [
    `@database("postgres")
    @table("pg_temp.shares", user_id: "uuid", folder_id: "uuid")
    declare access0(User, Folder);`,
  ];
  for (let i = 1; i <= 6; i++) {
    rules.push(`access${i}(u,f) if access${i - 1}(u,f) and access${i - 1}(u,f);`);
  }
  const compile = (level: number) =>
    clientFor(rules.join("\n") + `allow(u,"edit",f) if access${level}(u,f);`).sql.isAuthorized(
      actor,
      "edit",
      folder,
    );
  expect(compile(5).sql).not.toMatch(/\bWITH\b/);
  expect(compile(6).sql).toContain("WITH");
});

it("rejects identity operands in composed ordering filters", () => {
  const client = clientFor(
    program
      .replace('distance: "integer"', 'distance: "uuid"')
      .replace("limits(Folder, int, int)", "limits(Folder, User, int)"),
  );
  expect(() => client.sql.isAuthorized(actor, "edit", folder, options)).toThrowError(
    expect.objectContaining({ code: "invalid-identity-operand" }),
  );
});

it("correlates both outer columns in SQLite, including null checks", () => {
  const db = new DatabaseSync(":memory:");
  try {
    db.exec(`CREATE TABLE grants(actor TEXT, doc TEXT);
      INSERT INTO grants VALUES ('alice', 'one'), ('bob', 'two');
      CREATE TABLE users(id TEXT);
      INSERT INTO users VALUES ('alice'), ('bob'), (NULL);
      CREATE TABLE docs(id TEXT);
      INSERT INTO docs VALUES ('one'), ('two'), (NULL);`);
    const program = `@database("sqlite")
      @table("grants", actor: "text", doc: "text") declare grant(User, Document);
      allow(u, "read", d) if grant(u, d);`;
    const client = createClient({
      profile: "authorization",
      program,
      backend: createSqliteBackend(
        createSqliteSource({
          adapter: createNodeSqliteAdapter(db),
          sources: createFactSources(parseAndCompileProgram(program), "sqlite"),
        }),
      ),
    });
    const fragment = client.sql.isAuthorized(
      column("u.id", "User"),
      "read",
      column("d.id", "Document"),
    );
    const rows = db
      .prepare(
        `SELECT u.id AS actor, d.id AS doc FROM users u CROSS JOIN docs d WHERE ${fragment.sql} ORDER BY actor, doc`,
      )
      .all(...fragment.parameters);
    expect(rows).toEqual([
      { actor: "alice", doc: "one" },
      { actor: "bob", doc: "two" },
    ]);
  } finally {
    db.close();
  }
});

it("composes mapped SQLite integer comparisons against runtime bindings", () => {
  const db = new DatabaseSync(":memory:");
  try {
    db.exec(`CREATE TABLE ranks(doc TEXT, rank INTEGER);
      INSERT INTO ranks VALUES ('low', 1), ('high', 3);`);
    const program = `@database("sqlite")
      declare $minimum: int;
      @table("ranks", doc: "text", rank: "integer") declare rank(Document, int);
      allow(User:alice, "read", d) if rank(d, n) and n >= $minimum;`;
    const client = createClient({
      profile: "authorization",
      program,
      backend: createSqliteBackend(
        createSqliteSource({
          adapter: createNodeSqliteAdapter(db),
          sources: createFactSources(parseAndCompileProgram(program), "sqlite"),
        }),
      ),
    });
    const options = { runtimeBindings: { minimum: { kind: "constant" as const, value: 2 } } };
    const exists = client.sql.isAuthorized(
      identity("User", "alice"),
      "read",
      column("r.doc", "Document"),
      options,
    );
    expect(
      db.prepare(`SELECT doc FROM ranks r WHERE ${exists.sql}`).all(...exists.parameters),
    ).toEqual([{ doc: "high" }]);
    const ids = client.sql.authorizedIds(
      identity("User", "alice"),
      "read",
      wildcard("Document"),
      options,
    );
    expect(db.prepare(ids.sql).all(...ids.parameters)).toEqual([{ value: "high" }]);
  } finally {
    db.close();
  }
});
it.runIf(Boolean(process.env.VERDICT_PG_TEST_URL))(
  "compiles disjunctive recursive deny for a mismatched resource type",
  async () => {
    const tx = new pg.Client({ connectionString: process.env.VERDICT_PG_TEST_URL });
    await tx.connect();
    try {
      await tx.query(
        `CREATE TEMP TABLE edges(src text, dst text); CREATE TEMP TABLE direct(actor text, doc text); INSERT INTO direct VALUES ('same', 'same');`,
      );
      const policy = `@database("postgres")
        @table("pg_temp.edges", src: "text", dst: "text") declare edge(User, User);
        @table("pg_temp.direct", actor: "text", doc: "text") declare direct(User, Document);
        reach(u0, u2) if reach(u0, u1) and edge(u1, u2);
        link(u0, d0) if direct(u0, d0);
        allow(u0, "write", d0) if link(u0, d0);
        deny(u0, "write", d0) if direct(u0, d0) or reach(u0, u1) and direct(u1, d0);`;
      const client = clientFor(policy);
      const result = client.sql.isAuthorized(
        identity("User", "same"),
        "write",
        column("c.id", "User"),
      );
      expect(
        (
          await tx.query(`SELECT id FROM (VALUES ('same')) AS c(id) WHERE ${result.sql}`, [
            ...result.parameters,
          ])
        ).rows,
      ).toEqual([]);
    } finally {
      await tx.end();
    }
  },
);

it.runIf(Boolean(process.env.VERDICT_PG_TEST_URL)).each([false, true])(
  "enumerates deny-only policies with comparison helpers (runtime=%s)",
  async (runtime) => {
    const tx = new pg.Client({ connectionString: process.env.VERDICT_PG_TEST_URL });
    await tx.connect();
    try {
      await tx.query(
        `CREATE TEMP TABLE direct(actor text, doc uuid); CREATE TEMP TABLE attr(doc text, val ${runtime ? "text" : "timestamptz"}); CREATE TEMP TABLE parent(child uuid, parent text); CREATE TEMP TABLE member(actor uuid, group_id text); CREATE TEMP TABLE owns(group_id text, doc text);`,
      );
      const policy = runtime
        ? `@database("postgres")
        declare $threshold: string;
        @context declare direct(User, Document);
        @table("pg_temp.attr", doc: "text", val: "text") declare attr(Document, string);
        @table("pg_temp.member", actor: "uuid", group_id: "varchar") declare member(User, Group);
        @table("pg_temp.owns", group_id: "text", doc: "varchar") declare owns(Group, Document);
        link(u, d) if member(u, g) and owns(g, d);
        link(u, d) if direct(u, d) and attr(d, n) and n < $threshold;
        deny(u, "write", d) if link(u, d);`
        : `@database("postgres")
        @table("pg_temp.direct", actor: "varchar", doc: "uuid") declare direct(User, Document);
        @context declare direct(User, Document);
        @table("pg_temp.attr", doc: "text", val: "timestamptz:s") declare attr(Document, int);
        @table("pg_temp.parent", child: "uuid", parent: "text") declare parent(Document, Document);
        link(u, p) if direct(u, d) and parent(d, p);
        link(u, d) if direct(u, d) and attr(d, n) and n < -9007199254740992;
        deny(u, "write", d) if link(u, d);`;
      const client = clientFor(policy);
      const options = runtime
        ? { tx, runtimeBindings: { threshold: { kind: "constant" as const, value: "write" } } }
        : { tx };
      expect(await client.enumerate(actor, "write", wildcard("Document"), options)).toEqual(
        new Set(),
      );
    } finally {
      await tx.end();
    }
  },
);

it.runIf(Boolean(process.env.VERDICT_PG_TEST_URL))(
  "evaluates a recursive deny against each outer candidate independently",
  async () => {
    const tx = new pg.Client({ connectionString: process.env.VERDICT_PG_TEST_URL });
    await tx.connect();
    try {
      await tx.query(
        `CREATE TEMP TABLE edge(src text, dst text); CREATE TEMP TABLE direct(actor text, doc text); CREATE TEMP TABLE attr(doc text, val text); CREATE TEMP TABLE parent(child text, parent text);`,
      );
      const program = `@database("postgres")
        declare $g_0: string;
        @table("pg_temp.edge", src: "text", dst: "text") declare edge(User, User);
        @table("pg_temp.direct", actor: "text", doc: "text") declare direct(User, Document);
        @table("pg_temp.attr", doc: "text", val: "text") declare attr(Document, string);
        @table("pg_temp.parent", child: "text", parent: "text") declare parent(Document, Document);
        reach(u0, u2) if reach(u0, u1) and edge(u1, u2);
        reach2(u0, u1) if reach(u0, u1);
        link(u0, d1) if direct(u0, d0) and parent(d0, d1);
        link(u0, d0) if direct(u0, d0) and attr(d0, s0) and s0 = $g_0;
        allow(u0, "read", d0) if link(u0, d0);
        allow(User:"café", "write", Document:"same");
        deny(u0, "write", d0) if reach2(u0, u1) and direct(u1, d0);`;
      const client = clientFor(program);
      for (const correlated of [false, true]) {
        const filter = client.sql.isAuthorized(
          identity("User", "café"),
          "write",
          column("c.id", "Document"),
          { correlated, runtimeBindings: { g_0: { kind: "constant", value: "write" } } },
        );
        const { rows } = await tx.query(
          `SELECT id FROM (VALUES ('same'), ('c')) AS c(id) WHERE ${filter.sql}`,
          [...filter.parameters],
        );
        expect(rows).toEqual([{ id: "same" }]);
      }
    } finally {
      await tx.end();
    }
  },
);

it("folds inline role alternatives across authorization and enumeration", async () => {
  const { PGlite } = await import("@electric-sql/pglite");
  const { testPostgresAdapter } = await import("../../postgres/src/testing/adapter.js");
  const db = new PGlite();
  const source = `@database("postgres")
@table("roles", user_id: "text", role: "text", org: "text") declare has_role(User, string, Organization);
@table("documents", id: "text", org: "text") declare doc_in_org(Document, Organization);
allow(u: User, "edit", d: Document) if has_role(u, role, org) and (role = "admin" or role = "editor's") and doc_in_org(d, org);`;
  const statements: string[] = [];
  const client = createClient({
    profile: "authorization",
    program: source,
    backend: createPostgresBackend({
      sources: createFactSources(parseAndCompileProgram(source), "postgres"),
      defensiveCollation: true,
      sqlComments: true,
      adapter: testPostgresAdapter({
        query: (sql, values) => {
          if (sql.includes("roles")) statements.push(sql);
          return db.query<Record<string, unknown>>(sql, values);
        },
      }),
    }),
  });
  const user = identity("User", "a");
  const doc = (id: string) => identity("Document", id);
  try {
    await db.exec(`
      CREATE TABLE roles (user_id text, role text, org text);
      CREATE TABLE documents (id text, org text);
      INSERT INTO roles VALUES ('a','admin','x'),('a','editor''s','y'),('a','ADMIN','z');
      INSERT INTO documents VALUES ('1','x'),('2','y'),('3','z');
    `);
    expect(await client.authorize(user, "edit", doc("1"))).toBe(true);
    expect(await client.authorize(user, "edit", doc("3"))).toBe(false);
    expect(await client.filter(user, "edit", [doc("1"), doc("2"), doc("3")])).toEqual([
      doc("1"),
      doc("2"),
    ]);
    expect(await client.enumerate(user, "edit", wildcard("Document"))).toEqual(
      new Set([doc("1"), doc("2")]),
    );
    const probe = client.sql.isAuthorized(user, "edit", column("d.id", "Document"), {
      correlated: true,
    });
    const ids = client.sql.authorizedIds(user, "edit", wildcard("Document"));
    for (const [sql, params] of [
      [`SELECT id FROM documents d WHERE ${probe.sql}`, probe.parameters],
      [ids.sql, ids.parameters],
    ] as const) {
      const result = await db.query(sql, [...params]);
      expect(result.rows).toHaveLength(2);
    }
    expect(statements).toHaveLength(4);
    for (const sql of [...statements, probe.sql, ids.sql]) {
      expect(sql).toMatch(/ IN \('admin'::text, 'editor''s'::text\)/);
      expect(sql).toContain('COLLATE "C"');
      expect(sql.match(/"roles"/g)).toHaveLength(1);
      expect(sql.match(/"documents"/g)).toHaveLength(1);
      expect(sql).not.toMatch(/UNION ALL|OR EXISTS/);
      if (!sql.includes("unnest(")) expect(sql).not.toContain("WITH");
    }
    expect(probe.sql).toContain(`[role: "admin" | "editor's"]`);
    expect(ids.sql).toContain(`[role: "admin" | "editor's"]`);
  } finally {
    await db.close();
  }
});
