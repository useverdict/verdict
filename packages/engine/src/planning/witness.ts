import type { Condition, GroundTerm, Rule } from "../types.js";
import type { Decode, TraceEvidence, SqlBackendTypes, SqliteBackendTypes } from "./contracts.js";

type Pair = [number | string, string];
type Witness = [string, number, Pair[], [string, Pair][], Witness[]];

/** Convert the finite SQL witness to the public support graph. */
export function decodeWitness<B extends SqlBackendTypes = SqliteBackendTypes>(
  rules: Rule[],
  decodeTerm: (pair: Pair, encoding: B["encoding"]) => GroundTerm,
): Decode<B> {
  return ({ rows, encoding }) => {
    if (rows.some((row) => Number(row.invalid_identity_operand) === 1))
      return {
        kind: "invalid",
        code: "identity-comparison",
        reason: "Identity terms cannot be compared as constants.",
        diagnostics: [],
      };
    const nodes: TraceEvidence["nodes"][number][] = [];
    const term = (pair: Pair) => decodeTerm(pair, encoding);
    const visited = new Map<Witness, string>();
    function visit(node: Witness): string {
      const prior = visited.get(node);
      if (prior !== undefined) return prior;
      const id = assemble(node);
      visited.set(node, id);
      return id;
    }
    function assemble([name, index, tuple, bindings, children]: Witness): string {
      let supports = children.map(visit);
      if (index >= 0) {
        const body = rules[index]?.body;
        const group = (kind: "and" | "or", ids: string[]) => {
          const id = String(nodes.length);
          nodes.push({ id, status: "matched", claim: { kind }, supports: ids });
          return id;
        };
        const pending = children.map((child, i) => ({ child, id: supports[i] }));
        function connect(condition: Condition | undefined): string | undefined {
          if (!condition) return group("and", []);
          if (condition.kind === "and") {
            const ids = condition.conditions.map(connect);
            if (ids.some((id) => id === undefined)) return;
            return group("and", ids as string[]);
          }
          if (condition.kind === "or") {
            for (const branch of condition.conditions) {
              const before = pending.slice();
              const selected = connect(branch);
              if (selected !== undefined) return group("or", [selected]);
              pending.splice(0, pending.length, ...before);
            }
            return;
          }
          const match = pending.findIndex(({ child }) =>
            condition.kind === "not"
              ? child[1] === -2 || child[1] === -3
              : child[0] === condition.predicate.name,
          );
          if (match < 0) return;
          return pending.splice(match, 1)[0].id;
        }
        const support = connect(body);
        if (support !== undefined && !pending.length) supports = [support];
      }
      const id = String(nodes.length);
      const fact = { name, terms: tuple.map(term) };
      if (index === -6) {
        const [assumption, predicate] = JSON.parse(name);
        nodes.push({
          id,
          status: "matched",
          supports: [],
          assumption,
          claim: predicate
            ? { kind: "fact", fact: { ...fact, name: predicate }, factId: null }
            : { kind: "and" },
        });
        return id;
      }
      if (index === -2 || index === -3) {
        nodes.push({
          id,
          status: "matched",
          supports: [],
          sourceId: `source:${id}`,
          claim:
            index === -2
              ? { kind: "absence", query: fact, completedStratum: 0 }
              : {
                  kind: "no-match",
                  bindings: Object.fromEntries(bindings.map(([key, value]) => [key, term(value)])),
                },
        });
        const parent = String(nodes.length);
        nodes.push({
          id: parent,
          status: "matched",
          sourceId: `source:${parent}`,
          claim: { kind: "not" },
          supports: [id],
        });
        return parent;
      }
      if (index === -4) {
        nodes.push({
          id,
          status: "matched",
          supports: [],
          claim: {
            kind: "comparison",
            operator: name as "eq" | "neq" | "lt" | "lte" | "gt" | "gte",
            left: fact.terms[0],
            right: fact.terms[1],
          },
        });
        return id;
      }
      nodes.push({
        id,
        status: "matched",
        sourceId: `source:${id}`,
        supports,
        claim:
          index < 0
            ? { kind: "fact", fact, factId: null }
            : {
                kind: "rule",
                head: fact,
                ruleIndex: index,
                bindings: Object.fromEntries(bindings.map(([name, value]) => [name, term(value)])),
              },
      });
      return id;
    }
    let evidence: TraceEvidence | null = null;
    try {
      const root = resolveWitness(rows);
      if (root) evidence = { roots: [visit(root)], nodes };
    } catch {
      return {
        kind: "success",
        answer: {
          kind: "proof",
          value: true,
          evidence: null,
          incompleteReason: "Unable to decode proof",
        },
        normalization: "typed-set",
        rawMultiplicity: { kind: "unavailable", reason: "Proof output" },
      };
    }
    return {
      kind: "success",
      answer: { kind: "proof", value: !!evidence, evidence },
      normalization: "typed-set",
      rawMultiplicity: { kind: "unavailable", reason: "Proof output" },
    };
  };
}

