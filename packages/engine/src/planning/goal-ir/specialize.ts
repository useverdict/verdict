import { buildDemands } from "./demands.js";
import {
  abandonedDefinitionCalls,
  buildPropagatedLiteralAnalysis,
  literalKey,
  type LiteralAnalysis,
} from "./literal-selection.js";
import { attachRecursionMappings } from "./recursion-analysis.js";
import { compilerStage, skippedCompilerStage } from "../compiler-stages.js";
import { qualifierType, sameTermType } from "../../type-symbols.js";
import { stringifyValues } from "@useverdict/values";
import { validateConstantValue } from "../../types.js";
import type { Constant } from "../../types.js";
import type {
  DeriveSemanticCacheIdentity,
  Specialize,
  BackendCapabilities,
} from "../experiments/contracts.js";
import { recognizeAuthorizationReachability } from "./hierarchy.js";
import { adornGroundedPositiveCheck } from "./adorn.js";
import { normalizeEqualities } from "./normalize-equalities.js";
import { specializeArgumentTypes } from "./type-specialization.js";
import { findProgramImplicationRoutes } from "./program-implications.js";
import type {
  Clause,
  Goal,
  ProgramPlan,
  QuerySlot,
  QueryPresentationShape,
  RelationDefinition,
  ResultRequirements,
  SemanticPlan,
  SemanticTerm,
  SpecializationIdentity,
  SpecializeInput,
  SourceNode,
  Variable,
} from "./types.js";
import {
  definitionPresentation,
  isOwnedProgram,
  groundType,
  relationGoals,
  sourceTerm,
  variablesIn,
} from "./compile-program.js";
import { verify, verifyPlan } from "./verify.js";
import { isComparisonPredicate } from "./input-validation.js";

type SourceIndexes = {
  readonly definitions: ReadonlyMap<string, RelationDefinition>;
  readonly goals: ReadonlyMap<string, Goal>;
};

const ownedSourceIndexes = new WeakMap<ProgramPlan, SourceIndexes>();
const verifiedPlans = new WeakSet<SemanticPlan>();
const literalAnalyses = new WeakMap<ProgramPlan, Map<string, LiteralAnalysis | null>>();

/**
 * Specialize program definitions for a query shape without reading stored facts.
 * @param program Captured program compiled for this program lifetime.
 * @param input Query shape and requested result semantics.
 * @param _capabilities Accepted for capability-aware compositions; specialization does not use it.
 * @returns The specialized semantic plan or a classified planning failure.
 */
export function specialize(
  policy: ProgramPlan,
  input: SpecializeInput,
  _capabilities?: BackendCapabilities,
): ReturnType<Specialize> {
  return compilerStage("specialization", () => specializePlan(policy, input, "execution"));
}

/** Retain source definitions before demand rewriting for dependency attribution. */
export function specializeSource(
  policy: ProgramPlan,
  input: SpecializeInput,
): ReturnType<Specialize> {
  return compilerStage("specialization", () => specializePlan(policy, input, "source"));
}

function specializePlan(
  policy: Parameters<Specialize>[0],
  input: Parameters<Specialize>[1],
  mode: "source" | "execution",
): ReturnType<Specialize> {
  const selected = compilerStage("specialization.source-selection", () =>
    selectSource(policy, input),
  );
  if (selected.kind !== "ok") return selected;
  if (mode === "source")
    return verifySpecializationStage("specialization.source-verification", selected.plan);
  return specializeExecutionSource(selected.plan);
}

