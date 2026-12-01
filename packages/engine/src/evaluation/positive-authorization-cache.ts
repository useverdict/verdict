import type { BoundDependencySelection } from "./dependency-template-cache.js";
import type { Fact, GroundTerm } from "../types.js";
import { buildFactKey } from "./cache-key.js";
import type { ProofResult } from "../public-contract.js";
import type { MutationDelta } from "../store/types.js";
import { LRUCache } from "lru-cache";

type CacheEntry = {
  present: readonly string[];
  absent: readonly string[];
  estimatedBytes: number;
};

export type PositiveAuthorizationCacheStats = Readonly<{
  lookups: number;
  hits: number;
  misses: number;
  admissions: number;
  skippedProof: number;
  skippedSize: number;
  evaluations: number;
  checkEvaluations: number;
  proofEvaluations: number;
  evaluationMs: number;
  mutationBypasses: number;
  staleFills: number;
  mutationEvictions: number;
  capacityEvictions: number;
  coarseAdmissions: number;
  entries: number;
  coarseEntries: number;
  presentFacts: number;
  absentFacts: number;
  dependencyLinks: number;
  estimatedBytes: number;
}>;

const DEFAULT_MAX_BYTES = 4 * 1024 * 1024;
const DEFAULT_MAX_ENTRY_BYTES = 64 * 1024;
const ENTRY_OVERHEAD = 128;
const DEPENDENCY_LINK_OVERHEAD = 128;

export class PositiveAuthorizationCache {
  private readonly cache: LRUCache<string, CacheEntry>;
  private readonly present = new Map<string, Set<string>>();
  private readonly absent = new Map<string, Set<string>>();
  private readonly coarse = new Set<string>();
  private readonly maxEntryBytes: number;
  private readonly maxEvidenceNodes: number;
  private readonly enabled: boolean;
  private dependencyLinks = 0;
  private readonly counters = {
    lookups: 0,
    hits: 0,
    misses: 0,
    admissions: 0,
    skippedProof: 0,
    skippedSize: 0,
    evaluations: 0,
    checkEvaluations: 0,
    proofEvaluations: 0,
    evaluationMs: 0,
    mutationBypasses: 0,
    staleFills: 0,
    mutationEvictions: 0,
    capacityEvictions: 0,
    coarseAdmissions: 0,
  };

  constructor(
    options: {
      maxEntries?: number;
      maxBytes?: number;
      maxEntryBytes?: number;
      /** Maximum evidence nodes for cache admission. Defaults to 4096; does not limit proof execution or output. */
      maxEvidenceNodes?: number;
    } = {},
  ) {
    this.maxEvidenceNodes = options.maxEvidenceNodes ?? 4096;
    if (!Number.isSafeInteger(this.maxEvidenceNodes) || this.maxEvidenceNodes < 0)
      throw Error("maxEvidenceNodes must be a nonnegative safe integer.");
    const maxBytes = options.maxBytes ?? DEFAULT_MAX_BYTES;
    const maxEntries = options.maxEntries ?? Math.max(1, Math.floor(maxBytes / ENTRY_OVERHEAD));
    this.enabled = options.maxEntries !== 0;
    this.maxEntryBytes = Math.min(options.maxEntryBytes ?? DEFAULT_MAX_ENTRY_BYTES, maxBytes);
    this.cache = new LRUCache({
      max: maxEntries,
      maxSize: maxBytes,
      sizeCalculation: (entry) => entry.estimatedBytes,
      dispose: (entry, key, reason) => {
        this.coarse.delete(key);
        this.removeLinks(this.present, entry.present, key);
        this.removeLinks(this.absent, entry.absent, key);
        if (reason === "evict") this.counters.capacityEvictions++;
      },
    });
  }

  get size(): number {
    return this.cache.size;
  }

  get(key: string): true | undefined {
    this.counters.lookups++;
    if (this.cache.get(key) !== undefined) {
      this.counters.hits++;
      return true;
    }
    this.counters.misses++;
    return undefined;
  }

