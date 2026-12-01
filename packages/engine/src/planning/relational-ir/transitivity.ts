import type { FixedpointRegion, Goal, SemanticPlan, SemanticTerm } from "../goal-ir/types.js";

/** Indexes one plan to recognize fixed-seed binary composition without repeated whole-plan scans. */
export function createTransitivityRecognizer(
  plan: SemanticPlan,
): (
  region: FixedpointRegion,
) =>
  | { definition: string; stepClause: string; seedClauses: readonly string[]; seedGoal: string }
  | undefined {
  const definitions = new Map(plan.definitions.map((d) => [d.id, d]));
  const goals = new Map(plan.goals.map((g) => [g.id, g]));
  const scopes = new Map(plan.scopes.map((scope) => [scope.id, scope]));
  const variables = new Map(plan.variables.map((variable) => [variable.id, variable]));
  const demands = new Map(plan.demands.map((demand) => [demand.id, demand]));
  return (region) => {
    if (region.semantics !== "least-fixedpoint-typed-set" || region.members.length !== 1)
      return undefined;
    const member = region.members[0];
    const definition = definitions.get(member.definition);
    if (
      !definition ||
      definition.region !== region.id ||
      definition.predicate.arity !== 2 ||
      definition.formals.length !== 2 ||
      definition.edb === "unresolved" ||
      member.tupleKeyPositions.length !== 2 ||
      member.tupleKeyPositions[0] !== 0 ||
      member.tupleKeyPositions[1] !== 1 ||
      member.stepClauses.length !== 1
    )
      return undefined;
    const inventory = [...member.seedClauses, ...member.stepClauses];
    const clauseIds = new Set(inventory);
    if (
      clauseIds.size !== inventory.length ||
      inventory.length !== definition.clauses.length ||
      definition.clauses.some((clause) => !clauseIds.has(clause.id))
    )
      return undefined;
    const step = definition.clauses.find((clause) => clause.id === member.stepClauses[0])!;
    const compatible = (g: Extract<Goal, { kind: "relation" }>): boolean => {
      if (g.reference.specialization !== plan.specializationKey) return false;
      if (g.reference.demand === null) return true;
      const demand = demands.get(g.reference.demand);
      return (
        demand?.definition === g.reference.definition &&
        demand.specialization === plan.specializationKey
      );
    };
    const variable = (term: SemanticTerm | undefined): string | undefined =>
      term?.kind === "variable" ? term.variable : undefined;
    const body = goals.get(step.goal);
    if (
      body?.kind !== "and" ||
      body.goals.length !== 2 ||
      scopes.get(step.scope)?.captures.length !== 0
    )
      return undefined;
    const calls = body.goals.map((id) => goals.get(id));
    if (
      calls.some(
        (g) =>
          g?.kind !== "relation" ||
          g.scope !== step.scope ||
          g.reference.definition !== definition.id ||
          g.arguments.length !== 2 ||
          !compatible(g),
      )
    )
      return undefined;
    const relations = calls as Extract<Goal, { kind: "relation" }>[];
    const x = variable(step.head[0]),
      z = variable(step.head[1]);
    if (!x || !z || x === z) return undefined;
    const left = relations.find((g) => variable(g.arguments[0]) === x);
    const right = relations.find((g) => variable(g.arguments[1]) === z);
    const y = variable(left?.arguments[1]);
    if (
      !left ||
      !right ||
      left === right ||
      !y ||
      y === x ||
      y === z ||
      variable(right.arguments[0]) !== y ||
      [x, y, z].some(
        (id) => variables.get(id)?.type.kind !== "any" || variables.get(id)?.scope !== step.scope,
      )
    )
      return undefined;

    const completed = new Set<string>(),
      visiting = new Set<string>();
    /** Seeds must finish without this or any other recursive region, including indirect feedback. */
    function independent(id: string): boolean {
      if (completed.has(id)) return true;
      const d = definitions.get(id);
      if (!d || d.region !== null || d.edb === "unresolved" || visiting.has(id)) return false;
      visiting.add(id);
      const valid = d.clauses.every(
        (clause) =>
          clause.head.every((term) => term.kind !== "query-slot") && fixedGoal(clause.goal),
      );
      visiting.delete(id);
      if (valid) completed.add(id);
      return valid;
    }
    /** Retains supported nonrecursive goal semantics while ruling out query-dependent seed input. */
    function fixedGoal(id: string): boolean {
      const g = goals.get(id);
      if (!g || scopes.get(g.scope)?.captures.length !== 0) return false;
      const fixed = (term: SemanticTerm) => term.kind !== "query-slot";
      switch (g.kind) {
        case "relation":
          return compatible(g) && g.arguments.every(fixed) && independent(g.reference.definition);
        case "and":
          return g.goals.every(fixedGoal);
        case "or":
          return g.branches.every(
            (branch) => branch.exports.every((e) => fixed(e.value)) && fixedGoal(branch.goal),
          );
        case "not":
          return fixedGoal(g.goal);
        case "equal":
        case "compare":
          return fixed(g.left) && fixed(g.right);
        case "type":
          return fixed(g.term);
        default:
          return true;
      }
    }
    const seedClauses = new Set(member.seedClauses);
    if (
      definition.clauses.some(
        (clause) =>
          seedClauses.has(clause.id) &&
          (clause.head.some((term) => term.kind === "query-slot") || !fixedGoal(clause.goal)),
      )
    )
      return undefined;
    return {
      definition: definition.id,
      stepClause: step.id,
      seedClauses: member.seedClauses,
      seedGoal: right.id,
    };
  };
}
