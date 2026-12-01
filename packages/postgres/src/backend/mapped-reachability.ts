import type { ParameterReference, SemanticPlan } from "@useverdict/engine/internal";
import { identifier, typeTag } from "./config.js";
import type { PostgresFactSource } from "./config.js";
import { groundTag, mappedSources } from "./fact-sources.js";
import { followForwarding } from "./mapped-forwarding.js";

type Term = SemanticPlan["specialization"]["arguments"][number];
type Definition = SemanticPlan["definitions"][number];
type Goal = SemanticPlan["goals"][number];
type PolicyLiteral = SemanticPlan["literals"][number];
type RelationGoal = Extract<Goal, { kind: "relation" }>;
type Denial = {
  readonly call: RelationGoal;
  readonly allowAction: PolicyLiteral;
  readonly denyAction: PolicyLiteral;
};

/**
 * Use a native text walk when the verified reachability descriptor reduces to
 * a mapped edge and independently mapped, actor-specific grant probes.
 */
export function renderMappedReachability(
  plan: SemanticPlan,
  catalog: readonly PostgresFactSource[],
) {
  const analysis = plan.authorizationReachability;
  if (plan.result.kind !== "check" || !analysis || plan.specialization.assumptions.length)
    return undefined;
  const { source } = analysis;
  const goals = new Map(source.goals.map((goal) => [goal.id, goal]));
  const root = goals.get(source.root);
  if (root?.kind !== "relation") return undefined;
  const definitions = new Map(source.definitions.map((definition) => [definition.id, definition]));
  const fixed =
    root.arguments.length === 2
      ? followForwarding(source, catalog, root.reference.definition, 2)
      : undefined;
  const authorization =
    !fixed && root.arguments.length === 3
      ? authorizationWalk(source, root, definitions, goals, catalog)
      : undefined;
  const target = fixed?.definition ?? authorization?.target;
  if (!target || !target.region || mappedSources(target, catalog).length) return undefined;
  const slots = root.arguments.map((_, position) =>
    source.parameters.find((slot) => slot.argumentPosition === position),
  );
  if (!slots.every((slot) => slot !== undefined)) return undefined;
  const actorPosition = fixed ? fixed.positions.indexOf(0) : 0;
  const nodePosition = fixed ? fixed.positions.indexOf(1) : 2;
  const actorTag = typeTag(slots[actorPosition].type);
  const nodeTag = typeTag(slots[nodePosition].type);

  const graph = mappedTextGraph(
    analysis.candidates,
    target,
    definitions,
    goals,
    catalog,
    actorTag,
    nodeTag,
  );
  if (!graph) return undefined;
  const { edges, grants } = graph;

  const table = (mapping: PostgresFactSource) =>
    `${identifier(mapping.schema)}.${identifier(mapping.table)}`;
  const column = (mapping: PostgresFactSource, index: number) =>
    `s.${identifier(mapping.terms[index].column)}`;
  const walk = "verdict_walk";
  const steps = `SELECT ${column(edges, 1)} COLLATE "C" FROM ${walk} AS path JOIN ${table(edges)} AS s ON ${column(edges, 0)} COLLATE "C" = path.node WHERE ${column(edges, 1)} IS NOT NULL`;
  const matches = grants.map(
    (grant) =>
      `EXISTS (SELECT 1 FROM ${table(grant)} AS s WHERE ${column(grant, 0)} COLLATE "C" = $${actorPosition + 1}::text AND ${column(grant, 1)} COLLATE "C" = path.node)`,
  );
  const parameters: ParameterReference<"text">[] = slots.map(({ id, type }) => ({
    kind: "query-slot",
    querySlot: id,
    type,
    encodedComponent: "text",
  }));
  let seed = `SELECT $${nodePosition + 1}::text COLLATE "C"`;
  let predicate = matches.join(" OR ");
  if (authorization) {
    const { denial } = authorization;
    const source = mappedTextSource(definitions.get(denial.call.reference.definition), catalog, [
      actorTag,
      nodeTag,
    ]);
    if (!source || typeTag(slots[1].type) !== "string") return undefined;
    const actionMatch = (policyLiteral: PolicyLiteral) => {
      parameters.push({ kind: "policy-literal", policyLiteral, encodedComponent: "text" });
      return `$2::text COLLATE "C" = $${parameters.length}::text`;
    };
    seed += ` WHERE ${actionMatch(denial.allowAction)}`;
    predicate = `(${predicate}) AND NOT EXISTS (SELECT 1 FROM ${table(source)} AS s WHERE ${actionMatch(denial.denyAction)} AND ${column(source, 0)} COLLATE "C" = $1::text AND ${column(source, 1)} COLLATE "C" = $3::text)`;
  }
  const sql = `WITH RECURSIVE ${walk}(node) AS (${seed} UNION ${steps}) SELECT EXISTS (SELECT 1 FROM ${walk} AS path WHERE ${predicate}) AS result`;
  return { sql, parameters };
}

