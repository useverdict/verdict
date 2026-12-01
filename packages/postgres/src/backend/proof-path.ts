import { createProofEvidenceDecode, proofRouteExpressions } from "@useverdict/engine/internal";
import type {
  Decode,
  ParameterReference,
  RelationalPlan,
  SupportReference,
} from "@useverdict/engine/internal";
import { stringifyValues } from "@useverdict/values";
import type { PostgresBackendTypes, PostgresCapabilities } from "./backend.js";
import { identifier, typeTag } from "./config.js";
import type { PostgresFactSource } from "./config.js";
import { tagLiteral } from "./mapped-forwarding.js";
import type { describeMappedProofDomain } from "./proof-domain.js";
import { decodeTerm, encodeTermValue } from "./sql.js";

type Domain = NonNullable<ReturnType<typeof describeMappedProofDomain>>;
type Trace = NonNullable<RelationalPlan["checkWithProof"]>;
type Role = "actor" | "node" | "parent" | "action";
type Route = {
  readonly index: number;
  readonly roles: readonly Role[];
  readonly head: number;
  readonly next?: number;
};
type Encoded = readonly [tag: string, value: string];
const utf8 = new TextEncoder();

/**
 * Render one finite mapped witness using a private path transport. Matching
 * source-route recipes turn that path into the existing certified evidence.
 * @param domain The selected native text graph and query origins.
 * @param trace The authority for original proof branches and bindings.
 * @param limits The current statement capability limits.
 * @returns SQL, binding origins, and the original evidence decoder on success.
 */
export function renderMappedProofPath(
  domain: Domain,
  trace: Trace,
  limits: PostgresCapabilities["limits"],
):
  | { sql: string; parameters: ParameterReference<"text">[]; decode: Decode<PostgresBackendTypes> }
  | undefined {
  const {
    slots,
    nodePosition,
    action,
    graph,
    target,
    definition,
    forwarding,
    graphSource,
    terminals,
  } = domain;
  const descriptors = new Map(trace.nodes.map((node) => [node.id, node]));
  const absent = new Set([definition.id, target.id]);
  const key = (reference: SupportReference) => stringifyValues([reference.node, reference.terms]);
  const recipe = (owner: string, clause: string, source?: PostgresFactSource, step = false) => {
    const roles = new Map<string, Role>();
    for (const [index, batch] of trace.batches.entries()) {
      const [head] = batch.claims;
      if (
        !head ||
        descriptors.get(head.node)?.origin !== owner ||
        !batch.claims.some((claim) => {
          const node = descriptors.get(claim.node);
          return node?.origin === clause && node.claim.kind === "rule";
        })
      )
        continue;
      const isWrapper = owner === definition.id && forwarding !== undefined;
      if (
        [
          ...(batch.unlessStored ? [batch.unlessStored] : []),
          ...(batch.unlessStoredAlso ?? []),
        ].some(({ definition }) => !absent.has(definition))
      )
        continue;
      const labels: Role[] = isWrapper ? ["actor", "action", "node"] : ["actor", "node"];
      if (head.terms.length !== labels.length) continue;
      roles.clear();
      head.terms.forEach((term, i) => roles.set(stringifyValues(term), labels[i]));
      if (source) {
        const fact = batch.claims.find((claim) => {
          const template = descriptors.get(claim.node)?.claim;
          return template?.kind === "relation" && template.name === source.predicate;
        });
        if (!fact || fact.terms.length !== 2) continue;
        const [left, right] = fact.terms.map(stringifyValues);
        if (roles.get(left) !== (step ? "node" : "actor")) continue;
        if (step) roles.set(right, "parent");
        else if (roles.get(right) !== "node") continue;
      }
      const claims = new Set(batch.claims.map(key));
      const children = new Map(
        batch.edges
          .map((edge) => edge.child)
          .filter((child) => !claims.has(key(child)))
          .map((child) => [key(child), child]),
      );
      const [child] = children.values();
      if (
        children.size !== (isWrapper || step ? 1 : 0) ||
        (child &&
          (descriptors.get(child.node)?.origin !== target.id ||
            child.terms.length !== 2 ||
            roles.get(stringifyValues(child.terms[0])) !== "actor" ||
            roles.get(stringifyValues(child.terms[1])) !== (step ? "parent" : "node")))
      )
        continue;
      const expressions = proofRouteExpressions(batch).map((term) =>
        roles.get(stringifyValues(term)),
      );
      if (expressions.every((role) => role !== undefined))
        return { index, roles: expressions, head: head.node, next: child?.node };
    }
    return undefined;
  };
  const step = recipe(target.id, graphSource.edges[0].clause, graph.edges, true);
  const wrapper = forwarding === undefined ? undefined : recipe(definition.id, forwarding);
  if (
    !step ||
    step.next !== step.head ||
    (forwarding !== undefined && (!wrapper || wrapper.next !== step.head)) ||
    (wrapper ?? step).head !== trace.root.node
  )
    return undefined;
  const grants = new Map<string, Route>();
  for (const [index, grant] of graph.grants.entries()) {
    if (grants.has(grant.predicate) || !terminals[index]) return undefined;
    const route = recipe(target.id, terminals[index].clause, grant);
    if (!route || route.head !== step.head) return undefined;
    grants.set(grant.predicate, route);
  }

  const parameters: ParameterReference<"text">[] = [
    slots[0],
    slots[nodePosition],
    ...(action ? [slots[1]] : []),
  ].map(({ id, type }) => ({ kind: "query-slot", querySlot: id, type, encodedComponent: "text" }));
  if (action)
    parameters.push({ kind: "policy-literal", policyLiteral: action, encodedComponent: "text" });
  const sql = renderPath(graph, !!action);
  if (parameters.length > limits.maxParameters || utf8.encode(sql).byteLength > limits.maxSqlBytes)
    return undefined;

  const evidence = createProofEvidenceDecode<PostgresBackendTypes>(trace, decodeTerm);
  const decode: Decode<PostgresBackendTypes> = (input) => {
    if (input.rows.length !== 1) return evidence(input);
    const incomplete = () => evidence({ ...input, rows: [{}] });
    try {
      const { proof_steps } = input.rows[0];
      if (typeof proof_steps !== "string" || !proof_steps.length) return incomplete();
      const payload: unknown = JSON.parse(proof_steps);
      if (
        !Array.isArray(payload) ||
        payload.length !== 2 ||
        typeof payload[0] !== "string" ||
        !Array.isArray(payload[1])
      )
        return incomplete();
      const grant = grants.get(payload[0]);
      const path: unknown[] = payload[1];
      if (
        !grant ||
        !path.length ||
        !path.every((value) => typeof value === "string") ||
        new Set(path).size !== path.length ||
        path[0] !== encodeTermValue(input.values[slots[nodePosition].id])
      )
        return incomplete();
      const actor: Encoded = [typeTag(slots[0].type), encodeTermValue(input.values[slots[0].id])];
      const nodeTag = typeTag(slots[nodePosition].type);
      const values = (node: string, parent = node): Record<Role, Encoded> => ({
        actor,
        node: [nodeTag, node],
        parent: [nodeTag, parent],
        action: ["string", action ? encodeTermValue(action.value) : ""],
      });
      const row = (route: Route, terms: Record<Role, Encoded>) => [
        route.index,
        route.roles.map((role) => terms[role]),
      ];
      const steps = wrapper ? [row(wrapper, values(path[0]))] : [];
      for (let i = 0; i + 1 < path.length; i++) steps.push(row(step, values(path[i], path[i + 1])));
      steps.push(row(grant, values(path[path.length - 1])));
      return evidence({ ...input, rows: [{ proof_steps: stringifyValues(steps) }] });
    } catch {
      return incomplete();
    }
  };
  return { sql, parameters, decode };
}

