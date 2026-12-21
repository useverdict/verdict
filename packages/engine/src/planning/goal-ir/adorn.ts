import { stringifyValues } from "@useverdict/values";
import { detectSCCs } from "../../evaluation/dependency-graph.js";
import { comparisonMayRejectIdentity } from "./input-validation.js";
import { relationGoals } from "./compile-program.js";
import { walkBindingPaths, type BindingPath } from "./binding-paths.js";
import type {
  Clause,
  DemandProgram,
  FixedpointRegion,
  Goal,
  Provenance,
  RelationDefinition,
  Scope,
  SemanticPlan,
  SemanticTerm,
  Variable,
} from "./types.js";

type MutableDefinition = Omit<RelationDefinition, "clauses" | "stratum" | "region"> & {
  clauses: Clause[];
  stratum: number;
  region: string | null;
};
type Adornment = {
  key: string;
  source: RelationDefinition;
  pattern: string;
  definition: string;
  guardDefinition: string;
  origins: readonly (SemanticTerm | null)[];
};
type CallAnalysis = {
  owner: Adornment;
  clause: Clause;
  goal: Extract<Goal, { kind: "relation" }>;
  target: Adornment | null;
  definition: string;
  arguments: readonly SemanticTerm[];
  prefix: readonly string[];
  inputs: readonly { position: number; source: SemanticTerm; origin: SemanticTerm | null }[];
};
type GoalInput = Goal extends infer G ? (G extends Goal ? Omit<G, "id"> : never) : never;
type TransitiveSeed = {
  source: RelationDefinition;
  edge: string;
  clauses: readonly Clause[];
};

/** Recognize the proved binary transitive tail that can advance through its direct edge. */
function transitiveSeed(
  plan: SemanticPlan,
  sourceGoals: ReadonlyMap<string, Goal>,
  sourceDefinitions: ReadonlyMap<string, RelationDefinition>,
  definition: RelationDefinition,
): TransitiveSeed | null {
  if (definition.formals.length !== 2) return null;
  const region = plan.regions.find((candidate) =>
    candidate.members.some((member) => member.definition === definition.id),
  );
  if (!region || region.members.length !== 1) return null;
  let edge: string | null = null;
  const seedClauses: Clause[] = [];
  let steps = 0;
  const variable = (term: SemanticTerm): string | null =>
    term.kind === "variable" ? term.variable : null;
  for (const clause of definition.clauses) {
    const head = clause.head.map(variable);
    if (head.some((id) => id === null) || head[0] === head[1]) return null;
    const relations = relationGoals(sourceGoals, clause.goal);
    const self = relations.filter((goal) => goal.reference.definition === definition.id);
    const external = relations.filter((goal) => goal.reference.definition !== definition.id);
    if (self.length === 0) {
      if (external.length !== 1) return null;
      const arguments_ = external[0].arguments.map(variable);
      if (arguments_.length !== 2 || arguments_[0] !== head[1] || arguments_[1] !== head[0])
        return null;
      edge ??= external[0].reference.definition;
      if (edge !== external[0].reference.definition) return null;
      seedClauses.push(clause);
      continue;
    }
    if (self.length !== 1 || external.length !== 1) return null;
    const recursiveArguments = self[0].arguments.map(variable);
    const edgeArguments = external[0].arguments.map(variable);
    if (
      recursiveArguments.length !== 2 ||
      edgeArguments.length !== 2 ||
      recursiveArguments[0] !== head[0] ||
      recursiveArguments[1] === null ||
      edgeArguments[0] !== head[1] ||
      edgeArguments[1] !== recursiveArguments[1]
    )
      return null;
    edge ??= external[0].reference.definition;
    if (edge !== external[0].reference.definition) return null;
    steps++;
  }
  const edgeDefinition = edge === null ? null : sourceDefinitions.get(edge);
  return seedClauses.length > 0 &&
    steps > 0 &&
    edgeDefinition?.edb === "include" &&
    edgeDefinition.clauses.length === 0 &&
    edge
    ? { source: definition, edge, clauses: seedClauses }
    : null;
}

/**
 * Materialize bound/free variants and magic guards for grounded Check and Proof,
 * positive programs whose existing recursive components are single-member linear.
 */
