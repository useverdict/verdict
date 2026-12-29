import { isRuntimePredicate, RUNTIME_PREDICATE_PREFIX } from "../runtime-context.js";
import { stringifyValues } from "@useverdict/values";
import type { Query, Term } from "../types.js";
import { qualifierType } from "../type-symbols.js";
import { compileDependencyConditions } from "./dependency-conditions.js";
import { isComparisonPredicate } from "./comparisons.js";
import { specializeSource } from "./query.js";
import { resolveDependencyConditions } from "./dependency-conditions.js";
import type {
  DependencyCondition,
  DependencyTerm,
  FactClassTerm,
} from "./dependency-conditions.js";
import type {
  Diagnostic,
  ClauseProgram,
  PredicateKey,
  PreparedQuery,
  SpecializeInput,
} from "./query-types.js";

export type { DependencyCondition, FactClassTerm } from "./dependency-conditions.js";

export type SignedFactDependency = {
  readonly predicate: PredicateKey;
  readonly polarity: "positive" | "negative";
  readonly terms: readonly FactClassTerm[];
  readonly conditions: readonly DependencyCondition[];
  /** Source occurrence IDs and clause IDs, starting at the query root. */
  readonly sourcePath: readonly string[];
};

export type DependencyAnalysis =
  | {
      readonly kind: "ok";
      readonly queryShape: string;
      readonly dependencies: readonly SignedFactDependency[];
      readonly runtimeDependencies: readonly string[];
    }
  | { readonly kind: "unsupported"; readonly diagnostics: readonly Diagnostic[] };

/** Describe conditional base-fact effects without reading stored facts. */
export function analyzeBoundDependencies(
  policy: ClauseProgram,
  input: SpecializeInput,
): DependencyAnalysis {
  if (input.result !== "check" || input.query.terms.some((term) => term.kind === "variable"))
    return {
      kind: "unsupported",
      diagnostics: [
        {
          code: "dependency-query-shape",
          reason: "Dependency analysis requires a bound check",
          nodeIds: [],
        },
      ],
    };
  const outcome = specializeSource(policy, input);
  if (outcome.kind !== "ok")
    return { kind: "unsupported", diagnostics: outcome.diagnostics ?? [outcome] };
  const analysis = analyzeSourcePlan(outcome.plan);
  if (analysis.kind === "ok") {
    const selected = analysis.dependencies.filter(
      (dependency) =>
        resolveDependencyConditions(dependency.conditions, input.query as Query).possible,
    );
    return {
      ...analysis,
      dependencies: analysis.dependencies.filter(
        (dependency) => !isRuntimePredicate(dependency.predicate.name),
      ),
      runtimeDependencies: [
        ...new Set(
          selected
            .filter((dependency) => isRuntimePredicate(dependency.predicate.name))
            .map((dependency) => dependency.predicate.name.slice(RUNTIME_PREDICATE_PREFIX.length)),
        ),
      ].sort(),
    };
  }
  return analysis;
}

export function analyzeSourcePlan(
  plan: PreparedQuery,
  maxVisits = 10000,
  includeSourcePaths = true,
): DependencyAnalysis {
  if (
    plan.definitions.some((d) =>
      d.clauses.some((c) =>
        c.tests.some((t) => t.negated && t.predicate.name.startsWith("_vd_or_")),
      ),
    )
  )
    return {
      kind: "unsupported",
      diagnostics: [
        {
          code: "negated-compound-expression",
          reason: "Negated compound expressions require conservative invalidation",
          nodeIds: [],
        },
      ],
    };
  const definitions = new Map(plan.definitions.map((d) => [`${d.name}/${d.arity}`, d]));
  const dependencies: SignedFactDependency[] = [];
  const active = new Set<string>();
  let visits = 0;
  const unsupported = (): DependencyAnalysis => ({
    kind: "unsupported",
    diagnostics: [
      {
        code: "dependency-budget",
        reason: "Dependency analysis exceeded its visit limit",
        nodeIds: [plan.root],
      },
    ],
  });
  function visit(
    id: string,
    args: DependencyTerm[],
    negative: boolean,
    conditions: DependencyCondition[],
    path: string[],
  ): void {
    if (++visits > maxVisits) return;
    const def = definitions.get(id);
    const predicate = def ? { name: def.name, arity: def.arity } : plan.specialization.query;
    const guard = compileDependencyConditions(conditions);
    if (!guard.guard.possible) return;
    const terms = args.map(guard.project);
    const key = stringifyValues([id, terms, args.map(guard.typeOf), negative]);
    if (active.has(key)) return;
    if (!id.startsWith("_vd_or_") && !isComparisonPredicate(predicate.name))
      dependencies.push({
        predicate,
        polarity: negative ? "negative" : "positive",
        terms,
        conditions,
        sourcePath: path,
      });
    if (!def) return;
    active.add(key);
    for (const clause of def.clauses) {
      const constraints = conditions.slice();
      const vars = new Map<string, DependencyTerm>();
      const term = (t: Term): DependencyTerm => {
        if (t.kind === "constant" || t.kind === "identity") return { kind: "literal", value: t };
        const name = t.name;
        let value = vars.get(name);
        if (!value) {
          value = { kind: "variable", id: `v${visits}:${name}` };
          vars.set(name, value);
        }
        const type = qualifierType(t.qualifier);
        if (type.kind !== "any") constraints.push({ kind: "type", term: value, type });
        return value;
      };
      for (const [i, t] of clause.head.terms.entries())
        constraints.push({ kind: "compare", operator: "eq", left: args[i], right: term(t) });
      for (const test of clause.tests) {
        const p = test.predicate;
        if (!isComparisonPredicate(p.name) || test.negated) continue;
        constraints.push({
          kind: "compare",
          operator: p.name as "eq" | "neq" | "lt" | "lte" | "gt" | "gte",
          left: term(p.terms[0]),
          right: term(p.terms[1]),
        });
      }
      for (const input of [...clause.joins, ...clause.tests]) {
        const p = input.predicate;
        if (isComparisonPredicate(p.name)) continue;
        const next = p.terms.map(term);
        visit(
          `${p.name}/${p.terms.length}`,
          next,
          negative !== ("negated" in input && input.negated),
          constraints.slice(),
          includeSourcePaths ? [...path, `clause:${clause.index}:${input.index}`] : [],
        );
      }
    }
    active.delete(key);
  }
  const args = plan.specialization.arguments.map(
    (a, i): DependencyTerm =>
      a.kind === "variable"
        ? { kind: "variable", id: a.variable }
        : { kind: "query-slot", position: i },
  );
  visit(plan.root, args, false, [], []);
  if (visits > maxVisits) return unsupported();
  return { kind: "ok", dependencies, queryShape: plan.specializationKey, runtimeDependencies: [] };
}
