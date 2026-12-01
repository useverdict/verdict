import { parseInt64 } from "@useverdict/values";
import type { GroundTerm } from "../types.js";
import { validateIdentityType } from "../type-symbols.js";
import { encodeValue } from "./encoding.js";

export type IdentityAllocationMode = "allocate" | "require-existing";
export type IdentityCodecSnapshot = {
  readonly encoding: "compact-v1";
  readonly allocationVersion: 1;
  readonly nextCode: number;
  readonly entries: readonly { readonly code: number; readonly type: string }[];
};
export const FIRST_IDENTITY_CODE = 16;
export const MAX_IDENTITY_CODE = 2147483647;
export type CompactTerm = { readonly typeCode: number; readonly val: string | number };
export type EvaluationTermCodec = {
  readonly key: string;
  readonly snapshot: IdentityCodecSnapshot;
  identityCode(type: string): number;
  identityType(code: number): string;
  encode(term: GroundTerm): CompactTerm;
  decode(typeCode: number, value: unknown): GroundTerm;
};

export type EvaluationIdentityAssignments =
  | { kind: "available"; entries: readonly { type: string; code: number }[] }
  | { kind: "unavailable"; reason: "codec-not-created-by-baseline-owner" };

const assignmentOwners = new WeakMap<
  EvaluationTermCodec,
  { base: EvaluationTermCodec | null; assignments: ReadonlyMap<string, number> }
>();

export function evaluationIdentityAssignments(
  codec: EvaluationTermCodec,
): EvaluationIdentityAssignments {
  if (!assignmentOwners.has(codec))
    return { kind: "unavailable", reason: "codec-not-created-by-baseline-owner" };
  const entries = new Map<string, number>();
  function collect(current: EvaluationTermCodec): void {
    const owner = assignmentOwners.get(current)!;
    if (owner.base) collect(owner.base);
    for (const [type, code] of owner.assignments) entries.set(type, code);
  }
  collect(codec);
  return {
    kind: "available",
    entries: [...entries]
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
      .map(([type, code]) => ({ type, code })),
  };
}

const validatedSnapshots = new WeakSet<IdentityCodecSnapshot>();

export function validateIdentityCodecSnapshot(
  snapshot: IdentityCodecSnapshot,
): IdentityCodecSnapshot {
  if (validatedSnapshots.has(snapshot)) return snapshot;
  if (snapshot.encoding !== "compact-v1" || snapshot.allocationVersion !== 1)
    throw new Error("Unsupported identity codec encoding or allocation version");
  if (
    !Number.isInteger(snapshot.nextCode) ||
    snapshot.nextCode < FIRST_IDENTITY_CODE ||
    snapshot.nextCode > MAX_IDENTITY_CODE + 1
  )
    throw new Error("Invalid identity codec allocator state");
  const entries = [...snapshot.entries].sort((a, b) => a.code - b.code);
  const names = new Set<string>();
  for (let i = 0; i < entries.length; i++) {
    const { code, type } = entries[i];
    if (
      code !== FIRST_IDENTITY_CODE + i ||
      code > MAX_IDENTITY_CODE ||
      typeof type !== "string" ||
      names.has(type)
    )
      throw new Error("Invalid identity codec assignments");
    validateIdentityType(type);
    names.add(type);
  }
  if (snapshot.nextCode !== FIRST_IDENTITY_CODE + entries.length)
    throw new Error("Identity codec assignments must be contiguous");
  const validated: IdentityCodecSnapshot = Object.freeze({
    encoding: "compact-v1",
    allocationVersion: 1,
    nextCode: snapshot.nextCode,
    entries: Object.freeze(entries.map((entry) => Object.freeze({ ...entry }))),
  });
  validatedSnapshots.add(validated);
  return validated;
}

const persistedCodecs = new WeakMap<
  IdentityCodecSnapshot,
  { codec: EvaluationTermCodec; byType: ReadonlyMap<string, number> }
>();

