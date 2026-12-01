import { describe, expect, it } from "vitest";
import {
  createEvaluationTermCodec,
  validateIdentityCodecSnapshot,
  type IdentityCodecSnapshot,
} from "./identity-codec.js";

const snapshot: IdentityCodecSnapshot = {
  encoding: "compact-v1",
  allocationVersion: 1,
  nextCode: 17,
  entries: [{ code: 16, type: "User" }],
};

describe("identity codec", () => {
  it("assigns deterministic evaluation-local codes without changing persisted snapshot", () => {
    const first = createEvaluationTermCodec(snapshot, ["Zebra", "Actor", "User", "Actor"]);
    const reordered = createEvaluationTermCodec(snapshot, ["Actor", "Zebra"]);
    expect(first.identityCode("Actor")).toBe(-1);
    expect(first.identityCode("Zebra")).toBe(-2);
    expect(first.identityCode("User")).toBe(16);
    expect(first.key).toBe(reordered.key);
    expect(first.decode(-1, "id")).toEqual({ kind: "identity", type: "Actor", id: "id" });
    expect(first.snapshot).toEqual(snapshot);
    expect(Object.isFrozen(first.snapshot.entries[0])).toBe(true);
    expect(first.key).not.toBe(
      createEvaluationTermCodec(
        { ...snapshot, nextCode: 18, entries: [...snapshot.entries, { code: 17, type: "Actor" }] },
        ["Zebra"],
      ).key,
    );
  });

  it("rejects malformed compact payloads instead of coercing them", () => {
    const codec = createEvaluationTermCodec(snapshot);
    for (const [code, value] of [
      [1, 1],
      [2, 2],
      [2, "1"],
      [3, Number.MAX_SAFE_INTEGER + 1],
      [16, 1],
      [0, ""],
    ]) {
      expect(() => codec.decode(Number(code), value)).toThrow();
    }
  });

  it("validates immutable contiguous snapshot assignments", () => {
    expect(validateIdentityCodecSnapshot(snapshot)).toEqual(snapshot);
    expect(() => validateIdentityCodecSnapshot({ ...snapshot, nextCode: 18 })).toThrow(
      /contiguous/,
    );
    expect(() =>
      validateIdentityCodecSnapshot({ ...snapshot, entries: [{ code: 17, type: "User" }] }),
    ).toThrow(/assignments/);
    expect(() =>
      validateIdentityCodecSnapshot({
        ...snapshot,
        nextCode: 18,
        entries: [...snapshot.entries, { code: 17, type: "User" }],
      }),
    ).toThrow(/assignments/);
    expect(() =>
      validateIdentityCodecSnapshot({
        ...snapshot,
        allocationVersion: 2,
      } as unknown as IdentityCodecSnapshot),
    ).toThrow(/version/);
  });
});
