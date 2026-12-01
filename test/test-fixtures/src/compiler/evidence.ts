import { MIN_INT64, MAX_INT64, stringifyValues } from "../../../../packages/values/src/index.js";
import type { TraceEvidence } from "../../../../packages/engine/src/planning/experiments/contracts.js";

type Node = TraceEvidence["nodes"][number];
export type EvidenceGraph = {
  nodes: Map<string, Node>;
  signatures: Map<string, string>;
  roots: readonly string[];
};

/**
 * Compare actual evidence against independently trusted anchors, not proof validity.
 * Matching is directed: every expected support must match, allowing extra AND/OR
 * grouping and arbitrary IDs. Actual fact/absence claims must match exactly and
 * all actual nodes must be reachable. Cyclic supports are compared, not rejected.
 */
export function compareEvidence(
  actual: TraceEvidence,
  expected: TraceEvidence,
): { readonly valid: boolean; readonly issues: readonly string[] } {
  const issues: string[] = [];
  const observed = readEvidenceGraph(actual, "actual", issues);
  const anchors = readEvidenceGraph(expected, "expected", issues);
  if (!observed || !anchors) return { valid: false, issues };

  // Greatest finite simulation preserves anchored support matching on DAGs and
  // terminates for cycles. A surviving cycle is not an independent proof anchor.
  const matches = new Map<string, Set<string>>();
  for (const [expectedId, signature] of anchors.signatures)
    matches.set(
      expectedId,
      new Set(
        [...observed.signatures]
          .filter(([, actualSignature]) => actualSignature === signature)
          .map(([id]) => id),
      ),
    );
  const throughGrouping = (starts: readonly string[], expectedId: string): boolean => {
    const pending = [...starts];
    const visited = new Set<string>();
    while (pending.length) {
      const id = pending.pop()!;
      if (visited.has(id)) continue;
      visited.add(id);
      if (matches.get(expectedId)!.has(id)) return true;
      const node = observed.nodes.get(id)!;
      if (node.claim.kind === "and" || node.claim.kind === "or")
        for (const support of node.supports) pending.push(support);
    }
    return false;
  };
  let changed = true;
  while (changed) {
    changed = false;
    for (const [expectedId, candidates] of matches) {
      const anchor = anchors.nodes.get(expectedId)!;
      for (const actualId of candidates) {
        const node = observed.nodes.get(actualId)!;
        if (anchor.supports.some((support) => !throughGrouping(node.supports, support))) {
          candidates.delete(actualId);
          changed = true;
        }
      }
    }
  }
  for (const root of anchors.roots)
    if (!throughGrouping(observed.roots, root)) issues.push(`Missing root claim/support ${root}`);

  const reachable = new Set<string>();
  const pending = [...observed.roots];
  while (pending.length) {
    const id = pending.pop()!;
    if (reachable.has(id)) continue;
    reachable.add(id);
    for (const support of observed.nodes.get(id)!.supports) pending.push(support);
  }
  if (reachable.size !== observed.nodes.size) issues.push("Actual evidence has disconnected nodes");
  for (const kind of ["fact", "absence"] as const) {
    const claims = (graph: EvidenceGraph) =>
      new Set(
        [...graph.nodes.values()]
          .filter((node) => node.claim.kind === kind)
          .map((node) => graph.signatures.get(node.id)!),
      );
    const actualClaims = claims(observed),
      expectedClaims = claims(anchors);
    if (
      actualClaims.size !== expectedClaims.size ||
      [...actualClaims].some((c) => !expectedClaims.has(c))
    )
      issues.push(`Actual ${kind} claims differ from expected evidence`);
  }
  return { valid: issues.length === 0, issues };
}

export function readEvidenceGraph(
  value: TraceEvidence,
  label: string,
  issues: string[],
): EvidenceGraph | undefined {
  const start = issues.length;
  if (!value || !Array.isArray(value.nodes) || !Array.isArray(value.roots)) {
    issues.push(`${label}: evidence must contain nodes and roots arrays`);
    return;
  }
  const nodes = new Map<string, Node>(),
    signatures = new Map<string, string>();
  for (const node of value.nodes) {
    if (
      !node ||
      typeof node.id !== "string" ||
      (node.status !== "matched" && node.status !== "failed") ||
      !Array.isArray(node.supports) ||
      node.supports.some((id: unknown) => typeof id !== "string") ||
      !validClaim(node.claim)
    ) {
      issues.push(`${label}: malformed evidence node`);
      continue;
    }
    if (nodes.has(node.id)) issues.push(`${label}: duplicate node ID ${node.id}`);
    nodes.set(node.id, node);
    const claim = canonical(node.claim);
    if (claim === undefined) issues.push(`${label}: non-JSON claim at ${node.id}`);
    else signatures.set(node.id, `${node.status}:${claim}`);
  }
  for (const node of nodes.values())
    for (const support of node.supports)
      if (!nodes.has(support)) issues.push(`${label}: dangling support ${support} at ${node.id}`);
  for (const root of value.roots)
    if (typeof root !== "string" || !nodes.has(root))
      issues.push(`${label}: dangling or malformed root`);
  if (issues.length !== start) return;
  return { nodes, signatures, roots: value.roots };
}

