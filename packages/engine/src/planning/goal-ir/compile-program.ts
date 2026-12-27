import { analyzeRecursion } from "./recursion-analysis.js";
import { expandRuntimeRules } from "../../runtime-context.js";
import { compilerStage } from "../compiler-stages.js";
import { qualifierType, sameTermType, validateIdentityType } from "../../type-symbols.js";
import { isIntegerValue } from "@useverdict/values";
import { stringifyValues } from "@useverdict/values";
import {
  diagnoseRuleHead,
  isComparisonPredicate,
  normalizePolicyConstant,
} from "./input-validation.js";
import type { Condition, GroundTerm, Term } from "../../types.js";
import { detectSCCs } from "../../evaluation/dependency-graph.js";
import type {
  Clause,
  ClausePresentation,
  CompileProgram,
  DefinitionPresentation,
  Diagnostic,
  FixedpointRegion,
  Goal,
  GroundType,
  Immutable,
  ProgramLiteral,
  ProgramPlan,
  ProgramPresentation,
  Provenance,
  RelationDefinition,
  Scope,
  SemanticTerm,
  SourceNode,
  SourceTerm,
  Variable,
} from "./types.js";

type Definition = { -readonly [K in keyof RelationDefinition]: RelationDefinition[K] } & {
  clauses: Clause[];
};
type State = {
  scopes: Scope[];
  variables: Variable[];
  sourceNames: Map<string, string>;
  literals: ProgramLiteral[];
  goals: Goal[];
  goalsById: Map<string, Goal>;
  definitions: Map<string, Definition>;
  provenance: Provenance[];
  diagnostics: Diagnostic[];
  sourceNodes: Map<string, SourceNode>;
  sourceClauses: Map<string, ClausePresentation>;
  synthesized: ProgramPresentation["synthesized"][number][];
};
const ownedPolicies = new WeakSet<ProgramPlan>();

/**
 * Normalize program rules into a compiler-owned definition graph.
 * Finalized plans are shared by caches and must not be mutated; transformations
 * construct replacements while preserving the input plan.
 */
export const SEMANTIC_PRODUCER_VERSION = "semantic-ir-v26-recursive-literal-views";

export const compileProgram: CompileProgram = (input) =>
  compilerStage("policy.capture", () => captureProgram(input));

