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
  const edit = client.sql.exists(actor, "edit", folder, options);
  const enumeration = client.sql.enumerate(actor, "edit", wildcard("Folder"), options);
  expect(edit.sql).toContain('"f"."id" IN (SELECT');
  expect(edit.sql).not.toMatch(/\bWITH\b|DISTINCT|to_jsonb|#>>|UNION(?! ALL)/);
  expect(edit.sql).toContain(" < ");
  expect(edit.sql).toContain("'editor'");
  expect(edit.parameters).not.toContain("editor");
  expect(edit.sql).toContain("VALUES");
  expect(edit.sql).not.toContain("'view'");
  expect(edit.sql).not.toContain("'viewer'");
  expect(client.sql.exists(actor, "view", folder, options).sql).toContain("'viewer'");
  expect(
    client.sql.exists(actor, "edit", folder, { ...options, strategy: "correlated" }).sql,
  ).toContain("EXISTS (");
  expect(enumeration.sql.match(/SELECT DISTINCT/g)).toHaveLength(1);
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
      const edit = client.sql.exists(actor, "edit", folder, options);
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
      const correlated = client.sql.exists(actor, "edit", folder, {
        ...options,
        strategy: "correlated",
      });
      for (const filter of [edit, correlated]) {
        const sample = `SELECT id FROM (VALUES (NULL::uuid), ('00000000-0000-0000-0000-000000000001'::uuid), ('00000000-0000-0000-0000-000000000002'::uuid)) f(id) WHERE ${filter.sql}`;
        expect((await tx.query(sample, [...filter.parameters])).rows).toEqual([
          { id: "00000000-0000-0000-0000-000000000001" },
        ]);
      }
      const enumeration = client.sql.enumerate(actor, "edit", wildcard("Folder"), options);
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
    clientFor(rules.join("\n") + `allow(u,"edit",f) if access${level}(u,f);`).sql.exists(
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
  expect(() => client.sql.exists(actor, "edit", folder, options)).toThrowError(
    expect.objectContaining({ code: "invalid-identity-operand" }),
  );
});
