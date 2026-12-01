import { EngineError } from "../errors.js";
import { resolveDependencyConditions } from "../planning/goal-ir/dependency-conditions.js";
import { isRuntimePredicate, RUNTIME_PREDICATE_PREFIX } from "../runtime-context.js";
import {
  compileDependencyConditions,
  matchesDependencyGuard,
} from "../planning/goal-ir/dependency-conditions.js";
import type { DependencyGuard } from "../planning/goal-ir/dependency-conditions.js";
import { stringifyValues } from "@useverdict/values";
import type { GroundTerm, Query } from "../types.js";
import type { StoreCapabilities } from "../planning/experiments/contracts.js";
import type { FactClassTerm } from "../planning/goal-ir/dependency-analysis.js";
import { analyzeSourcePlan } from "../planning/goal-ir/dependency-analysis.js";
import {
  deriveSemanticCacheIdentity,
  rebindSourcePlan,
  specializeExecutionSource,
  specializeSource,
} from "../planning/goal-ir/specialize.js";
import type {
  PlanOutcome,
  ProgramPlan,
  PredicateKey,
  SpecializeInput,
} from "../planning/goal-ir/types.js";

export type BoundFactDependency = {
  readonly predicate: PredicateKey;
  readonly polarity: "positive" | "negative";
  readonly terms: readonly (GroundTerm | { readonly kind: "any" })[];
};

/** Conditional fact dependencies and the named request inputs used by a query. */
export type BoundDependencySelection =
  | { readonly kind: "context" }
  | {
      readonly kind: "ok";
      readonly dependencies: readonly BoundFactDependency[];
      readonly runtimeDependencies: readonly string[];
    }
  | { readonly kind: "unsupported"; readonly reason: string };

export type DependencyCacheOptions = {
  /** Maximum source or template entries in each cache. Default: 64. Zero disables retention. */
  readonly maxEntries?: number;
  /** Maximum serialized UTF-8 bytes in each cache, including keys. Default: 4 MiB. */
  readonly maxBytes?: number;
  /** Maximum goal and definition visits per analysis. Default: 10000. */
  readonly maxVisits?: number;
};

export type DependencyCacheStats = {
  readonly sourceBuilds: number;
  readonly sourceHits: number;
  readonly analyses: number;
  readonly templateHits: number;
  readonly sourceEntries: number;
  readonly sourceBytes: number;
  readonly templateEntries: number;
  readonly templateBytes: number;
};

export type DependencyTemplate =
  | {
      readonly kind: "ok";
      readonly dependencies: readonly {
        readonly predicate: PredicateKey;
        readonly polarity: "positive" | "negative";
        readonly terms: readonly FactClassTerm[];
        readonly guard: DependencyGuard;
      }[];
    }
  | { readonly kind: "unsupported"; readonly reason: string };

const utf8 = new TextEncoder();

class RetainedCache<Value> {
  private readonly entries = new Map<string, { value: Value; bytes: number }>();
  bytes = 0;
  constructor(
    private readonly maxEntries: number,
    private readonly maxBytes: number,
  ) {}
  get size(): number {
    return this.entries.size;
  }
  get(key: string): Value | undefined {
    const entry = this.entries.get(key);
    if (!entry) return undefined;
    this.entries.delete(key);
    this.entries.set(key, entry);
    return entry.value;
  }
  set(key: string, value: Value): void {
    const bytes = utf8.encode(key).byteLength + utf8.encode(stringifyValues(value)).byteLength;
    if (!this.maxEntries || bytes > this.maxBytes) return;
    const previous = this.entries.get(key);
    if (previous) {
      this.bytes -= previous.bytes;
      this.entries.delete(key);
    }
    this.entries.set(key, { value, bytes });
    this.bytes += bytes;
    while (this.entries.size > this.maxEntries || this.bytes > this.maxBytes) {
      const oldest = this.entries.keys().next().value!;
      this.bytes -= this.entries.get(oldest)!.bytes;
      this.entries.delete(oldest);
    }
  }
}

export function buildDependencyTemplate(
  source: PlanOutcome,
  maxVisits: number = 10000,
): DependencyTemplate {
  if (source.kind !== "ok") return { kind: "unsupported", reason: source.reason };
  const analysis = analyzeSourcePlan(source.plan, maxVisits, false);
  return analysis.kind === "unsupported"
    ? { kind: "unsupported", reason: analysis.diagnostics[0]?.code ?? "dependency-analysis" }
    : {
        kind: "ok",
        dependencies: analysis.dependencies.map(({ predicate, polarity, terms, conditions }) => ({
          predicate,
          polarity,
          terms,
          guard: compileDependencyConditions(conditions).guard,
        })),
      };
}

export type SourceSelection = (policy: ProgramPlan, input: SpecializeInput) => PlanOutcome;
export type DependencyTemplateBuilder = (input: SpecializeInput) => DependencyTemplate;
export type DependencyRetentionStats = {
  readonly builds: number;
  readonly hits: number;
  readonly entries: number;
  readonly bytes: number;
};

