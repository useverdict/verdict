import { stringifyValues } from "@useverdict/values";
import { sameTermType } from "../../type-symbols.js";
import { detectSCCs } from "../../evaluation/dependency-graph.js";
import { definitionPresentation, groundType, relationGoals } from "./compile-program.js";
import { comparisonMayRejectIdentity } from "./input-validation.js";
import { refineTypedSourceLiterals } from "./literal-selection.js";
import { findProgramImplicationRoutes } from "./program-implications.js";
import type {
  Clause,
  FixedpointRegion,
  Goal,
  RelationDefinition,
  SemanticPlan,
  SemanticTerm,
  TermType,
  SourceNode,
  SourceTerm,
  ClausePresentation,
} from "./types.js";

const ANY: TermType = { kind: "any" };
const MAX_VIEWS = 256;
const MAX_GOALS = 8192;
type View = {
  source: RelationDefinition;
  arguments: readonly TermType[];
  literals: readonly (string | null)[];
  definition: RelationDefinition;
};

/** Each invocation selects one complete view, including its original stored-fact alternative. */
export function specializeArgumentTypes(source: SemanticPlan): SemanticPlan {
  const plan = buildArgumentViews(source);
  if (plan === source || source.result.kind === "bindings") return plan;
  const recursiveLiteralSources = new Set(
    plan.definitions.flatMap(({ region, typeRestriction }) =>
      region !== null && typeRestriction?.literals ? [typeRestriction.sourceDefinition] : [],
    ),
  );
  if (!recursiveLiteralSources.size) return plan;

  // Finite implication lowering reconstructs stored terminals from the coarse source.
  // Preserve that route for cyclic forwarding components it already handles.
  const implications = findProgramImplicationRoutes(source);
  const implicationRegions = new Set(
    source.regions.flatMap((region) =>
      region.members.some(({ definition }) => recursiveLiteralSources.has(definition)) &&
      region.members.every(({ definition }) => implications.has(definition))
        ? [region.id]
        : [],
    ),
  );
  return implicationRegions.size ? buildArgumentViews(source, implicationRegions) : plan;
}