export function selectSource(
  policy: Parameters<Specialize>[0],
  input: Parameters<Specialize>[1],
): ReturnType<Specialize> {
  const derived = deriveSemanticCacheIdentity(policy, input);
  if (derived.kind !== "ok")
    return {
      kind: derived.kind,
      code: derived.code,
      reason: derived.reason,
      nodeIds: derived.diagnostics.flatMap((d) => d.nodeIds),
    };
  const identity = derived.identity.specialization;
  const comparison = isComparisonPredicate(input.query.name);
  if (comparison && input.query.terms.length !== 2)
    return {
      kind: "invalid",
      code: "comparison-arity",
      reason: "Comparisons require exactly two operands",
      nodeIds: [],
    };
  const definitionId = stringifyValues([input.query.name, input.query.terms.length]);
  const scopes = [
    ...policy.scopes,
    {
      id: "scope:query",
      parent: null,
      variables: identity.variables.map((v) => v.id),
      captures: [],
    },
  ];
  const variables = [...policy.variables, ...identity.variables];
  const { definitions: baseDefinitions, goals: goalMap } = sourceIndexes(policy);
  let definitionOverrides: Map<string, RelationDefinition> | undefined;
  const overrideDefinition = (definition: RelationDefinition) => {
    (definitionOverrides ??= new Map()).set(definition.id, definition);
  };
  const definitionFor = (id: string) => definitionOverrides?.get(id) ?? baseDefinitions.get(id);
  let sourceRegions = policy.regions;
  const applySelection = (selection: ReturnType<LiteralAnalysis["select"]> | undefined) => {
    if (!selection) return;
    for (const definition of selection.definitions) overrideDefinition(definition);
    if (selection.regions) sourceRegions = selection.regions;
  };
  const assumption = identity.assumptions[0];
  const assumedPosition = identity.slots.find(
    (slot) => slot.id === (assumption && "slot" in assumption ? assumption.slot : undefined),
  )?.argumentPosition;
  if (
    assumedPosition !== undefined &&
    assumption?.kind === "slot-value" &&
    assumption.value.kind === "constant"
  ) {
    const selection = literalAnalysis(
      policy,
      definitionId,
      assumedPosition,
      identity.slots.map((slot) => slot.argumentPosition),
    )?.select(literalKey(assumption.value.value));
    applySelection(selection);
  } else if (assumedPosition !== undefined && assumption?.kind === "slot-other-value") {
    const selection = literalAnalysis(
      policy,
      definitionId,
      assumedPosition,
      identity.slots.map((slot) => slot.argumentPosition),
    )?.select(null);
    applySelection(selection);
  }
  const newQueryDefinition = !comparison && !definitionFor(definitionId);
  if (newQueryDefinition) {
    const scope = `scope:definition:${definitionId}`;
    const formals = Array.from(input.query.terms, (_, i) => `${scope}:arg${i}`);
    scopes.push({ id: scope, parent: null, variables: formals, captures: [] });
    variables.push(...formals.map((id) => ({ id, scope, type: { kind: "any" as const } })));
    overrideDefinition({
      id: definitionId,
      predicate: identity.query,
      scope,
      formals,
      edb: "include",
      clauses: [],
      stratum: 0,
      region: null,
    });
  }
  const selected = new Set<string>();
  const select = (id: string): void => {
    if (selected.has(id)) return;
    selected.add(id);
    const definition = definitionFor(id);
    if (definition)
      for (const clause of definition.clauses)
        for (const goal of relationGoals(goalMap, clause.goal)) select(goal.reference.definition);
  };
  if (!comparison) select(definitionId);
  for (const id of selected)
    if (!definitionFor(id))
      return {
        kind: "invalid",
        code: "missing-definition",
        reason: "Selected semantic dependency does not exist",
        nodeIds: [id],
      };
  // Make replacements visible in source order. Newly introduced IDs follow the base index.
  const definitions: RelationDefinition[] = [];
  for (const definition of baseDefinitions.values())
    if (selected.has(definition.id)) definitions.push(definitionFor(definition.id)!);
  if (definitionOverrides)
    for (const definition of definitionOverrides.values())
      if (selected.has(definition.id) && !baseDefinitions.has(definition.id))
        definitions.push(definition);

  const selectedGoals = new Set<string>();
  const activeGoals = new Set<string>();
  let missingGoal: string | undefined;
  let cycle: string | undefined;
  const selectGoal = (id: string): void => {
    if (selectedGoals.has(id)) {
      if (id && activeGoals.has(id)) cycle ??= id;
      return;
    }
    selectedGoals.add(id);
    const goal = goalMap.get(id);
    if (!goal) {
      missingGoal ??= id;
      return;
    }
    activeGoals.add(id);
    if (goal.kind === "and") goal.goals.forEach(selectGoal);
    else if (goal.kind === "or") goal.branches.forEach((branch) => selectGoal(branch.goal));
    else if (goal.kind === "not") selectGoal(goal.goal);
    activeGoals.delete(id);
  };
  for (const definition of definitions)
    for (const clause of definition.clauses) selectGoal(clause.goal);
  // Missing goals take precedence over cycles, even when the same clause reaches both.
  if (missingGoal !== undefined)
    return {
      kind: "invalid",
      code: "missing-goal",
      reason: "Selected clause goal does not exist",
      nodeIds: [missingGoal],
    };
  if (cycle !== undefined)
    return {
      kind: "invalid",
      code: "goal-cycle",
      reason: "Goal nesting contains a cycle outside a relation reference",
      nodeIds: [cycle],
    };
  const root: Goal = comparison
    ? {
        id: "goal:query",
        scope: "scope:query",
        ...(input.query.name === "eq"
          ? { kind: "equal" as const }
          : {
              kind: "compare" as const,
              operator: input.query.name as "neq",
              requiredBindings: variablesIn(identity.arguments),
              semantics: "tagged-comparison-v2" as const,
            }),
        left: identity.arguments[0],
        right: identity.arguments[1],
      }
    : {
        id: "goal:query",
        scope: "scope:query",
        kind: "relation",
        reference: {
          definition: definitionId,
          specialization: identity.key,
          demand: "demand:goal:query",
        },
        arguments: identity.arguments,
      };
  const goals: Goal[] = [
    ...policy.goals
      .filter((g) => selectedGoals.has(g.id))
      .map(
        (g): Goal =>
          g.kind === "relation"
            ? {
                ...g,
                reference: {
                  ...g.reference,
                  specialization: identity.key,
                  demand: `demand:${g.id}`,
                },
              }
            : g.kind === "not"
              ? {
                  ...g,
                  completedDependencies: g.completedDependencies.map((r) => ({
                    ...r,
                    specialization: identity.key,
                  })),
                }
              : g,
      ),
    root,
  ];
  const queryShape = queryPresentation(input, identity.arguments);
  const baseline: SemanticPlan = {
    ...(policy.recursionAnalysis?.patterns.length
      ? { recursionAnalysis: { source: policy, analysis: policy.recursionAnalysis, mappings: [] } }
      : {}),
    version: policy.version,
    producerVersion: policy.producerVersion,
    programId: policy.programId,
    scopes,
    variables,
    literals: policy.literals,
    goals,
    definitions,
    regions: sourceRegions
      .filter((r) => r.members.some((m) => selected.has(m.definition)))
      .map((r) => ({
        ...r,
        externalDependencies: r.externalDependencies.map((d) => ({
          ...d,
          reference: { ...d.reference, specialization: identity.key },
        })),
      })),
    ...(policy.ruleProvenance ? { ruleProvenance: policy.ruleProvenance } : {}),
    provenance: [
      ...policy.provenance.filter((p) => selectedGoals.has(p.node)),
      { node: root.id, ruleIndex: null, clause: null, role: "query" },
    ],
    root: root.id,
    demands: compilerStage("specialization.source-demands", () =>
      buildDemands(goals, definitions, root.id, identity.key),
    ),
    parameters: identity.slots,
    result: identity.result,
    specializationKey: identity.key,
    specialization: identity,
    presentation:
      policy.presentation === null
        ? null
        : {
            version: "source-presentation-v1",
            root: "source:query",
            query: queryShape,
            nodes: [
              ...policy.presentation.nodes.filter((n) => selectedGoals.has(n.goal)),
              querySource(root, queryShape),
            ],
            definitions: [
              ...policy.presentation.definitions
                .filter((d) => selected.has(d.definition))
                .map((d) => {
                  const clauses = new Set(definitionFor(d.definition)!.clauses.map((c) => c.id));
                  return { ...d, clauses: d.clauses.filter((c) => clauses.has(c.clause)) };
                }),
              ...(newQueryDefinition ? [definitionPresentation(definitionId, [])] : []),
            ],
            synthesized: policy.presentation.synthesized.filter((s) => selectedGoals.has(s.goal)),
          },
  };
  const captured = attachRecursionMappings(baseline);
  const verified = verifySpecializationStage("specialization.source-verification", captured);
  if (verified.kind !== "ok") return verified;
  const refined = compilerStage("specialization.argument-types", () =>
    specializeArgumentTypes(captured),
  );
  return refined === captured
    ? verified
    : verifySpecializationStage("specialization.source-verification", attachDemands(refined));
}

