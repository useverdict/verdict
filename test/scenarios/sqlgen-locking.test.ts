import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { Client } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { column, createClient, identity } from "@useverdict/verdict";
import { createFactSources, parseAndCompileProgram } from "@useverdict/language";
import { createPostgresBackend } from "@useverdict/postgres";
import { createNodePostgresAdapter } from "@useverdict/postgres/adapters/node-postgres";
import { createSqlGenerator } from "@useverdict/verdict/sqlgen";

const bin = process.env.VERDICT_PG_BIN ?? "/usr/lib/postgresql/16/bin";
const policy = `
@database("postgres")
@table("public.tasks", id: "uuid", assignee_id: "uuid") @primary_key("id")
declare assigned(Task, User);
allow(u, "edit", t) if assigned(t, u);
`;
const bob = "00000000-0000-0000-0000-000000000001";
const task = "00000000-0000-0000-0000-000000000002";
const guard = "verdict.is_authorized(User($1), 'edit', Task(t.id))";

// PGlite has one session. These cases need two independent PostgreSQL backends.
describe.runIf(!!process.env.VERDICT_PG_BIN || existsSync(join(bin, "initdb")))(
  "READ COMMITTED row lock recheck",
  () => {
    let socket: string;
    let started = false;
    let a: Client;
    let b: Client;
    const run = (command: string, args: string[]) =>
      execFileSync(join(bin, command), args, { stdio: "pipe" });

    beforeAll(async () => {
      socket = mkdtempSync(join(tmpdir(), "verdict-pg-"));
      const data = join(socket, "data");
      run("initdb", ["-D", data, "-U", "verdict", "-A", "trust", "--no-locale"]);
      run("pg_ctl", [
        "-D",
        data,
        "-l",
        join(socket, "server.log"),
        "-o",
        `-k ${socket} -h '' -p 55432`,
        "-w",
        "start",
      ]);
      started = true;
      const config = {
        host: socket,
        port: 55432,
        user: "verdict",
        database: "postgres",
        statement_timeout: 10000,
      };
      a = new Client(config);
      b = new Client(config);
      await a.connect();
      await b.connect();
      await a.query("CREATE TABLE tasks(id uuid PRIMARY KEY, assignee_id uuid, title text)");
    });

    afterAll(async () => {
      await Promise.allSettled([a?.end(), b?.end()]);
      if (started) run("pg_ctl", ["-D", join(socket, "data"), "-m", "fast", "-w", "stop"]);
      if (socket) rmSync(socket, { recursive: true, force: true });
    });

    const client = createClient({
      profile: "authorization",
      program: policy,
      backend: createPostgresBackend({
        adapter: createNodePostgresAdapter(),
        sources: createFactSources(parseAndCompileProgram(policy), "postgres"),
      }),
    });
    const statements = [
      `SELECT t.id FROM public.tasks t WHERE t.id = $2 AND ${guard} FOR NO KEY UPDATE`,
      `UPDATE public.tasks t SET title = 'changed' WHERE t.id = $2 AND ${guard} RETURNING t.id`,
    ];
    it.each(
      statements.flatMap((template) => [
        { template, mode: "sqlgen", stale: false },
        { template, mode: "dynamic with table", stale: false },
        { template, mode: "dynamic without table", stale: true },
      ]),
    )("$mode rechecks a revoked assignment in $template", async ({ template, mode, stale }) => {
      const fragment =
        mode === "sqlgen"
          ? undefined
          : client.sql.isAuthorized(
              identity("User", bob),
              "edit",
              column("t.id", "Task", stale ? undefined : { table: "public.tasks" }),
              { startParameter: 2 },
            );
      const sql = fragment
        ? template.replace("$2", "$1").replace(guard, fragment.sql)
        : createSqlGenerator({ policy }).inlineSql("tasks.sql", template);
      const parameters = fragment ? [task, ...fragment.parameters] : [bob, task];
      await a.query("TRUNCATE tasks");
      await a.query("INSERT INTO tasks VALUES ($1,$2,'original')", [task, bob]);
      await a.query("BEGIN ISOLATION LEVEL READ COMMITTED");
      await a.query("SELECT id FROM tasks WHERE id = $1 FOR NO KEY UPDATE", [task]);
      await b.query("BEGIN ISOLATION LEVEL READ COMMITTED");
      const { pid } = (await b.query("SELECT pg_backend_pid() AS pid")).rows[0];
      const pending = b.query(sql, parameters);
      try {
        const deadline = Date.now() + 5000;
        while (
          !(await a.query("SELECT pg_backend_pid() = ANY(pg_blocking_pids($1)) AS blocked", [pid]))
            .rows[0].blocked
        ) {
          if (Date.now() >= deadline) throw new Error("Session B did not wait for session A");
          await delay(10);
        }
        await a.query("UPDATE tasks SET assignee_id = NULL WHERE id = $1", [task]);
        await a.query("COMMIT");
        expect((await pending).rowCount).toBe(stale ? 1 : 0);
        await b.query("COMMIT");
        expect((await a.query("SELECT title FROM tasks")).rows).toEqual([
          { title: stale && template.startsWith("UPDATE") ? "changed" : "original" },
        ]);
      } finally {
        await a.query("ROLLBACK");
        await pending.catch(() => {});
        await b.query("ROLLBACK");
      }
    });
  },
);
