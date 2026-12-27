import { proofRouteExpressions } from "@useverdict/engine/internal";
import type {
  Expression,
  Operator,
  RelationalPlan,
  SupportReference,
} from "@useverdict/engine/internal";
import type { TermSql } from "./sql.js";

type SuccessfulTrace = NonNullable<RelationalPlan["checkWithProof"]>;
type Batch = SuccessfulTrace["batches"][number];
type Terms = Map<string, TermSql>;
type Execution = NonNullable<SuccessfulTrace["acyclicRoutes"]>[number];

export interface ProofSqlHelpers {
  readonly render: (input: Operator) => string;
  readonly bind: (input: Operator, alias: string) => Terms;
  readonly expression: (expression: Expression, available: Terms) => TermSql;
  readonly stored: (definition: string, terms: readonly Expression[], available: Terms) => string;
}

/**
 * Render one finite successful derivation from compiler-certified source routes.
 * Membership and support recovery share the caller's PostgreSQL statement snapshot.
 * Each queued support retains its own ancestry, so cycles are excluded without
 * adding proof paths to the membership fixed point's tuple identity.
 * @param trace Source-route descriptors retained by relational lowering.
 * @param helpers Backend rendering and binding operations for route operators.
 * @returns CTEs and a SELECT producing the shared proof decoder's step transport.
 */
