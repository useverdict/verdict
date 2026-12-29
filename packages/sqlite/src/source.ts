import type { FactSource, FactSourcePhysicalTypes, FactSourceTerm } from "@useverdict/engine";
import { verifySqliteTables, verifySqliteTablesAsync } from "./schema.js";
import { validateIdentityType } from "@useverdict/engine";
import type { IdentityCodecSnapshot } from "@useverdict/engine";
import {
  validateWhere,
  renderWhere,
  isRuntimePredicate,
  readSqliteCapabilities,
  readSqliteCapabilitiesAsync,
} from "@useverdict/engine/internal";
import type {
  RuntimeContext,
  SqliteSourceAsync as EngineSqliteSourceAsync,
  StoreCapabilities,
  DeclaredSqliteCapabilities,
  SqliteLimits,
} from "@useverdict/engine/internal";

/** Mapping for one column in a SQLite table or view. */
export type SqliteTerm = FactSourceTerm & {
  readonly physicalType?: FactSourcePhysicalTypes["sqlite"];
};
/** Caller-owned table or view. The schema defaults to main and NULL terms exclude the row. */
export type SqliteFactSource = FactSource<SqliteTerm>;
/** Read-only execution on a caller-owned connection. */
export type SqliteAdapter = RuntimeContext["adapter"] & {
  /** Runs all reads in one snapshot; preserves any caller-owned transaction. */
  transaction?<T>(operation: () => T): T;
  readonly sqliteLimits?: SqliteLimits;
  readonly sqliteCapabilities?: DeclaredSqliteCapabilities;
};
/** Asynchronous read-only driver over one caller-owned connection. */
export type SqliteAdapterAsync = EngineSqliteSourceAsync["adapter"] & {
  /** Optional consistent snapshot envelope. Without it, reads have statement-level consistency. */
  transaction?<T>(operation: () => Promise<T>): Promise<T>;
  readonly sqliteLimits?: SqliteLimits;
  readonly sqliteCapabilities?: DeclaredSqliteCapabilities;
};
/** Captured mappings and compact source capabilities usable by independently assembled evaluators. */
export type SqliteSource<A extends SqliteAdapter = SqliteAdapter> = RuntimeContext & {
  readonly adapter: A;
  readonly database: "sqlite";
  readonly sources: readonly SqliteFactSource[];
  /**
   * Checks tables and views declared with `@table(...)` for existence, declared
   * column types, and read access using `SELECT ... LIMIT 0`.
   * @throws {TableVerificationError} If any check reports a mismatch.
   */
  verifyTables(): void;
};
/** Async source with the same SQL and logical-term representation as the synchronous source. */
export type SqliteSourceAsync<A extends SqliteAdapterAsync = SqliteAdapterAsync> =
  EngineSqliteSourceAsync & {
    readonly adapter: A;
    readonly database: "sqlite";
    readonly sources: readonly SqliteFactSource[];
    /**
     * Checks tables and views declared with `@table(...)` for existence, declared
     * column types, and read access using `SELECT ... LIMIT 0`.
     * @throws {TableVerificationError} If any check reports a mismatch.
     */
    verifyTables(): Promise<void>;
    readonly compilationCapabilities: StoreCapabilities;
  };

/** Invalid source declarations are rejected before SQLite introspection or policy execution. */
export class SqliteSourceError extends TypeError {
  readonly code = "source-config";
}

/**
 * Captures application mappings and discovers read-only capabilities without creating a fact store.
 * @param options Bound caller-owned adapter and concrete source declarations.
 * @returns A source usable by default or independently composed synchronous evaluation.
 */
export function createSqliteSource<A extends SqliteAdapter>(options: {
  readonly adapter: A;
  readonly sources: readonly SqliteFactSource[];
}): SqliteSource<A> {
  const captured = captureSqliteMappings(options);
  const layout = captured.layout;
  const physical = readSqliteCapabilities(options.adapter, layout);
  const capabilities = Object.freeze({ ...physical, identityCodec: captured.codec });
  return Object.freeze({
    adapter: options.adapter,
    database: "sqlite",
    sources: captured.sources,
    verifyTables: () => verifySqliteTables(options.adapter, captured.sources),
    getCapabilities: () => capabilities,
  });
}