/** Rank nodes by their shortest distance to a grant, then follow decreasing ranks. */
function renderPath(graph: Domain["graph"], guardAction: boolean): string {
  const { edges, grants } = graph;
  const table = (source: PostgresFactSource) =>
    `${identifier(source.schema)}.${identifier(source.table)}`;
  const column = (source: PostgresFactSource, index: number) =>
    `s.${identifier(source.terms[index].column)} COLLATE "C"`;
  const child = column(edges, 0);
  const parent = column(edges, 1);
  const guard = guardAction ? ' WHERE $3::text COLLATE "C" = $4::text' : "";
  const grantRows = grants
    .map(
      (grant) =>
        `SELECT ${column(grant, 1)}, ${tagLiteral(grant.predicate)} FROM ${table(grant)} AS s WHERE ${column(grant, 0)} = $1::text AND ${column(grant, 1)} IN (SELECT node FROM verdict_proof_nodes)`,
    )
    .join(" UNION ALL ");
  const ctes = [
    `verdict_proof_nodes(node) AS (SELECT $2::text COLLATE "C"${guard} UNION ` +
      `SELECT ${parent} FROM verdict_proof_nodes AS w JOIN ${table(edges)} AS s ON ${child} = w.node WHERE ${parent} IS NOT NULL)`,
    `verdict_proof_grants(node, route) AS (${grantRows})`,
    "verdict_proof_admitted AS (SELECT 1 FROM verdict_proof_grants LIMIT 1)",
    "verdict_proof_distances(node, depth) AS (SELECT node, 0 FROM verdict_proof_grants UNION " +
      `SELECT ${child}, d.depth + 1 FROM verdict_proof_distances AS d JOIN ${table(edges)} AS s ON ${parent} = d.node ` +
      `WHERE d.depth < (SELECT count(*) - 1 FROM verdict_proof_nodes) AND ${child} IN (SELECT node FROM verdict_proof_nodes))`,
    "verdict_proof_ranks(node, depth) AS (SELECT node, min(depth) FROM verdict_proof_distances GROUP BY node)",
    "verdict_proof_path(node, path, depth) AS (SELECT r.node, ARRAY[r.node], r.depth FROM verdict_proof_ranks AS r WHERE r.node = $2::text UNION ALL " +
      "SELECT next.node, p.path || next.node, next.depth FROM verdict_proof_path AS p CROSS JOIN LATERAL (" +
      `SELECT r.node, r.depth FROM ${table(edges)} AS s JOIN verdict_proof_ranks AS r ON ${parent} = r.node ` +
      `WHERE ${child} = p.node AND r.depth = p.depth - 1 ORDER BY r.node LIMIT 1) AS next)`,
  ];
  return (
    `WITH RECURSIVE ${ctes.join(", ")} ` +
    "SELECT COALESCE((SELECT jsonb_build_array(g.route, p.path)::text FROM verdict_proof_path AS p " +
    "JOIN verdict_proof_grants AS g ON p.node = g.node WHERE p.depth = 0 " +
    `ORDER BY g.route COLLATE "C" LIMIT 1), '') AS proof_steps FROM verdict_proof_admitted`
  );
}
