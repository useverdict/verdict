import { literalStorage } from "../planning/storage.js";
import { createEvaluationTermCodec } from "./identity-codec.js";
import { qualifierType } from "../type-symbols.js";
import { normalizeInteger } from "@useverdict/values";
import { createPreparationContext } from "../planning/execution/execute.js";
import { isOwnedProgram } from "../planning/query.js";
import type { SqlBackend, Failure } from "../planning/contracts.js";
import type { SqlPreparationContext, SqlRuntimeInput } from "../planning/execution/execute.js";
import type { ClauseProgram } from "../planning/query-types.js";

const policyIdentityNames = new WeakMap<ClauseProgram, ReadonlySet<string>>();

/** SQLite owns compact encoding. */
export const sqlitePreparationBackend: SqlBackend = {
  prepareEncoding(input) {
    const snapshot = input.capabilities.identityCodec;
    if (!snapshot)
      return invalid(
        "missing-identity-codec",
        "Compact capabilities require an identity codec snapshot.",
      );
    const { policy, query } = input;
    const { contextFacts } = input.capabilities;
    let policyNames = policyIdentityNames.get(policy);
    if (!policyNames && isOwnedProgram(policy)) {
      policyNames = collectIdentityNames([policy]);
      policyIdentityNames.set(policy, policyNames);
    }
    const names = policyNames
      ? collectIdentityNames([query, contextFacts], policyNames)
      : collectIdentityNames([policy, query, contextFacts]);
    return createEvaluationTermCodec(snapshot, names);
  },
  encodingKey: (encoding) => encoding.key,
  encodeContextArray(reference, capabilities, codec) {
    const facts = capabilities.contextFacts ?? [];

    const rows = facts
      .filter(
        (f) =>
          f.name === reference.predicate &&
          f.terms.length === reference.tags.length &&
          f.terms.every(
            (t, i) => reference.tags[i] === null || reference.tags[i] === literalStorage(t).tag,
          ),
      )
      .map((f) =>
        f.terms.flatMap((t) => {
          const value = codec.encode(t);
          return [value.typeCode, value.val];
        }),
      );
    return { kind: "ok", value: JSON.stringify(rows) };
  },
  encodeComponent(term, component, encoding) {
    if (component === "typeCode") return { kind: "ok", value: encoding.encode(term).typeCode };
    if (component !== "val")
      return invalid(
        "invalid-encoded-component",
        "The executable contains an unknown encoded parameter component.",
      );
    const value = term.kind === "identity" ? term.id : term.value;
    return {
      kind: "ok",
      value:
        typeof value === "boolean"
          ? value
            ? 1
            : 0
          : typeof value === "bigint"
            ? String(normalizeInteger(value))
            : value,
    };
  },
};

/** Constructs SQLite request encoding through the same shared preparation boundary. */
export function createSqlitePreparationContext(
  input: SqlRuntimeInput,
): SqlPreparationContext | Failure {
  return createPreparationContext(input, sqlitePreparationBackend);
}

/**
 * Find identity types in a graph of policy, query, or context terms.
 * @param roots Graph roots, which may share nodes.
 * @param initial Names retained from an owned policy.
 * @returns An independent set for codec assignment against the current snapshot.
 */
function collectIdentityNames(
  roots: readonly unknown[],
  initial?: ReadonlySet<string>,
): Set<string> {
  const names = new Set(initial);
  const seen = new WeakSet<object>();
  const collect = (value: unknown): void => {
    if (!value || typeof value !== "object" || seen.has(value)) return;
    seen.add(value);
    const item = value as Record<string, unknown>;
    if (item.kind === "identity" && typeof item.type === "string") names.add(item.type);
    if (typeof item.qualifier === "string") {
      const type = qualifierType(item.qualifier);
      if (type.kind === "identity") names.add(type.type);
    }
    for (const child of Object.values(item)) collect(child);
  };
  roots.forEach(collect);
  return names;
}

/** Returns a validation failure for an unusable compact-store descriptor. */
function invalid(code: string, reason: string): Failure {
  return { kind: "invalid", code, reason, diagnostics: [] };
}
