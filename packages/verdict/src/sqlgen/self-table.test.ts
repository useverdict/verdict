import { PGlite } from "@electric-sql/pglite";
import { describe, expect, it } from "vitest";
import { createSqlGenerator } from "./index.js";

const policy = `
@database("postgres")
@table("tasks", id: "text", assignee_id: "text") @primary_key("id") @where(deleted_at == null)
declare assigned(Task, User);
@table("tasks", id: "text", parent_id: "text") @primary_key("id")
declare parent(Task, Task);
@table("tasks", id: "text", project_id: "text") @primary_key("id")
declare project(Task, Project);
@table("projects", id: "text", owner_id: "text")
declare owner(Project, User);
allow(u, "both", t) if assigned(t, u) and project(t, p) and owner(p, u);
allow(u, "edit", t) if assigned(t, u);
allow(u, "inherit", t) if parent(t, p) and assigned(p, u);
allow(u, "view", t) if project(t, p) and owner(p, u);
allow(u, "read", t) if assigned(t, u) or (project(t, p) and owner(p, u));
`;
const generator = createSqlGenerator({ policy });
const guard = (action = "edit", ref = "t.id", suffix = "") =>
  `verdict.is_authorized(User($1), '${action}', Task(${ref})${suffix})`;
const inline = (sql: string) => generator.inlineSql("tasks.sql", sql);
const scan = 'FROM "public"."tasks"';
const code = "self-table-in-locking-query";