/** Recognition retains the original Proof source when equality normalization changes execution. */
export function attachAuthorizationReachability(
  normalized: SemanticPlan,
  source: SemanticPlan = normalized,
): SemanticPlan {
  return normalized.regions.length
    ? {
        ...normalized,
        authorizationReachability: recognizeAuthorizationReachability(
          normalized !== source && source.result.kind === "proof"
            ? { ...normalized, proofSource: source }
            : normalized,
        ),
      }
    : normalized;
}

/** Apply execution-only rewrites after source selection has been shared. */
export function specializeExecutionSource(baseline: SemanticPlan): ReturnType<Specialize> {
  // Check source binding obligations before substitution can make operands bound.
  const verified = verifySpecializationStage("specialization.source-verification", baseline);
  if (verified.kind !== "ok") return verified;
  const normalizedSource = compilerStage("specialization.equality-normalization", () =>
    attachRecursionMappings(normalizeEqualities(baseline)),
  );
  const normalized = attachAuthorizationReachability(normalizedSource, baseline);
  const implications = compilerStage("specialization.implication-analysis", () =>
    findProgramImplicationRoutes(normalized),
  );
  const flattenableRecursion = normalized.regions.every((region) =>
    region.members.every((member) => implications.has(member.definition)),
  );
  if (flattenableRecursion) skippedCompilerStage("specialization.demand-sips");
  const transformed = flattenableRecursion
    ? normalized
    : compilerStage("specialization.demand-sips", () => adornGroundedPositiveCheck(normalized));
  // Recognition metadata does not change execution or require a separate Proof source.
  const executionChanged = normalizedSource !== baseline || transformed !== normalized;
  const plan = executionChanged
    ? compilerStage("specialization.demand-attachment", () =>
        attachDemands({
          ...transformed,
          ...(baseline.result.kind === "proof" ? { proofSource: baseline } : {}),
        }),
      )
    : transformed;
  if (!executionChanged) skippedCompilerStage("specialization.demand-attachment");
  return verifySpecializationStage(
    "specialization.execution-verification",
    attachRecursionMappings(plan),
  );
}

