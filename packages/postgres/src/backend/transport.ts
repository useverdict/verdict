import type { GroundTerm } from "@useverdict/engine";
import { parseInt64, normalizeInteger } from "@useverdict/values";
import { PostgresBackendError } from "./config.js";
/** Converts the transport supplied by PostgreSQL into a public ground term. */
export function decodeTerm([tag, value]: readonly [unknown, unknown]): GroundTerm {
  if (typeof tag !== "string" || typeof value !== "string")
    throw new PostgresBackendError("invalid-row", "Invalid PostgreSQL term transport.");
  if (tag.startsWith("identity:")) return { kind: "identity", type: tag.slice(9), id: value };
  if (tag === "integer") return { kind: "constant", value: parseInt64(value) };
  if (tag === "string") return { kind: "constant", value };
  if (tag === "boolean" && (value === "true" || value === "false"))
    return { kind: "constant", value: value === "true" };
  throw new PostgresBackendError("invalid-row", `Unknown PostgreSQL term tag ${tag}.`);
}
/** Encode one captured ground term as PostgreSQL text without changing its logical type. */
export function encodeTermValue(term: GroundTerm): string {
  return term.kind === "identity"
    ? term.id
    : typeof term.value === "number" || typeof term.value === "bigint"
      ? String(normalizeInteger(term.value))
      : String(term.value);
}