describe("outer resource rows", () => {
  it.each(["SELECT * FROM", "UPDATE", "DELETE FROM"])("uses the outer columns for %s", (prefix) => {
    const sql = inline(
      `${prefix} public.tasks t ${prefix === "UPDATE" ? "SET title = 'new'" : ""} WHERE ${guard()}`,
    );
    expect(sql).not.toContain(scan);
    expect(sql).toContain('"t"."assignee_id"');
    expect(sql).toContain('"t"."deleted_at"');
  });
  it("uses the outer foreign key", () => {
    const sql = inline(
      `SELECT * FROM public.tasks t WHERE ${guard("view", "t.id", ", correlated => true")}`,
    );
    expect(sql).not.toContain(scan);
    expect(sql).toContain('"t"."project_id"');
    expect(sql).toContain('FROM "public"."projects"');
    expect(sql).toMatch(/"t"\."project_id"::text = \w+\."id"::text/);
  });
  it("elides both root mappings when the conjunction starts with the foreign key", () => {
    const g = createSqlGenerator({
      policy: policy.replace(
        "assigned(t, u) and project(t, p) and owner(p, u)",
        "project(t, p) and owner(p, u) and assigned(t, u)",
      ),
    });
    const sql = g.inlineSql("q.sql", `SELECT * FROM public.tasks t WHERE ${guard("both")}`);
    expect(sql).not.toContain(scan);
  });
  it("keeps the parent scan", () => {
    const sql = inline(`SELECT * FROM public.tasks t WHERE ${guard("inherit")}`);
    expect(sql.split(scan)).toHaveLength(2);
    expect(sql).toContain('"t"."parent_id"');
  });
  it.each(["FOR UPDATE", "FOR NO KEY UPDATE", "FOR SHARE", "FOR KEY SHARE"])(
    "warns on remaining scans under %s",
    (lock) => {
      expect(() =>
        inline(`SELECT * FROM public.tasks t WHERE ${guard("inherit")} ${lock}`),
      ).toThrow(code);
      expect(inline(`SELECT * FROM public.tasks t WHERE ${guard()} ${lock}`)).not.toContain(scan);
    },
  );

  it.each([
    ["shadow", "WITH tasks AS (SELECT * FROM public.tasks) SELECT * FROM tasks t", "t.id"],
    ["derived", "SELECT * FROM (SELECT * FROM public.tasks) t", "t.id"],
    ["other schema", "SELECT * FROM archive.tasks t", "t.id"],
    ["other table", "SELECT * FROM public.projects t", "t.id"],
    ["foreign key", "SELECT * FROM public.tasks t", "t.parent_id"],
    ["renamed columns", "SELECT * FROM public.tasks t(id, other)", "t.id"],
    ["unqualified table", "SELECT * FROM tasks t", "t.id"],
    ["ambiguous scope", "SELECT * FROM public.tasks t UNION SELECT * FROM archive.tasks t", "t.id"],
  ])("retains the lookup for %s", (_, query, ref) => {
    expect(inline(`${query} WHERE ${guard("edit", ref)}`)).toContain(scan);
  });

  it.each([
    "UPDATE public.tasks SET title = 'new'",
    "DELETE FROM public.tasks",
    "SELECT * FROM public.tasks",
  ])("qualifies a single source key in %s", (query) => {
    expect(inline(`${query} WHERE ${guard("edit", "id")}`)).toContain('"tasks"."assignee_id"');
  });

  it("checks the resolved alias for a self-authorizing actor column", () => {
    const query = `SELECT * FROM public.tasks t WHERE ${guard("edit", "id").replace("$1", "t.assignee_id")}`;
    expect(() => inline(query)).toThrow("self-authorizing-actor-column");
  });

  it("rejects ambiguous unqualified columns", () => {
    expect(() =>
      inline(`SELECT * FROM public.tasks t, public.projects p WHERE ${guard("edit", "id")}`),
    ).toThrow("qualify");
  });

  it("matches search path references only when both sides use it", () => {
    const g = createSqlGenerator({ policy, useSearchPath: true });
    expect(g.inlineSql("q.sql", `SELECT * FROM tasks t WHERE ${guard()}`)).toContain(
      '"t"."assignee_id"',
    );
    expect(g.inlineSql("q.sql", `SELECT * FROM public.tasks t WHERE ${guard()}`)).toContain(
      'FROM "tasks"',
    );
    expect(
      g.inlineSql(
        "q.sql",
        `WITH tasks AS (SELECT * FROM archive.tasks) SELECT * FROM tasks t WHERE ${guard()}`,
      ),
    ).toContain('FROM "tasks"');
  });

  it("keeps the existing semi-join when the mapping has no declared key", () => {
    const g = createSqlGenerator({ policy: policy.replaceAll('@primary_key("id")', "") });
    const sql = g.inlineSql("q.sql", `SELECT * FROM public.tasks t WHERE ${guard()}`);
    expect(sql).toContain(scan);
    expect(sql).toContain(" IN (");
    expect(() =>
      g.inlineSql("q.sql", `SELECT * FROM public.tasks t WHERE ${guard()} FOR UPDATE`),
    ).toThrow(code);
  });

  it("retains scans for unannotated mappings on the same table", () => {
    const g = createSqlGenerator({ policy: policy.replace('@primary_key("id") @where', "@where") });
    const query = `SELECT * FROM public.tasks t WHERE ${guard("read")}`;
    const sql = g.inlineSql("q.sql", query);
    expect(sql.split(scan)).toHaveLength(2);
    expect(sql).toContain('"t"."project_id"');
    expect(() => g.inlineSql("q.sql", query + " FOR UPDATE")).toThrow(code);
  });

  it("keeps recursive scans and warns on their locked table", () => {
    const g = createSqlGenerator({
      policy:
        policy +
        `
      readable(u, t) if assigned(t, u);
      readable(u, t) if parent(t, p) and readable(u, p);
      allow(u, "walk", t) if readable(u, t);
    `,
    });
    const query = `SELECT * FROM public.tasks t WHERE ${guard("walk")}`;
    expect(g.inlineSql("q.sql", query)).toContain(scan);
    expect(() => g.inlineSql("q.sql", query + " FOR UPDATE")).toThrow(code);
  });

  it("uses declared keys and rejects other identity columns", () => {
    const g = createSqlGenerator({
      policy: policy
        .replace('tasks", id:', 'tasks", task_key:')
        .replace('@primary_key("id")', '@primary_key("task_key")'),
    });
    expect(
      g.inlineSql("q.sql", `SELECT * FROM public.tasks t WHERE ${guard("edit", "t.task_key")}`),
    ).not.toContain(scan);
    expect(g.inlineSql("q.sql", `SELECT * FROM public.tasks t WHERE ${guard()}`)).toContain(scan);
  });

  it.each(["UPDATE public.tasks t SET title = 'new'", "DELETE FROM public.tasks t"])(
    "warns on remaining scans in %s",
    (query) => {
      expect(() => inline(`${query} WHERE ${guard("inherit")}`)).toThrow(code);
    },
  );

  it("keeps a renamed key lookup and still recognizes the locked table", () => {
    const query = `SELECT * FROM public.tasks AS t(child_id, id) WHERE ${guard()}`;
    expect(inline(query)).toContain(scan);
    expect(() => inline(query + " FOR UPDATE OF t")).toThrow(code);
  });

  it.each(["UNION ALL", "INTERSECT", "EXCEPT"])("isolates aliases across %s", (op) => {
    const query = `SELECT * FROM public.projects t WHERE EXISTS (
      SELECT 1 WHERE ${guard()} ${op} SELECT 1 FROM public.tasks t WHERE false
    )`;
    expect(inline(query)).toContain(scan);
    const values = `VALUES (${guard()}) ${op} SELECT false FROM public.tasks t WHERE false`;
    expect(inline(values)).toContain(scan);
    expect(
      inline(
        query.replace(
          "SELECT 1 FROM public.tasks t WHERE false",
          "(SELECT 1 FROM public.tasks t WHERE false)",
        ),
      ),
    ).toContain(scan);
  });

  it.each(["TABLE archive.tasks", "(SELECT * FROM archive.tasks)", "VALUES ('a')"])(
    "recognizes CTE shadowing with %s",
    (body) => {
      const g = createSqlGenerator({ policy, useSearchPath: true });
      const sql = g.inlineSql(
        "q.sql",
        `WITH RECURSIVE other AS (SELECT 1), tasks(id) AS MATERIALIZED (${body})
        SELECT * FROM tasks t WHERE ${guard()}`,
      );
      expect(sql).toContain('FROM "tasks"');
      expect(sql).not.toContain('"t"."assignee_id"');
    },
  );

  it("rejects unqualified actor columns before emitting SQL", () => {
    expect(() =>
      inline(`SELECT * FROM public.tasks t WHERE ${guard().replace("$1", "actor_id")}`),
    ).toThrow("actor argument");
  });

  it("resolves only qualified outer resources in nested queries", () => {
    const query = (ref: string) => `SELECT * FROM public.tasks t WHERE EXISTS (
      SELECT 1 FROM public.projects p WHERE ${guard("edit", ref)}
    )`;
    expect(() => inline(query("id"))).toThrow("qualify");
    const sql = inline(query("t.id"));
    expect(sql).toContain('"t"."assignee_id"');
    expect(sql).not.toContain(scan);
    expect(inline(query("t.id").replace("projects p", "projects t"))).toContain(scan);
  });

  it("resolves and locks individual members of parenthesized joins", () => {
    const query = (action: string) => `SELECT * FROM (public.tasks t JOIN public.projects p ON true)
      WHERE ${guard(action)} FOR UPDATE OF `;
    expect(inline(query("edit") + "t")).toContain('"t"."assignee_id"');
    expect(() => inline(query("inherit") + "t")).toThrow(code);
    expect(inline(query("inherit") + "p")).toContain(scan);
    expect(() => inline(query("edit").replace("t.id", "id") + "t")).toThrow("qualify");
  });

  it("hides members behind a join alias while retaining the underlying locks", () => {
    const query = `SELECT * FROM (public.tasks t JOIN public.projects p ON true) AS joined
      WHERE ${guard("edit", "joined.id")}`;
    expect(inline(query)).toContain(scan);
    expect(() => inline(query + " FOR UPDATE")).toThrow(code);
    expect(inline(query.replace("joined.id", "t.id"))).toContain(scan);
  });

  it("stops outer locks at CTEs but detects locks inside them", () => {
    const query = `WITH tasks AS (SELECT * FROM public.tasks)
      SELECT * FROM tasks t WHERE ${guard()} FOR UPDATE`;
    expect(inline(query)).toContain(scan);
    expect(() => inline(query.replace("public.tasks)", "public.tasks FOR SHARE)"))).toThrow(code);
    expect(() =>
      inline(query.replace("FROM tasks t", "FROM tasks t JOIN public.tasks x ON true")),
    ).toThrow(code);
  });

  it("finds remaining scans through derived relations", () => {
    expect(() =>
      inline(`SELECT * FROM (SELECT * FROM public.tasks) t WHERE ${guard()} FOR UPDATE`),
    ).toThrow(code);
    expect(() =>
      inline(
        `UPDATE public.tasks t SET title = 'new' FROM (SELECT * FROM public.tasks) d WHERE ${guard("edit", "d.id")}`,
      ),
    ).toThrow(code);
  });

  it("does not resolve unqualified columns inside unknown sources", () => {
    expect(() =>
      inline(`SELECT * FROM (SELECT * FROM public.tasks) t WHERE ${guard("edit", "id")}`),
    ).toThrow("qualify");
  });

  it("checks only locked aliases and only the current statement", () => {
    const query = `SELECT * FROM public.tasks t JOIN public.projects p ON true WHERE ${guard("inherit")}`;
    expect(
      inline(`${query} FOR UPDATE OF p; SELECT * FROM public.tasks t WHERE ${guard("inherit")}`),
    ).toContain(scan);
    expect(() => inline(`${query} FOR UPDATE OF t`)).toThrow(code);
    expect(() =>
      inline(`SELECT * FROM public.tasks t WHERE ${guard("edit", "$2")} FOR UPDATE`),
    ).toThrow(code);
    expect(() =>
      inline(`SELECT * FROM public.tasks t WHERE ${guard("edit", "t.parent_id")} FOR UPDATE`),
    ).toThrow(code);
  });

  it("honors warning callbacks, overrides and suppression", () => {
    const sql = `SELECT * FROM public.tasks t WHERE ${guard("inherit")} FOR UPDATE`;
    const warnings: string[] = [];
    const g = createSqlGenerator({
      policy,
      allowWarnings: true,
      onWarning: (w) => warnings.push(w.code),
    });
    g.inlineSql("q.sql", sql);
    expect(warnings).toEqual([code]);
    expect(() =>
      createSqlGenerator({ policy, allowWarnings: true, lint: { [code]: "error" } }).inlineSql(
        "q.sql",
        sql,
      ),
    ).toThrow(code);
    expect(
      createSqlGenerator({ policy, lint: { [code]: "off" } }).inlineSql("q.sql", sql),
    ).toContain(scan);
    expect(
      inline(`-- verdict-sql: allow(${code})
${sql}`),
    ).toContain(scan);
  });

  it("preserves nullable rows, filters, conjunctions and alternatives", async () => {
    const db = new PGlite();
    try {
      await db.exec(`CREATE TABLE tasks(id text PRIMARY KEY, assignee_id text, project_id text, deleted_at text);
      CREATE TABLE projects(id text PRIMARY KEY, owner_id text);
      INSERT INTO projects VALUES ('p','bob');
      INSERT INTO tasks VALUES ('a','bob',null,null),('b',null,'p',null),('c','bob','p',null),('d','bob',null,'deleted');`);
      for (const mapping of [
        policy,
        policy
          .replace('id: "text", assignee_id: "text"', 'assignee_id: "text", id: "text"')
          .replace("assigned(Task, User)", "assigned(User, Task)")
          .replaceAll("assigned(t, u)", "assigned(u, t)")
          .replace("assigned(p, u)", "assigned(u, p)"),
      ]) {
        const g = createSqlGenerator({ policy: mapping });
        const sql = g.inlineSql(
          "q.sql",
          `SELECT t.id FROM public.tasks t JOIN (VALUES ('bob')) u(id) ON true
          WHERE ${guard().replace("$1", "u.id")} ORDER BY t.id`,
        );
        expect(sql).not.toContain(scan);
        expect((await db.query(sql)).rows).toEqual([{ id: "a" }, { id: "c" }]);
      }
      for (const [action, expected] of [
        ["edit", ["a", "c"]],
        ["both", ["c"]],
        ["read", ["a", "b", "c"]],
      ] as const) {
        const sql = inline(`SELECT t.id FROM (VALUES ('a'),('b'),('c'),('d'),('missing')) v(id)
          LEFT JOIN public.tasks t ON t.id = v.id WHERE ${guard(action)} ORDER BY t.id`);
        expect(sql).not.toContain(scan);
        const result = await db.query<{ id: string }>(sql, ["bob"]);
        expect(result.rows.map((r) => r.id)).toEqual(expected);
      }
    } finally {
      await db.close();
    }
  });
});