/**
 * Finalize a plan for reuse under the compiler's immutability contract.
 * @param plan Plan the caller will keep immutable after successful finalization.
 * @returns The verified plan or its classified diagnostics.
 */
export function verifySemanticPlan(plan: SemanticPlan): ReturnType<Specialize> {
  if (verifiedPlans.has(plan)) return { kind: "ok", plan };
  const diagnostics = verifyPlan(plan, verifiedPlans);
  if (diagnostics.length) {
    const diagnostic = diagnostics[0];
    return {
      kind: "invalid",
      ...diagnostic,
      code:
        diagnostic.code === "unsafe-comparison"
          ? "unbound-comparison"
          : diagnostic.code === "invalid-comparison-operand"
            ? "identity-comparison"
            : diagnostic.code,
      diagnostics,
    };
  }
  verifiedPlans.add(plan);
  return { kind: "ok", plan };
}

/**
 * Report whether the specialization stage verifies a new plan or reuses its verdict.
 * @param stage The source or execution verification stage.
 * @param plan The semantic plan at this stage.
 * @returns The finalized plan or its classified diagnostics.
 */
function verifySpecializationStage(
  stage: "specialization.source-verification" | "specialization.execution-verification",
  plan: SemanticPlan,
): ReturnType<Specialize> {
  return compilerStage(
    stage,
    () => verifySemanticPlan(plan),
    verifiedPlans.has(plan) ? "reused" : "ran",
  );
}