export function renderProof(
  trace: SuccessfulTrace,
  helpers: ProofSqlHelpers,
): { sql: string; ctes: string[]; recursiveCte?: string; expressions: Expression[][] } {
  const expressions = trace.batches.map(proofRouteExpressions);
  const tupleNodes = new Set(trace.batches.map((batch) => batch.claims[0]?.node));
  const children = (batch: Batch): SupportReference[] =>
    batch.edges.filter((edge) => tupleNodes.has(edge.child.node)).map((edge) => edge.child);
  const reachable = new Set([trace.root.node]);
  for (const node of reachable) {
    for (const batch of trace.batches) {
      if (batch.claims[0]?.node === node) {
        for (const child of children(batch)) reachable.add(child.node);
      }
    }
  }
  const grouped = new Set(trace.groups?.flatMap((group) => group.indexes) ?? []);
  const groups = new Map(trace.groups?.map((group) => [group.indexes[0], group]) ?? []);
  const routes = trace.batches
    .flatMap<Execution>((batch, index) => {
      const group = groups.get(index);
      if (group)
        return [
          { batch: group.batch, index, selection: group.selection, terms: group.expressions },
        ];
      if (grouped.has(index)) return [];
      return [{ batch, index, selection: undefined, terms: expressions[index] }];
    })
    .filter(({ batch }) => reachable.has(batch.claims[0]?.node));
  const tasksFor = (execution: Execution) => execution.tasks ?? children(execution.batch);
  const encode = (terms: readonly Expression[], available: Terms): string =>
    array(
      terms.map((expression) => {
        const term = helpers.expression(expression, available);
        return array([term.tag, term.value]);
      }),
    );
  // Store each key as a JSON string. Nested JSONB array containment ignores
  // order and therefore cannot safely distinguish tuple argument positions.
  const key = (node: number, tuple: string): string => `(${array([String(node), tuple])})::text`;
  const equal = (left: TermSql, right: TermSql): string =>
    `(${left.tag} IS NOT DISTINCT FROM ${right.tag} AND ${left.value} IS NOT DISTINCT FROM ${right.value})`;
  const guards = (batch: Batch, available: Terms): string[] =>
    [...(batch.unlessStored ? [batch.unlessStored] : []), ...(batch.unlessStoredAlso ?? [])].map(
      (guard) => `NOT (${helpers.stored(guard.definition, guard.terms, available)})`,
    );
  const step = (execution: Execution, available: Terms): string =>
    array([
      execution.selection
        ? `(${helpers.expression(execution.selection, available).value} #>> '{}')::integer`
        : String(execution.index),
      encode(execution.terms, available),
    ]);
  const steps = (execution: Execution, available: Terms) =>
    array([
      step(execution, available),
      ...(execution.extraSteps ?? []).map((child) => step(child, available)),
      ...(execution.stored ?? []).map((child) =>
        array([String(child.index), encode(child.terms, available)]),
      ),
    ]);
  const executionGuards = (execution: Execution, available: Terms) => [
    ...guards(execution.batch, available),
    ...(execution.extraSteps ?? []).flatMap((child) => guards(child.batch, available)),
  ];
  const tasks = (execution: Execution, available: Terms, ancestors: string): string =>
    array(
      tasksFor(execution).map((child) =>
        array([String(child.node), encode(child.terms, available), ancestors]),
      ),
    );
  const cycleGuards = (execution: Execution, available: Terms, ancestors: string): string[] =>
    tasksFor(execution).map(
      (child) =>
        `NOT (${ancestors} @> ${array([key(child.node, encode(child.terms, available))])})`,
    );
  const rootRoutes =
    trace.acyclicRoutes ?? routes.filter(({ batch }) => batch.claims[0].node === trace.root.node);
  if (!rootRoutes.length) {
    return {
      sql: 'SELECT NULL::text AS "proof_steps", 0 AS "proof_incomplete" WHERE FALSE',
      ctes: [],
      expressions,
    };
  }
  const roots = rootRoutes.map((execution) => {
    const { batch } = execution;
    const source = helpers.render(batch.input);
    const available = helpers.bind(batch.input, "pg_route");
    const head = batch.claims[0];
    const ancestors = array([key(head.node, encode(head.terms, available))]);
    const where = [
      ...executionGuards(execution, available),
      ...head.terms.flatMap((term, position) => {
        const requested = trace.root.terms[position];
        // A free root term selects a witness rather than imposing a value.
        return requested.kind === "column"
          ? []
          : [equal(helpers.expression(term, available), helpers.expression(requested, new Map()))];
      }),
      ...cycleGuards(execution, available, ancestors),
    ];
    return `SELECT ${tasks(execution, available, ancestors)} AS "pending", ${steps(execution, available)} AS "steps", 1 AS "depth" FROM (${source}) AS "pg_route"${conditions(where)}`;
  });
  const ctes = [`"__verdict_pg_proof_root" AS (${roots.join(" UNION ALL ")})`];
  const needed = new Set(
    rootRoutes.flatMap((execution) => tasksFor(execution).map((child) => child.node)),
  );
  for (const node of needed) {
    for (const { batch } of routes) {
      if (batch.claims[0].node === node) {
        for (const child of children(batch)) needed.add(child.node);
      }
    }
  }
  const recovery = routes
    .filter(({ batch }) => needed.has(batch.claims[0].node))
    .map((execution) => {
      const { batch } = execution;
      const source = helpers.render(batch.input);
      const available = helpers.bind(batch.input, "pg_route");
      const head = batch.claims[0];
      const ancestors = `(("w"."pending" -> 0 -> 2) || ${array([key(head.node, encode(head.terms, available))])})`;
      const where = [
        `jsonb_array_length("w"."pending") > 0`,
        `("w"."pending" -> 0 ->> 0)::integer = ${head.node}`,
        ...executionGuards(execution, available),
        ...head.terms.map((term, position) =>
          equal(helpers.expression(term, available), {
            tag: `"w"."pending" -> 0 -> 1 -> ${position} ->> 0`,
            value: `"w"."pending" -> 0 -> 1 -> ${position} -> 1`,
          }),
        ),
        ...cycleGuards(execution, available, ancestors),
      ];
      return `SELECT (("w"."pending" - 0) || ${tasks(execution, available, ancestors)}) AS "pending", ("w"."steps" || ${steps(execution, available)}) AS "steps", "w"."depth" + 1 AS "depth" FROM (${source}) AS "pg_route"${conditions(where)}`;
    });
  const resultFrom = recovery.length ? "__verdict_pg_proof_search" : "__verdict_pg_proof_root";
  if (recovery.length) {
    // One working-table reference is required by PostgreSQL. The lateral UNION
    // selects each source route using bindings from that single pending tuple.
    ctes.push(
      `"__verdict_pg_proof_search" ("pending", "steps", "depth") AS (SELECT * FROM "__verdict_pg_proof_root" UNION ALL SELECT "next".* FROM "__verdict_pg_proof_search" AS "w" CROSS JOIN LATERAL (${recovery.join(" UNION ALL ")}) AS "next")`,
    );
  }
  return {
    sql: `SELECT "steps"::text AS "proof_steps", 0 AS "proof_incomplete" FROM "${resultFrom}" WHERE jsonb_array_length("pending") = 0 LIMIT 1`,
    ctes,
    ...(recovery.length ? { recursiveCte: resultFrom } : {}),
    expressions,
  };
}

/** Construct a JSONB array from already-rendered PostgreSQL expressions. */
function array(values: readonly string[]): string {
  return `jsonb_build_array(${values.join(", ")})`;
}

/** Add a conjunction only when a route has guards or bound arguments. */
function conditions(where: readonly string[]): string {
  return where.length ? ` WHERE ${where.map((value) => `(${value})`).join(" AND ")}` : "";
}