  /**
   * Retain a complete witness. For coarse no-match evidence, optional dependencies
   * must describe the same captured query and program. Ground negative dependencies
   * supply insertion guards, not claims that each underlying fact is absent.
   */
  admit(key: string, result: ProofResult, dependencies?: BoundDependencySelection | null): void {
    if (!result.result) return;
    if (result.evidence === null || result.evidence.scope !== "store") {
      this.counters.skippedProof++;
      return;
    }
    if (!this.enabled || result.evidence.trace.nodes.length > this.maxEvidenceNodes) {
      this.counters.skippedSize++;
      return;
    }
    // No-match claims establish a result without enumerating every fact that could change it.
    const insertionGuards = groundedNegativeDependencies(dependencies);
    const coarse = result.evidence.invalidation === "coarse" && insertionGuards === null;
    const present = coarse ? [] : [...new Set(result.evidence.present.map(buildFactKey))];
    const absent = coarse
      ? []
      : [
          ...new Set([
            ...result.evidence.absent.map(buildFactKey),
            ...(result.evidence.invalidation === "coarse" ? (insertionGuards ?? []) : []),
          ]),
        ];
    // Charge shared buckets to every entry so index storage remains bounded without reference accounting.
    const estimatedBytes =
      ENTRY_OVERHEAD +
      key.length * 2 +
      [...present, ...absent].reduce(
        (bytes, dependency) => bytes + dependency.length * 2 + DEPENDENCY_LINK_OVERHEAD,
        0,
      );
    if (estimatedBytes > this.maxEntryBytes) {
      this.counters.skippedSize++;
      return;
    }
    // Replacement must dispose its old links before this query key is indexed for the new proof.
    this.cache.delete(key);
    this.cache.set(key, { present, absent, estimatedBytes });
    if (coarse) this.coarse.add(key);
    this.addLinks(this.present, present, key);
    this.addLinks(this.absent, absent, key);
    this.counters.admissions++;
    if (coarse) this.counters.coarseAdmissions++;
  }

  evict(delta: MutationDelta): void {
    if (delta.inserted.length === 0 && delta.deleted.length === 0) return;
    const affected = new Set(this.coarse);
    for (const fact of delta.deleted) {
      for (const key of this.present.get(buildFactKey(fact)) ?? []) affected.add(key);
    }
    for (const fact of delta.inserted) {
      for (const key of this.absent.get(buildFactKey(fact)) ?? []) affected.add(key);
    }
    for (const key of affected) {
      if (this.cache.delete(key)) this.counters.mutationEvictions++;
    }
  }

  clear(): void {
    this.cache.clear();
  }

  recordOperation(mode: "check" | "proof"): void {
    if (mode === "check") this.counters.checkEvaluations++;
    else this.counters.proofEvaluations++;
  }

  recordEvaluation(durationMs: number): void {
    this.counters.evaluations++;
    this.counters.evaluationMs += durationMs;
  }

  recordMutationBypass(): void {
    this.counters.mutationBypasses++;
  }

  recordStaleFill(): void {
    this.counters.staleFills++;
  }

  stats(): PositiveAuthorizationCacheStats {
    return {
      ...this.counters,
      entries: this.cache.size,
      coarseEntries: this.coarse.size,
      presentFacts: this.present.size,
      absentFacts: this.absent.size,
      dependencyLinks: this.dependencyLinks,
      estimatedBytes: this.cache.calculatedSize,
    };
  }

  private addLinks(index: Map<string, Set<string>>, facts: readonly string[], query: string): void {
    for (const fact of facts) {
      let queries = index.get(fact);
      if (queries === undefined) {
        queries = new Set();
        index.set(fact, queries);
      }
      queries.add(query);
      this.dependencyLinks++;
    }
  }

  private removeLinks(
    index: Map<string, Set<string>>,
    facts: readonly string[],
    query: string,
  ): void {
    for (const fact of facts) {
      const queries = index.get(fact);
      if (queries?.delete(query)) this.dependencyLinks--;
      if (queries?.size === 0) index.delete(fact);
    }
  }
}

/**
 * Resolve the conservative negative dependencies used to protect a no-match witness.
 * @param selection Dependencies for the same captured program and bound query.
 * @returns Exact insertion guard keys, or null when analysis requires coarse eviction.
 */
function groundedNegativeDependencies(
  selection?: BoundDependencySelection | null,
): string[] | null {
  if (selection?.kind !== "ok" || selection.runtimeDependencies.length) return null;
  const keys: string[] = [];
  for (const dependency of selection.dependencies) {
    if (dependency.polarity !== "negative") continue;
    if (dependency.terms.some((term) => term.kind === "any")) return null;
    const fact: Fact = { name: dependency.predicate.name, terms: dependency.terms as GroundTerm[] };
    keys.push(buildFactKey(fact));
  }
  return keys;
}