/** Preserve result and presentation identities while reusing selected source definitions. */
export function rebindSourcePlan(
  source: SemanticPlan,
  identity: SpecializationIdentity,
  input: SpecializeInput,
): SemanticPlan {
  if (source.specializationKey === identity.key) return source;
  const goals = source.goals.map(
    (goal): Goal =>
      goal.kind === "relation"
        ? { ...goal, reference: { ...goal.reference, specialization: identity.key } }
        : goal.kind === "not"
          ? {
              ...goal,
              completedDependencies: goal.completedDependencies.map((reference) => ({
                ...reference,
                specialization: identity.key,
              })),
            }
          : goal,
  );
  const query = queryPresentation(input, identity.arguments);
  const root = goals.find((goal) => goal.id === source.root);
  if (!root || (root.kind !== "relation" && root.kind !== "compare"))
    throw new Error("Source specialization requires a query root.");
  return {
    ...source,
    ...(source.typeSpecialization
      ? {
          typeSpecialization: {
            ...source.typeSpecialization,
            source: rebindSourcePlan(source.typeSpecialization.source, identity, input),
          },
        }
      : {}),
    goals,
    regions: source.regions.map((region) => ({
      ...region,
      externalDependencies: region.externalDependencies.map((dependency) => ({
        ...dependency,
        reference: { ...dependency.reference, specialization: identity.key },
      })),
    })),
    demands: buildDemands(goals, source.definitions, source.root, identity.key),
    result: identity.result,
    specialization: identity,
    specializationKey: identity.key,
    presentation:
      source.presentation === null
        ? null
        : {
            ...source.presentation,
            query,
            nodes: source.presentation.nodes.map((node) =>
              node.id === "source:query" ? querySource(root, query) : node,
            ),
          },
  };
}

/** Reuse completed verification under the compiler contract that finalized plans are not mutated. */
export function verifyForLowering(plan: SemanticPlan): {
  diagnostics: ReturnType<typeof verify>;
  reused: boolean;
} {
  if (verifiedPlans.has(plan)) return { diagnostics: [], reused: true };
  return { diagnostics: verify(plan), reused: false };
}

/** Attach checked demand identities after a transformed goal graph is complete. */
export function attachDemands(plan: SemanticPlan): SemanticPlan {
  const goals = plan.goals.map(
    (goal): Goal =>
      goal.kind === "relation"
        ? {
            ...goal,
            reference: { ...goal.reference, demand: `demand:${goal.id}` },
          }
        : goal,
  );
  const demands = buildDemands(goals, plan.definitions, plan.root, plan.specializationKey);
  return { ...plan, goals, demands };
}

/** Derive the complete value-independent cache shape without compiling or lowering program. */
export function deriveSemanticCacheIdentity(
  policy: ProgramPlan,
  input: SpecializeInput,
  _capabilities?: BackendCapabilities,
): ReturnType<DeriveSemanticCacheIdentity> {
  if (policy.diagnostics.length) {
    const diagnostic = policy.diagnostics[0];
    return {
      kind: "invalid",
      code: diagnostic.code,
      reason: diagnostic.reason,
      diagnostics: policy.diagnostics,
    };
  }
  try {
    const specialization = queryIdentity(policy, input);
    return {
      kind: "ok",
      identity: {
        contractVersion: policy.version,
        producerVersion: policy.producerVersion,
        programId: policy.programId,
        specialization,
      },
    };
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    return {
      kind: "invalid",
      code: "invalid-query",
      reason,
      diagnostics: [{ code: "invalid-query", reason, nodeIds: [] }],
    };
  }
}