function retentionLimits(options: DependencyCacheOptions) {
  const limits = {
    maxEntries: options.maxEntries ?? 64,
    maxBytes: options.maxBytes ?? 4 * 1024 * 1024,
    maxVisits: options.maxVisits ?? 10000,
  };
  for (const [name, value] of Object.entries(limits))
    if (!Number.isSafeInteger(value) || value < 0)
      throw new RangeError(`${name} must be a nonnegative safe integer.`);
  return limits;
}

/** Retention belongs to one captured program and one selected source computation. */
export function createSourceSelectionCache(
  policy: ProgramPlan,
  select: SourceSelection = specializeSource,
  options: DependencyCacheOptions = {},
): { select: SourceSelection; stats: () => DependencyRetentionStats } {
  const { maxEntries, maxBytes } = retentionLimits(options);
  const retained = new RetainedCache<PlanOutcome>(maxEntries, maxBytes);
  let builds = 0,
    hits = 0;
  return {
    select: (captured, input) => {
      if (captured !== policy)
        throw new Error("Source cache belongs to a different captured policy.");
      const derived = deriveSemanticCacheIdentity(policy, input);
      if (derived.kind !== "ok")
        return { kind: derived.kind, code: derived.code, reason: derived.reason, nodeIds: [] };
      const key = derived.identity.specialization.key;
      const cached = retained.get(key);
      if (cached) {
        hits++;
        return cached;
      }
      builds++;
      const source = select(policy, input);
      retained.set(key, source);
      return source;
    },
    stats: () => ({ builds, hits, entries: retained.size, bytes: retained.bytes }),
  };
}

/** Proof and Check share source selection while retaining separate result identities. */
export function shareCheckSource(select: SourceSelection): SourceSelection {
  return (policy, input) => {
    const sourceInput = input.result === "proof" ? { ...input, result: "check" as const } : input;
    const outcome = select(policy, sourceInput);
    if (outcome.kind !== "ok" || sourceInput === input) return outcome;
    const requested = deriveSemanticCacheIdentity(policy, input);
    if (requested.kind !== "ok")
      return { kind: requested.kind, code: requested.code, reason: requested.reason, nodeIds: [] };
    return {
      kind: "ok",
      plan: rebindSourcePlan(outcome.plan, requested.identity.specialization, input),
    };
  };
}

/** A template cache wraps a fixed builder; replacing a builder creates a new retention owner. */
export function createDependencyTemplateRetention(
  policy: ProgramPlan,
  build: DependencyTemplateBuilder,
  options: DependencyCacheOptions = {},
): { build: DependencyTemplateBuilder; stats: () => DependencyRetentionStats } {
  const { maxEntries, maxBytes } = retentionLimits(options);
  const retained = new RetainedCache<DependencyTemplate>(maxEntries, maxBytes);
  let builds = 0,
    hits = 0;
  return {
    build: (input) => {
      const derived = deriveSemanticCacheIdentity(policy, input);
      if (derived.kind !== "ok") return { kind: "unsupported", reason: derived.reason };
      const key = derived.identity.specialization.key;
      const cached = retained.get(key);
      if (cached) {
        hits++;
        return cached;
      }
      builds++;
      const template = build(input);
      retained.set(key, template);
      return template;
    },
    stats: () => ({ builds, hits, entries: retained.size, bytes: retained.bytes }),
  };
}

/** Assemble source reuse, template retention, execution specialization and dependency binding. */
export class DependencyTemplateCache {
  private readonly sourceCache: ReturnType<typeof createSourceSelectionCache>;
  private readonly templateCache: ReturnType<typeof createDependencyTemplateRetention>;
  private readonly source: SourceSelection;
  private readonly policy: ProgramPlan;
  private readonly hasRuntime: boolean;
  private analyses = 0;

  constructor(policy: ProgramPlan, options: DependencyCacheOptions = {}) {
    const { maxVisits } = retentionLimits(options);
    this.policy = policy;
    this.hasRuntime = policy.definitions.some((definition) =>
      isRuntimePredicate(definition.predicate.name),
    );
    this.sourceCache = createSourceSelectionCache(policy, specializeSource, options);
    this.source = shareCheckSource(this.sourceCache.select);
    this.templateCache = createDependencyTemplateRetention(
      policy,
      (input) => {
        const source = this.source(policy, input);
        if (source.kind === "ok") this.analyses++;
        return buildDependencyTemplate(source, maxVisits);
      },
      options,
    );
  }

  readonly specialize: (policy: ProgramPlan, input: SpecializeInput) => PlanOutcome = (
    policy,
    input,
  ) => {
    const outcome = this.source(policy, input);
    return outcome.kind === "ok" ? specializeExecutionSource(outcome.plan) : outcome;
  };