const captureProgram: CompileProgram = ({ rules, programId }) => {
  const state: State = {
    scopes: [],
    variables: [],
    sourceNames: new Map(),
    literals: [],
    goals: [],
    goalsById: new Map(),
    definitions: new Map(),
    provenance: [],
    diagnostics: [],
    sourceNodes: new Map(),
    sourceClauses: new Map(),
    synthesized: [],
  };
  let ruleIndex = -1;
  for (const rule of expandRuntimeRules(rules)) {
    ruleIndex++;
    const clauseId = `clause:${ruleIndex}`;
    diagnoseRuleHead(rule.head.name, ruleIndex, state.diagnostics);
    const definition = ensureDefinition(state, rule.head.name, rule.head.terms.length);
    const scope = `scope:${clauseId}`;
    const firstVariable = state.variables.length;
    const names = declareVariables(
      state,
      scopedTerms(rule.body, rule.head.terms),
      scope,
      new Map(),
      clauseId,
    );
    state.scopes.push({
      id: scope,
      parent: null,
      variables: [...names.values()].map((v) => v.id),
      captures: [],
    });
    const head = Array.from(rule.head.terms, (term) => normalizeTerm(state, term, names));
    const body = rule.body
      ? compileCondition(state, rule.body, scope, names, ruleIndex, clauseId)
      : addGoal(state, { kind: "true", scope }, ruleIndex, clauseId, "body");
    if (!rule.body)
      state.sourceNodes.set(body, {
        id: `source:${clauseId}:body`,
        goal: body,
        clause: clauseId,
        scope,
        kind: "unit",
        recipe: "bodyless-rule-empty-and-v1",
      });
    const qualifiers = [...names.values()]
      .filter((v) => v.type.kind !== "any")
      .map((v) =>
        addGoal(
          state,
          {
            kind: "type",
            scope,
            term: { kind: "variable", variable: v.id },
            type: v.type as GroundType,
          },
          ruleIndex,
          clauseId,
          "head",
        ),
      );
    const goal = qualifiers.length
      ? addGoal(
          state,
          { kind: "and", scope, goals: [body, ...qualifiers] },
          ruleIndex,
          clauseId,
          "body",
        )
      : body;
    state.synthesized.push(
      ...qualifiers.map((goal) => ({
        goal,
        clause: clauseId,
        purpose: "qualifier-check" as const,
      })),
    );
    if (qualifiers.length)
      state.synthesized.push({ goal, clause: clauseId, purpose: "qualifier-wrapper" });
    const sourceBody = state.sourceNodes.get(body);
    const headPositions = new Map<string, number>();
    head.forEach((term, i) => {
      if (term.kind === "variable") headPositions.set(term.variable, i);
    });
    const sourceVariables = state.variables
      .slice(firstVariable)
      .filter((variable) => state.sourceNames.has(variable.id))
      .map((variable) => ({
        name: state.sourceNames.get(variable.id)!,
        variable: variable.id,
      }));
    if (sourceBody)
      state.sourceClauses.set(clauseId, {
        clause: clauseId,
        head: Array.from(rule.head.terms, (term, i) => sourceTerm(term, head[i])),
        body: sourceBody.id,
        recipe: qualifiers.length ? "inline-body-with-qualifier-wrapper-v1" : "inline-body-v1",
        displayBindings: sourceVariables.map(({ name: sourceName, variable: id }) => {
          const position = headPositions.get(id) ?? -1;
          return {
            variable: id,
            sourceName,
            source:
              position < 0
                ? { kind: "local" as const, naming: "invocation-scoped-v1" as const }
                : { kind: "call-argument" as const, position },
          };
        }),
      });
    definition.clauses.push({
      id: clauseId,
      scope,
      head,
      goal,
      sourceVariables,
    });
  }
  const regions = compilerStage("policy.recursion-analysis", () => buildRegions(state));
  const sourcePolicy: ProgramPlan = {
    version: 1,
    producerVersion: SEMANTIC_PRODUCER_VERSION,
    programId,
    diagnostics: state.diagnostics,
    scopes: state.scopes,
    variables: state.variables,
    literals: state.literals,
    goals: state.goals,
    definitions: [...state.definitions.values()],
    regions,
    provenance: state.provenance,
    ...(rules.some((r) => r.provenance !== undefined)
      ? { ruleProvenance: rules.map((r) => r.provenance) }
      : {}),
    presentation: {
      version: "source-presentation-v1",
      nodes: [...state.sourceNodes.values()],
      definitions: [...state.definitions.values()].map((d) =>
        definitionPresentation(
          d.id,
          d.clauses.flatMap((c) =>
            state.sourceClauses.has(c.id) ? [state.sourceClauses.get(c.id)!] : [],
          ),
        ),
      ),
      synthesized: state.synthesized,
    },
  };
  const policy: ProgramPlan = {
    ...sourcePolicy,
    recursionAnalysis: analyzeRecursion(sourcePolicy),
  };
  ownedPolicies.add(policy);
  return policy;
};

/** Identify built-in program construction for analyses that depend on its normalized shape. */
export function isOwnedProgram(policy: ProgramPlan): boolean {
  return ownedPolicies.has(policy);
}

/** Preserve occurrence spelling while retaining the normalized term's origin. */
export function sourceTerm(term: Immutable<Term>, normalized: SemanticTerm): SourceTerm {
  return term.kind === "variable" && normalized.kind === "variable"
    ? { ...normalized, name: term.name, qualifier: term.qualifier ?? null }
    : ({ ...normalized } as SourceTerm);
}

/** Define constructor choices even for EDB-only relations, without retaining source rules. */
export function definitionPresentation(
  definition: string,
  clauses: readonly ClausePresentation[],
): DefinitionPresentation {
  return {
    definition,
    clauses,
    recipe: {
      kind: "relation-alternatives-v1",
      noApplicableClause: "pattern",
      oneDerivedAlternative: "inline",
      manyAlternatives: "or",
      recursionCut: "fixedpoint",
      storedFacts: "additive",
    },
  };
}

