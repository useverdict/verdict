import { isCapturedMappedSqliteLayout } from "../../store/sqlite-capabilities.js";
import type { StoreCapabilities } from "../experiments/contracts.js";
import type { GroundTerm } from "../../types.js";
import type { Immutable } from "../goal-ir/types.js";

type ContextAffinity = "TEXT" | "INTEGER" | null;
type ContextAffinities = {
  readonly byPredicate: ReadonlyMap<string, readonly ContextAffinity[]>;
  readonly key: string;
};
const requests = new WeakMap<StoreCapabilities, { affinities?: ContextAffinities }>();

/**
 * Give one built-in preparation its own affinity memo without modifying its input.
 * @param capabilities Request capabilities containing captured context facts.
 * @param prepare Synchronous preparation consuming the request descriptor.
 * @returns The prepared result.
 */
export function withMappedContextRequest<T>(
  capabilities: StoreCapabilities,
  prepare: (request: StoreCapabilities) => T,
): T {
  const facts = Object.getOwnPropertyDescriptor(capabilities, "contextFacts")?.value;
  if (!Array.isArray(facts) || !facts.length) return prepare(capabilities);
  const layout = Object.getOwnPropertyDescriptor(capabilities, "layout")?.value;
  if (!isCapturedMappedSqliteLayout(layout)) return prepare(capabilities);
  const descriptors = Object.getOwnPropertyDescriptors(capabilities);
  if (
    Object.getPrototypeOf(capabilities) !== Object.prototype ||
    Reflect.ownKeys(descriptors).some((key) => !("value" in Reflect.get(descriptors, key)))
  )
    return prepare(capabilities);
  // The built-in synchronous stages consume the captured facts without modifying them.
  const request: StoreCapabilities = Object.create(Object.prototype, descriptors);
  requests.set(request, {});
  try {
    return prepare(request);
  } finally {
    requests.delete(request);
  }
}

/**
 * Derives the affinity of each context position from encoded term storage classes.
 * @param capabilities Captured layout and context facts for the statement.
 * @returns Affinities by predicate and arity, or undefined for non-mapped layouts.
 * Mixed positions need per-row normalization to preserve their storage class.
 */
export function mappedContextAffinities(
  capabilities: StoreCapabilities,
): ContextAffinities | undefined {
  const request = requests.get(capabilities);
  if (request?.affinities) return request.affinities;
  const facts = capabilities.contextFacts;
  if (
    !facts?.length ||
    (!request &&
      (capabilities.layout.kind !== "split-table" ||
        !capabilities.layout.tables.some((table) => table.mappedScanSql !== undefined)))
  )
    return undefined;
  const byPredicate = new Map<string, ContextAffinity[]>();
  for (const fact of facts) {
    const key = sqlitePredicateKey(fact.name, fact.terms.length);
    const previous = byPredicate.get(key);
    if (!previous) {
      byPredicate.set(key, fact.terms.map(termAffinity));
      continue;
    }
    fact.terms.forEach((term, i) => {
      if (previous[i] !== null && previous[i] !== termAffinity(term)) previous[i] = null;
    });
  }
  let key: string | undefined;
  const result = {
    byPredicate,
    get key() {
      return (key ??= JSON.stringify([...byPredicate]));
    },
  };
  if (request) request.affinities = result;
  return result;
}

/** Keys SQLite source and context alternatives by the predicate's complete signature. */
export function sqlitePredicateKey(name: string, arity: number): string {
  return JSON.stringify([name, arity]);
}

/** Classifies how the compact representation stores an encoded value. */
function termAffinity(term: Immutable<GroundTerm>): Exclude<ContextAffinity, null> {
  return term.kind === "identity" || typeof term.value === "string" ? "TEXT" : "INTEGER";
}