export function createEvaluationTermCodec(
  snapshot: IdentityCodecSnapshot,
  identityNames: Iterable<string> = [],
): EvaluationTermCodec {
  const cached = persistedCodecs.get(snapshot);
  if (cached) return extendEvaluationTermCodec(cached.codec, cached.byType, identityNames);
  snapshot = validateIdentityCodecSnapshot(snapshot);
  const byType = new Map(snapshot.entries.map((e) => [e.type, e.code]));
  const byCode = new Map(snapshot.entries.map((e) => [e.code, e.type]));
  const unknown: string[] = [];
  const identityCode = (type: string): number => {
    const code = byType.get(type);
    if (code === undefined) throw new Error(`Identity type ${type} is absent from the codec`);
    return code;
  };
  const identityType = (code: number): string => {
    const type = byCode.get(code);
    if (type === undefined) throw new Error(`Unknown identity code ${code}`);
    return type;
  };
  const codec: EvaluationTermCodec = Object.freeze({
    key: JSON.stringify([snapshot, unknown]),
    snapshot,
    identityCode,
    identityType,
    encode(term: GroundTerm): CompactTerm {
      if (term.kind === "identity") return { typeCode: identityCode(term.type), val: term.id };
      const value = encodeValue(term.value);
      return {
        typeCode: value.vtype === "str" ? 1 : value.vtype === "bool" ? 2 : 3,
        val: value.val,
      };
    },
    decode(typeCode: number, value: unknown): GroundTerm {
      if (!Number.isInteger(typeCode)) throw new Error("Invalid compact type code");
      if (typeCode === 1 || typeCode >= 16 || typeCode < 0) {
        if (typeof value !== "string") throw new Error("Compact text payload must be a string");
      } else if (typeCode === 2) {
        if (value !== 0 && value !== 1 && value !== 0n && value !== 1n)
          throw new Error("Invalid compact boolean payload");
      } else if (typeCode === 3) {
        if (
          typeof value !== "string" &&
          typeof value !== "bigint" &&
          !(typeof value === "number" && Number.isSafeInteger(value))
        )
          throw new Error("Invalid compact integer payload");
      }
      if (typeCode === 1) return { kind: "constant", value: String(value) };
      if (typeCode === 2) return { kind: "constant", value: Number(value) !== 0 };
      if (typeCode === 3) return { kind: "constant", value: parseInt64(String(value)) };
      return { kind: "identity", type: identityType(typeCode), id: String(value) };
    },
  });
  assignmentOwners.set(codec, { base: null, assignments: byType });
  persistedCodecs.set(snapshot, { codec, byType });
  return extendEvaluationTermCodec(codec, byType, identityNames);
}

function extendEvaluationTermCodec(
  base: EvaluationTermCodec,
  persistedTypes: ReadonlyMap<string, number>,
  identityNames: Iterable<string>,
): EvaluationTermCodec {
  const unknown = [...new Set(identityNames)].filter((type) => !persistedTypes.has(type)).sort();
  if (!unknown.length) return base;
  const byType = new Map<string, number>();
  unknown.forEach((type, i) => {
    validateIdentityType(type);
    byType.set(type, -i - 1);
  });
  const identityCode = (type: string) => byType.get(type) ?? base.identityCode(type);
  const identityType = (code: number): string =>
    code < 0 ? (unknown[-code - 1] ?? base.identityType(code)) : base.identityType(code);
  const codec: EvaluationTermCodec = Object.freeze({
    ...base,
    key: JSON.stringify([base.key, unknown]),
    identityCode,
    identityType,
    encode(term: GroundTerm): CompactTerm {
      return term.kind === "identity"
        ? { typeCode: identityCode(term.type), val: term.id }
        : base.encode(term);
    },
    decode(typeCode: number, value: unknown): GroundTerm {
      if (typeCode < 0 && Number.isInteger(typeCode)) {
        if (typeof value !== "string") throw new Error("Compact text payload must be a string");
        return { kind: "identity", type: identityType(typeCode), id: value };
      }
      return base.decode(typeCode, value);
    },
  });
  assignmentOwners.set(codec, { base, assignments: byType });
  return codec;
}