  /** Returns structurally required input names before request values are supplied. */
  runtimeDependencies(query: Query): readonly string[] {
    const direct = query.terms.filter((term) => term.kind === "runtime").map((term) => term.name);
    if (!this.hasRuntime) return [...new Set(direct)].sort();
    const abstractQuery = runtimeQueryShape(query);
    const template = this.templateCache.build({ query: abstractQuery, result: "check" });
    if (template.kind === "ok")
      return [
        ...new Set([
          ...direct,
          ...template.dependencies
            .filter(
              (dependency) =>
                isRuntimePredicate(dependency.predicate.name) &&
                matchesDependencyGuard(dependency.guard, abstractQuery),
            )
            .map((dependency) => dependency.predicate.name.slice(RUNTIME_PREDICATE_PREFIX.length)),
        ]),
      ].sort();
    return runtimeDependencies(this.policy, query);
  }

  select(
    query: Query,
    capabilities: Pick<StoreCapabilities, "contextFacts">,
  ): BoundDependencySelection {
    if (query.terms.some((term) => term.kind === "variable"))
      return { kind: "unsupported", reason: "Dependency analysis requires a bound check" };
    return bindDependencyTemplate(
      this.templateCache.build({ query, result: "check" }),
      query,
      capabilities,
    );
  }

  stats(): DependencyCacheStats {
    const source = this.sourceCache.stats(),
      template = this.templateCache.stats();
    return {
      sourceBuilds: source.builds,
      sourceHits: source.hits,
      analyses: this.analyses,
      templateHits: template.hits,
      sourceEntries: source.entries,
      sourceBytes: source.bytes,
      templateEntries: template.entries,
      templateBytes: template.bytes,
    };
  }
}
/** Replaces unresolved request values with query variables for structural selection. */
function runtimeQueryShape(query: Query): Query {
  const names = new Set(
    query.terms.filter((term) => term.kind === "variable").map((term) => term.name),
  );
  const variables = new Map<string, string>();
  return {
    ...query,
    terms: query.terms.map((term, index) => {
      if (term.kind !== "runtime") return term;
      let name = variables.get(term.name);
      if (!name) {
        name = `__runtime_query_${index}`;
        while (names.has(name)) name += "_";
        names.add(name);
        variables.set(term.name, name);
      }
      return { kind: "variable" as const, name };
    }),
  };
}

/**
 * Discovers required request inputs from specialized source without reading facts.
 * Unsupported dependency attribution falls back to reachable source definitions.
 */
export function runtimeDependencies(policy: ProgramPlan, query: Query): readonly string[] {
  const direct = query.terms.filter((term) => term.kind === "runtime").map((term) => term.name);
  const abstractQuery = runtimeQueryShape(query);
  const outcome = specializeSource(policy, { query: abstractQuery, result: "bindings" });
  if (outcome.kind !== "ok")
    throw EngineError.fromFailure({ ...outcome, diagnostics: outcome.diagnostics ?? [] });
  const analysis = analyzeSourcePlan(outcome.plan);
  const names =
    analysis.kind === "ok"
      ? analysis.dependencies
          .filter(
            (dependency) =>
              resolveDependencyConditions(dependency.conditions, abstractQuery).possible,
          )
          .map((dependency) => dependency.predicate.name)
      : outcome.plan.definitions.map((definition) => definition.predicate.name);
  return [
    ...new Set([
      ...direct,
      ...names
        .filter(isRuntimePredicate)
        .map((name) => name.slice(RUNTIME_PREDICATE_PREFIX.length)),
    ]),
  ].sort();
}

export function bindDependencyTemplate(
  template: DependencyTemplate,
  query: Query,
  capabilities: Pick<StoreCapabilities, "contextFacts">,
): BoundDependencySelection {
  if (query.terms.some((term) => term.kind === "variable"))
    return { kind: "unsupported", reason: "Dependency analysis requires a bound check" };
  if (template.kind !== "ok") return template;
  const dependencies = template.dependencies.filter((dependency) =>
    matchesDependencyGuard(dependency.guard, query),
  );
  const runtimeNames = [
    ...new Set(
      dependencies
        .filter((dependency) => isRuntimePredicate(dependency.predicate.name))
        .map((dependency) => dependency.predicate.name.slice(RUNTIME_PREDICATE_PREFIX.length)),
    ),
  ].sort();
  const factDependencies = dependencies.filter(
    (dependency) => !isRuntimePredicate(dependency.predicate.name),
  );
  const context = new Set(
    (capabilities.contextFacts ?? []).map((fact) => JSON.stringify([fact.name, fact.terms.length])),
  );
  if (
    factDependencies.some((dependency) =>
      context.has(JSON.stringify([dependency.predicate.name, dependency.predicate.arity])),
    )
  )
    return { kind: "context" };
  const bound = factDependencies.map(({ predicate, polarity, terms }) => ({
    predicate: { ...predicate },
    polarity,
    terms: terms.map((term) =>
      term.kind === "any"
        ? { kind: "any" as const }
        : {
            ...(term.kind === "literal" ? term.value : (query.terms[term.position] as GroundTerm)),
          },
    ),
  }));
  return {
    kind: "ok",
    runtimeDependencies: runtimeNames,
    dependencies: [
      ...new Map(bound.map((dependency) => [stringifyValues(dependency), dependency])).values(),
    ],
  };
}
