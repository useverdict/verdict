import { describe, expect, it } from "vitest";
import { preserveExactIntegers } from "./values.js";

describe("adapter integer normalization", () => {
  it("rejects unsafe integers nested in rows or parameters", () => {
    expect(() => preserveExactIntegers({ terms: [9007199254740992] })).toThrow(/exact/);
  });
  it("preserves bigint and decimal strings without changing text fields", () => {
    const row = { integer: 9223372036854775807n, text: "9223372036854775807" };
    expect(preserveExactIntegers(row)).toEqual(row);
  });
});
