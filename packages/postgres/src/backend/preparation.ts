import { validateDeclaredContext } from "./context-array.js";
import { groundTag } from "./fact-sources.js";
import type { ContextDeclaration, GroundTerm, ProgramDefinition, Rule } from "@useverdict/engine";
import {
  createProgramPreparation,
  createQueryCompiler,
  contextCapabilities,
  contextShape,
  deriveSemanticCacheIdentity,
} from "@useverdict/engine/internal";
import { stringifyValues } from "@useverdict/values";
import { captureSources } from "./config.js";
import type { PostgresFactSource } from "./config.js";
import { createPostgresLowering, postgresBackend, postgresSqlIdentity } from "./backend.js";
import type { PostgresBackendTypes, PostgresCapabilities } from "./backend.js";
import type { ProgramPreparation, QueryCompiler } from "@useverdict/engine/internal";
import type { PostgresRuntimeOptions } from "./evaluation.js";
import { programUuidTags, requestContextUuidTags } from "./uuid.js";

/** Mappings and SQL legality constraints, independent of executor and transaction state. */
export type PostgresCompilationOptions = {
  readonly sources: readonly PostgresFactSource[];
  readonly contextDeclarations?: readonly ContextDeclaration[];
  readonly limits?: PostgresCapabilities["limits"];
  /** Apply binary `COLLATE "C"` to text equality for nondeterministic collations. */
  readonly defensiveCollation?: boolean;
  /** Strip default `public` schema so tables resolve through PostgreSQL `search_path`. */
  readonly useSearchPath?: boolean;
  /** Emit factored rule-provenance comments in generated SQL. */
  readonly sqlComments?: boolean;
  /** Maximum physical storage variants per predicate (default 64; 0 disables splitting). */
  readonly maxStorageVariants?: number;
};

/** Capture declared mappings and limits into the same immutable profile used by production. */
export function createPostgresCapabilities(
  options: PostgresCompilationOptions,
): PostgresCapabilities {
  const rawSources = captureSources(options.sources);
  const useSearchPath = Boolean(options.useSearchPath);
  const sources = useSearchPath
    ? rawSources.map((source) => (source.schema === "public" ? { ...source, schema: "" } : source))
    : rawSources;
  const limits = { ...(options.limits ?? { maxParameters: 65535, maxSqlBytes: 32 * 1024 * 1024 }) };
  if (Object.values(limits).some((value) => !Number.isSafeInteger(value) || value < 1))
    throw new TypeError("Invalid PostgreSQL compilation limits");
  const maxStorageVariants = options.maxStorageVariants ?? 64;
  if (!Number.isSafeInteger(maxStorageVariants) || maxStorageVariants < 0)
    throw new TypeError("maxStorageVariants must be a nonnegative integer");
  const defensiveCollation = Boolean(options.defensiveCollation);
  const sqlComments = Boolean(options.sqlComments);
  const contextDeclarations = structuredClone(options.contextDeclarations ?? []);
  const descriptor = {
    sources,
    limits,
    contextDeclarations,
    defensiveCollation,
    useSearchPath,
    sqlComments,
    maxStorageVariants,
  };
  return freeze({ ...descriptor, key: `verdict-postgres:v2:${stringifyValues(descriptor)}` });
}

/** Collect ground literals from policy rules for UUID tag compatibility checks. */
function collectRuleLiterals(rules: readonly Rule[]): readonly { readonly value: GroundTerm }[] {
  const literals: { readonly value: GroundTerm }[] = [];
  const visitTerms = (terms: readonly { readonly kind: string }[]) => {
    for (const term of terms) {
      if (term.kind === "identity" || term.kind === "constant") {
        literals.push({ value: term as GroundTerm });
      }
    }
  };
  const visitCondition = (condition: Rule["body"]): void => {
    if (!condition) return;
    if (condition.kind === "predicate") visitTerms(condition.predicate.terms);
    else if (condition.kind === "not") visitCondition(condition.condition);
    else for (const child of condition.conditions) visitCondition(child);
  };
  for (const rule of rules) {
    visitTerms(rule.head.terms);
    visitCondition(rule.body);
  }
  return literals;
}

/** Assemble native PostgreSQL preparation once per policy, preserving request context type tags. */
export function createPostgresProgramPreparation(
  definition: ProgramDefinition,
  runtimeOptions?: PostgresRuntimeOptions,
): ProgramPreparation<PostgresBackendTypes> {
  const declared = structuredClone(definition.contextDeclarations ?? []);
  const ruleLiterals = collectRuleLiterals(definition.rules);
  return createProgramPreparation<PostgresBackendTypes>(
    { ...definition, key: definition.key ?? "verdict-postgres" },
    {
      deriveSemanticCacheIdentity,
      lower: createPostgresLowering(definition),
      deriveSqlCacheIdentity: postgresSqlIdentity,
      backend: postgresBackend,
      cacheMode: "both",
    },
    runtimeOptions,
    (base, facts) => {
      const declarations = [...(base.contextDeclarations ?? []), ...declared];
      validateDeclaredContext(declarations, facts);
      const capabilities = contextCapabilities(base, facts);
      const allowedUuidTags = programUuidTags(base.sources, ruleLiterals);
      const contextUuidTags = requestContextUuidTags(
        allowedUuidTags,
        capabilities.contextFacts ?? [],
      );
      return {
        ...capabilities,
        contextDeclarations: declarations,
        contextUuidTags,
        key: JSON.stringify([
          base.key,
          contextShape({ ...definition, contextDeclarations: declarations }, facts),
          // postgresSqlIdentity and executable validation share this capability key.
          ...(base.outerRow ? [base.outerRow] : []),
          contextUuidTags,
          [
            ...new Set(
              (capabilities.contextFacts ?? []).map((fact) =>
                JSON.stringify([fact.name, ...fact.terms.map(groundTag)]),
              ),
            ),
          ].sort(),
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
    createPostgresProgramPreparation(definition, runtimeOptions),
    getCapabilities,
    (next) => createPostgresProgramPreparation(next, runtimeOptions),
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

/** @deprecated Use createPostgresProgramPreparation instead. */
export const createPostgresPolicyPreparation: typeof createPostgresProgramPreparation =
  createPostgresProgramPreparation;