export function adornGroundedPositiveCheck(plan: SemanticPlan): SemanticPlan {
  const sourceGoals = new Map(plan.goals.map((goal) => [goal.id, goal]));
  const sourceDefinitions = new Map(
    plan.definitions.map((definition) => [definition.id, definition]),
  );
  const root = sourceGoals.get(plan.root);
  if (
    (plan.result.kind !== "check" && plan.result.kind !== "proof") ||
    root?.kind !== "relation" ||
    root.arguments.some((argument) => argument.kind === "variable") ||
    plan.regions.length === 0 ||
    plan.definitions.some((definition) => definition.edb === "unresolved") ||
    plan.goals.some(
      (goal) =>
        goal.kind === "not" ||
        goal.kind === "equal" ||
        (goal.kind === "compare" && comparisonMayRejectIdentity(plan, goal)),
    )
  )
    return plan;
  for (const region of plan.regions) {
    if (region.members.length !== 1) return plan;
    const members = new Set(region.members.map((member) => member.definition));
    const definition = sourceDefinitions.get(region.members[0].definition);
    if (
      !definition ||
      definition.clauses.some(
        (clause) =>
          relationGoals(sourceGoals, clause.goal).filter((goal) =>
            members.has(goal.reference.definition),
          ).length > 1,
      )
    )
      return plan;
  }

  const recursivelyReachable = new Set(
    plan.regions.flatMap((region) => region.members.map((member) => member.definition)),
  );
  let addedReachable = true;
  while (addedReachable) {
    addedReachable = false;
    for (const definition of plan.definitions) {
      if (recursivelyReachable.has(definition.id)) continue;
      if (
        definition.clauses.some((clause) =>
          relationGoals(sourceGoals, clause.goal).some((goal) =>
            recursivelyReachable.has(goal.reference.definition),
          ),
        )
      ) {
        recursivelyReachable.add(definition.id);
        addedReachable = true;
      }
    }
  }
  const transitiveSeeds = new Map(
    plan.definitions.flatMap((definition) => {
      const seed = transitiveSeed(plan, sourceGoals, sourceDefinitions, definition);
      return seed === null ? [] : [[definition.id, seed] as const];
    }),
  );
  const directBaseSources = new Set<string>();
  const directSeeds = new Map<string, TransitiveSeed>();
  const adornments = new Map<string, Adornment>();
  const pending: Adornment[] = [];
  const analyzed = new Set<string>();
  const varyingOrigins = new Set<string>();
  const calls = new Map<string, CallAnalysis>();
  const conjunctionOrders = new Map<string, readonly string[]>();
  const sourceOrderedOwners = new Set<string>();
  const propagations: DemandProgram["propagations"][number][] = [];
  const sameOrigin = (left: SemanticTerm | null, right: SemanticTerm | null) =>
    stringifyValues(left) === stringifyValues(right);
  const keyOf = (definition: string, pattern: string) => stringifyValues([definition, pattern]);
  const ensureAdornment = (
    definition: string,
    pattern: string,
    origins: readonly (SemanticTerm | null)[],
  ): Adornment => {
    const key = keyOf(definition, pattern);
    const existing = adornments.get(key);
    if (existing) {
      const merged = existing.origins.map((origin, position) =>
        sameOrigin(origin, origins[position] ?? null) ? origin : null,
      );
      if (merged.some((origin, position) => !sameOrigin(origin, existing.origins[position]))) {
        varyingOrigins.add(existing.key);
        existing.origins = merged;
        if (analyzed.delete(existing.key)) pending.push(existing);
      }
      return existing;
    }
    const source = sourceDefinitions.get(definition);
    if (!source) throw new Error(`Missing demand source definition ${definition}`);
    const adornment: Adornment = {
      key,
      source,
      pattern,
      definition: `adorned:${definition}:${pattern}`,
      guardDefinition: `magic:${definition}:${pattern}`,
      origins,
    };
    adornments.set(key, adornment);
    pending.push(adornment);
    return adornment;
  };
  const ground = (term: SemanticTerm) => term.kind !== "variable";
  const callKey = (owner: Adornment, clause: Clause, goal: Goal) =>
    stringifyValues([owner.key, clause.id, goal.id]);
  const boundArgumentCount = (
    goal: Extract<Goal, { kind: "relation" }>,
    bound: ReadonlySet<string>,
  ) =>
    goal.arguments.filter(
      (argument) =>
        ground(argument) || (argument.kind === "variable" && bound.has(argument.variable)),
    ).length;
  const isNonrecursiveEdbProducer = (goal: Extract<Goal, { kind: "relation" }>) => {
    const definition = sourceDefinitions.get(goal.reference.definition);
    return definition?.edb === "include" && definition.region === null;
  };
  const selectRelation = (candidates: string[], bound: ReadonlySet<string>): string => {
    let selected = 0;
    for (let index = 1; index < candidates.length; index++) {
      const candidate = sourceGoals.get(candidates[index]) as Extract<Goal, { kind: "relation" }>;
      const current = sourceGoals.get(candidates[selected]) as Extract<Goal, { kind: "relation" }>;
      const candidateBindings = boundArgumentCount(candidate, bound);
      const currentBindings = boundArgumentCount(current, bound);
      if (
        candidateBindings > currentBindings ||
        (candidateBindings === currentBindings &&
          isNonrecursiveEdbProducer(candidate) &&
          !isNonrecursiveEdbProducer(current))
      )
        selected = index;
    }
    return candidates.splice(selected, 1)[0];
  };
  const bindRelationVariables = (goal: Extract<Goal, { kind: "relation" }>, bound: Set<string>) => {
    for (const argument of goal.arguments)
      if (argument.kind === "variable") bound.add(argument.variable);
  };
  const rankedRelationOrder = (source: readonly string[], bound: ReadonlySet<string>) => {
    const candidates = [...source];
    const simulatedBound = new Set(bound);
    const ordered: string[] = [];
    while (candidates.length) {
      const selected = selectRelation(candidates, simulatedBound);
      ordered.push(selected);
      bindRelationVariables(
        sourceGoals.get(selected) as Extract<Goal, { kind: "relation" }>,
        simulatedBound,
      );
    }
    return ordered;
  };
  const bindingPattern = (goal: Extract<Goal, { kind: "relation" }>, bound: ReadonlySet<string>) =>
    goal.arguments
      .map((argument) =>
        ground(argument) || (argument.kind === "variable" && bound.has(argument.variable))
          ? "b"
          : "f",
      )
      .join("");
  const recursiveBindingPatterns = (order: readonly string[], bound: ReadonlySet<string>) => {
    const simulatedBound = new Set(bound);
    const patterns = new Map<string, string>();
    for (const id of order) {
      const goal = sourceGoals.get(id) as Extract<Goal, { kind: "relation" }>;
      if (recursivelyReachable.has(goal.reference.definition))
        patterns.set(id, bindingPattern(goal, simulatedBound));
      bindRelationVariables(goal, simulatedBound);
    }
    return patterns;
  };
  const orderRelationRun = (source: readonly string[], bound: ReadonlySet<string>) => {
    const ranked = rankedRelationOrder(source, bound);
    const sourcePatterns = recursiveBindingPatterns(source, bound);
    const rankedPatterns = recursiveBindingPatterns(ranked, bound);
    let improves = false;
    for (const [id, sourcePattern] of sourcePatterns) {
      const rankedPattern = rankedPatterns.get(id)!;
      for (let position = 0; position < sourcePattern.length; position++) {
        if (sourcePattern[position] === "b" && rankedPattern[position] !== "b") return source;
        if (sourcePattern[position] === "f" && rankedPattern[position] === "b") improves = true;
      }
    }
    return improves ? ranked : source;
  };
  const recursivePatternsForOwner = (owner: Adornment, rankRuns: boolean) => {
    const patterns = new Set<string>();
    const collectGoal = (id: string, bound: Set<string>): void => {
      const goal = sourceGoals.get(id)!;
      if (goal.kind === "relation") {
        if (recursivelyReachable.has(goal.reference.definition))
          patterns.add(keyOf(goal.reference.definition, bindingPattern(goal, bound)));
        bindRelationVariables(goal, bound);
        return;
      }
      if (goal.kind === "and") {
        let index = 0;
        while (index < goal.goals.length) {
          const child = goal.goals[index];
          const childGoal = sourceGoals.get(child)!;
          if (childGoal.kind !== "relation" || childGoal.scope !== goal.scope) {
            collectGoal(child, bound);
            index++;
            continue;
          }

          const candidates: string[] = [];
          while (index < goal.goals.length) {
            const candidate = sourceGoals.get(goal.goals[index])!;
            if (candidate.kind !== "relation" || candidate.scope !== goal.scope) break;
            candidates.push(goal.goals[index]);
            index++;
          }
          const order = rankRuns ? orderRelationRun(candidates, bound) : candidates;
          for (const selected of order) collectGoal(selected, bound);
        }
        return;
      }
      if (goal.kind === "or") {
        const branches = goal.branches.map((branch) => {
          const branchBound = new Set(bound);
          collectGoal(branch.goal, branchBound);
          return branchBound;
        });
        for (const variable of branches[0] ?? [])
          if (branches.every((branch) => branch.has(variable))) bound.add(variable);
      }
    };

    for (const clause of owner.source.clauses) {
      const bound = new Set<string>();
      clause.head.forEach((term, position) => {
        if (term.kind === "variable" && owner.pattern[position] === "b") bound.add(term.variable);
      });
      collectGoal(clause.goal, bound);
    }
    return patterns;
  };
  const analyzeGoal = (
    id: string,
    bound: Set<string>,
    origins: Map<string, SemanticTerm | null>,
    prefix: readonly string[],
    owner: Adornment,
    clause: Clause,
  ): void => {
    const goal = sourceGoals.get(id)!;
    if (goal.kind === "relation") {
      const pattern = goal.arguments
        .map((argument) =>
          ground(argument) || (argument.kind === "variable" && bound.has(argument.variable))
            ? "b"
            : "f",
        )
        .join("");
      const inputOrigins = goal.arguments.map((argument) =>
        ground(argument)
          ? argument
          : bound.has(argument.variable)
            ? (origins.get(argument.variable) ?? null)
            : null,
      );
      const previous = prefix.length === 1 ? sourceGoals.get(prefix[0]) : null;
      const previousCall =
        previous?.kind === "relation" ? calls.get(callKey(owner, clause, previous)) : null;
      const transitive = transitiveSeeds.get(goal.reference.definition);
      if (
        transitive &&
        previous?.kind === "relation" &&
        previous.reference.definition === owner.source.id &&
        previousCall?.target?.key === owner.key
      ) {
        directBaseSources.add(transitive.edge);
        directSeeds.set(transitive.source.id, transitive);
        calls.set(callKey(owner, clause, goal), {
          owner,
          clause,
          goal,
          target: null,
          definition: "seed:" + transitive.source.id,
          arguments: goal.arguments,
          prefix,
          inputs: [],
        });
      } else if (
        sourceDefinitions.get(goal.reference.definition)?.edb === "include" &&
        sourceDefinitions.get(goal.reference.definition)?.clauses.length === 0
      ) {
        directBaseSources.add(goal.reference.definition);
        calls.set(callKey(owner, clause, goal), {
          owner,
          clause,
          goal,
          target: null,
          definition: "edb:" + goal.reference.definition,
          arguments: goal.arguments,
          prefix: [...prefix],
          inputs: [],
        });
      } else {
        const target = ensureAdornment(goal.reference.definition, pattern, inputOrigins);
        const inputs = goal.arguments.flatMap((source, position) =>
          pattern[position] === "b" ? [{ position, source, origin: inputOrigins[position] }] : [],
        );
        calls.set(callKey(owner, clause, goal), {
          owner,
          clause,
          goal,
          target,
          definition: target.definition,
          arguments: goal.arguments,
          prefix: [...prefix],
          inputs,
        });
        propagations.push({
          from: owner.definition,
          to: target.definition,
          call: goal.id,
          inputs,
        });
      }
      for (const argument of goal.arguments)
        if (argument.kind === "variable" && !bound.has(argument.variable)) {
          bound.add(argument.variable);
          origins.set(argument.variable, null);
        }
      return;
    }
    if (goal.kind === "and") {
      const ordered: string[] = [];
      const before: string[] = [...prefix];
      let index = 0;
      while (index < goal.goals.length) {
        const child = goal.goals[index];
        const childGoal = sourceGoals.get(child)!;
        if (childGoal.kind !== "relation" || childGoal.scope !== goal.scope) {
          ordered.push(child);
          analyzeGoal(child, bound, origins, before, owner, clause);
          before.push(child);
          index++;
          continue;
        }

        const candidates: string[] = [];
        while (index < goal.goals.length) {
          const candidate = sourceGoals.get(goal.goals[index])!;
          if (candidate.kind !== "relation" || candidate.scope !== goal.scope) break;
          candidates.push(goal.goals[index]);
          index++;
        }
        const order = sourceOrderedOwners.has(owner.key)
          ? candidates
          : orderRelationRun(candidates, bound);
        for (const selected of order) {
          ordered.push(selected);
          analyzeGoal(selected, bound, origins, before, owner, clause);
          before.push(selected);
        }
      }
      conjunctionOrders.set(callKey(owner, clause, goal), ordered);
      return;
    }
    if (goal.kind === "or") {
      const branches = goal.branches.map((branch) => {
        const branchBound = new Set(bound);
        const branchOrigins = new Map(origins);
        analyzeGoal(branch.goal, branchBound, branchOrigins, prefix, owner, clause);
        return { bound: branchBound, origins: branchOrigins };
      });
      for (const variable of branches[0]?.bound ?? [])
        if (branches.every((branch) => branch.bound.has(variable))) {
          bound.add(variable);
          const values = branches.map((branch) => branch.origins.get(variable) ?? null);
          origins.set(
            variable,
            values.every((value) => stringifyValues(value) === stringifyValues(values[0]))
              ? values[0]
              : null,
          );
        }
    }
  };

  const rootAdornment = ensureAdornment(
    root.reference.definition,
    "b".repeat(root.arguments.length),
    root.arguments,
  );
  while (pending.length) {
    const adornment = pending.shift()!;
    if (analyzed.has(adornment.key)) continue;
    analyzed.add(adornment.key);
    for (const [key, call] of calls) if (call.owner === adornment) calls.delete(key);
    for (let index = propagations.length - 1; index >= 0; index--)
      if (propagations[index].from === adornment.definition) propagations.splice(index, 1);

    const sourcePatterns = recursivePatternsForOwner(adornment, false);
    const rankedPatterns = recursivePatternsForOwner(adornment, true);
    if (rankedPatterns.size > sourcePatterns.size) sourceOrderedOwners.add(adornment.key);
    else sourceOrderedOwners.delete(adornment.key);

    for (const clause of adornment.source.clauses) {
      const bound = new Set<string>();
      const origins = new Map<string, SemanticTerm | null>();
      clause.head.forEach((term, position) => {
        if (term.kind === "variable" && (adornment.pattern[position] === "b" || ground(term))) {
          bound.add(term.variable);
          origins.set(term.variable, adornment.origins[position] ?? null);
        }
      });
      analyzeGoal(clause.goal, bound, origins, [], adornment, clause);
    }
  }

  const guarded = new Set([
    ...calls
      .values()
      .filter((call) => call.target === call.owner)
      .map((call) => call.owner.key),
    ...varyingOrigins,
  ]);
  const needsCallerGuard = (call: CallAnalysis): boolean => {
    const required = call.inputs.flatMap((input) =>
      input.origin === null && input.source.kind === "variable" ? [input.source.variable] : [],
    );
    if (!required.length) return false;
    const paths = call.prefix.reduce(
      (paths, goal) => paths.flatMap((path) => walkBindingPaths(sourceGoals, goal, path, () => {})),
      [{ bound: new Map(), pending: [] }] as BindingPath[],
    );
    return (
      !paths.length || paths.some((path) => required.some((variable) => !path.bound.has(variable)))
    );
  };
  let guardsChanged = true;
  while (guardsChanged) {
    guardsChanged = false;
    for (const call of calls.values())
      if (
        call.target !== null &&
        guarded.has(call.target.key) &&
        !guarded.has(call.owner.key) &&
        needsCallerGuard(call)
      ) {
        guarded.add(call.owner.key);
        guardsChanged = true;
      }
  }
  if (
    [...calls.values()].some(
      (call) =>
        call.target !== null &&
        guarded.has(call.target.key) &&
        call.target !== call.owner &&
        call.inputs.some((input) => input.origin === null) &&
        call.prefix.length === 0 &&
        !guarded.has(call.owner.key),
    )
  )
    return plan;

  // A branch prefix cannot be lifted into a clause-scoped magic guard without
  // also preserving its lexical scope and branch exports.
  if (
    [...calls.values()].some(
      (call) =>
        call.target !== null &&
        guarded.has(call.target.key) &&
        call.inputs.some((input) => input.origin === null) &&
        call.prefix.some((id) => sourceGoals.get(id)?.scope !== call.clause.scope),
    )
  )
    return plan;

  const reachabilityMappings: { source: string; execution: string }[] = [];
  const scopes: Scope[] = [...plan.scopes];
  const variables: Variable[] = [...plan.variables];
  const goals: Goal[] = [];
  const provenance: Provenance[] = [];
  const originalProvenance = new Map(plan.provenance.map((entry) => [entry.node, entry]));
  let goalSerial = 0;
  let clauseSerial = 0;
  const addGoal = (
    value: GoalInput,
    ruleIndex: number | null,
    clause: string | null,
    role: Provenance["role"],
  ): string => {
    const id = `goal:magic:${goalSerial++}`;
    goals.push({ ...value, id } as Goal);
    provenance.push({ node: id, ruleIndex, clause, role });
    return id;
  };
  const reference = (definition: string) => ({
    definition,
    specialization: plan.specializationKey,
    demand: null,
  });
  const definitions: MutableDefinition[] = [];
  const guardDefinitions = new Map<string, MutableDefinition>();
  const baseDefinitions = new Map<string, MutableDefinition>();
  const ensureBase = (sourceId: string): MutableDefinition => {
    const existing = baseDefinitions.get(sourceId);
    if (existing) return existing;
    const source = sourceDefinitions.get(sourceId)!;
    const base: MutableDefinition = {
      id: "edb:" + source.id,
      ...(source.typeRestriction ? { typeRestriction: source.typeRestriction } : {}),
      predicate: source.predicate,
      scope: source.scope,
      formals: source.formals,
      edb: "include",
      clauses: [],
      stratum: 0,
      region: null,
    };
    baseDefinitions.set(sourceId, base);
    definitions.push(base);
    return base;
  };

  for (const source of directBaseSources) ensureBase(source);
  for (const seed of directSeeds.values()) {
    const definition: MutableDefinition = {
      id: "seed:" + seed.source.id,
      predicate: seed.source.predicate,
      scope: seed.source.scope,
      formals: seed.source.formals,
      edb: "include",
      clauses: [],
      stratum: 0,
      region: null,
    };
    for (const sourceClause of seed.clauses) {
      const clauseId = "clause:seed:" + sourceClause.id;
      const cloned = new Map<string, string>();
      const cloneSeedGoal = (id: string): string => {
        const existing = cloned.get(id);
        if (existing) return existing;
        const source = sourceGoals.get(id)!;
        let value: GoalInput;
        if (source.kind === "relation") {
          value = {
            ...source,
            reference: reference(ensureBase(source.reference.definition).id),
          };
        } else if (source.kind === "and")
          value = { ...source, goals: source.goals.map(cloneSeedGoal) };
        else if (source.kind === "or")
          value = {
            ...source,
            branches: source.branches.map((branch) => ({
              ...branch,
              goal: cloneSeedGoal(branch.goal),
            })),
          };
        else value = source;
        const owner = originalProvenance.get(id);
        const result = addGoal(value, owner?.ruleIndex ?? null, clauseId, owner?.role ?? "body");
        cloned.set(id, result);
        return result;
      };
      definition.clauses.push({
        ...sourceClause,
        id: clauseId,
        goal: cloneSeedGoal(sourceClause.goal),
      });
    }
    definitions.push(definition);
  }
  for (const adornment of adornments.values()) {
    if (!guarded.has(adornment.key)) continue;
    const boundPositions = [...adornment.pattern].flatMap((value, position) =>
      value === "b" ? [position] : [],
    );
    const scope = "scope:" + adornment.guardDefinition;
    const formals = boundPositions.map((position, index) => `${scope}:arg${index}`);
    scopes.push({ id: scope, parent: null, variables: formals, captures: [] });
    variables.push(
      ...formals.map((id, index) => ({
        id,
        scope,
        type: plan.variables.find(
          (variable) => variable.id === adornment.source.formals[boundPositions[index]],
        )?.type ?? { kind: "any" as const },
      })),
    );
    const guard: MutableDefinition = {
      id: adornment.guardDefinition,
      predicate: { name: adornment.guardDefinition, arity: formals.length },
      scope,
      formals,
      edb: guarded.has(adornment.key) ? "exclude" : adornment.source.edb,
      clauses: [],
      stratum: 0,
      region: null,
    };
    guardDefinitions.set(adornment.guardDefinition, guard);
    definitions.push(guard);
    if (adornment === rootAdornment) {
      // The query supplies the first demand independently of recursive calls.
      // Keep its slots, rather than current values, so cached plans can rebind.
      const clauseId = `clause:magic:root:${clauseSerial++}`;
      const seedScope = `scope:${clauseId}`;
      scopes.push({ id: seedScope, parent: null, variables: [], captures: [] });
      guard.clauses.push({
        id: clauseId,
        scope: seedScope,
        sourceVariables: [],
        head: boundPositions.map((position) => root.arguments[position]),
        goal: addGoal({ kind: "true", scope: seedScope }, null, clauseId, "query"),
      });
    }
    if (adornment.source.edb === "include") ensureBase(adornment.source.id);
  }

  for (const adornment of adornments.values()) {
    const definition: MutableDefinition = {
      id: adornment.definition,
      ...(adornment.source.typeRestriction
        ? { typeRestriction: adornment.source.typeRestriction }
        : {}),
      predicate: adornment.source.predicate,
      scope: adornment.source.scope,
      formals: adornment.source.formals,
      edb: guarded.has(adornment.key) ? "exclude" : adornment.source.edb,
      clauses: [],
      stratum: 0,
      region: null,
    };
    definitions.push(definition);
    const boundPositions = [...adornment.pattern].flatMap((value, position) =>
      value === "b" ? [position] : [],
    );

    if (guarded.has(adornment.key) && adornment.source.edb === "include") {
      const clauseId = `clause:adorned:edb:${clauseSerial++}`;
      const scope = `scope:${clauseId}`;
      const ids = adornment.source.formals.map((formal, index) => `${scope}:arg${index}`);
      scopes.push({ id: scope, parent: null, variables: ids, captures: [] });
      variables.push(
        ...ids.map((id, index) => ({
          id,
          scope,
          type: plan.variables.find((variable) => variable.id === adornment.source.formals[index])
            ?.type ?? { kind: "any" as const },
        })),
      );
      const head = ids.map((variable) => ({ kind: "variable" as const, variable }));
      const guard = addGoal(
        {
          kind: "relation",
          scope,
          reference: reference(adornment.guardDefinition),
          arguments: boundPositions.map((position) => head[position]),
        },
        null,
        clauseId,
        "edb",
      );
      const stored = addGoal(
        {
          kind: "relation",
          scope,
          reference: reference(baseDefinitions.get(adornment.source.id)!.id),
          arguments: head,
        },
        null,
        clauseId,
        "edb",
      );
      const body = addGoal({ kind: "and", scope, goals: [guard, stored] }, null, clauseId, "edb");
      definition.clauses.push({
        id: clauseId,
        scope,
        sourceVariables: ids.map((variable, index) => ({ name: `arg${index}`, variable })),
        head,
        goal: body,
      });
    }

    for (const sourceClause of adornment.source.clauses) {
      const clauseId = `clause:adorned:${clauseSerial++}:${sourceClause.id}`;
      const cloned = new Map<string, string>();
      const cloneGoal = (id: string): string => {
        const existing = cloned.get(id);
        if (existing) return existing;
        const source = sourceGoals.get(id)!;
        let value: GoalInput;
        if (source.kind === "relation") {
          const call = calls.get(callKey(adornment, sourceClause, source))!;
          value = {
            ...source,
            reference: reference(call.definition),
            arguments: call.arguments,
          };
        } else if (source.kind === "and") {
          const order =
            conjunctionOrders.get(callKey(adornment, sourceClause, source)) ?? source.goals;
          value = { ...source, goals: order.map(cloneGoal) };
        } else if (source.kind === "or")
          value = {
            ...source,
            branches: source.branches.map((branch) => ({
              ...branch,
              goal: cloneGoal(branch.goal),
            })),
          };
        else if (source.kind === "not") value = { ...source, goal: cloneGoal(source.goal) };
        else value = source;
        const owner = originalProvenance.get(id);
        const result = addGoal(value, owner?.ruleIndex ?? null, clauseId, owner?.role ?? "body");
        cloned.set(id, result);
        provenance[provenance.length - 1] = {
          ...provenance[provenance.length - 1],
          sourceNode: id,
        };
        reachabilityMappings.push({ source: id, execution: result });
        return result;
      };
      const sourceBody = cloneGoal(sourceClause.goal);
      const body = guarded.has(adornment.key)
        ? addGoal(
            {
              kind: "and",
              scope: sourceClause.scope,
              goals: [
                addGoal(
                  {
                    kind: "relation",
                    scope: sourceClause.scope,
                    reference: reference(adornment.guardDefinition),
                    arguments: boundPositions.map((position) => sourceClause.head[position]),
                  },
                  originalProvenance.get(sourceClause.goal)?.ruleIndex ?? null,
                  clauseId,
                  "body",
                ),
                sourceBody,
              ],
            },
            originalProvenance.get(sourceClause.goal)?.ruleIndex ?? null,
            clauseId,
            "body",
          )
        : sourceBody;
      definition.clauses.push({ ...sourceClause, id: clauseId, goal: body });

      for (const call of calls.values()) {
        if (
          call.owner !== adornment ||
          call.clause !== sourceClause ||
          call.target === null ||
          !guarded.has(call.target.key)
        )
          continue;
        const repeatsParentGuard =
          call.target === adornment &&
          call.prefix.length === 0 &&
          call.inputs.length === boundPositions.length &&
          call.inputs.every(
            (input, index) =>
              stringifyValues(input.source) ===
              stringifyValues(sourceClause.head[boundPositions[index]]),
          );
        if (repeatsParentGuard) continue;
        const magicClauseId = `clause:magic:${clauseSerial++}`;
        const magicCloned = new Map<string, string>();
        const cloneMagicGoal = (id: string): string => {
          const existing = magicCloned.get(id);
          if (existing) return existing;
          const source = sourceGoals.get(id)!;
          let value: GoalInput;
          if (source.kind === "relation") {
            const analyzedCall = calls.get(callKey(adornment, sourceClause, source))!;
            const prefixDefinition =
              analyzedCall.target?.source.edb === "include" &&
              analyzedCall.target.source.clauses.length === 0
                ? ensureBase(analyzedCall.target.source.id).id
                : analyzedCall.definition;
            value = {
              ...source,
              reference: reference(prefixDefinition),
              arguments: analyzedCall.arguments,
            };
          } else if (source.kind === "and") {
            const order =
              conjunctionOrders.get(callKey(adornment, sourceClause, source)) ?? source.goals;
            value = { ...source, goals: order.map(cloneMagicGoal) };
          } else if (source.kind === "or")
            value = {
              ...source,
              branches: source.branches.map((branch) => ({
                ...branch,
                goal: cloneMagicGoal(branch.goal),
              })),
            };
          else if (source.kind === "not") value = { ...source, goal: cloneMagicGoal(source.goal) };
          else value = source;
          const owner = originalProvenance.get(id);
          const result = addGoal(
            value,
            owner?.ruleIndex ?? null,
            magicClauseId,
            owner?.role ?? "body",
          );
          magicCloned.set(id, result);
          return result;
        };
        const knownInputs = call.inputs.every((input) => input.origin !== null);
        const bodyGoals: string[] = [];
        if (!knownInputs && guarded.has(adornment.key))
          bodyGoals.push(
            addGoal(
              {
                kind: "relation",
                scope: sourceClause.scope,
                reference: reference(adornment.guardDefinition),
                arguments: boundPositions.map((position) => sourceClause.head[position]),
              },
              originalProvenance.get(call.goal.id)?.ruleIndex ?? null,
              magicClauseId,
              "body",
            ),
          );
        if (!knownInputs) bodyGoals.push(...call.prefix.map(cloneMagicGoal));
        const magicBody = knownInputs
          ? addGoal(
              { kind: "true", scope: sourceClause.scope },
              originalProvenance.get(call.goal.id)?.ruleIndex ?? null,
              magicClauseId,
              "body",
            )
          : bodyGoals.length === 1
            ? bodyGoals[0]
            : addGoal(
                { kind: "and", scope: sourceClause.scope, goals: bodyGoals },
                originalProvenance.get(call.goal.id)?.ruleIndex ?? null,
                magicClauseId,
                "body",
              );
        guardDefinitions.get(call.target.guardDefinition)!.clauses.push({
          id: magicClauseId,
          scope: sourceClause.scope,
          sourceVariables: sourceClause.sourceVariables,
          head: call.inputs.map((input) => input.origin ?? input.source),
          goal: magicBody,
        });
      }
    }
  }

  goals.push({
    ...root,
    reference: reference(rootAdornment.definition),
  });
  provenance.push(
    originalProvenance.get(root.id) ?? {
      node: root.id,
      ruleIndex: null,
      clause: null,
      role: "query",
    },
  );

  const regions = assignRegions(definitions, goals, plan.specializationKey);
  const program: DemandProgram = {
    strategy: "positive-magic-v1",
    adornments: [...adornments.values()].map((adornment) => ({
      definition: adornment.definition,
      sourceDefinition: adornment.source.id,
      predicate: adornment.source.predicate.name,
      pattern: adornment.pattern,
      guardDefinition: guarded.has(adornment.key) ? adornment.guardDefinition : null,
    })),
    propagations,
  };
  return {
    ...plan,
    scopes,
    variables,
    goals,
    definitions,
    regions,
    provenance,
    root: root.id,
    demands: [],
    demandProgram: program,
    ...(plan.authorizationReachability
      ? {
          authorizationReachability: {
            ...plan.authorizationReachability,
            mappings: [...reachabilityMappings, { source: root.id, execution: root.id }],
          },
        }
      : {}),
    presentation: null,
  };
}

