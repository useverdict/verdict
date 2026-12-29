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
    function visit([name, index, tuple, bindings, children]: Witness): string {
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
      if (rows.length)
        evidence = {
          roots: [
            visit(
              typeof rows[0].proof_steps === "string"
                ? JSON.parse(rows[0].proof_steps)
                : (rows[0].proof_steps as Witness),
            ),
          ],
          nodes,
        };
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
