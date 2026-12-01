import type { StoreCapabilities } from "../planning/experiments/contracts.js";
import type { SQLiteAdapter } from "./adapter.js";
import type { SqlAdapterAsync } from "./adapter-async.js";

/** Adapter restrictions can be lower than SQLite's compile-time limits. */
export type SqliteLimits = StoreCapabilities["limits"];
export type LiveSqliteCapabilities = StoreCapabilities & {
  readonly sqlite: { readonly version: string; readonly sourceId: string };
  readonly schemaRevision: string;
};
export type DeclaredSqliteCapabilities = Omit<
  LiveSqliteCapabilities,
  "key" | "layout" | "identityCodec"
>;
export type PhysicalCapabilities = Omit<LiveSqliteCapabilities, "identityCodec">;
type Metadata = readonly Record<string, unknown>[];
const capturedMappedLayouts = new WeakSet<StoreCapabilities["layout"]>();

const VERSION_SQL = "SELECT sqlite_version() AS version, sqlite_source_id() AS sourceId";
const RECURSION_SQL =
  "WITH RECURSIVE r(x) AS (VALUES(0) UNION SELECT x+1 FROM r WHERE x<1 UNION SELECT x+2 FROM r WHERE x<1) SELECT max(x) AS n FROM r";

/** Discovers schema and driver metadata outside authorization execution; callers cache the snapshot. */
export function readSqliteCapabilities(
  adapter: Pick<SQLiteAdapter, "query" | "sqliteLimits" | "sqliteCapabilities">,
  layout: StoreCapabilities["layout"],
): PhysicalCapabilities {
  if (adapter.sqliteCapabilities) return declaredCapabilities(layout, adapter.sqliteCapabilities);
  return capabilities(
    layout,
    adapter.query(VERSION_SQL),
    adapter.query("PRAGMA schema_version"),
    adapter.query("PRAGMA compile_options"),
    adapter.query(RECURSION_SQL),
    adapter.sqliteLimits,
  );
}

/** Awaits metadata discovery before async callers can prepare capability-dependent SQL. */
export async function readSqliteCapabilitiesAsync(
  adapter: Pick<SqlAdapterAsync, "query" | "sqliteLimits" | "sqliteCapabilities">,
  layout: StoreCapabilities["layout"],
): Promise<PhysicalCapabilities> {
  if (adapter.sqliteCapabilities) return declaredCapabilities(layout, adapter.sqliteCapabilities);
  return capabilities(
    layout,
    await adapter.query(VERSION_SQL),
    await adapter.query("PRAGMA schema_version"),
    await adapter.query("PRAGMA compile_options"),
    await adapter.query(RECURSION_SQL),
    adapter.sqliteLimits,
  );
}

/** Uses adapter-owned metadata when its SQL surface intentionally forbids introspection. */
function declaredCapabilities(
  layout: StoreCapabilities["layout"],
  declared: DeclaredSqliteCapabilities,
): PhysicalCapabilities {
  const descriptor = {
    sqlite: { ...declared.sqlite },
    schemaRevision: declared.schemaRevision,
    recursiveCte: { ...declared.recursiveCte },
    limits: { ...declared.limits },
  };
  if (!descriptor.sqlite.version || !descriptor.sqlite.sourceId || !descriptor.schemaRevision)
    throw new Error("Declared SQLite capability metadata is unavailable.");
  if (Object.values(descriptor.limits).some((value) => !Number.isSafeInteger(value) || value < 1))
    throw new Error("Declared SQLite capability limits are invalid.");
  return capturePhysicalCapabilities(layout, descriptor);
}

