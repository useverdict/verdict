import { stringifyValues } from "@useverdict/values";
import { LRUCache } from "lru-cache";
import type { Fact, GroundTerm } from "../types.js";
import type { MutationDelta } from "../store/types.js";
import type { BoundDependencySelection } from "./dependency-template-cache.js";
import { buildFactProjectionKey } from "./cache-key.js";

type DependencyLink = {
  bucket: string;
  mask: string;
  positions: readonly number[];
  projection: string;
};

type CacheEntry = {
  links: readonly DependencyLink[] | null;
  estimatedBytes: number;
};

type MaskIndex = {
  positions: readonly number[];
  projections: Map<string, Set<string>>;
};

export type PatternAuthorizationCacheStats = Readonly<{
  evaluations: number;
  evaluationMs: number;
  checkEvaluations: number;
  proofEvaluations: number;
  mutationBypasses: number;
  staleFills: number;
  lookups: number;
  hits: number;
  misses: number;
  admissions: number;
  skippedSize: number;
  mutationEvictions: number;
  capacityEvictions: number;
  coarseAdmissions: number;
  indexLookups: number;
  candidateLinks: number;
  mutationCandidates: number;
  entries: number;
  coarseEntries: number;
  dependencyLinks: number;
  dependencyPatterns: number;
  dependencyMasks: number;
  estimatedBytes: number;
}>;

const ENTRY_OVERHEAD = 128;

export class PatternAuthorizationCache<T extends boolean> {
  private readonly cache: LRUCache<string, CacheEntry>;
  private readonly index = new Map<string, Map<string, MaskIndex>>();
  private readonly coarse = new Set<string>();
  private dependencyLinks = 0;
  private dependencyPatterns = 0;
  private dependencyMasks = 0;
  private readonly maxEntryBytes: number;
  private readonly enabled: boolean;
  private readonly counters = {
    evaluations: 0,
    evaluationMs: 0,
    checkEvaluations: 0,
    proofEvaluations: 0,
    mutationBypasses: 0,
    staleFills: 0,
    lookups: 0,
    hits: 0,
    misses: 0,
    admissions: 0,
    skippedSize: 0,
    mutationEvictions: 0,
    capacityEvictions: 0,
    coarseAdmissions: 0,
    indexLookups: 0,
    candidateLinks: 0,
    mutationCandidates: 0,
  };

  constructor(
    private readonly result: T,
    options: { maxEntries?: number; maxBytes?: number; maxEntryBytes?: number } = {},
  ) {
    const maxBytes = options.maxBytes ?? 4 * 1024 * 1024;
    const maxEntries = options.maxEntries ?? Math.max(1, Math.floor(maxBytes / ENTRY_OVERHEAD));
    this.enabled = options.maxEntries !== 0;
    this.maxEntryBytes = Math.min(options.maxEntryBytes ?? 64 * 1024, maxBytes);
    this.cache = new LRUCache({
      max: maxEntries,
      maxSize: maxBytes,
      sizeCalculation: (entry) => entry.estimatedBytes,
      dispose: (entry, key, reason) => {
        this.removeLinks(entry.links, key);
        if (reason === "evict") this.counters.capacityEvictions++;
      },
    });
  }

  get size(): number {
    return this.cache.size;
  }

  get(key: string): T | undefined {
    this.counters.lookups++;
    if (this.cache.get(key) !== undefined) {
      this.counters.hits++;
      return this.result;
    }
    this.counters.misses++;
    return undefined;
  }

  admit(key: string, selection: BoundDependencySelection): void {
    if (
      selection.kind === "context" ||
      (selection.kind === "ok" && selection.runtimeDependencies.length > 0)
    )
      return;
    const baseBytes = ENTRY_OVERHEAD + key.length * 2;
    if (!this.enabled || baseBytes > this.maxEntryBytes) {
      this.counters.skippedSize++;
      return;
    }
    const entry = this.prepareEntry(key, baseBytes, selection);
    // Dispose replacement links before registering the query's new patterns.
    this.cache.delete(key);
    this.cache.set(key, entry);
    this.addLinks(entry.links, key);
    this.counters.admissions++;
    if (entry.links === null) this.counters.coarseAdmissions++;
  }