/** Preserve GroundTerm tags without retaining mutable input objects. */
export function groundType(term: Immutable<GroundTerm>): GroundType {
  if (term.kind === "identity") validateIdentityType(term.type);
  return term.kind === "identity"
    ? { kind: "identity", type: term.type }
    : {
        kind: "constant",
        valueType: (isIntegerValue(term.value) ? "number" : typeof term.value) as
          | "string"
          | "number"
          | "boolean",
      };
}

/** Give every predicate, including EDB-only dependencies, a complete definition. */
function ensureDefinition(state: State, name: string, arity: number): Definition {
  const id = stringifyValues([name, arity]);
  const existing = state.definitions.get(id);
  if (existing) return existing;
  const scope = `scope:definition:${id}`;
  const formals = Array.from({ length: arity }, (_, i) => `${scope}:arg${i}`);
  state.variables.push(...formals.map((id) => ({ id, scope, type: { kind: "any" as const } })));
  state.scopes.push({ id: scope, parent: null, variables: formals, captures: [] });
  const definition: Definition = {
    id,
    predicate: { name, arity },
    scope,
    formals,
    edb: "include",
    clauses: [],
    stratum: 0,
    region: null,
  };
  state.definitions.set(id, definition);
  return definition;
}

/** Normalize variable identity by clause scope and literal identity by program origin. */
function normalizeTerm(
  state: State,
  term: Immutable<Term>,
  names: Map<string, Variable>,
): SemanticTerm {
  if (term.kind === "runtime") throw Error("Unexpanded runtime term.");
  if (term.kind === "variable") return { kind: "variable", variable: names.get(term.name)!.id };
  if (term.kind === "identity") validateIdentityType(term.type);
  const value = { ...term };
  if (term.kind === "constant") {
    const normalized = normalizePolicyConstant(term.value, state.diagnostics);
    if (value.kind === "constant") value.value = normalized;
  }
  const id = `literal:${state.literals.length}`;
  state.literals.push({ id, value });
  return { kind: "policy-literal", literal: id };
}

type GoalInput = Goal extends infer G ? (G extends Goal ? Omit<G, "id"> : never) : never;

/** Attach original-rule provenance outside recursive tuple identity. */
function addGoal(
  state: State,
  goal: GoalInput,
  ruleIndex: number,
  clause: string,
  role: Provenance["role"],
): string {
  const id = `goal:${state.goals.length}`;
  const node = { ...goal, id } as Goal;
  state.goals.push(node);
  state.goalsById.set(id, node);
  state.provenance.push({ node: id, ruleIndex, clause, role });
  return id;
}

/** Preserve conjunction order and isolate alternatives with explicit captures and exports. */
function compileCondition(
  state: State,
  condition: Immutable<Condition>,
  scope: string,
  names: Map<string, Variable>,
  ruleIndex: number,
  clause: string,
): string {
  const goal = compileConditionGoal(state, condition, scope, names, ruleIndex, clause);
  const semantic = state.goals[state.goals.length - 1];
  const base = { id: `source:${state.sourceNodes.size}`, goal, clause, scope };
  let node: SourceNode;
  if (condition.kind === "predicate" && semantic.kind === "relation")
    node = {
      ...base,
      kind: "call",
      definition: semantic.reference.definition,
      arguments: Array.from(condition.predicate.terms, (t, i) =>
        sourceTerm(t, semantic.arguments[i]),
      ),
      recipe: "relation-call-v1",
    };
  else if (
    condition.kind === "predicate" &&
    (semantic.kind === "compare" || semantic.kind === "equal")
  )
    node = {
      ...base,
      kind: "comparison",
      operator: semantic.kind === "equal" ? "eq" : semantic.operator,
      left: sourceTerm(condition.predicate.terms[0], semantic.left),
      right: sourceTerm(condition.predicate.terms[1], semantic.right),
      recipe: "comparison-v1",
    };
  else if (semantic.kind === "and" || semantic.kind === "or") {
    const children =
      semantic.kind === "and" ? semantic.goals : semantic.branches.map((b) => b.goal);
    if (children.some((id) => !state.sourceNodes.has(id))) return goal;
    node = {
      ...base,
      kind: semantic.kind,
      children: children.map((id) => state.sourceNodes.get(id)!.id),
      recipe: "source-boolean-v1",
    };
  } else if (semantic.kind === "not") {
    const sourceInner =
      state.sourceNodes.get(semantic.goal) ??
      state.sourceNodes.get(
        (state.goalsById.get(semantic.goal) as Extract<Goal, { kind: "and" }>).goals?.[0],
      );
    if (!sourceInner) return goal;
    node = {
      ...base,
      kind: "not",
      child: sourceInner.id,
      recipe: "source-not-v1",
    };
  } else return goal;
  state.sourceNodes.set(goal, node);
  return goal;
}

