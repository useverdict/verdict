import type { EvaluationTermCodec } from "../store/identity-codec.js";
import { stringifyValues } from "@useverdict/values";
import type { Bindings, GroundTerm } from "../types.js";
import type { Decode, SqlRow, Success } from "./contracts.js";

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