/** Clone the reachable invocation shapes and rebuild their fixedpoint membership. */
function buildArgumentViews(
  source: SemanticPlan,
  implicationRegions?: ReadonlySet<string>,
): SemanticPlan {
  if (!source.presentation || source.typeSpecialization || source.recursionAnalysis) return source;
  const sourceDefinitions = new Map(source.definitions.map((d) => [d.id, d]));
  const sourceGoals = new Map(source.goals.map((g) => [g.id, g]));
  const sourceVariables = new Map(source.variables.map((v) => [v.id, v]));
  const literals = new Map(source.literals.map((l) => [l.id, groundType(l.value)]));
  const literalValues = new Map(
    source.literals.map((literal) => [literal.id, stringifyValues(literal.value)]),
  );
  const canonicalLiterals = new Map(
    source.literals.map((literal) => [literalValues.get(literal.id)!, literal.id]),
  );
  // Ordering diagnostics must still observe operands on the unrestricted path.
  const literalViews = !source.goals.some(
    (goal) => goal.kind === "compare" && comparisonMayRejectIdentity(source, goal),
  );
  // An internal literal call can change the demand around a recursive component.
  // Variable-only components can share their type views across all literal callers.
  const literalRegions = new Set<string>();
  if (literalViews)
    for (const definition of source.definitions) {
      if (
        definition.region === null ||
        literalRegions.has(definition.region) ||
        implicationRegions?.has(definition.region)
      )
        continue;
      if (
        definition.clauses.some((clause) =>
          relationGoals(sourceGoals, clause.goal).some(
            (call) =>
              sourceDefinitions.get(call.reference.definition)?.region === definition.region &&
              call.arguments.some((term) => term.kind === "policy-literal"),
          ),
        )
      )
        literalRegions.add(definition.region);
    }
  const slots = new Map(source.parameters.map((s) => [s.id, s.type]));
  const provenance = new Map(source.provenance.map((p) => [p.node, p]));
  const presentations = new Map(source.presentation.definitions.map((d) => [d.definition, d]));
  const sourceNodes = new Map(source.presentation.nodes.map((n) => [n.goal, n]));
  const views = new Map<string, View>();
  const queue: View[] = [];
  const scopes = source.scopes.filter((s) => s.id === "scope:query");
  const variables = source.variables.filter((v) => v.scope === "scope:query");
  const goals: Goal[] = [];
  const origins: SemanticPlan["provenance"][number][] = [];
  const nodes: SourceNode[] = [];
  const displays: NonNullable<SemanticPlan["presentation"]>["definitions"][number][] = [];
  const synthesized: NonNullable<SemanticPlan["presentation"]>["synthesized"][number][] = [];
  let pruned = false;
  let exhausted = false;
  const typeOf = (term: SemanticTerm, environment: ReadonlyMap<string, TermType>): TermType =>
    term.kind === "variable"
      ? (environment.get(term.variable) ?? sourceVariables.get(term.variable)?.type ?? ANY)
      : term.kind === "policy-literal"
        ? (literals.get(term.literal) ?? ANY)
        : (slots.get(term.slot) ?? ANY);
  const literalOf = (
    term: SemanticTerm,
    environment: ReadonlyMap<string, string>,
  ): string | null => {
    if (!literalViews) return null;
    if (term.kind === "variable") return environment.get(term.variable) ?? null;
    return term.kind === "policy-literal"
      ? canonicalLiterals.get(literalValues.get(term.literal)!)!
      : null;
  };
  const view = (
    definition: string,
    arguments_: readonly TermType[],
    literals: readonly (string | null)[],
  ): View | undefined => {
    const original = sourceDefinitions.get(definition);
    if (!original) {
      exhausted = true;
      return undefined;
    }
    const demand =
      original.region !== null && !literalRegions.has(original.region)
        ? literals.map(() => null)
        : literals;
    // Cache the complete invocation before cloning its calls. Recursive callers with
    // the same types and literals share a view. Unknown positions stay unrestricted.
    const key = stringifyValues([definition, arguments_, demand]);
    const old = views.get(key);
    if (old) return old;
    if (views.size >= MAX_VIEWS) {
      exhausted = true;
      return undefined;
    }
    const id = `typed:${views.size}:${definition}`;
    const scope = `scope:${id}`;
    const formals = original.formals.map((_, i) => `${scope}:arg${i}`);
    scopes.push({ id: scope, parent: null, variables: formals, captures: [] });
    variables.push(...formals.map((id) => ({ id, scope, type: ANY })));
    const result: View = {
      source: original,
      arguments: arguments_,
      literals: demand,
      definition: {
        ...original,
        id,
        scope,
        formals,
        clauses: [],
        region: null,
        typeRestriction: {
          sourceDefinition: definition,
          arguments: arguments_,
          ...(demand.some((literal) => literal !== null) ? { literals: demand } : {}),
        },
      },
    };
    views.set(key, result);
    queue.push(result);
    return result;
  };
  const root = sourceGoals.get(source.root);
  if (!root || root.kind !== "relation") return source;
  const rootView = view(
    root.reference.definition,
    root.arguments.map((t) => typeOf(t, new Map())),
    root.arguments.map((t) => literalOf(t, new Map())),
  );
  if (!rootView) return source;

  for (let cursor = 0; cursor < queue.length && !exhausted; cursor++) {
    const owner = queue[cursor];
    const rename = (id: string) => id + ":" + owner.definition.id;
    const term = <T extends SemanticTerm | SourceTerm>(value: T): T =>
      value.kind === "variable" ? { ...value, variable: rename(value.variable) } : value;
    const clauses: Clause[] = [];
    const clauseDisplays: ClausePresentation[] = [];
    for (const clause of owner.source.clauses) {
      const environment = new Map(source.variables.map((v) => [v.id, v.type]));
      const literalEnvironment = new Map<string, string>();
      let compatible = true;
      const intersect = (value: SemanticTerm, restriction: TermType): boolean => {
        const known = typeOf(value, environment);
        if (known.kind !== "any" && restriction.kind !== "any" && !sameTermType(known, restriction))
          return false;
        if (value.kind === "variable" && known.kind === "any" && restriction.kind !== "any")
          environment.set(value.variable, restriction);
        return true;
      };
      clause.head.forEach((head, i) => {
        compatible = intersect(head, owner.arguments[i]) && compatible;
        const demanded = owner.literals[i];
        if (demanded === null) return;
        const known = literalOf(head, literalEnvironment);
        if (known !== null && known !== demanded) compatible = false;
        if (head.kind === "variable") literalEnvironment.set(head.variable, demanded);
      });
      // Equality constrains successful conjunctions. OR and negation do not export their branch assumptions.
      const equalities: Extract<Goal, { kind: "equal" }>[] = [];
      const constrain = (id: string): void => {
        const goal = sourceGoals.get(id)!;
        if (goal.kind === "and") goal.goals.forEach(constrain);
        else if (goal.kind === "type") compatible = intersect(goal.term, goal.type) && compatible;
        else if (goal.kind === "equal") equalities.push(goal);
      };
      constrain(clause.goal);
      for (let round = 0; round <= equalities.length; round++)
        for (const equality of equalities) {
          const left = typeOf(equality.left, environment),
            right = typeOf(equality.right, environment);
          compatible =
            intersect(equality.left, right) && intersect(equality.right, left) && compatible;
        }
      if (!compatible) {
        pruned = true;
        continue;
      }
      const ownedScopes = new Set<string>([clause.scope]);
      for (const scope of source.scopes)
        if (scope.parent && ownedScopes.has(scope.parent)) ownedScopes.add(scope.id);
      scopes.push(
        ...source.scopes
          .filter((s) => ownedScopes.has(s.id))
          .map((s) => ({
            ...s,
            id: rename(s.id),
            parent: s.parent === null ? null : rename(s.parent),
            variables: s.variables.map(rename),
            captures: s.captures.map(rename),
          })),
      );
      variables.push(
        ...source.variables
          .filter((v) => ownedScopes.has(v.scope))
          .map((v) => ({ ...v, id: rename(v.id), scope: rename(v.scope) })),
      );
      const cloned = new Map<string, Goal>();
      const clone = (id: string): string => {
        if (cloned.has(id)) return rename(id);
        if (goals.length >= MAX_GOALS) {
          exhausted = true;
          return id;
        }
        const goal = sourceGoals.get(id)!;
        let result: Goal;
        const base = { ...goal, id: rename(id), scope: rename(goal.scope) };
        if (goal.kind === "relation") {
          const target = view(
            goal.reference.definition,
            goal.arguments.map((t) => typeOf(t, environment)),
            goal.arguments.map((t) => literalOf(t, literalEnvironment)),
          );
          if (!target) return id;
          result = {
            ...base,
            kind: "relation",
            arguments: goal.arguments.map(term),
            reference: { ...goal.reference, definition: target.definition.id, demand: null },
          };
        } else if (goal.kind === "and")
          result = { ...base, kind: "and", goals: goal.goals.map(clone) };
        else if (goal.kind === "or")
          result = {
            ...base,
            kind: "or",
            branches: goal.branches.map((b) => ({
              ...b,
              goal: clone(b.goal),
              scope: rename(b.scope),
              exports: b.exports.map((e) => ({ target: rename(e.target), value: term(e.value) })),
            })),
          };
        else if (goal.kind === "not") {
          const child = clone(goal.goal);
          const byId = new Map(goals.map((g) => [g.id, g]));
          result = {
            ...base,
            kind: "not",
            goal: child,
            innerScope: rename(goal.innerScope),
            requiredBindings: goal.requiredBindings.map(rename),
            completedDependencies: relationGoals(byId, child).map((g) => g.reference),
          };
        } else if (goal.kind === "type")
          result = { ...base, kind: "type", term: term(goal.term), type: goal.type };
        else if (goal.kind === "equal")
          result = { ...base, kind: "equal", left: term(goal.left), right: term(goal.right) };
        else if (goal.kind === "compare")
          result = {
            ...base,
            kind: "compare",
            operator: goal.operator,
            left: term(goal.left),
            right: term(goal.right),
            requiredBindings: goal.requiredBindings.map(rename),
            semantics: goal.semantics,
          };
        else result = { ...base, kind: goal.kind };
        cloned.set(id, result);
        goals.push(result);
        const origin = provenance.get(id);
        if (origin)
          origins.push({
            ...origin,
            node: rename(id),
            clause: origin.clause === null ? null : rename(origin.clause),
          });
        const display = sourceNodes.get(id);
        if (display) {
          const common = {
            ...display,
            id: rename(display.id),
            goal: rename(display.goal),
            clause: display.clause === null ? null : rename(display.clause),
            scope: rename(display.scope),
          };
          if (display.kind === "call" && result.kind === "relation")
            nodes.push({
              ...common,
              kind: "call",
              definition: result.reference.definition,
              arguments: display.arguments.map(term),
              recipe: display.recipe,
            });
          else if (display.kind === "comparison")
            nodes.push({
              ...common,
              kind: "comparison",
              operator: display.operator,
              left: term(display.left),
              right: term(display.right),
              recipe: display.recipe,
            });
          else if (display.kind === "and" || display.kind === "or")
            nodes.push({
              ...common,
              kind: display.kind,
              children: display.children.map(rename),
              recipe: display.recipe,
            });
          else if (display.kind === "not")
            nodes.push({
              ...common,
              kind: "not",
              child: rename(display.child),
              recipe: display.recipe,
            });
          else if (display.kind === "unit")
            nodes.push({ ...common, kind: "unit", recipe: display.recipe });
        }
        return result.id;
      };
      clauses.push({
        ...clause,
        id: rename(clause.id),
        scope: rename(clause.scope),
        head: clause.head.map(term),
        goal: clone(clause.goal),
        sourceVariables: clause.sourceVariables.map((v) => ({
          ...v,
          variable: rename(v.variable),
        })),
      });
      const display = presentations
        .get(owner.source.id)
        ?.clauses.find((c) => c.clause === clause.id);
      if (!display) {
        exhausted = true;
        break;
      }
      clauseDisplays.push({
        ...display,
        clause: rename(display.clause),
        head: display.head.map(term),
        body: rename(display.body),
        displayBindings: display.displayBindings.map((b) => ({
          ...b,
          variable: rename(b.variable),
        })),
      });
      synthesized.push(
        ...source.presentation.synthesized
          .filter((s) => s.clause === clause.id)
          .map((s) => ({ ...s, goal: rename(s.goal), clause: rename(s.clause) })),
      );
    }
    owner.definition = { ...owner.definition, clauses };
    displays.push(definitionPresentation(owner.definition.id, clauseDisplays));
  }
  if (exhausted || !pruned) return source;
  const queryGoal: Goal = {
    ...root,
    reference: { ...root.reference, definition: rootView.definition.id, demand: null },
  };
  goals.push(queryGoal);
  origins.push(provenance.get(root.id)!);
  nodes.push({
    ...sourceNodes.get(root.id)!,
    kind: "call",
    definition: rootView.definition.id,
    arguments: source.presentation.query.arguments,
    recipe: "relation-call-v1",
  });
  const definitions = queue.map((v) => v.definition);
  // Fixedpoint membership follows the specialized calls, including literal slices
  // that still form a cycle after incompatible clauses have been removed.
  const regions = assignRegions(definitions, goals, source.specializationKey);
  return refineTypedSourceLiterals({
    ...source,
    scopes,
    variables,
    goals,
    definitions,
    regions,
    provenance: origins,
    demands: [],
    typeSpecialization: { strategy: "argument-types-v1", source },
    presentation: { ...source.presentation, nodes, definitions: displays, synthesized },
  });
}

