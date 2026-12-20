import type { Operator } from "@useverdict/engine/internal";
import type { PostgresRenderer } from "./sql.js";
import { annotateSql, renderArm, renderArms } from "./provenance.js";
import type { ProvenanceStep, SqlArm } from "./provenance.js";

/**
 * Splits a non-recursive membership operator into independent top-level gates
 * (`NOT EXISTS (...)` for resource-independent denials) and separate
 * `EXISTS (...) OR EXISTS (...)` probes per union arm so PostgreSQL can plan
 * index lookups independently per arm and evaluate actor gates once as InitPlans.
 */
export function renderBoundMembership(
  op: Operator,
  renderer: PostgresRenderer,
  options?: {
    readonly sqlComments?: boolean;
    readonly provenanceFor?: (op: Operator) => readonly ProvenanceStep[];
  },
): string | undefined {
  let current: Operator = op;
  while (current.kind === "exists") current = current.input;
  const gates: string[] = [];

  // Hoist top-level antijoins that do not correlate with the allow row.
  while (current.kind === "anti" && current.correlation.length === 0) {
    const innerSql = renderer.renderMembership(current.inner);
    const gate = options?.sqlComments ? annotateSql(innerSql, "Actor gate") : innerSql;
    gates.push(`NOT EXISTS (${gate})`);
    current = current.input;
  }

  // Unwrap trivial union arms to emit separate EXISTS probes.
  const arms = collectUnionArms(current, renderer);
  if (arms.length <= 1 && !gates.length) return undefined;

  const sqlArms: SqlArm[] = arms.map((arm) => ({
    sql: renderer.renderMembership(arm),
    provenance: options?.sqlComments && options.provenanceFor ? options.provenanceFor(arm) : [],
  }));

  const predicate = renderArms(sqlArms, " OR ", (arm) => `EXISTS (${renderArm(arm)})`);
  const body = sqlArms.length > 1 ? `(${predicate})` : predicate;
  if (!gates.length) return body;
  return `(${gates.join(" AND ")} AND ${body})`;
}

/** Flattens top-level union arms when each branch is non-recursive and inlineable. */
function collectUnionArms(op: Operator, renderer: PostgresRenderer): readonly Operator[] {
  if (op.kind === "exists") return collectUnionArms(op.input, renderer);
  if (op.kind === "union") {
    return op.inputs.flatMap((input) => collectUnionArms(input, renderer));
  }
  if (op.kind === "reference") {
    const def = renderer.plan.definitions.find((d) => d.id === op.definition);
    if (def && def.region === null && def.input.kind === "union") {
      return collectUnionArms(def.input, renderer);
    }
  }
  return [op];
}
