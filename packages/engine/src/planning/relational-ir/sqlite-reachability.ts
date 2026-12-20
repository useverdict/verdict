import type { EncodedComponent, StoreCapabilities, TermColumns } from "../experiments/contracts.js";
import type { Column, Operator } from "./types.js";
import { RelationalFailure, type RenderedCteGraph } from "./sqlite.js";

export const REACHABILITY_RENDERER_VERSION = "typed-directional-walk-v5/positive-input-routes-v1";

type Check = Extract<Operator, { kind: "reachability-check" }>;

/** Inputs are complete relations. Only typed node identity and invocation keys enter the walk. */
export function renderReachability(
  op: Check,
  name: string,
  helpers: {
    capabilities: StoreCapabilities;
    components: readonly EncodedComponent[];
    query: (input: Operator) => string;
    dependencies: (input: Operator) => readonly string[];
    physical: (position: number) => TermColumns;
    qualify: (name: string, term: TermColumns) => TermColumns;
    record: (
      node: RenderedCteGraph["nodes"][number],
      dependencies: readonly string[],
      sql: string,
    ) => void;
  },
): void {
  const { capabilities, physical, qualify } = helpers;
  if (!capabilities.recursiveCte.supported)
    throw new RelationalFailure(
      "unsupported",
      "recursive-cte",
      "SQLite recursive CTEs are unavailable.",
    );
  if (capabilities.recursiveCte.maxRecursiveReferences < 1)
    throw new RelationalFailure(
      "unsupported",
      "nonlinear-recursion",
      "Reachability requires one recursive table reference.",
    );
  if (op.edges.length > 1 && !capabilities.recursiveCte.compoundRecursiveTerms)
    throw new RelationalFailure(
      "unsupported",
      "compound-recursion",
      "The store does not support multiple recursive SELECT terms.",
    );
  const actorFirst = op.strategy === "actor-first-v1";
  const seedCount = actorFirst ? Math.max(1, op.terminals.length) : 1;
  if (op.edges.length + seedCount > capabilities.limits.maxCompoundTerms)
    throw new RelationalFailure(
      "unsupported",
      "compound-limit",
      "Reachability exceeds the declared compound limit.",
    );
  const { components } = helpers;
  const quote = (value: string) => `"${value.replaceAll('"', '""')}"`;
  const owner = { kind: "reachability" as const, id: op.id };
  const record = (
    suffix: string,
    kind: RenderedCteGraph["nodes"][number]["kind"],
    dependencies: readonly string[],
    sql: string,
  ) => {
    const target = name + suffix;
    helpers.record({ name: target, kind, owner }, dependencies, `${quote(target)} AS (${sql})`);
    return target;
  };
  const input = (suffix: string, relation: Operator) =>
    record(suffix, "reachability-input", helpers.dependencies(relation), helpers.query(relation));
  const invocation = input("_invocation", op.invocation.input);
  const edges = op.edges.map((edge, index) => input(`_edge_${index}`, edge.input));
  const terminals = op.terminals.map((terminal, index) =>
    input(`_terminal_${index}`, terminal.input),
  );
  const term = (relation: Operator, column: Column, alias: string) =>
    qualify(alias, physical(relation.columns.findIndex((candidate) => candidate.id === column.id)));
  const equal = (left: TermColumns, right: TermColumns) =>
    components.map((component) => `${left[component]!} IS ${right[component]!}`).join(" AND ");
  const projection = (values: readonly TermColumns[]) =>
    values
      .flatMap((value, index) =>
        components.map(
          (component) => `${value[component]!} AS ${quote(physical(index)[component]!)}`,
        ),
      )
      .join(", ");
  const keyed = op.invocation.mode === "keyed";
  const keys = keyed ? op.invocation.key : [];
  const walk = name + "_walk";
  const walkNode = qualify("walk", physical(keys.length));
  const joinKeys = (relation: Operator, alias: string, target: string) =>
    keys.map((key, index) => equal(term(relation, key, alias), qualify(target, physical(index))));
  const invocationSeed = `SELECT ${projection([
    ...keys.map((key) => term(op.invocation.input, key, "invocation")),
    term(op.invocation.input, op.invocation.start, "invocation"),
  ])} FROM ${quote(invocation)} AS "invocation"`;
  const seed =
    actorFirst && op.terminals.length
      ? op.terminals
          .map(
            (terminal, index) =>
              `SELECT ${projection([
                ...keys.map((key) => term(terminal.input, key, "terminal")),
                term(terminal.input, terminal.node, "terminal"),
              ])} FROM ${quote(terminals[index])} AS "terminal"`,
          )
          .join(" UNION ")
      : invocationSeed + (actorFirst ? " WHERE 0" : "");
  // CROSS JOIN keeps directional edge probes on the right of the current walk row.
  // Eligibility and context remain in the complete input relation, including derived alternatives.
  const steps = op.edges.map(
    (edge, index) =>
      `SELECT ${projection([
        ...keys.map((_, position) => qualify("walk", physical(position))),
        term(edge.input, actorFirst ? edge.from : edge.to, "edge"),
      ])} FROM ${quote(walk)} AS "walk" CROSS JOIN ${quote(edges[index])} AS "edge" ON ${[
        equal(walkNode, term(edge.input, actorFirst ? edge.to : edge.from, "edge")),
        ...joinKeys(edge.input, "edge", "walk"),
      ]
        .map((condition) => `(${condition})`)
        .join(" AND ")}`,
  );
  record(
    "_walk",
    "reachability-walk",
    [invocation, ...edges, ...(actorFirst ? terminals : []), walk],
    [seed, ...steps].join(" UNION "),
  );
  const matches = actorFirst
    ? [
        `EXISTS (SELECT 1 FROM ${quote(walk)} AS "walk" WHERE ${[
          equal(walkNode, term(op.invocation.input, op.invocation.start, "invocation")),
          ...joinKeys(op.invocation.input, "invocation", "walk"),
        ]
          .map((condition) => `(${condition})`)
          .join(" AND ")})`,
      ]
    : op.terminals.map(
        (terminal, index) =>
          `EXISTS (SELECT 1 FROM ${quote(walk)} AS "walk" JOIN ${quote(terminals[index])} AS "terminal" ON ${[
            equal(walkNode, term(terminal.input, terminal.node, "terminal")),
            ...joinKeys(terminal.input, "terminal", "walk"),
          ]
            .map((condition) => `(${condition})`)
            .join(" AND ")}${
            keyed
              ? ` WHERE ${joinKeys(op.invocation.input, "invocation", "walk")
                  .map((condition) => `(${condition})`)
                  .join(" AND ")}`
              : ""
          })`,
      );
  record(
    "",
    "reachability-result",
    [invocation, walk, ...terminals],
    `SELECT ${projection(op.outputs.map((output) => term(op.invocation.input, output.key, "invocation"))) || '1 AS "unit"'} FROM ${quote(invocation)} AS "invocation" WHERE ${matches.map((match) => `(${match})`).join(" OR ") || "0"}`,
  );
}
