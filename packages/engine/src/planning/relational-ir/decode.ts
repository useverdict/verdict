import type { EvaluationTermCodec } from "../../store/identity-codec.js";
import { stringifyValues, parseValues } from "@useverdict/values";
import type { Bindings, GroundTerm } from "../../types.js";
import type {
  Decode,
  TraceEvidence,
  SqlRow,
  SqlBackendTypes,
  SqliteBackendTypes,
  Success,
} from "../experiments/contracts.js";
import type { SuccessfulTrace, SupportReference } from "./types.js";
import { proofRouteExpressions } from "./proof-route.js";

/** Decode one tagged SQL term without changing identity or constant value types. */
function decodeSqliteTerm(row: SqlRow, index: number, codec?: EvaluationTermCodec): GroundTerm {
  if (!codec) throw Error("Missing identity codec");
  {
    const code = row[`t${index}_typeCode`],
      value = row[`t${index}_val`];
    if (typeof code !== "number" || !Number.isSafeInteger(code))
      throw Error("Invalid compact term type code");
    if (
      code === 2
        ? value !== 0 && value !== 1
        : code === 3
          ? !(
              typeof value === "string" ||
              typeof value === "bigint" ||
              (typeof value === "number" && Number.isSafeInteger(value))
            )
          : typeof value !== "string"
    )
      throw Error("Invalid compact term payload");
    return codec.decode(code, value);
  }
}

function supportClaim(
  template: SuccessfulTrace["nodes"][number]["claim"],
  terms: GroundTerm[],
): TraceEvidence["nodes"][number]["claim"] {
  let claim: TraceEvidence["nodes"][number]["claim"];
  if (template.kind === "absence")
    claim = {
      kind: "absence",
      query: {
        name: template.name,
        terms: template.pattern
          ? template.pattern.map((term) => (typeof term === "number" ? terms[term] : term))
          : terms,
      },
      ...(template.bindings?.length
        ? {
            bindings: Object.fromEntries(
              template.bindings.map((binding) => [binding.name, terms[binding.term]]),
            ),
          }
        : {}),
      completedStratum: template.stratum,
    };
  else if (template.kind === "no-match")
    claim = {
      kind: "no-match",
      bindings: Object.fromEntries(template.bindings.map(({ name, term }) => [name, terms[term]])),
    };
  else if (template.kind === "relation")
    claim = { kind: "fact", fact: { name: template.name, terms: terms }, factId: null };
  else if (template.kind === "rule")
    claim = {
      kind: "rule",
      ruleIndex: template.ruleIndex,
      head: { name: template.name, terms: terms.slice(0, template.arity) },
      bindings: Object.fromEntries(
        template.bindings.map((name, i) => [name, terms[template.arity + i]]),
      ),
    };
  else if (template.kind === "comparison")
    claim = {
      kind: "comparison",
      operator: template.operator,
      left: template.pattern
        ? typeof template.pattern[0] === "number"
          ? terms[template.pattern[0]]
          : template.pattern[0]
        : terms[0],
      right: template.pattern
        ? typeof template.pattern[1] === "number"
          ? terms[template.pattern[1]]
          : template.pattern[1]
        : terms[1],
    };
  else claim = { kind: template.kind };
  return claim;
}

type ParsedSupportPool = {
  nodes: Map<string, TraceEvidence["nodes"][number]>;
  roots: Set<string>;
  edges: { parent: string; child: string; order: number }[];
};

/** Positive/public pools additionally require complete support links and root claims. */
function linkSupportPool({ nodes, roots, edges }: ParsedSupportPool): TraceEvidence {
  for (const edge of edges.sort((left, right) => left.order - right.order)) {
    const parent = nodes.get(edge.parent);
    if (!parent || !nodes.has(edge.child)) throw Error("Dangling successful support");
    nodes.set(edge.parent, { ...parent, supports: [...new Set([...parent.supports, edge.child])] });
  }
  for (const root of roots) if (!nodes.has(root)) throw Error("Missing successful root claim");
  return { roots: [...roots], nodes: [...nodes.values()] };
}

