import type { SemanticPlan } from "@useverdict/engine/internal";
import { textValue } from "./columns.js";
import { identifier, typeTag } from "./config.js";
import { groundTag, mappedSources } from "./fact-sources.js";
import { mappedTextGraph, sameVariable } from "./mapped-reachability.js";
import type { PostgresRenderer } from "./sql.js";

/** Identify a fixed native text graph and retain its original route descriptors. */
export function describeMappedProofDomain(
  plan: SemanticPlan,
  sources: PostgresRenderer["sources"],
  contextFacts: PostgresRenderer["contextFacts"],
) {
  const analysis = plan.authorizationReachability;
  if (plan.result.kind !== "proof" || !analysis || contextFacts.length) return undefined;
  const { source, candidates } = analysis;
  const goals = new Map(source.goals.map((goal) => [goal.id, goal]));
  const definitions = new Map(source.definitions.map((definition) => [definition.id, definition]));
  const root = goals.get(source.root);
  if (root?.kind !== "relation" || (root.arguments.length !== 2 && root.arguments.length !== 3))
    return undefined;
  const definition = definitions.get(root.reference.definition);
  if (!definition || mappedSources(definition, sources).length) return undefined;

  let target = definition;
  let actionLiteral: string | undefined;
  let forwarding: string | undefined;
  if (root.arguments.length === 3) {
    if (definition.region !== null || definition.clauses.length !== 1) return undefined;
    const [clause] = definition.clauses;
    const [actor, action, node] = clause.head;
    const body = goals.get(clause.goal);
    if (
      action?.kind !== "policy-literal" ||
      body?.kind !== "relation" ||
      body.arguments.length !== 2 ||
      sameVariable(actor, node) ||
      !sameVariable(body.arguments[0], actor) ||
      !sameVariable(body.arguments[1], node)
    )
      return undefined;
    const forwarded = definitions.get(body.reference.definition);
    if (!forwarded || mappedSources(forwarded, sources).length) return undefined;
    target = forwarded;
    actionLiteral = action.literal;
    forwarding = clause.id;
  }
  if (target.region === null) return undefined;

  const slots = root.arguments.map((argument) =>
    argument.kind === "query-slot"
      ? source.parameters.find((slot) => slot.id === argument.slot)
      : undefined,
  );
  if (!slots.every((slot) => slot !== undefined)) return undefined;
  const action = source.literals.find(({ id }) => id === actionLiteral);
  if (actionLiteral !== undefined) {
    if (!action || groundTag(action.value) !== "string" || typeTag(slots[1].type) !== "string")
      return undefined;
  }
  const nodePosition = root.arguments.length - 1;
  const graph = mappedTextGraph(
    candidates,
    target,
    definitions,
    goals,
    sources,
    typeTag(slots[0].type),
    typeTag(slots[nodePosition].type),
  );
  if (!graph || graph.grants.includes(graph.edges)) return undefined;

  const graphSource = candidates.find(
    (candidate) => candidate.definition === target.id && candidate.kind === "recognized",
  );
  if (!graphSource || graphSource.kind !== "recognized") return undefined;
  const terminals = graphSource.terminals.filter((terminal) => terminal.kind === "clause");
  return {
    nodePosition,
    slots,
    action,
    definition,
    target,
    forwarding,
    graph,
    graphSource,
    terminals,
  };
}

/**
 * Admit a fixed mapped proof through tuple-only reachability. Restrict the
 * original route renderer to the same ancestor and actor domain.
 */
export function prepareMappedProofDomain(
  domain: NonNullable<ReturnType<typeof describeMappedProofDomain>>,
  renderer: PostgresRenderer,
): string {
  const { nodePosition, slots, action, graph } = domain;
  const queryValue = (position: number) =>
    textValue(renderer.expression({ kind: "query-slot", slot: slots[position].id }, new Map()));
  const actor = queryValue(0);
  const node = queryValue(nodePosition);
  let seed = `SELECT ${node} COLLATE "C"`;
  if (action) {
    const requested = queryValue(1);
    const literal = textValue(
      renderer.expression({ kind: "policy-literal", literal: action.id }, new Map()),
    );
    seed += ` WHERE ${requested} COLLATE "C" = ${literal}`;
  }

  const { edges, grants } = graph;
  const column = (name: string) => `s.${identifier(name)} COLLATE "C"`;
  const table = (mapping: typeof edges) =>
    `${identifier(mapping.schema)}.${identifier(mapping.table)}`;
  const nodes = '"__verdict_pg_proof_nodes"';
  const admitted = '"__verdict_pg_proof_admitted"';
  const parent = column(edges.terms[1].column);
  const child = column(edges.terms[0].column);
  renderer.ctes.push(
    `${nodes}(node) AS (${seed} UNION SELECT ${parent} FROM ${nodes} AS w JOIN ${table(edges)} AS s ON ${child} = w.node WHERE ${parent} IS NOT NULL)`,
    `${admitted} AS (SELECT 1 FROM ${nodes} AS w WHERE ${grants
      .map(
        (grant) =>
          `EXISTS (SELECT 1 FROM ${table(grant)} AS s WHERE ${column(grant.terms[0].column)} = ${actor} AND ${column(grant.terms[1].column)} = w.node)`,
      )
      .join(" OR ")} LIMIT 1)`,
  );
  const membership = `SELECT 1 FROM ${admitted}`;
  const inDomain = (value: string) => `${value} IN (SELECT node FROM ${nodes})`;
  renderer.proofSourceFilters.set(edges, [
    `EXISTS (${membership})`,
    inDomain(child),
    inDomain(parent),
  ]);
  for (const grant of grants) {
    renderer.proofSourceFilters.set(grant, [
      `EXISTS (${membership})`,
      `${column(grant.terms[0].column)} = ${actor}`,
      inDomain(column(grant.terms[1].column)),
    ]);
  }
  return membership;
}