/** Name slots by position and variables by scoped query identity, never by raw values. */
function queryIdentity(policy: ProgramPlan, input: SpecializeInput): SpecializationIdentity {
  const slots: QuerySlot[] = [];
  const names = new Map<string, Variable>();
  const args: SemanticTerm[] = Array.from(input.query.terms, (term, position) => {
    if (term.kind === "runtime")
      throw Error("Runtime terms belong in policy rules, not query arguments.");
    if (term.kind !== "variable") {
      if (term.kind === "constant") validateConstantValue(term.value);
      const id = `query-slot:${position}`;
      slots.push({ id, argumentPosition: position, type: groundType(term) });
      return { kind: "query-slot", slot: id };
    }
    const type = qualifierType(term.qualifier);
    const existing = names.get(term.name);
    if (existing) {
      if (type.kind !== "any" && existing.type.kind !== "any" && !sameTermType(existing.type, type))
        throw new Error("Repeated query variable has incompatible qualifiers");
      if (term.qualifier && existing.type.kind === "any")
        names.set(term.name, { ...existing, type });
      return { kind: "variable", variable: existing.id };
    }
    const variable: Variable = {
      id: `scope:query:v${names.size}`,
      scope: "scope:query",
      type,
    };
    names.set(term.name, variable);
    return { kind: "variable", variable: variable.id };
  });
  const outputs = [...names].map(([name, variable]) => ({
    name,
    value: { kind: "variable" as const, variable: variable.id },
    type: variable.type,
  }));
  const result: ResultRequirements =
    input.result === "check"
      ? { kind: "check" }
      : input.result === "bindings"
        ? { kind: "bindings", outputs }
        : {
            kind: "proof",
            outputs,
            evidence: "finite-success-or-coarse-denial",
            recursion: "finite-route",
          };
  const shape = {
    query: { name: input.query.name, arity: args.length },
    arguments: args,
    variables: [...names.values()],
    slots,
    assumptions: literalAssumptions(policy, input, slots),
    result,
    capabilityKey: null,
    presentation:
      input.result === "proof" && policy.presentation !== null
        ? queryPresentation(input, args)
        : null,
  };
  return { key: stringifyValues(shape), ...shape };
}

/** Partition a predicate query by one proven positional literal domain. */
function literalAssumptions(
  policy: ProgramPlan,
  input: SpecializeInput,
  slots: readonly QuerySlot[],
): SpecializationIdentity["assumptions"] {
  const rootId = stringifyValues([input.query.name, input.query.terms.length]);
  for (const slot of slots) {
    const value = input.query.terms[slot.argumentPosition];
    if (
      value.kind !== "constant" ||
      slot.argumentPosition === input.correlatedArgument ||
      input.parameterizedPositions?.includes(slot.argumentPosition)
    )
      continue;
    const analysis = literalAnalysis(
      policy,
      rootId,
      slot.argumentPosition,
      slots.map((slot) => slot.argumentPosition),
    );
    if (!analysis) continue;
    const key = literalKey(value.value);
    if (!analysis.known.has(key)) {
      if (analysis.select(null)) return [{ kind: "slot-other-value", slot: slot.id }];
    } else if (analysis.select(key)) {
      return [
        {
          kind: "slot-value",
          slot: slot.id,
          value: { kind: "constant", value: analysis.known.get(key)!.value },
        },
      ];
    }
  }
  return [];
}

/**
 * Reuses source lookup indexes only for compiler-owned programs.
 * @param policy Source program whose records are read during specialization.
 * @returns Read-only base indexes. Query-specific replacements stay in the caller.
 */
function sourceIndexes(policy: ProgramPlan): SourceIndexes {
  const cached = ownedSourceIndexes.get(policy);
  if (cached) return cached;
  const definitions = new Map<string, RelationDefinition>();
  const goals = new Map<string, Goal>();
  for (const definition of policy.definitions) definitions.set(definition.id, definition);
  for (const goal of policy.goals) goals.set(goal.id, goal);
  const indexes = { definitions, goals };
  if (isOwnedProgram(policy)) ownedSourceIndexes.set(policy, indexes);
  return indexes;
}

/** Cache structural eligibility per predicate and argument position in a captured program. */
function literalAnalysis(
  policy: ProgramPlan,
  rootId: string,
  position: number,
  boundPositions: readonly number[],
): LiteralAnalysis | null {
  let reused = false;
  return compilerStage(
    "specialization.literal-analysis",
    () => {
      if (!isOwnedProgram(policy)) return null;
      let analyses = literalAnalyses.get(policy);
      const key = stringifyValues([rootId, position, boundPositions]);
      if (analyses?.has(key)) {
        reused = true;
        return analyses.get(key)!;
      }
      // Unknown query predicates must not grow this program-owned analysis cache.
      if (!policy.definitions.some((definition) => definition.id === rootId)) return null;
      const analysis =
        buildPropagatedLiteralAnalysis(policy, rootId, position, boundPositions) ??
        buildLiteralAnalysis(policy, rootId, position);
      if (!analyses) literalAnalyses.set(policy, (analyses = new Map()));
      analyses.set(key, analysis);
      return analysis;
    },
    () => (reused ? "reused" : "ran"),
  );
}

