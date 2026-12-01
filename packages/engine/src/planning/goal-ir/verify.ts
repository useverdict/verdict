import { verifyRecursionAnalysis } from "./recursion-analysis.js";
import { walkBindingPaths, intersectBindings, type BindingPath } from "./binding-paths.js";
import { stringifyValues } from "@useverdict/values";
import type { Diagnostic, Goal, Scope, SemanticPlan, SemanticTerm, Verify } from "./types.js";
import { relationGoals, variablesIn } from "./compile-program.js";
import { detectSCCs } from "../../evaluation/dependency-graph.js";
import { recognizeAuthorizationReachability } from "./hierarchy.js";
import { verifyPresentation } from "./verify-presentation.js";
import { specializeArgumentTypes } from "./type-specialization.js";

/** Check the scoped graph and binding obligations before a lowerer consumes it. */
export const verify: Verify = (plan) => verifyPlan(plan);

/**
 * Check a plan and its links to retained sources. Reuse previously verified sources
 * when the caller owns finalized plan identities.
 * @param plan The plan to check.
 * @param verifiedSources Exact source objects already verified under the immutability contract.
 * @returns Ordered verification diagnostics.
 */
export function verifyPlan(
  plan: SemanticPlan,
  verifiedSources?: Pick<WeakSet<SemanticPlan>, "has">,
): readonly Diagnostic[] {
  const diagnostics: Diagnostic[] = [];
  const report = (code: string, reason: string, ...nodeIds: string[]) =>
    diagnostics.push({ code, reason, nodeIds });
  if (plan.typeSpecialization) {
    const source = plan.typeSpecialization.source;
    if (
      source.typeSpecialization ||
      source.programId !== plan.programId ||
      source.producerVersion !== plan.producerVersion ||
      stringifyValues(source.specialization) !== stringifyValues(plan.specialization)
    )
      report(
        "type-specialization",
        "Type views must retain their original specialization and source",
        plan.root,
      );
    else {
      if (!verifiedSources?.has(source)) diagnostics.push(...verifyPlan(source, verifiedSources));
      if (!plan.normalization && !plan.demandProgram) {
        const expected = specializeArgumentTypes(source);
        const withoutDemands = (goals: readonly Goal[]) =>
          goals.map((goal) =>
            goal.kind === "relation"
              ? { ...goal, reference: { ...goal.reference, demand: null } }
              : goal,
          );
        if (
          expected === source ||
          stringifyValues(expected.definitions) !== stringifyValues(plan.definitions) ||
          stringifyValues(withoutDemands(expected.goals)) !==
            stringifyValues(withoutDemands(plan.goals))
        )
          report(
            "type-specialization",
            "Type views must preserve every compatible source clause and invocation",
            plan.root,
          );
      }
    }
  }
  if (!verifyRecursionAnalysis(plan))
    report(
      "recursion-analysis-contract",
      "Recursion analysis must preserve source patterns and call identities",
      plan.root,
    );
  if (plan.proofSource) {
    const source = plan.proofSource;
    if (
      plan.result.kind !== "proof" ||
      source.result.kind !== "proof" ||
      (!plan.demandProgram && !plan.normalization) ||
      source.proofSource ||
      source.programId !== plan.programId ||
      source.producerVersion !== plan.producerVersion ||
      stringifyValues(source.specialization) !== stringifyValues(plan.specialization)
    )
      report(
        "proof-source",
        "Proof source must retain the same specialization before execution transformation",
        plan.root,
      );
    else if (!verifiedSources?.has(source))
      diagnostics.push(...verifyPlan(source, verifiedSources));
  }
  const goals = index(plan.goals, "goal", report);
  const scopes = index(plan.scopes, "scope", report);
  const variables = index(plan.variables, "variable", report);
  const scopeChildren = new Map<string, string[]>();
  for (const scope of plan.scopes)
    if (scope.parent !== null) {
      const children = scopeChildren.get(scope.parent) ?? [];
      children.push(scope.id);
      scopeChildren.set(scope.parent, children);
    }
  const definitions = index(plan.definitions, "definition", report);
  const literals = index(plan.literals, "literal", report);
  const slots = index(plan.parameters, "slot", report);
  const demands = index(plan.demands, "demand", report);
  const regions = index(plan.regions, "region", report);
  const dependencyGraph = new Map(
    plan.definitions.map((definition) => [
      definition.id,
      new Set(
        definition.clauses.flatMap((clause) =>
          dependencyEdges(goals, clause.goal).map((edge) => edge.goal.reference.definition),
        ),
      ),
    ]),
  );
  const components = detectSCCs({
    predicates: new Set(definitions.keys()),
    edges: dependencyGraph,
  }).filter((component) => component.isRecursive);
  const componentByDefinition = new Map(
    components.flatMap((component) =>
      [...component.predicates].map((id) => [id, component] as const),
    ),
  );
  for (const component of components) {
    const assigned = new Set([...component.predicates].map((id) => definitions.get(id)?.region));
    if (assigned.has(null) || assigned.has(undefined))
      report(
        "missing-region",
        "Recursive dependencies require a complete fixedpoint region",
        ...component.predicates,
      );
    if (assigned.size > 1)
      report(
        "region-membership",
        "One recursive component cannot be split across regions",
        ...component.predicates,
      );
  }
  for (const region of plan.regions) {
    const members = new Set(region.members.map((member) => member.definition));
    const component = componentByDefinition.get(region.members[0]?.definition);
    if (
      !component ||
      members.size !== region.members.length ||
      component.predicates.size !== members.size ||
      [...members].some((id) => !component.predicates.has(id))
    )
      report(
        "region-membership",
        "Region members must equal one complete recursive component",
        region.id,
      );
  }
  const visible = (scope: Scope | undefined, variable: string) =>
    !!scope && (scope.variables.includes(variable) || scope.captures.includes(variable));
  const term = (value: SemanticTerm, scopeId: string, node: string): void => {
    if (value.kind === "variable") {
      if (!variables.has(value.variable) || !visible(scopes.get(scopeId), value.variable))
        report("escaping-variable", "Variable is not declared or captured in this scope", node);
    } else if (value.kind === "policy-literal") {
      if (!literals.has(value.literal))
        report("missing-literal", "Program literal origin does not exist", node);
    } else if (!slots.has(value.slot))
      report("lost-slot-origin", "Query slot origin does not exist", node);
  };
  for (const scope of plan.scopes) {
    if (scope.parent !== null && !scopes.has(scope.parent))
      report("missing-scope", "Parent scope does not exist", scope.id);
    for (const id of scope.variables)
      if (variables.get(id)?.scope !== scope.id)
        report("variable-owner", "Variable declaration does not match its owning scope", scope.id);
    for (const id of scope.captures)
      if (scope.parent === null || !visible(scopes.get(scope.parent), id))
        report("escaping-variable", "Capture is not visible in the parent scope", scope.id);
    const seen = new Set<string>();
    let parent: Scope | undefined = scope;
    while (parent) {
      if (seen.has(parent.id)) {
        report("scope-cycle", "Scope parent chain contains a cycle", scope.id);
        break;
      }
      seen.add(parent.id);
      parent = parent.parent === null ? undefined : scopes.get(parent.parent);
    }
  }
  for (const variable of plan.variables)
    if (!scopes.get(variable.scope)?.variables.includes(variable.id))
      report("variable-owner", "Variable is missing from its owning scope", variable.id);
  const child = (id: string, owner: string) => {
    if (!goals.has(id)) report("missing-goal", "Referenced goal does not exist", owner);
  };
  for (const goal of plan.goals) {
    if (!scopes.has(goal.scope)) report("missing-scope", "Goal scope does not exist", goal.id);
    for (const value of goalTerms(goal)) term(value, goal.scope, goal.id);
    if (goal.kind === "and") goal.goals.forEach((id) => child(id, goal.id));
    if (goal.kind === "or")
      for (const branch of goal.branches) {
        child(branch.goal, goal.id);
        if (
          scopes.get(branch.scope)?.parent !== goal.scope ||
          goals.get(branch.goal)?.scope !== branch.scope
        )
          report("branch-scope", "OR branch must own a child scope", goal.id);
        for (const binding of branch.exports) {
          if (!visible(scopes.get(goal.scope), binding.target))
            report("escaping-variable", "OR export target is not visible in the parent", goal.id);
          term(binding.value, branch.scope, goal.id);
        }
      }
    if (goal.kind === "not") {
      child(goal.goal, goal.id);
      if (
        scopes.get(goal.innerScope)?.parent !== goal.scope ||
        goals.get(goal.goal)?.scope !== goal.innerScope
      )
        report("negation-scope", "Negation must own a child scope", goal.id);
      const actual = relationGoals(goals, goal.goal).map((g) => g.reference.definition);
      for (const id of actual)
        if (!goal.completedDependencies.some((r) => r.definition === id))
          report(
            "missing-negation-dependency",
            "Negation omitted a completed relation dependency",
            goal.id,
          );
      for (const reference of goal.completedDependencies)
        if (!definitions.has(reference.definition))
          report("missing-definition", "Completed dependency does not exist", goal.id);
      const used = new Set<string>();
      const inspect = (id: string, seen = new Set<string>()): void => {
        if (seen.has(id)) return;
        seen.add(id);
        const inner = goals.get(id);
        if (!inner) return;
        variablesIn(goalTerms(inner)).forEach((v) => {
          if (visible(scopes.get(goal.scope), v)) used.add(v);
        });
        goalChildren(inner).forEach((child) => inspect(child, seen));
      };
      inspect(goal.goal);
      if ([...used].some((id) => !goal.requiredBindings.includes(id)))
        report("unsafe-negation", "Negation omitted a required outer binding", goal.id);
    }
    if (goal.kind === "relation") {
      const definition = definitions.get(goal.reference.definition);
      if (!definition) report("missing-definition", "Relation dependency does not exist", goal.id);
      else if (definition.predicate.arity !== goal.arguments.length)
        report("relation-arity", "Relation arguments do not match definition arity", goal.id);
      if (goal.reference.demand !== null) {
        const demand = demands.get(goal.reference.demand);
        if (
          !demand ||
          demand.definition !== goal.reference.definition ||
          demand.specialization !== goal.reference.specialization ||
          !demand.consumers.includes(goal.id)
        )
          report(
            "demand-reference",
            "Relation demand does not identify this computation and consumer",
            goal.id,
          );
      }
    }
  }
  child(plan.root, plan.root);
  for (const definition of plan.definitions) {
    if (definition.edb === "unresolved")
      report("unresolved-edb", "EDB eligibility must be resolved before lowering", definition.id);
    if (definition.formals.length !== definition.predicate.arity)
      report("definition-arity", "Formal bindings do not match predicate arity", definition.id);
    definition.formals.forEach((id) =>
      term({ kind: "variable", variable: id }, definition.scope, definition.id),
    );
    if (
      definition.region !== null &&
      !regions.get(definition.region)?.members.some((m) => m.definition === definition.id)
    )
      report(
        "missing-region",
        "Recursive definition is absent from its fixedpoint region",
        definition.id,
      );
    for (const clause of definition.clauses) {
      child(clause.goal, clause.id);
      const sourceVariables = clause.sourceVariables;
      const ownedScopes = new Set([clause.scope]);
      const pendingScopes = [clause.scope];
      for (let i = 0; i < pendingScopes.length; i++)
        for (const child of scopeChildren.get(pendingScopes[i]) ?? []) {
          if (ownedScopes.has(child)) continue;
          ownedScopes.add(child);
          pendingScopes.push(child);
        }
      const declared = pendingScopes.flatMap((scope) => scopes.get(scope)?.variables ?? []);
      const declaredSet = new Set(declared);
      if (
        !Array.isArray(sourceVariables) ||
        sourceVariables.some(
          (source) =>
            !source ||
            typeof source.name !== "string" ||
            typeof source.variable !== "string" ||
            !ownedScopes.has(variables.get(source.variable)?.scope ?? "") ||
            !declaredSet.has(source.variable),
        ) ||
        sourceVariables.length !== declared.length ||
        new Set(
          sourceVariables.map(
            (source) => `${variables.get(source.variable)?.scope}:${source.name}`,
          ),
        ).size !== sourceVariables.length ||
        new Set(sourceVariables.map((source) => source.variable)).size !== declared.length
      )
        report(
          "invalid-source-variables",
          "Source names must map uniquely within each clause-owned lexical scope",
          clause.id,
        );
      if (clause.head.length !== definition.predicate.arity)
        report("clause-arity", "Clause head does not match definition arity", clause.id);
      clause.head.forEach((t) => term(t, clause.scope, clause.id));
      if (goals.get(clause.goal)?.scope !== clause.scope)
        report("clause-scope", "Clause goal must use the clause scope", clause.id);
      for (const edge of dependencyEdges(goals, clause.goal)) {
        const target = definitions.get(edge.goal.reference.definition);
        if (
          target &&
          (target.stratum > definition.stratum ||
            (edge.negative && target.stratum >= definition.stratum))
        )
          report(
            "invalid-stratum",
            "Clause dependency is not completed at the required stratum",
            edge.goal.id,
          );
      }
    }
  }
  for (const region of plan.regions) {
    const members = new Set(region.members.map((m) => m.definition));
    for (const member of region.members) {
      const d = definitions.get(member.definition);
      if (!d || d.region !== region.id || d.stratum !== region.stratum) {
        report(
          "missing-definition",
          "Region member does not identify its definition and stratum",
          region.id,
        );
        continue;
      }
      if (stringifyValues(member.tupleKeyPositions) !== stringifyValues(d.formals.map((_, i) => i)))
        report(
          "tuple-key",
          "Recursive identity must contain all tagged tuple positions",
          region.id,
        );
      const partition = [...member.seedClauses, ...member.stepClauses];
      for (const clause of d.clauses) {
        const step = relationGoals(goals, clause.goal).some((g) =>
          members.has(g.reference.definition),
        );
        if (step !== member.stepClauses.includes(clause.id))
          report(
            "region-clause-partition",
            "Seed/step membership must follow same-region dependencies",
            clause.id,
          );
      }
      if (
        new Set(partition).size !== partition.length ||
        partition.length !== d.clauses.length ||
        d.clauses.some((c) => !partition.includes(c.id))
      )
        report(
          "region-clause-partition",
          "Seed and step clauses must partition the complete definition",
          region.id,
        );
      for (const clause of d.clauses)
        for (const g of relationGoals(goals, clause.goal))
          if (
            !members.has(g.reference.definition) &&
            !region.externalDependencies.some(
              (dep) => dep.reference.definition === g.reference.definition,
            )
          )
            report("missing-dependency", "Region omitted an external semantic dependency", g.id);
    }
    for (const dep of region.externalDependencies) {
      const d = definitions.get(dep.reference.definition);
      if (!d)
        report("missing-definition", "External fixedpoint dependency does not exist", region.id);
      else if (
        dep.stratum !== d.stratum ||
        dep.stratum > region.stratum ||
        (dep.polarity === "negative" && dep.stratum >= region.stratum)
      )
        report(
          "invalid-stratum",
          "Fixedpoint dependency is not completed at the required stratum",
          region.id,
        );
    }
  }
  const available = bindingAvailability(plan, (code, reason, id) => report(code, reason, id));
  const missingPropagationGoals = new Map<readonly string[], readonly string[]>();
  for (const demand of plan.demands) {
    if (!definitions.has(demand.definition))
      report("missing-definition", "Demand target definition does not exist", demand.id);
    for (const consumer of demand.consumers) {
      const goal = goals.get(consumer);
      if (!goal || goal.kind !== "relation" || goal.reference.definition !== demand.definition) {
        report(
          "demand-consumer",
          "Demand consumer is not a relation call to its definition",
          demand.id,
        );
        continue;
      }
      for (const input of demand.inputs) {
        if (
          input.position < 0 ||
          input.position >= goal.arguments.length ||
          stringifyValues(input.source) !== stringifyValues(goal.arguments[input.position])
        )
          report(
            "unsafe-demand-input",
            "Demand input does not preserve its consumer argument origin",
            consumer,
          );
        if (
          input.source.kind === "variable" &&
          !available.get(consumer)?.has(input.source.variable)
        )
          report("unsafe-demand-input", "Demand input is not bound before its consumer", consumer);
        const witnesses =
          input.source.kind === "variable"
            ? (available.get(consumer)?.get(input.source.variable) ?? [])
            : [];
        if (
          stringifyValues([...new Set(input.boundBy)].sort()) !==
          stringifyValues([...new Set(witnesses)].sort())
        )
          report(
            "unsafe-demand-input",
            "Demand binding witnesses do not match independently derived origins",
            consumer,
          );
        for (const id of input.boundBy)
          if (!goals.has(id))
            report("unsafe-demand-input", "Demand binding evidence does not exist", consumer);
      }
    }
    for (const propagation of demand.propagation) {
      if (!demands.has(propagation.from))
        report("missing-demand", "Demand propagation source does not exist", demand.id);
      let missing = missingPropagationGoals.get(propagation.through);
      if (missing === undefined) {
        const absent: string[] = [];
        for (const id of propagation.through) if (!goals.has(id)) absent.push(id);
        missing = absent;
        missingPropagationGoals.set(propagation.through, missing);
      }
      // Shared paths still require every diagnostic, including duplicate absent IDs.
      for (const _id of missing)
        report("missing-goal", "Demand propagation path contains an absent goal", demand.id);
    }
    for (const id of demand.unionWith) {
      const other = demands.get(id);
      if (
        !other ||
        other.definition !== demand.definition ||
        other.specialization !== demand.specialization ||
        stringifyValues(other.inputs.map((i) => [i.position, i.source])) !==
          stringifyValues(demand.inputs.map((i) => [i.position, i.source]))
      )
        report(
          "incompatible-demand-union",
          "Only compatible input origins can share a demand union",
          demand.id,
        );
    }
  }
  const identity = plan.specialization;
  const root = goals.get(plan.root);
  const queryArguments =
    root?.kind === "relation"
      ? root.arguments
      : root?.kind === "compare" || root?.kind === "equal"
        ? [root.left, root.right]
        : null;
  if (queryArguments && stringifyValues(queryArguments) !== stringifyValues(identity.arguments))
    report(
      "specialization-identity",
      "Root arguments no longer match query variable and slot identity",
      plan.root,
    );
  const identityVariables = new Map(identity.variables.map((v) => [v.id, v]));
  for (const arg of identity.arguments)
    if (
      arg.kind === "variable" &&
      (!identityVariables.has(arg.variable) ||
        stringifyValues(identityVariables.get(arg.variable)) !==
          stringifyValues(variables.get(arg.variable)))
    )
      report(
        "specialization-identity",
        "Query variable is missing or differs from its scoped declaration",
        plan.root,
      );
  if (
    identity.key !== plan.specializationKey ||
    stringifyValues(identity.result) !== stringifyValues(plan.result)
  )
    report(
      "specialization-identity",
      "Plan identity does not match result requirements",
      plan.root,
    );
  for (const slot of plan.parameters) {
    const original = identity.slots.find((s) => s.id === slot.id);
    const argument = identity.arguments[slot.argumentPosition];
    if (
      !original ||
      stringifyValues(original) !== stringifyValues(slot) ||
      argument?.kind !== "query-slot" ||
      argument.slot !== slot.id ||
      slot.argumentPosition >= identity.query.arity
    )
      report(
        "lost-slot-origin",
        "Parameter no longer identifies its original query argument and type",
        plan.root,
      );
  }
  if (
    identity.slots.length !== plan.parameters.length ||
    identity.arguments.length !== identity.query.arity
  )
    report(
      "lost-slot-origin",
      "Query slots or argument arity changed after specialization",
      plan.root,
    );
  if (plan.result.kind !== "check")
    for (const output of plan.result.outputs) {
      const root = goals.get(plan.root);
      if (root) term(output.value, root.scope, root.id);
    }
  const provenance = new Set(plan.provenance.map((p) => p.node));
  for (const goal of plan.goals)
    if (!provenance.has(goal.id))
      report("missing-provenance", "Goal has no policy or query provenance", goal.id);
  const reachability = plan.authorizationReachability;
  if (reachability) {
    const source = reachability.source;
    if (
      source === plan ||
      source.authorizationReachability ||
      source.demandProgram ||
      source.programId !== plan.programId ||
      source.producerVersion !== plan.producerVersion ||
      stringifyValues(source.specialization) !== stringifyValues(plan.specialization)
    ) {
      report(
        "reachability-descriptor",
        "Reachability source must retain the selected specialization before demand rewriting",
        plan.root,
      );
    } else {
      // Normalization changes relation and clause identities before demand attachment.
      const sourceDiagnostics = verify({
        ...source,
        demands: [],
        goals: source.goals.map((goal) =>
          goal.kind === "relation"
            ? { ...goal, reference: { ...goal.reference, demand: null } }
            : goal,
        ),
      });
      if (sourceDiagnostics.length)
        report(
          "reachability-descriptor",
          `Reachability source must be a valid semantic graph: ${sourceDiagnostics.map((d) => d.code).join(", ")}`,
          plan.root,
        );
      else {
        const expected = recognizeAuthorizationReachability(source);
        if (
          reachability.version !== expected.version ||
          stringifyValues(reachability.candidates) !== stringifyValues(expected.candidates) ||
          stringifyValues(reachability.invocations) !== stringifyValues(expected.invocations)
        )
          report(
            "reachability-descriptor",
            "Reachability evidence must match complete source clauses, dependencies and invocation origins",
            plan.root,
          );
        const sourceGoals = new Map(source.goals.map((goal) => [goal.id, goal]));
        const executionProvenance = new Map(plan.provenance.map((entry) => [entry.node, entry]));
        for (const mapping of reachability.mappings) {
          const original = sourceGoals.get(mapping.source),
            execution = goals.get(mapping.execution);
          if (
            !original ||
            !execution ||
            original.kind !== execution.kind ||
            original.scope !== execution.scope ||
            (original.id !== execution.id &&
              executionProvenance.get(execution.id)?.sourceNode !== original.id) ||
            (original.kind === "relation" &&
              execution.kind === "relation" &&
              stringifyValues(original.arguments) !== stringifyValues(execution.arguments)) ||
            (original.kind === "relation" &&
              execution.kind === "relation" &&
              original.reference.definition !== execution.reference.definition &&
              !plan.demandProgram?.adornments.some(
                (adornment) =>
                  adornment.definition === execution.reference.definition &&
                  adornment.sourceDefinition === original.reference.definition,
              ) &&
              !(
                definitions.get(execution.reference.definition)?.edb === "include" &&
                stringifyValues(definitions.get(execution.reference.definition)?.predicate) ===
                  stringifyValues(
                    source.definitions.find(
                      (definition) => definition.id === original.reference.definition,
                    )?.predicate,
                  )
              ))
          )
            report(
              "reachability-descriptor",
              "Reachability execution mapping must preserve its source occurrence",
              mapping.execution,
            );
        }
        for (const invocation of reachability.invocations)
          if (!reachability.mappings.some((mapping) => mapping.source === invocation.call))
            report(
              "reachability-descriptor",
              "Reachability invocation has no execution mapping",
              invocation.call,
            );
      }
    }
  }
  return [...diagnostics, ...verifyPresentation(plan)];
}

