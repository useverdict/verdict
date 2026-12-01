import { isRuntimePredicate, RUNTIME_PREDICATE_PREFIX } from "../../runtime-context.js";
import { stringifyValues } from "@useverdict/values";
import type { Query } from "../../types.js";
import { specializeSource } from "./specialize.js";
import { resolveDependencyConditions } from "./dependency-conditions.js";
import type {
  DependencyCondition,
  DependencyTerm,
  FactClassTerm,
} from "./dependency-conditions.js";
import type {
  Diagnostic,
  Goal,
  ProgramPlan,
  PredicateKey,
  SemanticPlan,
  SemanticTerm,
  SpecializeInput,
} from "./types.js";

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
  policy: ProgramPlan,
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
  plan: SemanticPlan,
  maxVisits = 10000,
  includeSourcePaths = true,
): DependencyAnalysis {
  if (plan.presentation === null)
    return {
      kind: "unsupported",
      diagnostics: [
        {
          code: "missing-source-presentation",
          reason: "Dependency attribution requires source presentation",
          nodeIds: [plan.root],
        },
      ],
    };
  const definitions = new Map(plan.definitions.map((d) => [d.id, d]));
  const goals = new Map(plan.goals.map((g) => [g.id, g]));
  const sources = new Map(plan.presentation.nodes.map((s) => [s.goal, s.id]));
  const literals = new Map(plan.literals.map((l) => [l.id, l.value]));
  const slots = new Map(plan.parameters.map((s) => [s.id, s.argumentPosition]));
  const dependencies: SignedFactDependency[] = [];
  const active = new Map<
    string,
    { conditions: readonly DependencyCondition[]; widening: boolean }
  >();
  let visits = 0,
    invocation = 0;
  const budget = (): void => {
    if (++visits > maxVisits) throw Error("dependency-budget");
  };
  const fail = (code: string, reason: string, nodeIds: string[]): never => {
    throw Object.assign(Error(reason), { code, nodeIds });
  };
  type Occurrence = { readonly goal: Goal; readonly path: readonly string[] };
  const sourcePath = (path: readonly string[], id: string): readonly string[] => {
    const source = includeSourcePaths ? sources.get(id) : undefined;
    return source === undefined ? path : [...path, source];
  };
  const alternatives = (id: string, path: readonly string[]): Occurrence[][] => {
    budget();
    const goal = goals.get(id);
    if (!goal)
      return fail("missing-dependency-goal", "Dependency analysis found an unselected goal", [id]);
    const nextPath = sourcePath(path, id);
    if (goal.kind === "false") return [];
    if (goal.kind === "true") return [[]];
    if (goal.kind === "or")
      return goal.branches.flatMap((branch) => alternatives(branch.goal, nextPath));
    if (goal.kind !== "and") return [[{ goal, path: nextPath }]];
    let result: Occurrence[][] = [[]];
    for (const child of goal.goals) {
      const branches = alternatives(child, nextPath),
        next: Occurrence[][] = [];
      for (const prefix of result)
        for (const branch of branches) {
          budget();
          next.push([...prefix, ...branch]);
        }
      result = next;
    }
    return result;
  };
  type Bindings = Map<string, DependencyTerm>;
  const term = (value: SemanticTerm, bindings: Bindings): DependencyTerm => {
    if (value.kind === "variable") {
      let bound = bindings.get(value.variable);
      if (!bound)
        bindings.set(
          value.variable,
          (bound = { kind: "variable", id: `${invocation}:${value.variable}` }),
        );
      return bound;
    }
    if (value.kind === "query-slot")
      return { kind: "query-slot", position: slots.get(value.slot)! };
    return { kind: "literal", value: literals.get(value.literal)! };
  };
  const equality = (left: DependencyTerm, right: DependencyTerm): DependencyCondition => ({
    kind: "compare",
    operator: "eq",
    left,
    right,
  });
  const visitDefinition = (
    id: string,
    args: readonly DependencyTerm[],
    polarity: SignedFactDependency["polarity"],
    path: readonly string[],
    conditions: readonly DependencyCondition[],
  ): void => {
    budget();
    const definition = definitions.get(id);
    if (!definition)
      return fail(
        "missing-dependency-definition",
        "Dependency analysis found a relation without a selected definition",
        [id],
      );
    if (polarity === "negative" && definition.region !== null)
      return fail(
        "negated-derived-predicate",
        "Recursive negative dependencies require coarse invalidation",
        [id],
      );
    const resolved = resolveDependencyConditions(conditions);
    if (!resolved.possible) return;
    const projected = args.map(resolved.project);
    if (definition.edb === "include")
      dependencies.push({
        predicate: definition.predicate,
        polarity,
        terms: projected,
        conditions,
        sourcePath: path,
      });
    const expand = (
      arguments_: readonly DependencyTerm[],
      inherited: readonly DependencyCondition[],
    ): void => {
      for (const clause of definition.clauses) {
        for (const branch of alternatives(
          clause.goal,
          includeSourcePaths ? [...path, clause.id] : path,
        )) {
          invocation++;
          const bindings: Bindings = new Map(),
            guards = [...inherited];
          clause.head.forEach((head, index) => {
            const argument = arguments_[index];
            if (head.kind === "variable" && !bindings.has(head.variable))
              bindings.set(head.variable, argument);
            else guards.push(equality(term(head, bindings), argument));
          });
          for (const { goal } of branch) {
            if (goal.kind === "equal")
              guards.push(equality(term(goal.left, bindings), term(goal.right, bindings)));
            else if (goal.kind === "compare")
              guards.push({
                kind: "compare",
                operator: goal.operator,
                left: term(goal.left, bindings),
                right: term(goal.right, bindings),
              });
            else if (goal.kind === "type")
              guards.push({ kind: "type", term: term(goal.term, bindings), type: goal.type });
          }
          if (!resolveDependencyConditions(guards).possible) continue;
          for (const { goal, path: occurrencePath } of branch)
            visitGoal(goal, bindings, polarity, occurrencePath, guards);
        }
      }
    };
    const key = stringifyValues([
      id,
      args.map((argument, i) => [projected[i], resolved.typeOf(argument)]),
      polarity,
    ]);
    const frame = active.get(key);
    if (frame) {
      if (!frame.widening && projected.some((argument) => argument.kind === "any")) {
        // A later hop can replace unresolved values and their constraints. Retain the
        // entry conditions, but give unresolved arguments fresh symbols before cutting.
        active.set(key, { ...frame, widening: true });
        const scope = ++invocation;
        expand(
          args.map((argument, i) =>
            projected[i].kind === "any"
              ? { kind: "variable", id: `recursive:${scope}:${i}` }
              : argument,
          ),
          frame.conditions,
        );
        active.set(key, frame);
      }
      return;
    }
    active.set(key, { conditions, widening: false });
    expand(args, conditions);
    active.delete(key);
  };
  const visitGoal = (
    goal: Goal,
    bindings: Bindings,
    polarity: SignedFactDependency["polarity"],
    path: readonly string[],
    conditions: readonly DependencyCondition[],
  ): void => {
    budget();
    if (goal.kind === "relation") {
      visitDefinition(
        goal.reference.definition,
        goal.arguments.map((argument) => term(argument, bindings)),
        polarity,
        path,
        conditions,
      );
    } else if (goal.kind === "not") {
      const inner = goals.get(goal.goal);
      if (inner?.kind !== "relation")
        return fail(
          "negated-compound-expression",
          "Dependency analysis supports negation of one fact predicate",
          [goal.id],
        );
      const definition = definitions.get(inner.reference.definition);
      if (!definition || polarity === "negative")
        return fail(
          "negated-derived-predicate",
          "Nested negative dependencies require coarse invalidation",
          [goal.id, inner.id],
        );
      visitGoal(
        inner,
        bindings,
        polarity === "positive" ? "negative" : "positive",
        sourcePath(path, inner.id),
        conditions,
      );
    }
  };
  try {
    const root = goals.get(plan.root);
    if (!root)
      return fail("missing-dependency-goal", "Dependency analysis found an unselected goal", [
        plan.root,
      ]);
    const bindings: Bindings = new Map();
    for (const branch of alternatives(plan.root, [])) {
      for (const { goal, path } of branch) visitGoal(goal, bindings, "positive", path, []);
    }
  } catch (error) {
    const failure = error as Error & { code?: string; nodeIds?: string[] };
    return {
      kind: "unsupported",
      diagnostics: [
        {
          code: failure.code ?? "dependency-budget",
          reason: failure.message,
          nodeIds: failure.nodeIds ?? [],
        },
      ],
    };
  }
  const unique = new Map<string, SignedFactDependency>();
  for (const dependency of dependencies) unique.set(stringifyValues(dependency), dependency);
  return {
    kind: "ok",
    queryShape: plan.specializationKey,
    dependencies: [...unique.values()],
    runtimeDependencies: [],
  };
}
