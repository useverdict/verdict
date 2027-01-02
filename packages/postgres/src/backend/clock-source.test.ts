import { expect, it } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import pg from "pg";
import { testPostgresAdapter } from "../testing/adapter.js";
import { createPostgresProgramEvaluator } from "./evaluation.js";
/** A mapped application table cannot supply values for the engine-owned operation clock. */
it("excludes persisted reserved clock sources while retaining captured clock rows", async () => {
  const embedded = process.env.VERDICT_PG_TEST_URL ? null : new PGlite();
  const client = embedded ?? new pg.Client({ connectionString: process.env.VERDICT_PG_TEST_URL });
  if (!embedded) await (client as pg.Client).connect();
  const executor = {
    query: async (sql: string, values: unknown[]) =>
      embedded
        ? embedded.query<Record<string, unknown>>(sql, values)
        : (client as pg.Client).query(sql, values),
  };
  try {
    await executor.query("CREATE TEMP TABLE stored_clock(value bigint NOT NULL)", []);
    await executor.query("INSERT INTO stored_clock VALUES(999)", []);
    const evaluation = createPostgresProgramEvaluator(
      {
        rules: [{ head: { name: "now", terms: [{ kind: "runtime", name: "current_unix_time" }] } }],
      },
      {
        adapter: testPostgresAdapter(executor),
        sources: [
          {
            predicate: "verdict_runtime_current_unix_time",
            schema: "pg_temp",
            table: "stored_clock",
            terms: [
              {
                column: "value",
                type: { kind: "constant", valueType: "number" },
                physicalType: "bigint",
              },
            ],
          },
        ],
      },
    );
    expect(
      await evaluation.check(
        { name: "now", terms: [{ kind: "constant", value: 10 }] },
        { runtimeBindings: { current_unix_time: { kind: "constant", value: 10 } } },
      ),
    ).toBe(true);
    expect(
      await evaluation.check(
        { name: "now", terms: [{ kind: "constant", value: 999 }] },
        { runtimeBindings: { current_unix_time: { kind: "constant", value: 10 } } },
      ),
    ).toBe(false);
  } finally {
    if (embedded) await embedded.close();
    else await (client as pg.Client).end();
  }
});