/** Index DTO records and reject duplicate IDs before validating their links. */
function index<T extends { readonly id: string }>(
  values: readonly T[],
  kind: string,
  report: (code: string, reason: string, id: string) => void,
): Map<string, T> {
  const result = new Map<string, T>();
  for (const value of values) {
    if (result.has(value.id)) report("duplicate-id", `Duplicate ${kind} identifier`, value.id);
    result.set(value.id, value);
  }
  return result;
}

/** Extract only terms directly owned by a goal. */
function goalTerms(goal: Goal): readonly SemanticTerm[] {
  if (goal.kind === "relation") return goal.arguments;
  if (goal.kind === "equal" || goal.kind === "compare") return [goal.left, goal.right];
  if (goal.kind === "type") return [goal.term];
  return [];
}

/** Return syntactic children without following relation computations. */
function goalChildren(goal: Goal): readonly string[] {
  return goal.kind === "and"
    ? goal.goals
    : goal.kind === "or"
      ? goal.branches.map((b) => b.goal)
      : goal.kind === "not"
        ? [goal.goal]
        : [];
}

/** Retain negative dependencies even under nested negation for stratification. */
function dependencyEdges(
  goals: ReadonlyMap<string, Goal>,
  root: string,
): { goal: Extract<Goal, { kind: "relation" }>; negative: boolean }[] {
  const edges: { goal: Extract<Goal, { kind: "relation" }>; negative: boolean }[] = [];
  const visit = (id: string, negative: boolean, seen: Set<string>): void => {
    if (seen.has(id)) return;
    const goal = goals.get(id);
    if (!goal) return;
    if (goal.kind === "relation") edges.push({ goal, negative });
    else
      goalChildren(goal).forEach((child) =>
        visit(child, negative || goal.kind === "not", new Set(seen).add(id)),
      );
  };
  visit(root, false, new Set());
  return edges;
}