/** Prove one positional forwarding boundary before selecting any incompatible clause bodies. */
function buildLiteralAnalysis(
  policy: ProgramPlan,
  rootId: string,
  position: number,
): LiteralAnalysis | null {
  const definitions = new Map(policy.definitions.map((d) => [d.id, d]));
  const goals = new Map(policy.goals.map((g) => [g.id, g]));
  const literals = new Map(policy.literals.map((l) => [l.id, l.value]));
  const scopes = new Map(policy.scopes.map((s) => [s.id, s]));
  const variables = new Map(policy.variables.map((v) => [v.id, v]));
  const root = definitions.get(rootId);
  if (!root || root.region !== null || root.clauses.length !== 1) return null;
  const arity = root.predicate.arity;
  if (position < 0 || position >= arity) return null;
  const clause = root.clauses[0];
  const forwarding = goals.get(clause.goal);
  if (
    clause.head.length !== arity ||
    clause.head.some((t) => t.kind !== "variable") ||
    new Set(variablesIn(clause.head)).size !== arity ||
    forwarding?.kind !== "relation" ||
    forwarding.scope !== clause.scope ||
    forwarding.arguments.length !== arity ||
    forwarding.arguments.some(
      (t, i) =>
        t.kind !== "variable" ||
        clause.head[i].kind !== "variable" ||
        t.variable !== clause.head[i].variable,
    )
  )
    return null;
  const target = definitions.get(forwarding.reference.definition);
  if (
    !target ||
    target.id === root.id ||
    target.region !== null ||
    target.predicate.arity !== arity
  )
    return null;
  const reached = new Set<string>();
  const seenGoals = new Set<string>();
  let valid = true;
  const visitGoal = (id: string): void => {
    if (seenGoals.has(id)) return;
    seenGoals.add(id);
    const goal = goals.get(id);
    if (!goal || goal.kind === "equal" || goal.kind === "compare" || goal.kind === "not") {
      valid = false;
      return;
    }
    if (goal.kind === "relation") {
      if (goal.reference.definition === target.id && goal.id !== forwarding.id) valid = false;
      visitDefinition(goal.reference.definition);
    } else if (goal.kind === "and") goal.goals.forEach(visitGoal);
    else if (goal.kind === "or") goal.branches.forEach((b) => visitGoal(b.goal));
  };
  const visitDefinition = (id: string): void => {
    if (reached.has(id)) return;
    reached.add(id);
    const definition = definitions.get(id);
    if (!definition) {
      valid = false;
      return;
    }
    definition.clauses.forEach((c) => visitGoal(c.goal));
  };
  visitDefinition(root.id);
  if (!valid) return null;
  const known = new Map<string, Constant>();
  const removable = new Map<string, string>();
  for (const c of target.clauses) {
    const term = c.head[position];
    const value = term?.kind === "policy-literal" ? literals.get(term.literal) : undefined;
    if (value?.kind !== "constant") continue;
    const key = literalKey(value.value);
    known.set(key, { kind: "constant", value: value.value });
    if (removableLiteralClause(c, position, goals, definitions, literals, scopes, variables))
      removable.set(c.id, key);
  }
  if (!known.size) return null;
  const selections = new Map<string | null, RelationDefinition | null>();
  const regionSizes = new Map(policy.regions.map((r) => [r.id, r.members.length]));
  const abandonment = new Map<string, readonly string[] | null>();
  /** Build only requested literal classes; cache failed proofs as well as selected definitions. */
  const select = (key: string | null): RelationDefinition | null =>
    compilerStage(
      "specialization.literal-class-selection",
      () => selectClass(key),
      selections.has(key) ? "reused" : "ran",
    );
  const selectClass = (key: string | null): RelationDefinition | null => {
    if (selections.has(key)) return selections.get(key)!;
    // Unknown values share one class, so arbitrary query values cannot grow this cache.
    if (key !== null && !known.has(key)) return null;
    if (key === null && removable.size === 0) {
      selections.set(key, null);
      return null;
    }
    const clauses = target.clauses.filter(
      (c) => !removable.has(c.id) || removable.get(c.id) === key,
    );
    const retained = new Set<string>();
    const visit = (id: string): void => {
      if (retained.has(id)) return;
      retained.add(id);
      for (const c of id === target.id ? clauses : definitions.get(id)!.clauses)
        for (const g of relationGoals(goals, c.goal)) visit(g.reference.definition);
    };
    visit(root.id);
    let canAbandon = true;
    for (const id of reached) {
      if (retained.has(id)) continue;
      if (!abandonment.has(id))
        abandonment.set(id, abandonedDefinitionCalls(definitions.get(id)!, goals, regionSizes));
      const calls = abandonment.get(id);
      // Dropped callers must not change the binding requirements of retained rule bodies.
      if (
        !calls ||
        calls.some((callee) => retained.has(callee) && definitions.get(callee)!.clauses.length)
      ) {
        canAbandon = false;
        break;
      }
    }
    const definition = canAbandon ? { ...target, clauses } : null;
    selections.set(key, definition);
    return definition;
  };
  return {
    known,
    select: (key) => {
      const definition = select(key);
      return definition ? { definitions: [definition] } : null;
    },
  };
}

