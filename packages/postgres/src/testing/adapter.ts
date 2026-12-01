import { createAdapter, executePostgresTransaction } from "../adapters/lifecycle.js";
import type { PostgresAdapter, PostgresBoundSession } from "../adapters/types.js";

/** Adapts a dedicated SQL fixture while leaving database setup and disposal to each test. */
export function testPostgresAdapter<Session extends PostgresBoundSession = PostgresBoundSession>(
  session?: Session,
): PostgresAdapter<Session, Session> {
  return createAdapter({
    acquire: session ? async () => session : undefined,
    release: () => {},
    executor: (selected) => ({
      connection: "dedicated",
      query: selected.query.bind(selected),
    }),
    transaction: (selected, operation) =>
      executePostgresTransaction(selected, false, "", () => operation(selected)),
  });
}