/**
 * Captures mappings before awaiting metadata reads; no application writes or schema changes occur.
 * @param options Connection-bound async adapter and source declarations.
 * @returns A source with captured capabilities for independently composed async evaluation.
 */
export async function createSqliteSourceAsync<A extends SqliteAdapterAsync>(options: {
  readonly adapter: A;
  readonly sources: readonly SqliteFactSource[];
}): Promise<SqliteSourceAsync<A>> {
  const captured = captureSqliteMappings(options);
  const adapter = options.adapter;
  const physical = await readSqliteCapabilitiesAsync(adapter, captured.layout);
  const capabilities = Object.freeze({ ...physical, identityCodec: captured.codec });
  return Object.freeze({
    adapter,
    database: "sqlite",
    sources: captured.sources,
    verifyTables: () => verifySqliteTablesAsync(adapter, captured.sources),
    getCapabilities: async () => capabilities,
    compilationCapabilities: capabilities,
  });
}

/** Capture the mapped layout and identity assignments without probing a database. */
export function captureSqliteMappings(options: { sources: readonly SqliteFactSource[] }): {
  sources: readonly SqliteFactSource[];
  codec: IdentityCodecSnapshot;
  layout: StoreCapabilities["layout"];
} {
  const captured = captureSources(options.sources);
  return { ...captured, layout: sourceLayout(captured.sources, captured.codec) };
}

/**
 * Validates identifiers and correlated type vectors, allocating stable in-memory identity codes.
 * @param input Caller-owned mappings, copied before validation.
 * @returns Frozen mappings and deterministic, non-persisted identity assignments.
 */
function captureSources(input: readonly SqliteFactSource[]): {
  sources: readonly SqliteFactSource[];
  codec: IdentityCodecSnapshot;
} {
  if (!Array.isArray(input)) throw new SqliteSourceError("SQLite sources must be an array.");
  const sources: readonly SqliteFactSource[] = structuredClone(input);
  const identities = new Set<string>();
  const arities = new Map<string, number>();
  for (const source of sources) {
    validateWhere(source.where, "sqlite");
    for (const name of [
      source.predicate,
      source.schema ?? "main",
      source.table,
      ...source.terms.map((t) => t.column),
    ]) {
      if (typeof name !== "string" || !name.length || name.includes("\0"))
        throw new SqliteSourceError(
          "Source identifiers must be nonempty strings without NUL bytes.",
        );
    }
    if (isRuntimePredicate(source.predicate))
      throw new SqliteSourceError("Runtime predicates cannot have stored sources.");
    if (!source.terms.length) throw new SqliteSourceError("Sources require at least one term.");
    const arity = arities.get(source.predicate);
    if (arity !== undefined && arity !== source.terms.length)
      throw new SqliteSourceError("Source predicate arities must agree.");
    arities.set(source.predicate, source.terms.length);
    for (const term of source.terms) {
      if (term.type.kind === "identity") {
        validateIdentityType(term.type.type);
        identities.add(term.type.type);
      } else if (
        term.type.kind !== "constant" ||
        !["string", "boolean", "number"].includes(term.type.valueType)
      ) {
        throw new SqliteSourceError("Source terms require concrete logical types.");
      }
      if (typeof term.type.literal === "object") Object.freeze(term.type.literal);
      const expected =
        term.type.kind === "identity" || term.type.valueType === "string"
          ? "text"
          : term.type.valueType === "number"
            ? "integer"
            : "boolean";
      if (term.physicalType !== undefined && term.physicalType !== expected)
        throw new SqliteSourceError("Source column " + term.column + " requires " + expected + ".");
      Object.freeze(term.type);
      Object.freeze(term.provenance);
      Object.freeze(term);
    }
    Object.freeze(source.terms);
    Object.freeze(source.provenance);
    Object.freeze(source);
  }
  const entries = [...identities]
    .sort()
    .map((type, index) => Object.freeze({ type, code: 16 + index }));
  return {
    sources: Object.freeze(sources),
    codec: Object.freeze({
      encoding: "compact-v1",
      allocationVersion: 1,
      nextCode: 16 + entries.length,
      entries: Object.freeze(entries),
    }),
  };
}

