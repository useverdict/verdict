import type {
  TargetRequestResult,
  TargetOperationResult,
  Telemetry,
} from "@useverdict/conformance";
import type { BundleOperation, GroundFact, SemanticBundle } from "@useverdict/oracle";
import { uniqueTuples } from "@useverdict/oracle";
import { column } from "@useverdict/verdict";
import type {
  SqlFragment,
  SqlMethods,
  PostgresPhysicalType,
  SqlitePhysicalType,
} from "@useverdict/verdict";
import type { ProofResult } from "@useverdict/engine";
import {
  buildEvaluationOptions,
  groundValueType,
  termToGroundValue,
  toVdQualifier,
} from "./convert.js";

type Exists = Extract<BundleOperation, { kind: "sql.exists" }>;

export function indexSql(
  table: SemanticBundle["physicalTables"][number],
  quote: (name: string) => string,
) {
  return (table.indexes ?? []).map(
    (index) =>
      `CREATE INDEX ${quote(index.name)} ON ${quote(table.tableName)} (${index.columns.map(quote).join(", ")})`,
  );
}

export function proofResult(proof: ProofResult): TargetOperationResult {
  if (!proof.result) return { kind: "proof", value: false, steps: [] };
  if (!proof.evidence) throw new Error("Missing evidence for a successful proof");
  const { nodes, roots } = proof.evidence.trace;
  const byId = new Map(nodes.map((node) => [node.id, node]));
  const visited = new Set<string>();
  const steps: (GroundFact & { assumedBy?: string })[] = [];
  const assumptions = new Map<string, NonNullable<(typeof nodes)[number]["assumption"]>>();
  let requiresDecisionCheck = false;
  function visit(id: string): boolean {
    if (visited.has(id)) return true;
    const node = byId.get(id);
    if (!node || node.status !== "matched") return false;
    if (!node.supports.every(visit)) return false;
    visited.add(id);
    if (node.assumption) assumptions.set(node.assumption.id, node.assumption);
    const claim = node.claim;
    if (claim.kind === "fact" || claim.kind === "rule") {
      const fact = claim.kind === "fact" ? claim.fact : claim.head;
      steps.push({
        predicate: fact.name,
        terms: fact.terms.map(termToGroundValue),
        ...(node.assumption && { assumedBy: node.assumption.id }),
      });
    } else if (claim.kind === "comparison") {
      if (!claim.left || !claim.right) return false;
      requiresDecisionCheck = true;
    } else if (claim.kind === "not") {
      const support = byId.get(node.supports[0])?.claim;
      if (
        node.supports.length !== 1 ||
        (support?.kind !== "absence" && support?.kind !== "no-match")
      )
        return false;
      requiresDecisionCheck = true;
    } else if (
      claim.kind !== "and" &&
      claim.kind !== "or" &&
      claim.kind !== "absence" &&
      claim.kind !== "no-match"
    )
      return false;
    return true;
  }
  if (!roots.length || !roots.every(visit) || !steps.length)
    throw new Error("Incomplete proof trace");
  // The wire format can replay only positive atoms. The oracle independently
  // checks the decision and rejects an empty certificate for a positive derivation.
  const unique = assumptions.size
    ? steps.filter(
        (step, i) =>
          steps.findIndex(
            (s) =>
              s.predicate === step.predicate &&
              JSON.stringify(s.terms) === JSON.stringify(step.terms),
          ) === i,
      )
    : steps;
  return {
    kind: "proof",
    value: true,
    steps: requiresDecisionCheck ? [] : unique,
    ...(assumptions.size && { assumptions: [...assumptions.values()] }),
  };
}

export function pairedFragments<
  F extends SqlFragment<
    PostgresPhysicalType | SqlitePhysicalType,
    "postgres" | "sqlite",
    unknown,
    unknown
  >,
>(
  sql: SqlMethods<F>,
  op: Exists,
  options: ReturnType<typeof buildEvaluationOptions>,
  physical: (type: string) => PostgresPhysicalType | SqlitePhysicalType,
  startParameter: number,
) {
  const actor = groundValueType(op.pairs![0]![0]);
  const resource = groundValueType(op.pairs![0]![1]);
  const outerActor = column("a." + op.actorColumn, toVdQualifier(actor), physical(actor));
  const outerResource = column(
    "r." + op.resourceColumn,
    toVdQualifier(resource),
    physical(resource),
  );
  const parameters: unknown[] = [];
  const projections = (op.fragments ?? [op]).map(({ action }, i) => {
    const fragment = sql.isAuthorized(outerActor, action, outerResource, {
      ...options,
      startParameter,
      correlated: op.mode === "correlated",
      traversal: op.traversal,
    });
    if (
      fragment.startParameter !== startParameter ||
      fragment.nextParameter !== startParameter + fragment.parameters.length
    )
      throw new Error("Invalid fragment offsets");
    parameters.push(...fragment.parameters);
    startParameter = fragment.nextParameter;
    return `(${fragment.sql}) AS decision_${i}`;
  });
  return { projections: projections.join(", "), parameters };
}

export function pairedResult(op: Exists, rows: Record<string, unknown>[]): TargetOperationResult {
  return {
    kind: "tuples",
    tuples: uniqueTuples(
      rows.map((row) => [
        ...op.pairs![Number(row.pair_index)]!,
        ...(op.fragments ?? [op]).map((_, i) => ({
          kind: "bool" as const,
          value: Boolean(row["decision_" + i]),
        })),
      ]),
    ),
  };
}

export function output(
  id: string,
  result: TargetOperationResult,
  telemetry: Telemetry,
): TargetRequestResult["operations"][number] {
  return result.kind === "unsupported" && !telemetry.sql.length
    ? { id, result }
    : { id, result, telemetry };
}