/** Normalize executable goals; the caller attaches presentation to the returned source root. */
function compileConditionGoal(
  state: State,
  condition: Immutable<Condition>,
  scope: string,
  names: Map<string, Variable>,
  ruleIndex: number,
  clause: string,
): string {
  if (condition.kind === "predicate") {
    const args = Array.from(condition.predicate.terms, (term) => normalizeTerm(state, term, names));
    if (isComparisonPredicate(condition.predicate.name)) {
      if (args.length !== 2) {
        state.diagnostics.push({
          code: "comparison-arity",
          reason: "Comparisons require exactly two operands",
          nodeIds: [clause],
        });
        return addGoal(state, { kind: "false", scope }, ruleIndex, clause, "body");
      }
      return addGoal(
        state,
        {
          ...(condition.predicate.name === "eq"
            ? { kind: "equal" as const }
            : {
                kind: "compare" as const,
                operator: condition.predicate.name as "neq",
                requiredBindings: variablesIn(args),
                semantics: "tagged-comparison-v2" as const,
              }),
          scope,
          left: args[0],
          right: args[1],
        },
        ruleIndex,
        clause,
        "body",
      );
    }
    const definition = ensureDefinition(state, condition.predicate.name, args.length);
    return addGoal(
      state,
      {
        kind: "relation",
        scope,
        reference: { definition: definition.id, specialization: "generic", demand: null },
        arguments: args,
      },
      ruleIndex,
      clause,
      "body",
    );
  }
  if (condition.kind === "and")
    return addGoal(
      state,
      {
        kind: "and",
        scope,
        goals: Array.from(condition.conditions, (c) =>
          compileCondition(state, c, scope, names, ruleIndex, clause),
        ),
      },
      ruleIndex,
      clause,
      "body",
    );
  if (condition.kind === "or") {
    const referenced = new Set(
      conditionTerms(condition)
        .filter((term) => term.kind === "variable")
        .map((term) => term.name),
    );
    const captures = [...names]
      .filter(([name]) => referenced.has(name))
      .map(([, variable]) => variable.id);
    const branches = Array.from(condition.conditions, (c) => {
      const child = `scope:branch:${state.scopes.length}`;
      state.scopes.push({ id: child, parent: scope, variables: [], captures });
      const goal = compileCondition(state, c, child, names, ruleIndex, clause);
      const exported = new Set(
        conditionTerms(c, false)
          .filter((t) => t.kind === "variable")
          .map((t) => names.get(t.name)!.id),
      );
      return {
        goal,
        scope: child,
        exports: [...exported].map((target) => ({
          target,
          value: { kind: "variable" as const, variable: target },
        })),
      };
    });
    return addGoal(state, { kind: "or", scope, branches }, ruleIndex, clause, "body");
  }
  const child = `scope:not:${state.scopes.length}`;
  const referenced = new Set(
    conditionTerms(condition.condition)
      .filter((t) => t.kind === "variable")
      .map((t) => t.name),
  );
  const requiredBindings = [...names]
    .filter(([name]) => referenced.has(name))
    .map(([, variable]) => variable.id);
  const localNames = declareVariables(
    state,
    scopedTerms(condition.condition),
    child,
    names,
    clause,
  );
  const locals = [...localNames.values()].filter((variable) => variable.scope === child);
  state.scopes.push({
    id: child,
    parent: scope,
    variables: locals.map((v) => v.id),
    captures: requiredBindings,
  });
  let inner = compileCondition(state, condition.condition, child, localNames, ruleIndex, clause);
  const qualifiers = locals
    .filter((v) => v.type.kind !== "any")
    .map((v) =>
      addGoal(
        state,
        {
          kind: "type",
          scope: child,
          term: { kind: "variable", variable: v.id },
          type: v.type as GroundType,
        },
        ruleIndex,
        clause,
        "body",
      ),
    );
  if (qualifiers.length) {
    const body = inner;
    inner = addGoal(
      state,
      { kind: "and", scope: child, goals: [body, ...qualifiers] },
      ruleIndex,
      clause,
      "body",
    );
    state.synthesized.push(
      ...qualifiers.map((goal) => ({ goal, clause, purpose: "qualifier-check" as const })),
      { goal: inner, clause, purpose: "qualifier-wrapper" },
    );
  }
  return addGoal(
    state,
    {
      kind: "not",
      scope,
      goal: inner,
      innerScope: child,
      requiredBindings,
      completedDependencies: relationGoals(state.goalsById, inner).map((g) => g.reference),
    },
    ruleIndex,
    clause,
    "body",
  );
}

