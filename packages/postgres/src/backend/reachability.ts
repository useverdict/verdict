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

/** Renders the shared resource-first or actor-first descriptor as a typed set walk with one recursive reference. */
export function renderPostgresReachability(
  op: Check,
  renderer: PostgresRenderer,
  name: string,
): string {
  const actorFirst = op.strategy === "actor-first-v1";
  const invAlias = renderer.safeAlias("invocation");
  const walkAlias = renderer.safeAlias("walk");
  const edgeAlias = renderer.safeAlias("edge");
  const termAlias = renderer.safeAlias("terminal");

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
  const start = term(op.invocation.input, op.invocation.start, invAlias);
  const edgesAndTerminals = [
    ...liveEdges.flatMap((edge) => [storage(edge.input, edge.from), storage(edge.input, edge.to)]),
    ...liveTerminals.map((terminal) => storage(terminal.input, terminal.node)),
  ].reduce<Storage>(mergeStorage, undefined);

  // A noncanonical start cannot reach an edge or terminal when all graph nodes are UUIDs.
  const uuidStart =
    !actorFirst && edgesAndTerminals === "uuid" && start.native?.type === "text"
      ? uuidFromText(start.native)
      : undefined;
  const nodeStorage = actorFirst
    ? [
        ...liveTerminals.map((terminal) => storage(terminal.input, terminal.node)),
        ...liveEdges.map((edge) => storage(edge.input, edge.from)),
      ].reduce<Storage>(mergeStorage, undefined)
    : uuidStart
      ? "uuid"
      : liveEdges.reduce<Storage>(
          (type, edge) => mergeStorage(type, storage(edge.input, edge.to)),
          storage(op.invocation.input, op.invocation.start),
        );
  const layout = [...keys.map((key) => storage(op.invocation.input, key)), nodeStorage];
  const physical = (index: number, alias: string) => physicalTerm(alias, index, layout[index]);
  const joinKeys = (relation: Operator, alias: string, target: string) =>
    keys.map((key, i) =>
      equality(term(relation, key, alias), physical(i, target), false, renderer.defensiveCollation),
    );

  const seed = actorFirst
    ? liveTerminals.length
      ? liveTerminals
          .map(
            (terminal, i) =>
              `SELECT ${projection(
                [
                  ...keys.map((key) => term(terminal.input, key, termAlias)),
                  term(terminal.input, terminal.node, termAlias),
                ],
                layout,
                renderer.defensiveCollation,
              )} FROM ${terminals[i]} AS ${termAlias}`,
          )
          .join(" UNION ")
      : `SELECT ${projection(
          [...keys.map((key) => term(op.invocation.input, key, invAlias)), start],
          layout,
          renderer.defensiveCollation,
        )} FROM ${invocation} AS ${invAlias} WHERE FALSE`
    : `SELECT ${projection(
        [
          ...keys.map((key) => term(op.invocation.input, key, invAlias)),
          uuidStart ? nativeTerm(start.tag, uuidStart, "uuid") : start,
        ],
        layout,
        renderer.defensiveCollation,
      )} FROM ${invocation} AS ${invAlias}${uuidStart ? ` WHERE (${uuidStart}) IS NOT NULL` : ""}`;

  const probe = (relation: Operator, column: Column, fallback: string): string => {
    if (renderer.composition?.kind !== "exists" || op.invocation.mode !== "fixed") return fallback;
    const sql = renderer.mappedProbe(relation, column.id, physical(keys.length, walkAlias));
    if (sql === undefined) return fallback;
    return `LATERAL (${sql})`;
  };

  const steps = liveEdges.map((edge, i) => {
    const matchCol = actorFirst ? edge.to : edge.from;
    const nextCol = actorFirst ? edge.from : edge.to;
    const source = probe(edge.input, matchCol, edges[i]);
    return `SELECT ${projection(
      [...keys.map((_, j) => physical(j, walkAlias)), term(edge.input, nextCol, edgeAlias)],
      layout,
      renderer.defensiveCollation,
    )} FROM ${source} AS ${edgeAlias} WHERE ${[
      equality(
        physical(keys.length, walkAlias),
        term(edge.input, matchCol, edgeAlias),
        false,
        renderer.defensiveCollation,
      ),
      ...joinKeys(edge.input, edgeAlias, walkAlias),
    ].join(" AND ")}`;
  });

  if (steps.length) renderer.recursiveCtes.add(walk);
  renderer.ctes.push(
    `${walk} AS ((${seed})${steps.length ? ` UNION SELECT next.* FROM ${walk} AS ${walkAlias} CROSS JOIN LATERAL (${steps.map((step) => `(${step})`).join(" UNION ALL ")}) AS next` : ""})`,
  );

  const matches = actorFirst
    ? [
        `EXISTS (SELECT 1 FROM ${walk} AS ${walkAlias} WHERE ${[
          equality(
            physical(keys.length, walkAlias),
            term(op.invocation.input, op.invocation.start, invAlias),
            false,
            renderer.defensiveCollation,
          ),
          ...joinKeys(op.invocation.input, invAlias, walkAlias),
        ].join(" AND ")})`,
      ]
    : liveTerminals.map((terminal, i) => {
        const source = probe(terminal.input, terminal.node, terminals[i]);
        return `EXISTS (SELECT 1 FROM ${walk} AS ${walkAlias} JOIN ${source} AS ${termAlias} ON ${[
          equality(
            physical(keys.length, walkAlias),
            term(terminal.input, terminal.node, termAlias),
            false,
            renderer.defensiveCollation,
          ),
          ...joinKeys(terminal.input, termAlias, walkAlias),
        ].join(
          " AND ",
        )}${keys.length ? ` WHERE ${joinKeys(op.invocation.input, invAlias, walkAlias).join(" AND ")}` : ""})`;
      });

  renderer.ctes.push(
    `${name} AS (SELECT ${renderer.project(
      op,
      op.outputs.map((output) => term(op.invocation.input, output.key, invAlias)),
    )} FROM ${invocation} AS ${invAlias} WHERE ${matches.join(" OR ") || "FALSE"})`,
  );
  return `SELECT * FROM ${name}`;
}