function assignRegions(
  definitions: RelationDefinition[],
  goals: readonly Goal[],
  specialization: string,
): FixedpointRegion[] {
  const byGoal = new Map(goals.map((g) => [g.id, g]));
  /** Retain both polarities when a completed relation is used positively and negatively. */
  const signedCalls = (
    id: string,
    negative = false,
  ): { definition: string; polarity: "positive" | "negative" }[] => {
    const goal = byGoal.get(id)!;
    if (goal.kind === "relation")
      return [
        { definition: goal.reference.definition, polarity: negative ? "negative" : "positive" },
      ];
    if (goal.kind === "not") return signedCalls(goal.goal, true);
    if (goal.kind === "and") return goal.goals.flatMap((child) => signedCalls(child, negative));
    if (goal.kind === "or")
      return goal.branches.flatMap((branch) => signedCalls(branch.goal, negative));
    return [];
  };
  const edges = new Map(
    definitions.map((d) => [
      d.id,
      new Set(
        d.clauses.flatMap((c) => relationGoals(byGoal, c.goal).map((g) => g.reference.definition)),
      ),
    ]),
  );
  const components = detectSCCs({ predicates: new Set(edges.keys()), edges });
  const byDefinition = new Map(definitions.map((d) => [d.id, d]));
  const regions: FixedpointRegion[] = [];
  for (const component of components) {
    const id = component.isRecursive ? `region:typed:${regions.length}` : null;
    for (const member of component.predicates) {
      const index = definitions.findIndex((d) => d.id === member);
      definitions[index] = { ...definitions[index], region: id };
    }
    if (id === null) continue;
    const members = component.predicates;
    const stratum = byDefinition.get([...members][0])!.stratum;
    regions.push({
      id,
      stratum,
      semantics: "least-fixedpoint-typed-set",
      members: [...members].map((member) => {
        const definition = byDefinition.get(member)!;
        const steps = new Set(
          definition.clauses
            .filter((c) =>
              relationGoals(byGoal, c.goal).some((g) => members.has(g.reference.definition)),
            )
            .map((c) => c.id),
        );
        return {
          definition: member,
          seedClauses: definition.clauses.filter((c) => !steps.has(c.id)).map((c) => c.id),
          stepClauses: [...steps],
          tupleKeyPositions: definition.formals.map((_, i) => i),
        };
      }),
      externalDependencies: [
        ...new Map(
          [...members]
            .flatMap((member) =>
              byDefinition.get(member)!.clauses.flatMap((clause) => signedCalls(clause.goal)),
            )
            .filter((call) => !members.has(call.definition))
            .map((call) => [stringifyValues(call), call]),
        ).values(),
      ].map((call) => ({
        reference: { definition: call.definition, specialization, demand: null },
        polarity: call.polarity,
        stratum: byDefinition.get(call.definition)!.stratum,
      })),
    });
  }
  return regions;
}