/** Select one deterministic finite support for every root by monotone graph grounding. */
export function selectFiniteTraceEvidence(
  pool: TraceEvidence,
  roots: readonly string[],
): TraceEvidence {
  const nodes = new Map(pool.nodes.map((node) => [node.id, node]));
  const grounded = new Set<string>();
  const selected = new Map<string, readonly string[]>();
  let changed = true;
  const terminal = (node: TraceEvidence["nodes"][number]) =>
    node.claim.kind === "fact" ||
    node.claim.kind === "comparison" ||
    node.claim.kind === "no-match" ||
    (node.claim.kind === "absence" && node.supports.length === 0);
  while (changed) {
    changed = false;
    for (const node of [...nodes.values()].sort((left, right) => left.id.localeCompare(right.id))) {
      if (grounded.has(node.id)) continue;
      let supports: readonly string[] | undefined;
      if (terminal(node)) supports = [];
      else if (node.claim.kind === "or") {
        const support = [...node.supports].sort().find((candidate) => grounded.has(candidate));
        if (support) supports = [support];
      } else if (
        node.claim.kind !== "recursive-reference" &&
        node.supports.every((id) => grounded.has(id))
      )
        supports = node.supports;
      if (!supports) continue;
      grounded.add(node.id);
      selected.set(node.id, supports);
      changed = true;
    }
  }
  for (const root of roots)
    if (!grounded.has(root)) throw Error("Recursive proof has no finite grounded support");
  const reachable = new Set<string>(),
    pending = [...roots];
  while (pending.length) {
    const id = pending.pop()!;
    if (reachable.has(id)) continue;
    reachable.add(id);
    pending.push(...(selected.get(id) ?? []));
  }
  return {
    roots: [...new Set(roots)],
    nodes: [...reachable].map((id) => ({ ...nodes.get(id)!, supports: selected.get(id) ?? [] })),
  };
}

/** Decode one backend-owned term pair from a SQL-certified proof route. */
export type ProofTermDecoder = (encoded: readonly [unknown, unknown]) => GroundTerm;

/** Decodes a SQLite proof route and preserves compact-operand diagnostics. */
export function createProofDecode(proof: SuccessfulTrace, decodeTerm?: ProofTermDecoder): Decode {
  const evidence = createProofEvidenceDecode(proof, (encoded, encoding) =>
    decodeTerm
      ? decodeTerm(encoded)
      : decodeSqliteTerm({ t0_typeCode: encoded[0], t0_val: encoded[1] }, 0, encoding),
  );
  return (input) =>
    input.rows.some((row) => row.invalid_identity_operand === 1) ? decode(input) : evidence(input);
}

/**
 * Reconstructs evidence from SQL-certified route bindings without interpreting backend terms.
 * @param proof Compiler-produced route descriptors.
 * @param decodeTerm Decoder for the backend's encoded pair and current encoding context.
 * @returns A decoder preserving the decision and marking malformed evidence incomplete.
 */
