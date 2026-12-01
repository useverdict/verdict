import { recognizeAuthorizationReachability } from "@useverdict/engine/internal";
import type { ParameterReference, SemanticPlan } from "@useverdict/engine/internal";
import { identifier, typeTag } from "./config.js";
import type { PostgresFactSource } from "./config.js";
import { groundTag, mappedSources, matchesContextFact } from "./fact-sources.js";
import type { ContextFact } from "./fact-sources.js";
import { tagLiteral } from "./mapped-forwarding.js";
import {
  authorizationWalk,
  guardedBody,
  mappedTextGraph,
  mappedTextSource,
  sameVariable,
} from "./mapped-reachability.js";

/**
 * Lower a single mapped authorization graph to distinct resource keys.
 * @param plan The verified Bindings plan.
 * @param catalog Physical mappings available to the request.
 * @param context Captured facts, which may supply a finite candidate domain.
 * @returns The native walk and origin bindings, when every input is represented.
 */
export function renderMappedCollection(
  plan: SemanticPlan,
  catalog: readonly PostgresFactSource[],
  context: readonly ContextFact[],
) {
  const analysis = plan.authorizationReachability;
  if (plan.result.kind !== "bindings" || !analysis || plan.specialization.assumptions.length)
    return undefined;
  const { source } = analysis;
  const goals = new Map(source.goals.map((goal) => [goal.id, goal]));
  const definitions = new Map(source.definitions.map((definition) => [definition.id, definition]));
  const root = goals.get(source.root);
  if (root?.kind !== "relation" || root.arguments.length !== 3 || plan.result.outputs.length !== 1)
    return undefined;
  const [actor, action, resource] = root.arguments;
  const [output] = plan.result.outputs;
  if (
    actor.kind !== "query-slot" ||
    action.kind !== "query-slot" ||
    !sameVariable(output.value, resource) ||
    output.type.kind !== "identity"
  )
    return undefined;

  const actorSlot = source.parameters.find(({ id }) => id === actor.slot);
  const actionSlot = source.parameters.find(({ id }) => id === action.slot);
  if (!actorSlot || !actionSlot || typeTag(actionSlot.type) !== "string") return undefined;
  const actorTag = typeTag(actorSlot.type);
  const nodeTag = typeTag(output.type);
  let call = root;
  let candidate: string | undefined;
  if (context.length) {
    const wrapper = definitions.get(root.reference.definition);
    if (
      !wrapper ||
      wrapper.region !== null ||
      wrapper.clauses.length !== 1 ||
      mappedSources(wrapper, catalog).length
    )
      return undefined;
    const [rule] = wrapper.clauses;
    const body = goals.get(rule.goal);
    if (body?.kind !== "and" || body.goals.length !== 2) return undefined;
    const domain = goals.get(body.goals[0]);
    if (domain?.kind !== "relation") return undefined;
    candidate = domain.reference.definition;
    const definition = definitions.get(candidate);
    if (
      !definition ||
      definition.clauses.length ||
      definition.region !== null ||
      mappedSources(definition, catalog).length ||
      !context.every(
        (fact) => matchesContextFact(definition, fact) && groundTag(fact.terms[0]) === nodeTag,
      )
    )
      return undefined;
    const guarded = guardedBody(goals, rule.goal, rule.head[2], candidate);
    if (
      guarded?.kind !== "relation" ||
      guarded.arguments.length !== rule.head.length ||
      !guarded.arguments.every((arg, i) => sameVariable(arg, rule.head[i])) ||
      !rule.head.every((arg) => arg.kind === "variable") ||
      new Set(rule.head.map(({ variable }) => variable)).size !== rule.head.length
    )
      return undefined;
    call = guarded;
  }
  const authorization = authorizationWalk(source, call, definitions, goals, catalog, candidate);
  if (!authorization || mappedSources(authorization.target, catalog).length) return undefined;
  const { target, denial } = authorization;
  const blocked = mappedTextSource(definitions.get(denial.call.reference.definition), catalog, [
    actorTag,
    nodeTag,
  ]);
  if (!blocked) return undefined;
  const { candidates } = recognizeAuthorizationReachability(source, true);
  const graph = mappedTextGraph(candidates, target, definitions, goals, catalog, actorTag, nodeTag);
  if (!graph) return undefined;
  const { edges, grants } = graph;

  const parameters: ParameterReference<"text">[] = [
    { kind: "query-slot", querySlot: actorSlot.id, type: actorSlot.type, encodedComponent: "text" },
    {
      kind: "query-slot",
      querySlot: actionSlot.id,
      type: actionSlot.type,
      encodedComponent: "text",
    },
    { kind: "policy-literal", policyLiteral: denial.allowAction, encodedComponent: "text" },
    { kind: "policy-literal", policyLiteral: denial.denyAction, encodedComponent: "text" },
  ];
  const table = (mapping: PostgresFactSource) =>
    `${identifier(mapping.schema)}.${identifier(mapping.table)}`;
  const column = (mapping: PostgresFactSource, index: number) =>
    `s.${identifier(mapping.terms[index].column)}`;
  const actorMatches = (mapping: PostgresFactSource) =>
    `${column(mapping, 0)} COLLATE "C" = $1::text`;
  const guard = '$2::text COLLATE "C" = $3::text';
  const denied = (resource: string) =>
    `NOT EXISTS (SELECT 1 FROM ${table(blocked)} AS s WHERE $2::text COLLATE "C" = $4::text AND ${actorMatches(blocked)} AND ${column(blocked, 1)} COLLATE "C" = ${resource})`;
  const projection = (resource: string) =>
    `${tagLiteral(nodeTag)} AS t0_tag, ${resource} AS t0_value`;
  const from = candidate ? 0 : 1;
  const to = candidate ? 1 : 0;
  const step = `SELECT ${candidate ? "path.candidate, " : ""}${column(edges, to)} COLLATE "C" FROM verdict_walk AS path JOIN ${table(edges)} AS s ON ${column(edges, from)} COLLATE "C" = path.node WHERE ${column(edges, to)} IS NOT NULL`;
  if (!candidate) {
    const seeds = grants.map(
      (grant) =>
        `SELECT ${column(grant, 1)} COLLATE "C" FROM ${table(grant)} AS s WHERE ${guard} AND ${actorMatches(grant)} AND ${column(grant, 1)} IS NOT NULL`,
    );
    const sql = `WITH RECURSIVE verdict_walk(node) AS (${[...seeds, step].join(" UNION ")}) SELECT ${projection("path.node")} FROM verdict_walk AS path WHERE ${denied("path.node")}`;
    return { sql, parameters };
  }
  const values = context.map((_, factIndex) => {
    parameters.push({
      kind: "context-term",
      factIndex,
      argumentPosition: 0,
      encodedComponent: "text",
    });
    return `($${parameters.length}::text COLLATE "C")`;
  });
  const exists = grants.map(
    (grant) =>
      `EXISTS (SELECT 1 FROM ${table(grant)} AS s WHERE ${actorMatches(grant)} AND ${column(grant, 1)} COLLATE "C" = path.node)`,
  );
  const sql = `WITH RECURSIVE filter_candidates(node) AS (VALUES ${values.join(", ")}), verdict_walk(candidate, node) AS (SELECT node, node FROM filter_candidates WHERE ${guard} UNION ${step}) SELECT DISTINCT ${projection("path.candidate")} FROM verdict_walk AS path WHERE (${exists.join(" OR ")}) AND ${denied("path.candidate")}`;
  return { sql, parameters };
}