/** Resolve a verified two-position walk to complete native text edges and grants. */
export function mappedTextGraph(
  candidates: NonNullable<SemanticPlan["authorizationReachability"]>["candidates"],
  target: Definition,
  definitions: ReadonlyMap<string, Definition>,
  goals: ReadonlyMap<string, Goal>,
  catalog: readonly PostgresFactSource[],
  actorTag: string,
  nodeTag: string,
) {
  const candidate = candidates.find((entry) => entry.definition === target.id);
  if (
    candidate?.kind !== "recognized" ||
    candidate.nodePosition !== 1 ||
    candidate.contextPositions.length !== 1 ||
    candidate.contextPositions[0] !== 0 ||
    candidate.edges.length !== 1
  )
    return undefined;
  const [edge] = candidate.edges;
  const directSource = (
    ids: readonly string[],
    terms: readonly Term[],
    tags: readonly string[],
  ): PostgresFactSource | undefined => {
    if (ids.length !== 1) return undefined;
    const goal = goals.get(ids[0]);
    if (
      goal?.kind !== "relation" ||
      goal.arguments.length !== terms.length ||
      !goal.arguments.every((arg, i) => sameVariable(arg, terms[i]))
    )
      return undefined;
    return mappedTextSource(definitions.get(goal.reference.definition), catalog, tags);
  };
  const edges = directSource(edge.goals, [edge.from, edge.to], [nodeTag, nodeTag]);
  if (!edges) return undefined;
  const grants: PostgresFactSource[] = [];
  for (const terminal of candidate.terminals) {
    if (terminal.kind === "stored") {
      if (terminal.definition !== target.id) return undefined;
      continue;
    }
    const mapping = directSource(terminal.goals, terminal.head, [actorTag, nodeTag]);
    if (!mapping) return undefined;
    grants.push(mapping);
  }
  if (!grants.length) return undefined;

  return { edges, grants };
}

/** A native source must provide every position without a hidden derived arm. */
export function mappedTextSource(
  definition: Definition | undefined,
  catalog: readonly PostgresFactSource[],
  tags: readonly string[],
): PostgresFactSource | undefined {
  if (!definition || definition.clauses.length || definition.region !== null) return undefined;
  const mappings = mappedSources(definition, catalog);
  if (mappings.length !== 1) return undefined;
  const [mapping] = mappings;
  if (
    mapping.terms.length !== tags.length ||
    mapping.terms.some(
      (term, i) =>
        term.physicalType !== "text" ||
        term.type.literal !== undefined ||
        typeTag(term.type) !== tags[i],
    )
  )
    return undefined;
  return mapping;
}

/** Recognize a generated authorization root whose allow and deny each forward one literal action. */
export function authorizationWalk(
  plan: SemanticPlan,
  root: RelationGoal,
  definitions: ReadonlyMap<string, Definition>,
  goals: ReadonlyMap<string, Goal>,
  catalog: readonly PostgresFactSource[],
  candidate?: string,
): { target: Definition; denial: Denial } | undefined {
  const rootDefinition = definitions.get(root.reference.definition);
  if (rootDefinition?.predicate.name !== "authorize") return undefined;
  const simpleRule = (definition: Definition | undefined) =>
    definition &&
    definition.clauses.length === 1 &&
    definition.region === null &&
    !mappedSources(definition, catalog).length
      ? definition.clauses[0]
      : undefined;
  const clause = simpleRule(rootDefinition);
  if (
    !clause ||
    !clause.head.every((arg) => arg.kind === "variable") ||
    new Set(clause.head.map(({ variable }) => variable)).size !== 3
  )
    return undefined;
  const body = guardedBody(goals, clause.goal, clause.head[2], candidate);
  if (body?.kind !== "and" || body.goals.length !== 2) return undefined;
  const [positive, negative] = body.goals.map((id) => goals.get(id));
  if (positive?.kind !== "relation" || negative?.kind !== "not") return undefined;
  const not = goals.get(negative.goal);
  if (not?.kind !== "relation") return undefined;
  const forwarded = (call: RelationGoal, predicate: "allow" | "deny") => {
    if (
      call.arguments.length !== 3 ||
      !call.arguments.every((term, i) => sameVariable(term, clause.head[i]))
    )
      return undefined;
    const definition = definitions.get(call.reference.definition);
    if (definition?.predicate.name !== predicate) return undefined;
    const rule = simpleRule(definition);
    if (!rule || rule.head.length !== 3) return undefined;
    const [actor, action, node] = rule.head;
    if (action.kind !== "policy-literal" || sameVariable(actor, node)) return undefined;
    const literal = plan.literals.find(({ id }) => id === action.literal);
    const body = guardedBody(goals, rule.goal, node, candidate);
    if (
      !literal ||
      groundTag(literal.value) !== "string" ||
      body?.kind !== "relation" ||
      body.arguments.length !== 2 ||
      !sameVariable(body.arguments[0], actor) ||
      !sameVariable(body.arguments[1], node)
    )
      return undefined;
    return { call: body, literal };
  };
  const allow = forwarded(positive, "allow");
  const deny = forwarded(not, "deny");
  const target = allow && definitions.get(allow.call.reference.definition);
  if (!allow || !deny || !target) return undefined;
  return {
    target,
    denial: { call: deny.call, allowAction: allow.literal, denyAction: deny.literal },
  };
}

/** Remove exactly one validated finite-domain guard from a bounded rule body. */
export function guardedBody(
  goals: ReadonlyMap<string, Goal>,
  id: string,
  resource: Term,
  candidate?: string,
) {
  const body = goals.get(id);
  if (candidate === undefined) return body;
  if (body?.kind !== "and" || body.goals.length !== 2) return undefined;
  const domain = goals.get(body.goals[0]);
  if (
    domain?.kind !== "relation" ||
    domain.reference.definition !== candidate ||
    domain.arguments.length !== 1 ||
    !sameVariable(domain.arguments[0], resource)
  )
    return undefined;
  return goals.get(body.goals[1]);
}

export function sameVariable(a: Term, b: Term): boolean {
  return a.kind === "variable" && b.kind === "variable" && a.variable === b.variable;
}