/**
 * Prove bindings from call inputs and reachable Boolean paths. Null flow cannot
 * emit a row, so it imposes no output obligations and does not reach later joins.
 */
function bindingAvailability(
  plan: SemanticPlan,
  onError: (code: string, reason: string, id: string) => void,
): Map<string, Map<string, readonly string[]>> {
  const goals = new Map(plan.goals.map((g) => [g.id, g]));
  const definitions = new Map(plan.definitions.map((d) => [d.id, d]));
  const reachedDefinitions = new Set<string>();
  const before = new Map<string, Map<string, readonly string[]>>();
  let emit = false;
  const report = (code: string, reason: string, id: string) => {
    if (emit) onError(code, reason, id);
  };
  const walk = (id: string, incoming: Map<string, readonly string[]>): BindingPath[] =>
    walkBindingPaths(goals, id, { bound: incoming, pending: [] }, (goal, bound) => {
      const old = before.get(goal.id);
      before.set(goal.id, old ? intersectBindings(old, bound) : new Map(bound));
      if (goal.kind === "relation") reachedDefinitions.add(goal.reference.definition);
      if (goal.kind !== "compare" && goal.kind !== "not") return;
      const required =
        goal.kind === "compare" ? variablesIn([goal.left, goal.right]) : goal.requiredBindings;
      if ([...required, ...goal.requiredBindings].some((v) => !bound.has(v)))
        report(
          goal.kind === "not" ? "unsafe-negation" : "unsafe-comparison",
          "Required input is not bound before filtering",
          goal.id,
        );
      if (goal.kind === "compare" && goal.operator !== "eq" && goal.operator !== "neq")
        for (const operand of [goal.left, goal.right]) {
          const type =
            operand.kind === "policy-literal"
              ? plan.literals.find((l) => l.id === operand.literal)?.value.kind
              : operand.kind === "query-slot"
                ? plan.parameters.find((s) => s.id === operand.slot)?.type.kind
                : plan.variables.find((v) => v.id === operand.variable)?.type.kind;
          if (type === "identity")
            report(
              "invalid-comparison-operand",
              "Ordering accepts constants, not identities",
              goal.id,
            );
        }
    });
  const calls = plan.goals.filter(
    (g): g is Extract<Goal, { kind: "relation" }> => g.kind === "relation",
  );
  let callersByDefinition = indexCallers(calls);
  const positions = new Map(
    plan.definitions.map((d) => [d.id, new Set(d.formals.map((_, i) => i))]),
  );
  const run = (): BindingPath[] => {
    before.clear();
    reachedDefinitions.clear();
    const output = walk(plan.root, new Map());
    for (const id of reachedDefinitions) {
      const definition = definitions.get(id);
      if (!definition) continue;
      for (const clause of definition.clauses) {
        const initial = new Map(
          [...positions.get(definition.id)!].flatMap((i) =>
            clause.head[i]
              ? variablesIn([clause.head[i]]).map((v): [string, readonly string[]] => [
                  v,
                  callersByDefinition.get(definition.id)?.ids ?? [],
                ])
              : [],
          ),
        );
        const result = walk(clause.goal, initial);
        for (const variable of variablesIn(clause.head))
          if (result.some((path) => !path.bound.has(variable)))
            report("unbound-output", "Clause can produce an unbound head value", clause.id);
      }
    }
    return output;
  };
  // Availability is derived from the root and actual call arguments. Demand DTOs
  // are assertions to check, never evidence for another assertion.
  run();
  callersByDefinition = indexCallers(calls.filter((g) => before.has(g.id)));
  let changed = true;
  while (changed) {
    changed = false;
    run();
    for (const definition of plan.definitions) {
      const incoming = callersByDefinition.get(definition.id)?.calls ?? [];
      for (const position of positions.get(definition.id)!)
        if (
          incoming.length === 0 ||
          incoming.some((g) => {
            const arg = g.arguments[position];
            return !arg || (arg.kind === "variable" && !before.get(g.id)?.has(arg.variable));
          })
        ) {
          positions.get(definition.id)!.delete(position);
          changed = true;
        }
    }
  }
  emit = true;
  const output = run();
  if (plan.result.kind !== "check")
    for (const projection of plan.result.outputs)
      if (
        projection.value.kind === "variable" &&
        output.some(
          (path) =>
            !path.bound.has(
              (projection.value as Extract<SemanticTerm, { kind: "variable" }>).variable,
            ),
        )
      )
        report(
          "unbound-output",
          "Result projection is not bound by the root computation",
          plan.root,
        );
  return before;
}

/** Group one caller collection in encounter order for binding inputs and witnesses. */
function indexCallers(
  calls: readonly Extract<Goal, { kind: "relation" }>[],
): Map<string, { calls: Extract<Goal, { kind: "relation" }>[]; ids: string[] }> {
  const byDefinition = new Map<
    string,
    { calls: Extract<Goal, { kind: "relation" }>[]; ids: string[] }
  >();
  for (const call of calls) {
    let bucket = byDefinition.get(call.reference.definition);
    if (!bucket) {
      bucket = { calls: [], ids: [] };
      byDefinition.set(call.reference.definition, bucket);
    }
    bucket.calls.push(call);
    bucket.ids.push(call.id);
  }
  return byDefinition;
}
