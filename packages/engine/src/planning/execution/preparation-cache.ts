import { stringifyValues } from "@useverdict/values";
import type {
  SemanticCacheIdentity,
  SqlCacheIdentity,
  SqlBackendTypes,
  SqliteBackendTypes,
} from "../contracts.js";
import type { PreparedQuery } from "../query-types.js";
import type { PreparedQueryPreparation, SqlLoweringStage, SqlLowered } from "./execute.js";

export type PreparationCache<Prepare> = {
  readonly prepare: Prepare;
  readonly clear: () => void;
};

/** Caches successful semantic plans within this decorator's producer and state lifetime. */
export function createSemanticPreparationCache<B extends SqlBackendTypes = SqliteBackendTypes>(
  prepare: PreparedQueryPreparation<B>,
  maxEntries = 64,
): PreparationCache<PreparedQueryPreparation<B>> {
  validateLimit("maxEntries", maxEntries);
  const cache = new BoundedLru<PreparedQuery>(maxEntries);
  return {
    prepare(input) {
      const key = cacheKey("semantic", input.identity);
      const cached = cache.get(key);
      if (cached) return cached;
      const plan = prepare(input);
      if (!("kind" in plan)) cache.set(key, plan);
      return plan;
    },
    clear: () => cache.clear(),
  };
}

/** Caches successful executables by SQL identity, retaining SQL and key byte weight. */
export function createSqlLoweringCache<B extends SqlBackendTypes = SqliteBackendTypes>(
  lower: SqlLoweringStage<B>,
  maxEntries = 64,
  maxBytes: number = 4 * 1024 * 1024,
): PreparationCache<SqlLoweringStage<B>> {
  validateLimit("maxEntries", maxEntries);
  validateLimit("maxBytes", maxBytes);
  const cache = new BoundedLru<SqlLowered<B>>(maxEntries, maxBytes);
  const utf8 = new TextEncoder();
  let scopeIdentity: string | undefined;
  return {
    prepare(input) {
      const currentScope = canonicalSerialize(input.semantic.cacheScope);
      if (scopeIdentity !== currentScope) {
        cache.clear();
        scopeIdentity = currentScope;
      }
      const key = cacheKey("sql", input.identity);
      const cached = cache.get(key);
      if (cached) return cached;
      const lowered = lower(input);
      if (!("kind" in lowered))
        cache.set(key, lowered, lowered.sqlBytes + utf8.encode(key).byteLength);
      return lowered;
    },
    clear: () => cache.clear(),
  };
}

function validateLimit(name: string, value: number): void {
  if (!Number.isSafeInteger(value) || value < 0)
    throw new RangeError(`${name} must be a nonnegative safe integer.`);
}

/** Keeps one cache owner bounded by entry count and optional retained byte weight. */
class BoundedLru<Value> {
  private readonly entries = new Map<string, { readonly value: Value; readonly bytes: number }>();
  private retainedBytes = 0;

  constructor(
    private readonly maxEntries: number,
    private readonly maxBytes = Number.POSITIVE_INFINITY,
  ) {}

  get(key: string): Value | undefined {
    const entry = this.entries.get(key);
    if (!entry) return undefined;
    this.entries.delete(key);
    this.entries.set(key, entry);
    return entry.value;
  }

  set(key: string, value: Value, bytes = 0): void {
    if (this.maxEntries === 0 || bytes > this.maxBytes) return;

    const previous = this.entries.get(key);
    if (previous) {
      this.entries.delete(key);
      this.retainedBytes -= previous.bytes;
    }
    this.entries.set(key, { value, bytes });
    this.retainedBytes += bytes;

    while (this.entries.size > this.maxEntries || this.retainedBytes > this.maxBytes) {
      const oldestKey = this.entries.keys().next().value;
      if (oldestKey === undefined) break;
      const oldest = this.entries.get(oldestKey);
      this.entries.delete(oldestKey);
      if (oldest) this.retainedBytes -= oldest.bytes;
    }
  }

  clear(): void {
    this.entries.clear();
    this.retainedBytes = 0;
  }
}

/** Produces a deterministic key for frozen descriptor objects independent of property insertion order. */
function cacheKey(
  layer: "semantic" | "sql",
  identity: SemanticCacheIdentity | SqlCacheIdentity,
): string {
  return `${layer}:${canonicalSerialize(identity)}`;
}

/** Serializes descriptor data with sorted object keys so cache identity never relies on object insertion order. */
export function canonicalSerialize(value: unknown): string {
  if (value === null || typeof value !== "object") return stringifyValues(value);
  if (Array.isArray(value)) return `[${value.map(canonicalSerialize).join(",")}]`;
  const object = value as Record<string, unknown>;
  return `{${Object.keys(object)
    .sort()
    .map((key) => `${stringifyValues(key)}:${canonicalSerialize(object[key])}`)
    .join(",")}}`;
}