/** Include annotations on captured occurrences without hoisting names local to nested NOT. */
function scopedTerms(
  condition: Immutable<Condition> | undefined,
  head: readonly Immutable<Term>[] = [],
): readonly Immutable<Term>[] {
  const direct = [...head, ...conditionTerms(condition, false)];
  const names = new Set(direct.filter((term) => term.kind === "variable").map((term) => term.name));
  return [
    ...direct,
    ...conditionTerms(condition).filter((term) => term.kind === "variable" && names.has(term.name)),
  ];
}

/** Allocate names in their lexical NOT scope while retaining inherited captures. */
function declareVariables(
  state: State,
  terms: readonly Immutable<Term>[],
  scope: string,
  inherited: Map<string, Variable>,
  clause: string,
): Map<string, Variable> {
  const names = new Map(inherited);
  const locals = new Map<string, Variable>();
  for (const term of terms) {
    if (term.kind !== "variable") continue;
    const existing = names.get(term.name);
    const type = qualifierType(term.qualifier);
    if (
      existing &&
      existing.type.kind !== "any" &&
      type.kind !== "any" &&
      !sameTermType(existing.type, type)
    )
      state.diagnostics.push({
        code: "conflicting-variable-types",
        reason: `Variable ${term.name} has incompatible qualifiers`,
        nodeIds: [clause],
      });
    if (
      !existing ||
      (existing.scope === scope && existing.type.kind === "any" && type.kind !== "any")
    ) {
      const variable = { id: existing?.id ?? `${scope}:v${locals.size}`, scope, type };
      names.set(term.name, variable);
      locals.set(term.name, variable);
    }
  }
  for (const [name, variable] of locals) {
    state.variables.push(variable);
    state.sourceNames.set(variable.id, name);
  }
  return names;
}

/** Collect source terms without flattening Boolean semantics. */
function conditionTerms(
  condition: Immutable<Condition> | undefined,
  includeNegation = true,
): readonly Immutable<Term>[] {
  if (!condition) return [];
  if (condition.kind === "predicate") return Array.from(condition.predicate.terms);
  if (condition.kind === "not") return includeNegation ? conditionTerms(condition.condition) : [];
  return Array.from(condition.conditions).flatMap((child) =>
    conditionTerms(child, includeNegation),
  );
}

/** Extract variable obligations without merging equal-looking names. */
export function variablesIn(terms: readonly SemanticTerm[]): string[] {
  return [...new Set(terms.flatMap((t) => (t.kind === "variable" ? [t.variable] : [])))];
}

/** Traverse a root in its collection-owned index without expanding referenced definitions. */
export function relationGoals(
  byId: ReadonlyMap<string, Goal>,
  root: string,
): Extract<Goal, { kind: "relation" }>[] {
  const found: Extract<Goal, { kind: "relation" }>[] = [];
  const seen = new Set<string>();
  const visit = (id: string) => {
    if (seen.has(id)) return;
    seen.add(id);
    const goal = byId.get(id);
    if (!goal) return;
    if (goal.kind === "relation") found.push(goal);
    else if (goal.kind === "and") goal.goals.forEach(visit);
    else if (goal.kind === "or") goal.branches.forEach((b) => visit(b.goal));
    else if (goal.kind === "not") visit(goal.goal);
  };
  visit(root);
  return found;
}

