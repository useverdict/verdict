import { testPostgresAdapter } from "../testing/adapter.js";
import { PGlite } from "@electric-sql/pglite";
import { expect, it } from "vitest";
import { createFactSources, parseAndCompileProgram } from "@useverdict/language";
import { createPostgresBackend } from "./assembly.js";

it("evaluates and verifies native UUID and integer columns from generated PostgreSQL mappings", async () => {
  const db = new PGlite();
  await db.exec(
    "CREATE TABLE users(id UUID, score INTEGER); INSERT INTO users VALUES('00000000-0000-0000-0000-000000000001', 7)",
  );
  const sources = createFactSources(
    parseAndCompileProgram(
      `@database("postgres") @table("users", id: "uuid", score: "integer") declare score(User, int);`,
    ),
    "postgres",
  );
  const backend = createPostgresBackend({
    sources,
    adapter: testPostgresAdapter(db),
  });
  const program = backend.evaluator.createProgram({ rules: [] });
  try {
    await program.verifyTables();
    expect(
      await program.check({
        name: "score",
        terms: [
          { kind: "identity", type: "User", id: "00000000-0000-0000-0000-000000000001" },
          { kind: "constant", value: 7 },
        ],
      }),
    ).toBe(true);
    await db.exec("ALTER TABLE users DROP COLUMN score");
    await expect(program.verifyTables()).rejects.toMatchObject({
      code: "schema-mismatch",
      issues: [expect.objectContaining({ kind: "missing-column", column: "score" })],
    });
  } finally {
    await db.close();
  }
});

it("walks and joins mapped UUIDs without normalizing query identities", async () => {
  const db = new PGlite();
  const ancestor = "00000000-0000-0000-0000-00000000000a";
  const leaf = "00000000-0000-0000-0000-00000000000b";
  const middle = "00000000-0000-0000-0000-00000000000c";
  const policy = parseAndCompileProgram(`
    @database("postgres")
    @table("grants", actor: "text", node: "uuid")
    declare grant(actor: User, node: Folder);
    @table("parents", child: "uuid", parent: "uuid")
    declare parent(child: Folder, ancestor: Folder);
    access(actor, node) if grant(actor, node);
    access(actor, node) if parent(node, next) and access(actor, next);
  `);
  let statement: { sql: string; parameters: unknown[] } | undefined;
  const backend = createPostgresBackend({
    sources: createFactSources(policy, "postgres"),
    adapter: testPostgresAdapter({
      query(sql, parameters = []) {
        statement = { sql, parameters };
        return db.query<Record<string, unknown>>(sql, parameters);
      },
    }),
  });
  const program = backend.evaluator.createProgram({ rules: policy.clauses });
  const actor = { kind: "identity", type: "User", id: "alice" } as const;
  const folder = (id: string) => ({ kind: "identity", type: "Folder", id }) as const;
  const check = (id: string) => program.check({ name: "access", terms: [actor, folder(id)] });
  try {
    await db.exec(`
      CREATE TABLE grants(actor text COLLATE "C", node uuid);
      CREATE TABLE parents(child uuid PRIMARY KEY, parent uuid);
      INSERT INTO grants VALUES ('alice', '${ancestor}');
      INSERT INTO parents VALUES ('${leaf}', '${middle}'), ('${middle}', '${ancestor}');
      SET enable_seqscan = off;
    `);
    await expect(check(leaf)).resolves.toBe(true);
    const { sql } = statement!;
    expect(sql).toContain("verdict_walk_");
    expect(sql).toContain("::uuid");
    expect(sql).toContain('JOIN "public"."parents"');
    expect(sql).not.toContain("OFFSET 0");
    await expect(check(leaf.toUpperCase())).resolves.toBe(false);
    expect(statement!.sql).toBe(sql);
    await expect(check("missing")).resolves.toBe(false);

    await expect(
      program.check({ name: "parent", terms: [folder(leaf), folder(middle)] }),
    ).resolves.toBe(true);
    const probe = await db.query<{ "QUERY PLAN": string }>(
      `EXPLAIN ${statement!.sql}`,
      statement!.parameters,
    );
    expect(probe.rows.map((row) => row["QUERY PLAN"]).join("\n")).toContain(
      "Index Cond: (child = ",
    );

    const bindings = await program.query({
      name: "access",
      terms: [actor, { kind: "variable", name: "node" }],
    });
    expect(bindings).toHaveLength(3);
    expect(bindings).toEqual(
      expect.arrayContaining([
        { node: folder(ancestor) },
        { node: folder(leaf) },
        { node: folder(middle) },
      ]),
    );
    expect(statement!.sql).toContain("verdict_walk_");
    expect(statement!.sql).not.toContain("to_jsonb");
    await expect(
      program.check(
        { name: "access", terms: [actor, folder("missing")] },
        { contextFacts: [{ name: "parent", terms: [folder("missing"), folder(ancestor)] }] },
      ),
    ).resolves.toBe(true);
  } finally {
    await db.close();
  }
}, 30_000);

it("rejects ambiguous or unsupported PostgreSQL connection selection", async () => {
  const { createNodePostgresAdapter } = await import("../adapters/node-postgres.js");
  const adapter = createNodePostgresAdapter();
  const conn = {} as NonNullable<Parameters<typeof adapter.withConnection>[0]["conn"]>;
  const withAdapter = createPostgresBackend({ adapter, sources: [] }).evaluator.createProgram({
    rules: [],
  });
  const selection = { conn, tx: conn };
  // @ts-expect-error Select exactly one native handle per operation.
  await expect(withAdapter.verifyTables(selection)).rejects.toThrow("Supply only one");
});

it("returns a precomputed denial without acquiring a PostgreSQL connection", async () => {
  const { createNodePostgresAdapter } = await import("../adapters/node-postgres.js");
  let acquisitions = 0;
  const pool = {
    connect() {
      acquisitions++;
      throw new Error("Unexpected acquisition");
    },
  };
  const adapter = createNodePostgresAdapter(
    pool as unknown as Parameters<typeof createNodePostgresAdapter>[0],
  );
  const query = { name: "absent", terms: [] };
  await expect(
    createPostgresBackend({ adapter, sources: [] })
      .evaluator.createProgram({ rules: [] })
      .check(query),
  ).resolves.toBe(false);
  expect(acquisitions).toBe(0);
});

it("keeps a caller transaction usable after an unreadable table projection", async () => {
  const { createNodePostgresAdapter } = await import("../adapters/node-postgres.js");
  const db = new PGlite();
  try {
    await db.exec(
      "CREATE ROLE limited; CREATE TABLE private_data(id integer); BEGIN; SET LOCAL ROLE limited",
    );
    const adapter = createNodePostgresAdapter();
    const tx = {
      query: ({ text, values }: { text: string; values: unknown[] }) => db.query(text, values),
    } as unknown as NonNullable<Parameters<typeof adapter.withConnection>[0]["tx"]>;
    const sources = createFactSources(
      parseAndCompileProgram(
        `@database("postgres") @table("private_data", id: "integer") declare entry(int);`,
      ),
      "postgres",
    );
    const program = createPostgresBackend({ adapter, sources }).evaluator.createProgram({
      rules: [],
    });
    await expect(program.verifyTables({ tx })).rejects.toMatchObject({
      code: "schema-mismatch",
      issues: [expect.objectContaining({ kind: "unreadable-relation" })],
    });
    expect((await db.query("SELECT 1 AS value")).rows).toEqual([{ value: 1 }]);
    await db.exec("COMMIT");
  } finally {
    await db.close();
  }
});
