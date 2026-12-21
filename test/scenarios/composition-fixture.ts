import { PGlite } from "@electric-sql/pglite";
import { column, createClient } from "@useverdict/verdict";
import type {
  EnumerationArguments,
  PostgresPhysicalType,
  SqlAuthorizedIdsOptions,
  SqlIsAuthorizedArguments,
  SqlIsAuthorizedOptions,
} from "@useverdict/verdict";
import type { GroundTerm } from "@useverdict/engine";
import { createPostgresBackend } from "@useverdict/postgres";
import type { createPostgresSqlCompiler } from "@useverdict/postgres";
import { observingPostgresAdapter } from "./postgres-fixture.js";
import type { CapturedStatement } from "./run.js";

type Backend = ReturnType<typeof createPostgresSqlCompiler>;
type Config = { program: string; backend: Backend };
type Fragment = CapturedStatement & {
  readonly nextParameter: number;
  readonly startParameter: number;
  readonly physicalType: string;
  readonly dialect: string;
};
type Client = {
  enumerate(
    ...args: [...EnumerationArguments, options?: SqlIsAuthorizedOptions<PostgresPhysicalType>]
  ): Promise<Set<GroundTerm>>;
  sql: {
    authorizedIds(
      ...args: [...EnumerationArguments, options?: SqlAuthorizedIdsOptions<PostgresPhysicalType>]
    ): Promise<Fragment>;
    isAuthorized(
      ...args: [...SqlIsAuthorizedArguments, options?: SqlIsAuthorizedOptions<PostgresPhysicalType>]
    ): Promise<Fragment>;
  };
};

/** Execute composed authorization fragments against an isolated PostgreSQL database. */
export async function openPostgresComposition() {
  const db = new PGlite();
  return {
    exec: (sql: string) => db.exec(sql),
    query: (sql: string, parameters?: unknown[]) =>
      db.query<Record<string, unknown>>(sql, parameters),
    close: () => db.close(),
    column: async (ref: string, type?: string) => column(ref, type),
    general: (cfg: Config) => createClient({ ...cfg, profile: "general" }),
    async createClient(cfg: Config): Promise<Client> {
      const client = createClient({ ...cfg, profile: "authorization" });
      const execution = createClient({
        ...cfg,
        profile: "authorization",
        backend: createPostgresBackend({
          sources: cfg.backend.source.sources,
          adapter: observingPostgresAdapter(db),
        }),
      });
      return {
        enumerate: (...args) => execution.enumerate(...args),
        sql: {
          authorizedIds: async (...args) => client.sql.authorizedIds(...args),
          isAuthorized: async (...args) => client.sql.isAuthorized(...args),
        },
      };
    },
  };
}