/** Remove only clauses with a positional literal, forwarded head variables, and local type checks. */
function removableLiteralClause(
  clause: Clause,
  position: number,
  goals: ReadonlyMap<string, Goal>,
  definitions: ReadonlyMap<string, RelationDefinition>,
  literals: ReadonlyMap<string, ProgramPlan["literals"][number]["value"]>,
  scopes: ReadonlyMap<string, ProgramPlan["scopes"][number]>,
  variables: ReadonlyMap<string, Variable>,
): boolean {
  const selected = clause.head[position];
  const forwarded = clause.head.filter((_, index) => index !== position);
  if (
    selected?.kind !== "policy-literal" ||
    !literals.has(selected.literal) ||
    forwarded.some((term) => term.kind !== "variable")
  )
    return false;
  const ids = variablesIn(forwarded);
  if (new Set(ids).size !== forwarded.length) return false;
  const scope = scopes.get(clause.scope);
  if (
    !scope ||
    scope.parent !== null ||
    scope.captures.length ||
    scope.variables.length !== ids.length ||
    !ids.every((id) => scope.variables.includes(id) && variables.get(id)?.scope === scope.id)
  )
    return false;
  const body = goals.get(clause.goal);
  if (!body || body.scope !== clause.scope) return false;
  const parts = body.kind === "and" ? body.goals.map((id) => goals.get(id)) : [body];
  const call = parts[0];
  if (
    call?.kind !== "relation" ||
    call.scope !== clause.scope ||
    call.arguments.length !== clause.head.length ||
    definitions.get(call.reference.definition)?.predicate.arity !== clause.head.length
  )
    return false;
  if (
    call.arguments.some((term, index) => {
      if (index === position) return term.kind !== "policy-literal" || !literals.has(term.literal);
      const head = clause.head[index];
      return (
        term.kind !== "variable" || head.kind !== "variable" || term.variable !== head.variable
      );
    })
  )
    return false;
  return parts
    .slice(1)
    .every(
      (goal) =>
        goal?.kind === "type" &&
        goal.scope === clause.scope &&
        goal.term.kind === "variable" &&
        ids.includes(goal.term.variable),
    );
}

/** Retain positional qualifiers while ground values stay in query-slot bindings. */
function queryPresentation(
  input: SpecializeInput,
  args: readonly SemanticTerm[],
): QueryPresentationShape {
  return {
    version: "query-presentation-v1",
    arguments: Array.from(input.query.terms, (term, i) => sourceTerm(term, args[i])),
  };
}

/** Link the source query to its semantic root without reconstructing a program body. */
function querySource(
  root: Extract<Goal, { kind: "relation" | "compare" | "equal" }>,
  shape: QueryPresentationShape,
): SourceNode {
  const base = { id: "source:query", goal: root.id, clause: null, scope: root.scope };
  return root.kind === "relation"
    ? {
        ...base,
        kind: "call",
        definition: root.reference.definition,
        arguments: shape.arguments,
        recipe: "relation-call-v1",
      }
    : {
        ...base,
        kind: "comparison",
        operator: root.kind === "equal" ? "eq" : root.operator,
        left: shape.arguments[0],
        right: shape.arguments[1],
        recipe: "comparison-v1",
      };
}
