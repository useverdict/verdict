import type { Column, Operator } from "@useverdict/engine/internal";
import type { PostgresRenderer } from "./sql.js";
import {
  equality,
  mergeStorage,
  nativeTerm,
  physicalTerm,
  projection,
  uuidFromText,
} from "./columns.js";
import type { Storage } from "./columns.js";

type Check = Extract<Operator, { kind: "reachability-check" }>;
/** Renders the shared resource-first descriptor as a typed set walk with one recursive reference. */
export function renderPostgresReachability(
  op: Check,
  renderer: PostgresRenderer,
  name: string,
): string {
  const input = (suffix: string, relation: Operator) => {
    const sql = renderer.render(relation);
    const target = `${name}_${suffix}`;
    renderer.ctes.push(`${target} AS (${sql})`);
    return target;
  };
  const invocation = input("invocation", op.invocation.input);
  const liveEdges = op.edges.filter((edge) => !renderer.isEmpty(edge.input));
  const liveTerminals = op.terminals.filter((terminal) => !renderer.isEmpty(terminal.input));
  const edges = liveEdges.map((edge, i) => input(`edge${i}`, edge.input));
  const terminals = liveTerminals.map((terminal, i) => input(`terminal${i}`, terminal.input));
  const term = (relation: Operator, column: Column, alias: string) =>
    renderer.bind(relation, alias).get(column.id)!;
  const keys = op.invocation.mode === "keyed" ? op.invocation.key : [];
  const walk = `${name}_walk`;
  const storage = (relation: Operator, column: Column) =>
    renderer.layout(relation)[relation.columns.findIndex((item) => item.id === column.id)];
  const start = term(op.invocation.input, op.invocation.start, "invocation");
  const edgesAndTerminals = [
    ...liveEdges.flatMap((edge) => [storage(edge.input, edge.from), storage(edge.input, edge.to)]),
    ...liveTerminals.map((terminal) => storage(terminal.input, terminal.node)),
  ].reduce<Storage>(mergeStorage, undefined);
  // A noncanonical start cannot reach an edge or terminal when all graph nodes are UUIDs.
  const uuidStart =
    edgesAndTerminals === "uuid" && start.native?.type === "text"
      ? uuidFromText(start.native)
      : undefined;
  const nodeStorage = uuidStart
    ? "uuid"
    : liveEdges.reduce<Storage>(
        (type, edge) => mergeStorage(type, storage(edge.input, edge.to)),
        storage(op.invocation.input, op.invocation.start),
      );
  const layout = [...keys.map((key) => storage(op.invocation.input, key)), nodeStorage];
  const physical = (index: number, alias: string) => physicalTerm(alias, index, layout[index]);
  const joinKeys = (relation: Operator, alias: string, target: string) =>
    keys.map((key, i) => equality(term(relation, key, alias), physical(i, target)));
  const seed = `SELECT ${projection([...keys.map((key) => term(op.invocation.input, key, "invocation")), uuidStart ? nativeTerm(start.tag, uuidStart, "uuid") : start], layout)} FROM ${invocation} AS invocation${uuidStart ? ` WHERE (${uuidStart}) IS NOT NULL` : ""}`;
  const probe = (relation: Operator, column: Column, fallback: string): string => {
    if (renderer.composition?.kind !== "exists" || op.invocation.mode !== "fixed") return fallback;
    const sql = renderer.mappedProbe(relation, column.id, physical(keys.length, "walk"));
    if (sql === undefined) return fallback;
    return `LATERAL (${sql})`;
  };
  const steps = liveEdges.map((edge, i) => {
    const source = probe(edge.input, edge.from, edges[i]);
    return `SELECT ${projection([...keys.map((_, i) => physical(i, "walk")), term(edge.input, edge.to, "edge")], layout)} FROM ${source} AS edge WHERE ${[equality(physical(keys.length, "walk"), term(edge.input, edge.from, "edge")), ...joinKeys(edge.input, "edge", "walk")].join(" AND ")}`;
  });
  renderer.ctes.push(
    `${walk} AS ((${seed})${steps.length ? ` UNION SELECT next.* FROM ${walk} AS walk CROSS JOIN LATERAL (${steps.map((step) => `(${step})`).join(" UNION ALL ")}) AS next` : ""})`,
  );
  const matches = liveTerminals.map((terminal, i) => {
    const source = probe(terminal.input, terminal.node, terminals[i]);
    return `EXISTS (SELECT 1 FROM ${walk} AS walk JOIN ${source} AS terminal ON ${[equality(physical(keys.length, "walk"), term(terminal.input, terminal.node, "terminal")), ...joinKeys(terminal.input, "terminal", "walk")].join(" AND ")}${keys.length ? ` WHERE ${joinKeys(op.invocation.input, "invocation", "walk").join(" AND ")}` : ""})`;
  });
  renderer.ctes.push(
    `${name} AS (SELECT ${renderer.project(
      op,
      op.outputs.map((output) => term(op.invocation.input, output.key, "invocation")),
    )} FROM ${invocation} AS invocation WHERE ${matches.join(" OR ") || "FALSE"})`,
  );
  return `SELECT * FROM ${name}`;
}