  evict(delta: MutationDelta): void {
    if (delta.inserted.length === 0 && delta.deleted.length === 0) return;
    const affected = new Set(this.coarse);
    this.collect(delta.inserted, this.result ? "negative" : "positive", affected);
    this.collect(delta.deleted, this.result ? "positive" : "negative", affected);
    this.counters.mutationCandidates += affected.size;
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

  stats(): PatternAuthorizationCacheStats {
    return {
      ...this.counters,
      entries: this.cache.size,
      coarseEntries: this.coarse.size,
      dependencyLinks: this.dependencyLinks,
      dependencyPatterns: this.dependencyPatterns,
      dependencyMasks: this.dependencyMasks,
      estimatedBytes: this.cache.calculatedSize,
    };
  }

  private prepareEntry(
    key: string,
    baseBytes: number,
    selection: BoundDependencySelection,
  ): CacheEntry {
    const coarse = { links: null, estimatedBytes: baseBytes };
    if (selection.kind !== "ok") return coarse;
    const links = new Map<string, DependencyLink>();
    let estimatedBytes = baseBytes;
    for (const dependency of selection.dependencies) {
      if (dependency.predicate.arity !== dependency.terms.length) return coarse;
      // Bound input size before serialization; JSON escaping can expand it by a fixed factor.
      let serializationBytes = baseBytes + dependency.predicate.name.length * 2;
      if (serializationBytes > this.maxEntryBytes) return coarse;
      const positions: number[] = [];
      const boundTerms: GroundTerm[] = [];
      for (const [position, term] of dependency.terms.entries()) {
        if (term.kind === "any") continue;
        serializationBytes +=
          40 +
          (term.kind === "identity"
            ? (term.type.length + term.id.length) * 2
            : typeof term.value === "string"
              ? term.value.length * 2
              : 0);
        if (serializationBytes > this.maxEntryBytes) return coarse;
        positions.push(position);
        boundTerms.push(term);
      }
      const bucket = stringifyValues([
        dependency.predicate.name,
        dependency.predicate.arity,
        dependency.polarity,
      ]);
      const mask = stringifyValues(positions);
      const projection = buildFactProjectionKey(
        boundTerms,
        boundTerms.map((_, position) => position),
      );
      const identity = stringifyValues([bucket, mask, projection]);
      if (links.has(identity)) continue;
      // Charge every entry for shared Maps, Sets, masks and keys so total index storage is bounded.
      estimatedBytes +=
        512 +
        (bucket.length + mask.length + projection.length + key.length) * 2 +
        positions.length * 8;
      if (estimatedBytes > this.maxEntryBytes) return coarse;
      links.set(identity, { bucket, mask, positions, projection });
    }
    return { links: [...links.values()], estimatedBytes };
  }

  private collect(
    facts: readonly Fact[],
    polarity: "positive" | "negative",
    affected: Set<string>,
  ): void {
    for (const fact of facts) {
      const masks = this.index.get(stringifyValues([fact.name, fact.terms.length, polarity]));
      if (!masks) continue;
      for (const index of masks.values()) {
        this.counters.indexLookups++;
        const queries = index.projections.get(buildFactProjectionKey(fact.terms, index.positions));
        if (!queries) continue;
        this.counters.candidateLinks += queries.size;
        for (const key of queries) affected.add(key);
      }
    }
  }

  private addLinks(links: readonly DependencyLink[] | null, key: string): void {
    if (links === null) {
      this.coarse.add(key);
      return;
    }
    for (const link of links) {
      let masks = this.index.get(link.bucket);
      if (!masks) {
        masks = new Map();
        this.index.set(link.bucket, masks);
      }
      let index = masks.get(link.mask);
      if (!index) {
        index = { positions: link.positions, projections: new Map() };
        masks.set(link.mask, index);
        this.dependencyMasks++;
      }
      let queries = index.projections.get(link.projection);
      if (!queries) {
        queries = new Set();
        index.projections.set(link.projection, queries);
        this.dependencyPatterns++;
      }
      queries.add(key);
      this.dependencyLinks++;
    }
  }

  private removeLinks(links: readonly DependencyLink[] | null, key: string): void {
    if (links === null) {
      this.coarse.delete(key);
      return;
    }
    for (const link of links) {
      const masks = this.index.get(link.bucket);
      const index = masks?.get(link.mask);
      const queries = index?.projections.get(link.projection);
      if (queries?.delete(key)) this.dependencyLinks--;
      if (queries?.size === 0) {
        index!.projections.delete(link.projection);
        this.dependencyPatterns--;
      }
      if (index?.projections.size === 0) {
        masks!.delete(link.mask);
        this.dependencyMasks--;
      }
      if (masks?.size === 0) this.index.delete(link.bucket);
    }
  }
}
