import type { ProgramDefinition } from "@useverdict/engine";
import {
  EngineError,
  createPolicyPreparation,
  createQueryCompiler,
  contextCapabilities,
  deriveSemanticCacheIdentity,
} from "@useverdict/engine/internal";
import { stringifyValues } from "@useverdict/values";
import { captureSources } from "./config.js";
import type { PostgresFactSource } from "./config.js";
import { lowerPostgres, postgresBackend, postgresSqlIdentity } from "./backend.js";
import type { PostgresBackendTypes, PostgresCapabilities } from "./backend.js";
import type { PolicyPreparation, QueryCompiler } from "@useverdict/engine/internal";
import type { PostgresRuntimeOptions } from "./evaluation.js";

/** Mappings and SQL legality constraints, independent of executor and transaction state. */
export type PostgresCompilationOptions = {
  readonly sources: readonly PostgresFactSource[];
  readonly limits?: PostgresCapabilities["limits"];
};

/** Capture declared mappings and limits into the same immutable profile used by production. */
export function createPostgresCapabilities(
  options: PostgresCompilationOptions,
): PostgresCapabilities {
  const sources = captureSources(options.sources);
  const limits = { ...(options.limits ?? { maxParameters: 65535, maxSqlBytes: 32 * 1024 * 1024 }) };
  if (Object.values(limits).some((value) => !Number.isSafeInteger(value) || value < 1))
    throw new TypeError("Invalid PostgreSQL compilation limits");
  const descriptor = { sources, limits };
  return freeze({ ...descriptor, key: `verdict-postgres:v1:${stringifyValues(descriptor)}` });
}

/** Assemble native PostgreSQL preparation once per policy, preserving request context type tags. */
export function createPostgresPolicyPreparation(
  definition: ProgramDefinition,
  runtimeOptions?: PostgresRuntimeOptions,
): PolicyPreparation<PostgresBackendTypes> {
  if (
    runtimeOptions &&
    "maintainedClosure" in runtimeOptions &&
    runtimeOptions.maintainedClosure !== undefined
  )
    throw new EngineError(
      "invalid_input",
      "PostgreSQL evaluation does not support maintained closure.",
      { code: "unsupported-maintained-closure" },
    );
  return createPolicyPreparation<PostgresBackendTypes>(
    { ...definition, key: definition.key ?? "verdict-postgres" },
    {
      deriveSemanticCacheIdentity,
      lower: lowerPostgres,
      deriveSqlCacheIdentity: postgresSqlIdentity,
      backend: postgresBackend,
      cacheMode: "both",
    },
    runtimeOptions,
    (base, facts) => {
      const capabilities = contextCapabilities(base, facts);
      return {
        ...capabilities,
        key: JSON.stringify([
          capabilities.key,
          (capabilities.contextFacts ?? []).map((fact) =>
            fact.terms.map((term) =>
              term.kind === "identity"
                ? [term.kind, term.type]
                : [term.kind, typeof term.value === "bigint" ? "number" : typeof term.value],
            ),
          ),
        ]),
      };
    },
  );
}

/**
 * Compile concrete queries without an executor using a declared or already-discovered profile.
 * @param definition Complete policy rules.
 * @param options Static mappings and limits, or a provider of an already-normalized live snapshot.
 * @param runtimeOptions Policy-scoped compiler retention options.
 * @returns SQL inspection supporting concrete context facts and runtime bindings.
 */
export function createPostgresCompiler(
  definition: ProgramDefinition,
  options: PostgresCompilationOptions | { readonly getCapabilities: () => PostgresCapabilities },
  runtimeOptions?: PostgresRuntimeOptions,
): QueryCompiler<PostgresBackendTypes> {
  const getCapabilities =
    "getCapabilities" in options ? options.getCapabilities : staticPostgresCapabilities(options);
  return createQueryCompiler(
    createPostgresPolicyPreparation(definition, runtimeOptions),
    getCapabilities,
  );
}

/** Freeze normalized configuration so its identity cannot become stale through mutation. */
function freeze<T>(value: T): T {
  if (value && typeof value === "object") {
    for (const child of Object.values(value)) freeze(child);
    Object.freeze(value);
  }
  return value;
}

/** Capture static inputs once and reuse their immutable snapshot. */
function staticPostgresCapabilities(
  options: PostgresCompilationOptions,
): () => PostgresCapabilities {
  const target = createPostgresCapabilities(options);
  return () => target;
}
