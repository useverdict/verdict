import type { GroundTerm } from "@useverdict/engine";
import type { ParameterReference } from "@useverdict/engine/internal";
import { uuidFromText } from "./columns.js";
import { typeTag } from "./config.js";
import type { PostgresFactSource } from "./config.js";
import { groundTag } from "./fact-sources.js";
import type { ContextFact } from "./fact-sources.js";

const CANONICAL_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/** Matches SQL string literals, quoted identifiers, comments, and positional parameters. */
const SQL_TOKEN = /'(?:''|[^'])*'|"(?:""|[^"])*"|--[^\n]*|\/\*[\s\S]*?\*\/|\$(\d+)/g;

/** Reports whether a string is a canonical lowercase hyphenated UUID. */
export function isCanonicalUuid(value: string): boolean {
  return CANONICAL_UUID.test(value);
}

/**
 * Validates a parameter value for a native `$N::uuid` bind.
 * Non-canonical strings (including uppercase or abbreviated UUIDs) map to `null`
 * so PostgreSQL never matches them via UUID normalization or rejects the query.
 */
export function uuidParameterValue(value: string): string | null {
  return isCanonicalUuid(value) ? value : null;
}

/**
 * Collects `identity:*` tags whose mapped sources all use `uuid` storage and
 * whose policy literals (if any) are all canonical lowercase UUIDs.
 */
export function programUuidTags(
  sources: readonly PostgresFactSource[],
  literals: readonly { readonly value: GroundTerm }[] = [],
): ReadonlySet<string> {
  const mapped = new Set<string>();
  const mixed = new Set<string>();
  for (const source of sources) {
    for (const term of source.terms) {
      const tag = typeTag(term.type);
      if (!tag.startsWith("identity:")) continue;
      mapped.add(tag);
      if (term.physicalType !== "uuid") mixed.add(tag);
    }
  }
  for (const literal of literals) {
    const tag = groundTag(literal.value);
    if (mapped.has(tag) && literal.value.kind === "identity" && !isCanonicalUuid(literal.value.id))
      mixed.add(tag);
  }
  for (const tag of mixed) mapped.delete(tag);
  return mapped;
}

/**
 * Determines which policy UUID tags can safely use native `$N::uuid[]` context arrays
 * for the current request's context facts. Any non-canonical value falls back to `text[]`.
 */
export function requestContextUuidTags(
  allowedTags: ReadonlySet<string>,
  contextFacts: readonly ContextFact[],
): readonly string[] {
  if (!allowedTags.size) return [];
  const native = new Set(allowedTags);
  for (const fact of contextFacts) {
    for (const term of fact.terms) {
      if (term.kind === "identity") {
        const tag = groundTag(term);
        if (native.has(tag) && !isCanonicalUuid(term.id)) native.delete(tag);
      }
    }
  }
  return [...native].sort();
}

/**
 * Upgrades bind slots that are exclusively used as `$N::uuid` probes to native
 * `"uuid"` parameter encoding. Slots shared between `::uuid` and non-UUID uses
 * fall back to regex-guarded text conversion so one PostgreSQL parameter OID holds.
 */
export function bindUuidParameters(
  sql: string,
  parameters: readonly ParameterReference<"text" | "uuid">[],
): {
  readonly sql: string;
  readonly parameters: readonly ParameterReference<"text" | "uuid">[];
} {
  if (!parameters.length || !sql.includes("::uuid")) return { sql, parameters };
  const UUID_PROBE = 1;
  const OTHER_USE = 2;
  const uses = new Uint8Array(parameters.length);
  const probes: { readonly start: number; readonly end: number; readonly slot: number }[] = [];

  for (const match of sql.matchAll(SQL_TOKEN)) {
    const digits = match[1];
    if (digits === undefined) continue;
    const slot = Number(digits) - 1;
    if (slot < 0 || slot >= uses.length) continue;
    const start = match.index!;
    const end = start + match[0].length;
    const after = sql.slice(end);
    const param = parameters[slot];
    if (
      param.kind !== "context-array" &&
      after.startsWith("::uuid") &&
      !after.startsWith("::uuid[")
    ) {
      probes.push({ start, end, slot });
      uses[slot] |= UUID_PROBE;
    } else {
      uses[slot] |= OTHER_USE;
    }
  }

  const nextParameters = parameters.map((param, i) =>
    uses[i] === UUID_PROBE && param.kind !== "context-array"
      ? { ...param, encodedComponent: "uuid" as const }
      : param,
  );

  let out = "";
  let last = 0;
  for (const probe of probes) {
    if (uses[probe.slot] === UUID_PROBE) continue;
    out += sql.slice(last, probe.start);
    out += `(${uuidFromText({ sql: `${sql.slice(probe.start, probe.end)}::text`, type: "text" })})`;
    last = probe.end + "::uuid".length;
  }
  if (last === 0) return { sql, parameters: nextParameters };
  out += sql.slice(last);
  return { sql: out, parameters: nextParameters };
}

/**
 * Drops parameter slots that were allocated during lowering but eliminated by
 * subsequent inlining or pruning, renumbering remaining `$1..$k` slots densely.
 */
export function compactUnusedParameters(
  sql: string,
  parameters: readonly ParameterReference<"text" | "uuid">[],
): {
  readonly sql: string;
  readonly parameters: readonly ParameterReference<"text" | "uuid">[];
} {
  if (!parameters.length) return { sql, parameters };
  const used = new Uint8Array(parameters.length);
  for (const match of sql.matchAll(SQL_TOKEN)) {
    const digits = match[1];
    if (digits === undefined) continue;
    const slot = Number(digits) - 1;
    if (slot >= 0 && slot < used.length) used[slot] = 1;
  }
  const remap = new Int32Array(parameters.length);
  const nextParameters: ParameterReference<"text" | "uuid">[] = [];
  for (let i = 0; i < parameters.length; i++) {
    if (used[i]) {
      nextParameters.push(parameters[i]);
      remap[i] = nextParameters.length;
    }
  }
  if (nextParameters.length === parameters.length) return { sql, parameters };
  let out = "";
  let last = 0;
  for (const match of sql.matchAll(SQL_TOKEN)) {
    const digits = match[1];
    if (digits === undefined) continue;
    const slot = Number(digits) - 1;
    if (slot >= 0 && slot < remap.length && remap[slot] > 0) {
      const start = match.index!;
      out += sql.slice(last, start);
      out += `$${remap[slot]}`;
      last = start + match[0].length;
    }
  }
  out += sql.slice(last);
  return { sql: out, parameters: nextParameters };
}

/** @deprecated Use programUuidTags instead. */
export const policyUuidTags: typeof programUuidTags = programUuidTags;