/** Includes physical schema readiness and effective legality limits in the SQL cache identity. */
function capabilities(
  layout: StoreCapabilities["layout"],
  version: Metadata,
  schema: Metadata,
  options: Metadata,
  recursion: Metadata,
  limits?: SqliteLimits,
): PhysicalCapabilities {
  const sqlite = {
    version: String(version[0]?.version ?? ""),
    sourceId: String(version[0]?.sourceId ?? ""),
  };
  const revision = schema[0]?.schema_version;
  if (!sqlite.version || !sqlite.sourceId || !Number.isInteger(revision))
    throw new Error("SQLite capability metadata is unavailable.");
  const buildOptions = new Map(
    options.map((row) => String(row.compile_options).split("=")) as [string, string][],
  );
  // Omitted compile options use SQLite's conservative historical defaults.
  const effectiveLimits = {
    maxParameters: Math.min(
      limits?.maxParameters ?? Infinity,
      Number(buildOptions.get("MAX_VARIABLE_NUMBER") ?? 999),
    ),
    maxCompoundTerms: Math.min(
      limits?.maxCompoundTerms ?? Infinity,
      Number(buildOptions.get("MAX_COMPOUND_SELECT") ?? 500),
    ),
    maxSqlBytes: Math.min(
      limits?.maxSqlBytes ?? Infinity,
      Number(buildOptions.get("MAX_SQL_LENGTH") ?? 1_000_000_000),
    ),
  };
  if (Object.values(effectiveLimits).some((value) => !Number.isSafeInteger(value) || value < 1))
    throw new Error("SQLite capability limits are invalid.");
  const descriptor = {
    sqlite,
    schemaRevision: String(revision),
    recursiveCte: {
      supported: recursion[0]?.n === 2,
      maxRecursiveReferences: 1,
      recursiveReferenceInSubquery: false,
      mutualRecursion: false,
      compoundRecursiveTerms: recursion[0]?.n === 2,
    },
    limits: effectiveLimits,
  };
  return capturePhysicalCapabilities(layout, descriptor);
}

/** Prevents callers from changing capability data without changing its immutable cache key. */
function freeze<T>(value: T): T {
  if (value && typeof value === "object") {
    for (const child of Object.values(value)) freeze(child);
    Object.freeze(value);
  }
  return value;
}

/** SQL target assumptions accepted without claiming live database metadata. */
export type SqliteCompilationProfile = {
  readonly sqlite: { readonly version: string };
  readonly recursiveCte: StoreCapabilities["recursiveCte"];
  readonly limits: SqliteLimits;
};

/**
 * Normalize declared SQL features and limits with a backend-owned mapped layout.
 * @param layout Trusted mapped source descriptors.
 * @param profile Explicit offline target assumptions.
 * @returns Frozen compilation capabilities with no live discovery metadata.
 */
export function captureSqliteCompilationCapabilities(
  layout: StoreCapabilities["layout"],
  profile: SqliteCompilationProfile,
): Omit<StoreCapabilities, "identityCodec"> {
  const { sqlite, limits, recursiveCte } = profile;
  if (!/^3\.\d+\.\d+/.test(sqlite.version)) throw new TypeError("Invalid SQLite target version");
  if (Object.values(limits).some((value) => !Number.isSafeInteger(value) || value < 1))
    throw new TypeError("Invalid SQLite compilation limits");
  if (
    !Number.isSafeInteger(recursiveCte.maxRecursiveReferences) ||
    recursiveCte.maxRecursiveReferences < 1 ||
    [
      recursiveCte.supported,
      recursiveCte.recursiveReferenceInSubquery,
      recursiveCte.mutualRecursion,
      recursiveCte.compoundRecursiveTerms,
    ].some((value) => typeof value !== "boolean")
  )
    throw new TypeError("Invalid SQLite recursion capabilities");
  return capturePhysicalCapabilities(layout, {
    sqlite: { version: sqlite.version },
    recursiveCte,
    limits,
  });
}

/** Determine whether the layout came from a built-in mapped SQLite capability capture. */
export function isCapturedMappedSqliteLayout(layout: StoreCapabilities["layout"]): boolean {
  return capturedMappedLayouts.has(layout);
}

/** Snapshot normalized metadata for caching. Live adapters may report an opaque version label. */
function capturePhysicalCapabilities<Profile extends SqliteCompilationProfile>(
  layout: StoreCapabilities["layout"],
  profile: Profile,
): Profile & Pick<StoreCapabilities, "key" | "layout"> {
  const descriptor = structuredClone({ ...profile, layout });
  const capabilities = freeze({ ...descriptor, key: JSON.stringify(descriptor) });
  if (
    capabilities.layout.kind === "split-table" &&
    capabilities.layout.tables.some((table) => table.mappedScanSql !== undefined)
  )
    capturedMappedLayouts.add(capabilities.layout);
  return capabilities;
}