export function createProofEvidenceDecode<B extends SqlBackendTypes = SqliteBackendTypes>(
  proof: SuccessfulTrace,
  decodeTerm: (encoded: readonly [unknown, unknown], encoding?: B["encoding"]) => GroundTerm,
): Decode<B> {
  const expressions = proof.batches.map(proofRouteExpressions);
  const descriptors = new Map(proof.nodes.map((node) => [node.id, node]));
  return (input) => {
    const value = input.rows.length > 0;
    const success = (evidence: TraceEvidence | null, incompleteReason?: string) => ({
      kind: "success" as const,
      normalization: "typed-set" as const,
      rawMultiplicity: {
        kind: "unavailable" as const,
        reason: "Proof mode has no bag multiplicity.",
      },
      answer: {
        kind: "proof" as const,
        value,
        evidence,
        ...(incompleteReason ? { incompleteReason } : {}),
      },
    });
    if (!value) return success(null);
    try {
      if (input.rows.length !== 1 || typeof input.rows[0].proof_steps !== "string")
        throw Error("Invalid proof row");
      const steps: unknown = parseValues(input.rows[0].proof_steps);
      if (!Array.isArray(steps) || steps.length === 0) throw Error("Missing proof route");
      const nodes: ParsedSupportPool["nodes"] = new Map();
      const edges: ParsedSupportPool["edges"] = [];
      const roots: ParsedSupportPool["roots"] = new Set();
      for (const [position, step] of steps.entries()) {
        if (!Array.isArray(step) || step.length !== 2 || !Number.isSafeInteger(step[0]))
          throw Error("Invalid proof route");
        const batch = proof.batches[step[0]],
          terms = step[1];
        if (!batch || !Array.isArray(terms) || terms.length !== expressions[step[0]].length)
          throw Error("Invalid proof bindings");
        const available = new Map(
          expressions[step[0]].map((expression, i) => {
            const encoded = terms[i];
            if (!Array.isArray(encoded) || encoded.length !== 2) throw Error("Invalid proof term");
            return [
              stringifyValues(expression),
              decodeTerm([encoded[0], encoded[1]], input.encoding),
            ] as const;
          }),
        );
        const reference = (ref: SupportReference) => {
          const terms = ref.terms.map((expression) => {
            const term = available.get(stringifyValues(expression));
            if (!term) throw Error("Missing proof binding");
            return term;
          });
          return { id: stringifyValues([ref.node, terms]), terms };
        };
        for (const claim of batch.claims) {
          const ref = reference(claim),
            descriptor = descriptors.get(claim.node)!;
          nodes.set(ref.id, {
            id: ref.id,
            claim: supportClaim(descriptor.claim, ref.terms),
            status: descriptor.status ?? "matched",
            supports: [],
            ...(descriptor.sourceId ? { sourceId: descriptor.sourceId } : {}),
          });
        }
        for (const edge of batch.edges)
          edges.push({
            parent: reference(edge.parent).id,
            child: reference(edge.child).id,
            order: edge.order,
          });
        if (position === 0) {
          if (batch.claims[0].node !== proof.root.node) throw Error("Invalid proof root");
          roots.add(reference(batch.claims[0]).id);
        }
      }
      return success(linkSupportPool({ nodes, edges, roots }));
    } catch (error) {
      return success(
        null,
        `Unable to decode proof: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
  };
}

/** Decodes completed SQL rows only; it does not derive tuples or execute semantic goals. */
export const decode: Decode = ({ rows, output, values, encoding: codec }) => {
  if (rows.some((row) => row.invalid_identity_operand === 1))
    return {
      kind: "invalid",
      code: "identity-comparison",
      reason: "Identity terms cannot be compared as constants.",
      diagnostics: [],
    };
  if (output.result.kind === "check")
    return {
      kind: "success",
      answer: { kind: "boolean", value: rows.length > 0 },
      normalization: "typed-set",
      rawMultiplicity: {
        kind: "unavailable",
        reason: "Existence output does not expose multiplicity.",
      },
    };
  const bindings = rows.map(
    (row) =>
      Object.fromEntries(
        output.bindings.map((binding) => {
          const source = binding.source;
          let term: GroundTerm;
          if (source.kind === "query-slot") term = values[source.querySlot];
          else if (source.kind === "policy-literal") term = source.policyLiteral.value;
          else
            term = decodeSqliteTerm(
              { t0_typeCode: row[source.columns.typeCode!], t0_val: row[source.columns.val] },
              0,
              codec,
            );
          return [binding.name, term];
        }),
      ) as Bindings,
  );
  return normalizeBindingRows(bindings);
};

/**
 * Canonicalizes decoded bindings while preserving public row multiplicity.
 * @param bindings Backend-decoded rows with their original duplicate order.
 * @returns Typed, deduplicated and sorted answers plus the original rows for public formatting.
 */
export function normalizeBindingRows(
  bindings: readonly Bindings[],
): Success & { readonly answer: Extract<Success["answer"], { kind: "bindings" }> } {
  const unique = new Map(
    bindings.map((binding) => [
      stringifyValues(
        Object.keys(binding)
          .sort()
          .map((name) => [
            name,
            binding[name].kind === "identity"
              ? ["identity", binding[name].type, binding[name].id]
              : ["constant", typeof binding[name].value, binding[name].value],
          ]),
      ),
      binding,
    ]),
  );
  return {
    kind: "success",
    answer: {
      kind: "bindings",
      bindings: [...unique.keys()].sort().map((key) => unique.get(key)!),
    },
    normalization: "typed-set",
    rawMultiplicity: { kind: "observed", bindings },
  };
}