/** Settle each vertex at its minimum derivation depth. A cycle cannot
 * become ready without an independent seed. */
function resolveWitness(rows: readonly Record<string, unknown>[]): Witness | undefined {
  const key = (node: Witness) => JSON.stringify([node[0], node[2]]);
  const roots: Witness[] = [];
  const pending: { node: Witness; vertex: string }[] = [];
  for (const row of rows) {
    const raw = row.premises ?? row.proof_steps;
    const decoded = typeof raw === "string" ? JSON.parse(raw) : raw;
    const node = (row.premises !== undefined ? decoded[0] : decoded) as Witness;
    if (typeof row.vertex === "string") pending.push({ node, vertex: row.vertex });
    else if (Number(row.proof_root) === 0) pending.push({ node, vertex: key(node) });
    else roots.push(node);
  }
  if (!roots.length) return;
  const depths = new Map<Witness, number>();
  const resolved = new Map<string, Witness>();

  function expand(node: Witness): Witness | undefined {
    if (typeof node === "string") return resolved.get(node);
    if (node[1] === -5) return resolved.get(key(node));
    const children = node[4].map(expand);
    if (children.some((child) => !child)) return;
    const expanded: Witness = [node[0], node[1], node[2], node[3], children as Witness[]];
    let depth = 0;
    for (const child of expanded[4]) depth = Math.max(depth, depths.get(child)!);
    depths.set(expanded, depth + 1);
    return expanded;
  }
  // Index each premise once. An edge becomes ready when its last
  // unresolved premise settles, even for rules with multiple recursive joins.
  type Edge = { node: Witness; vertex: string; remaining: number; order: string };
  const waiting = new Map<string, Edge[]>();
  let ready: Edge[] = [];
  for (const { node, vertex } of pending) {
    const edge = { node, vertex, remaining: 0, order: JSON.stringify(node) };
    const stack = [node];
    while (stack.length) {
      const premise = stack.pop()!;
      if (typeof premise !== "string" && premise[1] !== -5) {
        stack.push(...premise[4]);
        continue;
      }
      const id = typeof premise === "string" ? premise : key(premise);
      const dependents = waiting.get(id) ?? [];
      dependents.push(edge);
      waiting.set(id, dependents);
      edge.remaining++;
    }
    if (!edge.remaining) ready.push(edge);
  }
  while (ready.length) {
    const layer = new Map<string, Edge>();
    for (const edge of ready) {
      const id = edge.vertex;
      if (resolved.has(id)) continue;
      const previous = layer.get(id);
      if (!previous || edge.order < previous.order) layer.set(id, edge);
    }
    ready = [];
    for (const [id, edge] of layer) {
      resolved.set(id, expand(edge.node)!);
      for (const dependent of waiting.get(id) ?? []) {
        if (--dependent.remaining === 0) ready.push(dependent);
      }
    }
  }
  let best: Witness | undefined;
  let bestDepth = Infinity;
  let bestOrder = "";
  for (const root of roots) {
    const result = expand(root);
    if (!result) continue;
    const depth = depths.get(result)!;
    const order = JSON.stringify(root);
    if (depth < bestDepth || (depth === bestDepth && order < bestOrder)) {
      best = result;
      bestDepth = depth;
      bestOrder = order;
    }
  }
  if (best) return best;
  throw new Error("Missing recursive support");
}