/** Find the least finitely grounded subset without choosing among valid recursive proofs. */
export function finiteGrounding(graph: EvidenceGraph, tick: () => void): ReadonlySet<string> {
  const grounded = new Set<string>();
  let changed = true;
  while (changed) {
    changed = false;
    for (const node of graph.nodes.values()) {
      tick();
      if (grounded.has(node.id)) continue;
      const ready =
        node.claim.kind === "or" && node.status === "matched"
          ? node.supports.some((id) => grounded.has(id))
          : node.supports.every((id) => grounded.has(id));
      if (ready) {
        grounded.add(node.id);
        changed = true;
      }
    }
  }
  return grounded;
}

function record(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function validTerm(value: unknown, allowVariable: boolean): boolean {
  if (!record(value)) return false;
  switch (value.kind) {
    case "constant":
      return (
        typeof value.value === "string" ||
        typeof value.value === "boolean" ||
        (typeof value.value === "number" && Number.isSafeInteger(value.value)) ||
        (typeof value.value === "bigint" && value.value >= MIN_INT64 && value.value <= MAX_INT64)
      );
    case "identity":
      return typeof value.type === "string" && typeof value.id === "string";
    case "variable":
      return (
        allowVariable &&
        typeof value.name === "string" &&
        (value.qualifier === undefined || typeof value.qualifier === "string")
      );
    default:
      return false;
  }
}

function validPredicate(value: unknown, allowVariable: boolean): boolean {
  return (
    record(value) &&
    typeof value.name === "string" &&
    Array.isArray(value.terms) &&
    value.terms.every((term) => validTerm(term, allowVariable))
  );
}

function validClaim(value: unknown): boolean {
  if (!record(value)) return false;
  switch (value.kind) {
    case "and":
    case "or":
    case "not":
      return true;
    case "fact":
      return (
        validPredicate(value.fact, false) &&
        (value.factId === null || typeof value.factId === "string")
      );
    case "rule":
      return (
        typeof value.ruleIndex === "number" &&
        Number.isFinite(value.ruleIndex) &&
        validPredicate(value.head, false) &&
        record(value.bindings) &&
        Object.values(value.bindings).every((term) => validTerm(term, false))
      );
    case "no-match":
      return (
        record(value.bindings) &&
        Object.values(value.bindings).every((term) => validTerm(term, false))
      );
    case "absence":
      return (
        validPredicate(value.query, true) &&
        (value.bindings === undefined ||
          (record(value.bindings) &&
            Object.values(value.bindings).every((term) => validTerm(term, false)))) &&
        typeof value.completedStratum === "number" &&
        Number.isFinite(value.completedStratum)
      );
    case "comparison":
      return (
        typeof value.operator === "string" &&
        ["eq", "neq", "gt", "gte", "lt", "lte"].includes(value.operator) &&
        validTerm(value.left, value.operator === "eq") &&
        validTerm(value.right, value.operator === "eq")
      );
    case "recursive-reference":
      return validPredicate(value.tuple, false);
    default:
      return false;
  }
}

/** Object-property order is irrelevant; arrays retain order. Claims also support signed int64 bigints. */
function canonical(value: unknown): string | undefined {
  type Frame =
    | { kind: "value"; value: unknown }
    | { kind: "text"; text: string }
    | { kind: "exit"; value: object };
  const pending: Frame[] = [{ kind: "value", value }];
  const active = new Set<object>(),
    output: string[] = [];
  while (pending.length) {
    const frame = pending.pop()!;
    if (frame.kind === "text") {
      output.push(frame.text);
      continue;
    }
    if (frame.kind === "exit") {
      active.delete(frame.value);
      continue;
    }
    const item = frame.value;
    if (typeof item === "bigint") {
      if (item < MIN_INT64 || item > MAX_INT64) return;
      output.push(stringifyValues(item));
      continue;
    }
    if (
      item === null ||
      typeof item === "string" ||
      typeof item === "boolean" ||
      (typeof item === "number" && Number.isFinite(item))
    ) {
      output.push(JSON.stringify(item));
      continue;
    }
    if (typeof item !== "object" || active.has(item)) return;
    active.add(item);
    pending.push({ kind: "exit", value: item });
    if (Array.isArray(item)) {
      pending.push({ kind: "text", text: "]" });
      for (let index = item.length - 1; index >= 0; index--) {
        pending.push({ kind: "value", value: item[index] });
        if (index > 0) pending.push({ kind: "text", text: "," });
      }
      output.push("[");
    } else {
      if (Object.getPrototypeOf(item) !== Object.prototype && Object.getPrototypeOf(item) !== null)
        return;
      const entries = Object.entries(item).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
      pending.push({ kind: "text", text: "}" });
      for (let index = entries.length - 1; index >= 0; index--) {
        const [key, entry] = entries[index];
        pending.push(
          { kind: "value", value: entry },
          { kind: "text", text: `${JSON.stringify(key)}:` },
        );
        if (index > 0) pending.push({ kind: "text", text: "," });
      }
      output.push("{");
    }
  }
  return output.join("");
}
