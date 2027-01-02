import {
  createSqliteProgramPreparation,
  createQueryCompiler,
  captureSqliteCompilationCapabilities,
} from "@useverdict/engine/internal";
import type {
  StoreCapabilities,
  SqliteCompilationProfile,
  QueryCompiler,
} from "@useverdict/engine/internal";
import type { ProgramDefinition, RuntimeOptions } from "@useverdict/engine";
import { captureSqliteMappings } from "./source.js";
import type { SqliteFactSource } from "./source.js";

/** Static target assumptions; these do not describe an inspected live database. */
export const sqliteCompilationProfile: SqliteCompilationProfile = Object.freeze({
  sqlite: Object.freeze({ version: "3.35.0" }),
  recursiveCte: Object.freeze({
    supported: true,
    maxRecursiveReferences: 1,
    recursiveReferenceInSubquery: false,
    mutualRecursion: false,
    compoundRecursiveTerms: true,
  }),
  limits: Object.freeze({ maxParameters: 999, maxCompoundTerms: 500, maxSqlBytes: 1_000_000_000 }),
});

/** Explicit SQLite mappings and optional SQL target overrides for SQL compilation without a database connection. */
export type SqliteCompilationOptions = {
  readonly sources: readonly SqliteFactSource[];
  readonly profile?: SqliteCompilationProfile;
};

/** Capture declared mappings and target restrictions without a connection or schema probes. */
export function createSqliteCompilationCapabilities(
  options: SqliteCompilationOptions,
): StoreCapabilities {
  const mapped = captureSqliteMappings(options);
  return Object.freeze({
    ...captureSqliteCompilationCapabilities(
      mapped.layout,
      options.profile ?? sqliteCompilationProfile,
    ),
    identityCodec: mapped.codec,
  });
}

/**
 * Compile concrete queries through the production SQLite preparation stages.
 * @param definition Complete policy rules.
 * @param options Declared mappings/profile or an already-discovered capability provider.
 * @param runtimeOptions Policy-scoped compiler retention options.
 * @returns SQL inspection with concrete context and runtime binding support.
 */
export function createSqliteCompiler(
  definition: ProgramDefinition,
  options: SqliteCompilationOptions | { readonly getCapabilities: () => StoreCapabilities },
  runtimeOptions?: RuntimeOptions,
): QueryCompiler {
  const getCapabilities =
    "getCapabilities" in options ? options.getCapabilities : staticSqliteCapabilities(options);
  return createQueryCompiler(
    createSqliteProgramPreparation(definition, runtimeOptions),
    getCapabilities,
    (next) => createSqliteProgramPreparation(next, runtimeOptions),
  );
}

/** Capture static inputs once and reuse their immutable snapshot. */
function staticSqliteCapabilities(options: SqliteCompilationOptions): () => StoreCapabilities {
  const target = createSqliteCompilationCapabilities(options);
  return () => target;
}

export type { SqliteCompilationProfile };