/** Compute complete SCC dependencies, strata, and seed/step partitions for a source graph. */
function buildRegions(
  state: Pick<State, "definitions" | "goalsById" | "diagnostics">,
): FixedpointRegion[] {
  type Dependency = { target: string; negative: boolean; node: string; clause: string };
  const byGoal = state.goalsById;
  const dependencies = compilerStage("policy.dependency-analysis", () => {
    const dependencies = new Map<string, Dependency[]>();
    for (const definition of state.definitions.values()) {
      const deps: Dependency[] = [];
      const visit = (id: string, clause: string, negative: boolean): void => {
        const g = byGoal.get(id)!;
        if (g.kind === "relation")
          deps.push({ target: g.reference.definition, negative, node: g.id, clause });
        else if (g.kind === "and") g.goals.forEach((child) => visit(child, clause, negative));
        else if (g.kind === "or") g.branches.forEach((b) => visit(b.goal, clause, negative));
        else if (g.kind === "not") visit(g.goal, clause, true);
      };
      definition.clauses.forEach((c) => visit(c.goal, c.id, false));
      dependencies.set(definition.id, deps);
    }
    return dependencies;
  });
  const components = compilerStage("policy.scc-analysis", () =>
    detectSCCs({
      predicates: new Set(state.definitions.keys()),
      edges: new Map(
        [...dependencies].map(([id, deps]) => [id, new Set(deps.map((d) => d.target))]),
      ),
    }),
  );
  return compilerStage("policy.stratification", () => {
    const regions: FixedpointRegion[] = [];
    for (const component of components) {
      let stratum = 0;
      for (const id of component.predicates)
        for (const dep of dependencies.get(id)!) {
          if (component.predicates.has(dep.target)) {
            if (dep.negative)
              state.diagnostics.push({
                code: "unstratified-negation",
                reason: "Negation depends on the same recursive component",
                nodeIds: [dep.node],
              });
          } else
            stratum = Math.max(
              stratum,
              state.definitions.get(dep.target)!.stratum + (dep.negative ? 1 : 0),
            );
        }
      const regionId = component.isRecursive ? `region:${regions.length}` : null;
      for (const id of component.predicates) {
        const definition = state.definitions.get(id)!;
        definition.stratum = stratum;
        definition.region = regionId;
      }
      if (!regionId) continue;
      const external = new Map<string, FixedpointRegion["externalDependencies"][number]>();
      const members: FixedpointRegion["members"][number][] = [];
      for (const id of component.predicates) {
        const definition = state.definitions.get(id)!;
        const steps = new Set<string>();
        for (const dep of dependencies.get(id)!) {
          if (component.predicates.has(dep.target)) steps.add(dep.clause);
          else
            external.set(`${dep.target}:${dep.negative}`, {
              reference: { definition: dep.target, specialization: "generic", demand: null },
              polarity: dep.negative ? "negative" : "positive",
              stratum: state.definitions.get(dep.target)!.stratum,
            });
        }
        members.push({
          definition: id,
          seedClauses: definition.clauses.filter((c) => !steps.has(c.id)).map((c) => c.id),
          stepClauses: [...steps],
          tupleKeyPositions: definition.formals.map((_, i) => i),
        });
      }
      regions.push({
        id: regionId,
        stratum,
        semantics: "least-fixedpoint-typed-set",
        members,
        externalDependencies: [...external.values()],
      });
    }
    return regions;
  });
}

export function rebuildSourceRegions(
  definitions: readonly RelationDefinition[],
  goals: ReadonlyMap<string, Goal>,
): { definitions: RelationDefinition[]; regions: FixedpointRegion[] } {
  const owned = new Map(
    definitions.map((d) => [d.id, { ...d, clauses: [...d.clauses], region: null, stratum: 0 }]),
  );
  const regions = buildRegions({ definitions: owned, goalsById: new Map(goals), diagnostics: [] });
  return { definitions: [...owned.values()], regions };
}
