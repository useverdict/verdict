import type { EnumerationArguments, EvaluationOptions } from "@useverdict/verdict";
import { createClient } from "@useverdict/verdict";
import { createPostgresBackend } from "@useverdict/postgres";
import { observingPostgresAdapter, openPostgresDatabase } from "./postgres-fixture.js";
import { loadFixture, selectFacts } from "./suites.js";
import type { Fixture } from "./suites.js";
import type { Statement } from "./sql-target.js";

/** Reuse a seeded PostgreSQL fixture through the public Embedded authorization client. */
export function embeddedFixture(
  moduleUrl: string,
  definition: Fixture & { target: "embedded-postgres" },
  datasets: readonly string[],
) {
  let session: ReturnType<typeof open> | undefined;
  return {
    async call<T>(body: (client: Awaited<ReturnType<typeof open>>["client"]) => Promise<T>) {
      const opened = await (session ??= open());
      opened.statements.length = 0;
      const result = await body(opened.client);
      return {
        result,
        statements: opened.statements.slice(),
        facts: opened.facts,
        rules: opened.rules,
      };
    },

    async close() {
      if (!session) return;
      const [result] = await Promise.allSettled([session]);
      if (result.status === "fulfilled") await result.value.close();
      session = undefined;
    },
  };

  async function open() {
    const fixture = loadFixture(moduleUrl, definition);
    if (fixture.program === undefined || !fixture.postgres)
      throw new Error("Embedded client fixture requires a mapped PostgreSQL policy file");
    const facts = selectFacts(fixture, datasets);
    const { sources, schema } = fixture.postgres;
    const db = await openPostgresDatabase(sources, facts, schema);
    const statements: Statement[] = [];
    try {
      const client = createClient({
        profile: "authorization",
        program: fixture.program,
        backend: createPostgresBackend({
          sources,
          adapter: observingPostgresAdapter(db, statements),
        }),
      });
      return {
        client: {
          authorize: client.authorize,
          enumerate: (...args: [...EnumerationArguments, options?: EvaluationOptions]) =>
            client.enumerate(...args),
          filter: client.filter,
          prove: client.prove,
        },
        statements,
        facts,
        rules: fixture.rules,
        close: () => db.close(),
      };
    } catch (error) {
      await db.close();
      throw error;
    }
  }
}