/** Assign positive transformed dependencies to complete least-fixedpoint regions. */
function assignRegions(
  definitions: MutableDefinition[],
  goals: readonly Goal[],
  specialization: string,
): FixedpointRegion[] {
  const goalsById = new Map(goals.map((goal) => [goal.id, goal]));
  const dependencies = new Map(
    definitions.map((definition) => [
      definition.id,
      new Set(
        definition.clauses.flatMap((clause) =>
          relationGoals(goalsById, clause.goal).map((goal) => goal.reference.definition),
        ),
      ),
    ]),
  );
  const components = detectSCCs({
    predicates: new Set(definitions.map((definition) => definition.id)),
    edges: dependencies,
  });
  const regions: FixedpointRegion[] = [];
  for (const component of components) {
    const region = component.isRecursive ? `region:magic:${regions.length}` : null;
    for (const definition of component.predicates) {
      const target = definitions.find((candidate) => candidate.id === definition)!;
      target.region = region;
      target.stratum = 0;
    }
    if (region === null) continue;
    const members = new Set(component.predicates);
    const external = new Map<string, FixedpointRegion["externalDependencies"][number]>();
    for (const definitionId of members)
      for (const target of dependencies.get(definitionId) ?? [])
        if (!members.has(target))
          external.set(target, {
            reference: { definition: target, specialization, demand: null },
            polarity: "positive",
            stratum: 0,
          });
    regions.push({
      id: region,
      stratum: 0,
      semantics: "least-fixedpoint-typed-set",
      members: [...members].map((definitionId) => {
        const definition = definitions.find((candidate) => candidate.id === definitionId)!;
        const stepClauses = definition.clauses
          .filter((clause) =>
            relationGoals(goalsById, clause.goal).some((goal) =>
              members.has(goal.reference.definition),
            ),
          )
          .map((clause) => clause.id);
        return {
          definition: definitionId,
          seedClauses: definition.clauses
            .filter((clause) => !stepClauses.includes(clause.id))
            .map((clause) => clause.id),
          stepClauses,
          tupleKeyPositions: definition.formals.map((_, index) => index),
        };
      }),
      externalDependencies: [...external.values()],
    });
  }
  return regions;
}
