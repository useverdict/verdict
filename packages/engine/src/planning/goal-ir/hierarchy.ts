import { stringifyValues } from "@useverdict/values";
import { isRuntimePredicate } from "../../runtime-context.js";
import type {
  AuthorizationReachability,
  Clause,
  Goal,
  ReachabilityCandidate,
  ReachabilityFallbackReason,
  ReachabilityInput,
  ReachabilityInvocation,
  ReachabilityTemplate,
  SemanticPlan,
  SemanticTerm,
} from "./types.js";

/**
 * Recognize complete positive graph programs in verified, equality-normalized source.
 * @param plan Verified source plan.
 * @param recognizeBindings Whether the caller owns a separate Bindings eligibility contract.
 * @returns Graph candidates and invocation provenance.
 */
export function recognizeAuthorizationReachability(
  plan: SemanticPlan,
  recognizeBindings = false,
): AuthorizationReachability {
  const goals = new Map(plan.goals.map((goal) => [goal.id, goal]));
  const definitions = new Map(plan.definitions.map((definition) => [definition.id, definition]));
  const scopes = new Map(plan.scopes.map((scope) => [scope.id, scope]));
  const same = (a: SemanticTerm, b: SemanticTerm) => stringifyValues(a) === stringifyValues(b);
  const armCache = new Map<Goal, Goal[][] | null>();
  function arms(id: string): Goal[][] | null {
    const goal = goals.get(id);
    if (!goal) return null;
    if (armCache.has(goal)) return armCache.get(goal)!;
    const result = expandArms(goal);
    armCache.set(goal, result);
    return result;
  }
  function expandArms(goal: Goal): Goal[][] | null {
    if (goal.kind === "or") {
      const result: Goal[][] = [];
      for (const branch of goal.branches) {
        if (
          scopes.get(branch.scope)?.variables.length ||
          branch.exports.some(
            (binding) =>
              binding.value.kind !== "variable" || binding.value.variable !== binding.target,
          )
        )
          return null;
        const child = arms(branch.goal);
        if (!child || result.length + child.length > 32) return null;
        result.push(...child);
      }
      return result;
    }
    if (goal.kind !== "and") return [[goal]];
    let result: Goal[][] = [[]];
    for (const id of goal.goals) {
      const child = arms(id);
      if (!child || result.length * child.length > 32) return null;
      result = result.flatMap((prefix) => child.map((suffix) => [...prefix, ...suffix]));
    }
    return result;
  }
  type InputClosure = { dependencies: string[]; reason?: ReachabilityFallbackReason };
  const closureCache = new Map<string, Map<string, InputClosure>>();
  function inputClosure(ids: readonly string[], owner: string): InputClosure {
    let cache = closureCache.get(owner);
    if (!cache) closureCache.set(owner, (cache = new Map()));
    const key = JSON.stringify(ids);
    const cached = cache.get(key);
    if (cached) return cached;
    const result = computeInputClosure(ids, owner);
    cache.set(key, result);
    return result;
  }
  function computeInputClosure(ids: readonly string[], owner: string): InputClosure {
    const completed = new Set<string>();
    const active = new Set<string>();
    function visit(id: string): ReachabilityFallbackReason | undefined {
      if (id === owner) return "feedback-input";
      if (active.has(id)) return "recursive-input";
      if (completed.has(id)) return;
      const definition = definitions.get(id);
      if (!definition || definition.edb === "unresolved") return "unresolved-input";
      if (definition.region !== null) return "recursive-input";
      active.add(id);
      for (const clause of definition.clauses) {
        if (scopes.get(clause.scope)?.captures.length) return "unsupported-capture";
        const alternatives = arms(clause.goal);
        if (!alternatives) return "unsupported-capture";
        for (const goal of alternatives.flat()) {
          const reason = inputGoal(goal);
          if (reason) return reason;
          if (goal.kind === "relation") {
            const reason = visit(goal.reference.definition);
            if (reason) return reason;
          }
        }
      }
      active.delete(id);
      completed.add(id);
    }
    for (const id of ids) {
      const reason = visit(id);
      if (reason) return { dependencies: [...completed], reason };
    }
    return { dependencies: [...completed] };
  }
  function inputGoal(goal: Goal): ReachabilityFallbackReason | undefined {
    if (goal.kind === "not" || goal.kind === "or") return "nonpositive-input";
    if (goal.kind === "compare" || goal.kind === "equal") return "comparison-input";
    if (!["relation", "type", "true", "false"].includes(goal.kind)) return "nonpositive-input";
  }
  /** Only completed extensional probes may guard an ordinary Check terminal. */
  function completedTerminalProbe(goal: Goal) {
    if (goal.kind !== "not") return;
    const relation = goals.get(goal.goal);
    if (relation?.kind !== "relation") return;
    const definition = definitions.get(relation.reference.definition);
    if (
      definition?.edb !== "include" ||
      definition.region !== null ||
      definition.clauses.length ||
      isRuntimePredicate(definition.predicate.name)
    )
      return;
    return relation;
  }

  function indexBy<T>(entries: readonly T[], key: (entry: T) => string) {
    const index = new Map<string, { position: number; value: T }[]>();
    entries.forEach((value, position) => {
      const id = key(value);
      const bucket = index.get(id);
      if (bucket) bucket.push({ position, value });
      else index.set(id, [{ position, value }]);
    });
    return index;
  }
  function selectMetadata<T>(
    index: Map<string, { position: number; value: T }[]>,
    ids: ReadonlySet<string>,
  ): T[] {
    return [...ids]
      .flatMap((id) => index.get(id) ?? [])
      .sort((a, b) => a.position - b.position)
      .map((entry) => entry.value);
  }
  function buildMetadataIndexes() {
    const bindings = new Map<string, ReachabilityTemplate["bindings"]>();
    for (const mapping of plan.normalization?.clauses ?? [])
      if (!bindings.has(mapping.clause)) bindings.set(mapping.clause, mapping.bindings);
    return {
      bindings,
      presentation: indexBy(plan.presentation?.nodes ?? [], (node) => node.goal),
      normalization: indexBy(plan.normalization?.goals ?? [], (mapping) => mapping.goal),
      provenance: indexBy(plan.provenance, (entry) => entry.node),
    };
  }
  let metadata: ReturnType<typeof buildMetadataIndexes> | undefined;
  function template(clause: Clause, body: readonly Goal[]): ReachabilityTemplate {
    metadata ??= buildMetadataIndexes();
    const ids = new Set(body.map((goal) => goal.id));
    return {
      clause: clause.id,
      scope: clause.scope,
      head: clause.head,
      goals: body.map((goal) => goal.id),
      bindings:
        metadata.bindings.get(clause.id) ??
        clause.sourceVariables.map((binding) => ({
          name: binding.name,
          source: binding.variable,
          value: { kind: "variable" as const, variable: binding.variable },
        })),
      sourceOccurrences: [
        ...selectMetadata(metadata.presentation, ids).map((node) => node.id),
        ...selectMetadata(metadata.normalization, ids).flatMap(
          (mapping) => mapping.sourceOccurrences,
        ),
      ],
      provenance: selectMetadata(metadata.provenance, ids),
    };
  }
  const candidates: ReachabilityCandidate[] = plan.regions.flatMap((region) =>
    region.members.map((member) => {
      const base = { definition: member.definition, region: region.id };
      const fallback = (reason: ReachabilityFallbackReason): ReachabilityCandidate => ({
        ...base,
        kind: "fallback",
        reason,
      });
      if (plan.result.kind !== "check" && plan.result.kind !== "proof" && !recognizeBindings)
        return fallback("unsupported-result");
      if (region.members.length !== 1) return fallback("mutual-recursion");
      const definition = definitions.get(member.definition);
      if (!definition || definition.edb === "unresolved") return fallback("unresolved-input");
      let nodePosition: number | undefined;
      const terminals: Extract<
        ReachabilityCandidate,
        { kind: "recognized" }
      >["terminals"][number][] =
        definition.edb === "include" ? [{ kind: "stored", definition: definition.id }] : [];
      const edges: Extract<ReachabilityCandidate, { kind: "recognized" }>["edges"][number][] = [];
      const dependencies = new Set<string>();
      for (const clause of definition.clauses) {
        if (scopes.get(clause.scope)?.captures.length) return fallback("unsupported-capture");
        const alternatives = arms(clause.goal);
        if (!alternatives) return fallback("unsupported-capture");
        for (const body of alternatives) {
          const recursive = body.filter(
            (goal): goal is Extract<Goal, { kind: "relation" }> =>
              goal.kind === "relation" && goal.reference.definition === definition.id,
          );
          if (recursive.length > 1) return fallback("multiple-recursive-references");
          const guards = [];
          for (const goal of body) {
            const probe =
              plan.result.kind === "check" && !recursive.length
                ? completedTerminalProbe(goal)
                : undefined;
            if (probe) {
              guards.push(probe.reference.definition);
              continue;
            }
            const reason = inputGoal(goal);
            if (reason) return fallback(reason);
          }
          const external = body.filter(
            (goal): goal is Extract<Goal, { kind: "relation" }> =>
              goal.kind === "relation" && goal.reference.definition !== definition.id,
          );
          const closure = inputClosure(
            [...external.map((goal) => goal.reference.definition), ...guards],
            definition.id,
          );
          if (closure.reason) return fallback(closure.reason);
          closure.dependencies.forEach((id) => dependencies.add(id));
          if (!recursive.length) {
            terminals.push({ kind: "clause", ...template(clause, body) });
            continue;
          }
          const call = recursive[0];
          const changed = clause.head.flatMap((term, position) =>
            same(term, call.arguments[position]) ? [] : [position],
          );
          if (changed.length !== 1 || (nodePosition !== undefined && nodePosition !== changed[0]))
            return fallback("context-change");
          nodePosition = changed[0];
          const from = clause.head[nodePosition],
            to = call.arguments[nodePosition];
          if (
            from.kind !== "variable" ||
            to.kind !== "variable" ||
            clause.head.some(
              (term, position) => position !== nodePosition && (same(term, from) || same(term, to)),
            )
          )
            return fallback("unsupported-node");
          if (!external.some((goal) => goal.arguments.some((term) => same(term, to))))
            return fallback("unsupported-node");
          edges.push({
            ...template(
              clause,
              body.filter((goal) => goal.id !== call.id),
            ),
            recursiveCall: call.id,
            from,
            to,
          });
        }
      }
      if (nodePosition === undefined) return fallback("unsupported-node");
      const contextPositions = definition.formals.flatMap((_, position) =>
        position === nodePosition ? [] : [position],
      );
      let guarded = false;
      for (const terminal of terminals) {
        if (terminal.kind !== "clause") continue;
        for (const id of terminal.goals) {
          const goal = goals.get(id);
          if (goal?.kind !== "not") continue;
          const probe = completedTerminalProbe(goal)!;
          const context = contextPositions.map((position) => terminal.head[position]);
          const fixed = (term: SemanticTerm) =>
            term.kind !== "variable" || context.some((key) => same(key, term));
          if (
            !probe.arguments.every(fixed) ||
            !goal.requiredBindings.every((variable) => fixed({ kind: "variable", variable }))
          )
            return fallback("nonpositive-input");
          guarded = true;
        }
      }
      return {
        ...base,
        kind: "recognized",
        nodePosition,
        contextPositions,
        orientation: "head-to-recursive-call",
        terminals,
        edges,
        dependencies: [...dependencies],
        argument: guarded
          ? "guarded-invariant-context-finite-path-v1"
          : "positive-invariant-context-finite-path-v1",
      };
    }),
  );
  const recognized = new Set(
    candidates
      .filter((candidate) => candidate.kind === "recognized")
      .map((candidate) => candidate.definition),
  );
  const invocations: ReachabilityInvocation[] = [];
  type Origin = ReachabilityInput["origin"];
  function walk(
    id: string,
    bindings: Map<string, Origin>,
    path: readonly string[],
    active: Set<string>,
  ): void {
    const goal = goals.get(id);
    if (!goal) return;
    if (goal.kind === "and") {
      goal.goals.forEach((id) => walk(id, bindings, path, active));
      return;
    }
    if (goal.kind === "or") {
      goal.branches.forEach((branch) => walk(branch.goal, new Map(bindings), path, active));
      return;
    }
    if (goal.kind !== "relation") return;
    const origin = (term: SemanticTerm) =>
      term.kind === "variable" ? bindings.get(term.variable) : term;
    const inputs = goal.arguments.flatMap((term, position) => {
      const value = origin(term);
      return value ? [{ position, term, origin: value }] : [];
    });
    if (recognized.has(goal.reference.definition)) {
      invocations.push({
        call: goal.id,
        definition: goal.reference.definition,
        path,
        ...(inputs.length === goal.arguments.length
          ? { kind: "bound" as const, inputs }
          : { kind: "fallback" as const, reason: "incomplete-invocation-binding" as const }),
      });
    } else if (!active.has(goal.reference.definition)) {
      const definition = definitions.get(goal.reference.definition);
      for (const clause of definition?.clauses ?? []) {
        const local = new Map<string, Origin>();
        clause.head.forEach((term, position) => {
          const value = origin(goal.arguments[position]);
          if (term.kind === "variable" && value) local.set(term.variable, value);
        });
        walk(
          clause.goal,
          local,
          [...path, goal.id],
          new Set(active).add(goal.reference.definition),
        );
      }
    }
    // Only an independent positive relation can supply a new invocation key.
    if (!inputClosure([goal.reference.definition], "").reason)
      goal.arguments.forEach((term, position) => {
        if (term.kind === "variable" && !bindings.has(term.variable))
          bindings.set(term.variable, { kind: "relational", call: goal.id, position });
      });
  }
  walk(plan.root, new Map(), [], new Set());
  return {
    version: "authorization-reachability-v1",
    source: plan,
    candidates,
    invocations,
    mappings: invocations.map((invocation) => ({
      source: invocation.call,
      execution: invocation.call,
    })),
  };
}