/**
 * Builds deduplicated SQL relations without persisting encoded facts or identity metadata.
 * @param sources Captured mappings with one consistent arity per predicate.
 * @param codec Identity assignments shared with request encoding and evidence decoding.
 * @returns Compact relation descriptors whose SQL is part of the capability identity.
 */
function sourceLayout(
  sources: readonly SqliteFactSource[],
  codec: IdentityCodecSnapshot,
): StoreCapabilities["layout"] {
  const groups = new Map<string, SqliteFactSource[]>();
  for (const source of sources) {
    const group = groups.get(source.predicate) ?? [];
    group.push(source);
    groups.set(source.predicate, group);
  }
  return {
    kind: "split-table",
    tables: [...groups].map(([predicate, alternatives]) => {
      const terms = alternatives[0].terms.map((_, i) => ({ typeCode: `t${i}`, val: `v${i}` }));
      return {
        predicate: { name: predicate, arity: terms.length },
        table: predicate,
        factIdColumn: null,
        terms,
        mappedIdentityPositions: terms.map((_, i) =>
          alternatives.some((source) => source.terms[i].type.kind === "identity"),
        ),
        sources: alternatives,
        mappedScanSql: alternatives
          .map((source) => mappedSelect(source, codec))
          .join(" UNION ALL "),
      };
    }),
  };
}

/**
 * Exposes mapped columns to SQLite's planner while rejecting invalid candidate cells.
 * @param source Captured mapping arm.
 * @param codec Identity codes shared with request encoding.
 * @returns A compact SELECT arm that can contain duplicate facts.
 */
function mappedSelect(source: SqliteFactSource, codec: IdentityCodecSnapshot): string {
  const alias = quote("application_source");
  const filters: string[] = source.where ? [renderWhere(source.where, "sqlite", alias)] : [];
  const guards: string[] = [];
  const invalid = "json_extract('invalid SQLite source value', '$')";
  const columns = source.terms.flatMap((term, i) => {
    const type = term.type;
    const code =
      type.kind === "identity"
        ? codec.entries.find((entry) => entry.type === type.type)!.code
        : type.valueType === "string"
          ? 1
          : type.valueType === "boolean"
            ? 2
            : 3;
    const column = `${alias}.${quote(term.column)}`;
    const valid =
      code === 1 || code >= 16
        ? `typeof(${column}) = 'text'`
        : code === 2
          ? `typeof(${column}) = 'integer' AND ${column} IN (0,1)`
          : `typeof(${column}) = 'integer'`;
    filters.push(`${column} IS NOT NULL`);
    if (type.literal !== undefined) {
      const literal =
        typeof type.literal === "object"
          ? String(BigInt(type.literal.integer))
          : typeof type.literal === "boolean"
            ? Number(type.literal)
            : "'" + type.literal.replaceAll("'", "''") + "'";
      // Keep the indexable comparison and check the literal again without column affinity.
      filters.push(
        `${column} COLLATE BINARY IS ${literal}`,
        `+${column} COLLATE BINARY IS ${literal}`,
      );
    }
    guards.push(valid);
    return [`${code} AS ${quote(`t${i}`)}`, `${column} COLLATE BINARY AS ${quote(`v${i}`)}`];
  });
  const present = filters.join(" AND ");
  // SQLite has no scalar RAISE outside triggers.
  const residual = `CASE WHEN NOT (${present}) THEN 0 WHEN ${guards.join(" AND ")} THEN 1 ELSE ${invalid} END`;
  return `SELECT ${columns.join(", ")} FROM ${quote(source.schema ?? "main")}.${quote(source.table)} AS ${alias} WHERE ${present} AND ${residual}`;
}

/** Quotes one SQLite identifier; schema and relation names are always quoted separately. */
function quote(value: string): string {
  return '"' + value.replaceAll('"', '""') + '"';
}
