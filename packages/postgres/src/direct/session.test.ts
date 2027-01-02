import { createNodePostgresAdapter } from "../adapters/node-postgres.js";
import { expect, it } from "vitest";
import pg from "pg";
import { createPostgresProgramEvaluator } from "../backend/evaluation.js";
it.runIf(Boolean(process.env.VERDICT_PG_TEST_URL))(
  "evaluates mapped views under caller transaction and RLS session settings",
  async () => {
    const client = new pg.Client({ connectionString: process.env.VERDICT_PG_TEST_URL });
    await client.connect();
    const fact = {
      name: "visible",
      terms: [{ kind: "identity" as const, type: "User", id: "alice" }],
    };
    try {
      await client.query("BEGIN");
      await client.query("CREATE SCHEMA parity_session");
      await client.query("CREATE TABLE parity_session.actors(id text,tenant text)");
      await client.query("ALTER TABLE parity_session.actors ENABLE ROW LEVEL SECURITY");
      await client.query("CREATE ROLE parity_reader");
      await client.query("GRANT USAGE ON SCHEMA parity_session TO parity_reader");
      await client.query("GRANT SELECT,INSERT ON parity_session.actors TO parity_reader");
      await client.query(
        "CREATE POLICY tenant_filter ON parity_session.actors USING(tenant=current_setting('verdict.tenant')) WITH CHECK(tenant=current_setting('verdict.tenant'))",
      );
      await client.query(
        "CREATE VIEW parity_session.visible WITH(security_invoker=true) AS SELECT id FROM parity_session.actors",
      );
      await client.query("GRANT SELECT ON parity_session.visible TO parity_reader");
      await client.query("INSERT INTO parity_session.actors VALUES('alice','one')");
      await client.query("SET LOCAL ROLE parity_reader");
      const evaluation = createPostgresProgramEvaluator(
        { rules: [] },
        {
          adapter: createNodePostgresAdapter(),
          sources: [
            {
              predicate: "visible",
              schema: "parity_session",
              table: "visible",
              terms: [
                { column: "id", type: { kind: "identity", type: "User" }, physicalType: "text" },
              ],
            },
          ],
        },
      );
      await client.query("SET LOCAL verdict.tenant='one'");
      expect(await evaluation.check(fact, { tx: client })).toBe(true);
      await client.query("SET LOCAL verdict.tenant='two'");
      expect(await evaluation.check(fact, { tx: client })).toBe(false);
      await client.query("INSERT INTO parity_session.actors VALUES('alice','two')");
      expect(await evaluation.check(fact, { tx: client })).toBe(true);
      await client.query("ROLLBACK");
      expect(
        (await client.query("SELECT to_regclass('parity_session.actors') AS relation")).rows[0]
          .relation,
      ).toBe(null);
    } finally {
      await client.query("ROLLBACK");
      await client.end();
    }
  },
);
