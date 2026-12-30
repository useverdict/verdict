import { describe, it, expect } from "vitest";
import { validateConstantValue, constant } from "./types.js";

import { validateProgramDefinition } from "./static-facts.js";
import { EngineError } from "./errors.js";
import type { Condition } from "./types.js";

describe("validateProgramDefinition", () => {
  const variable = (qualifier: string) => ({ kind: "variable" as const, name: "x", qualifier });
  const call = (qualifier: string): Condition => ({
    kind: "predicate",
    predicate: { name: "source", terms: [variable(qualifier)] },
  });
  const not = (qualifier: string): Condition => ({ kind: "not", condition: call(qualifier) });
  it.each([
    ["body", call("Document")],
    ["captured negation", not("Document")],
  ] as const)("rejects conflicting qualifiers in the %s", (_, body) => {
    const validate = () =>
      validateProgramDefinition({
        rules: [{ head: { name: "p", terms: [variable("User")] }, body }],
      });
    expect(validate).toThrow(EngineError);
    expect(validate).toThrow(
      expect.objectContaining({
        code: "conflicting-variable-types",
        message: expect.stringContaining("Variable x has incompatible qualifiers"),
      }),
    );
  });
  it("keeps sibling negation locals independent", () => {
    expect(() =>
      validateProgramDefinition({
        rules: [
          {
            head: { name: "p", terms: [constant(true)] },
            body: { kind: "and", conditions: [not("User"), not("Document")] },
          },
        ],
      }),
    ).not.toThrow();
  });
});

describe("validateConstantValue", () => {
  describe("valid values", () => {
    it("accepts booleans", () => {
      expect(() => validateConstantValue(true)).not.toThrow();
      expect(() => validateConstantValue(false)).not.toThrow();
    });

    it("accepts valid strings", () => {
      expect(() => validateConstantValue("")).not.toThrow();
      expect(() => validateConstantValue("hello")).not.toThrow();
      expect(() => validateConstantValue("view")).not.toThrow();
      expect(() => validateConstantValue("🚀")).not.toThrow();
    });

    it("accepts safe integers", () => {
      expect(() => validateConstantValue(0)).not.toThrow();
      expect(() => validateConstantValue(42)).not.toThrow();
      expect(() => validateConstantValue(-100)).not.toThrow();
      expect(() => validateConstantValue(Number.MAX_SAFE_INTEGER)).not.toThrow();
      expect(() => validateConstantValue(Number.MIN_SAFE_INTEGER)).not.toThrow();
    });
  });

  it("preserves signed int64 values and canonicalizes safe bigint inputs", () => {
    expect(constant(9223372036854775807n).value).toBe(9223372036854775807n);
    expect(constant(-9223372036854775808n).value).toBe(-9223372036854775808n);
    expect(constant(42n).value).toBe(42);
    expect(() => constant(9223372036854775808n)).toThrow();
  });

  describe("invalid numbers", () => {
    it("rejects floats", () => {
      expect(() => validateConstantValue(3.14)).toThrow(/only integers allowed/);
      expect(() => validateConstantValue(0.1)).toThrow(/only integers allowed/);
      expect(() => validateConstantValue(-2.5)).toThrow(/only integers allowed/);
    });

    it("rejects NaN", () => {
      expect(() => validateConstantValue(NaN)).toThrow(/NaN, Infinity, -Infinity not allowed/);
    });

    it("rejects Infinity", () => {
      expect(() => validateConstantValue(Infinity)).toThrow(/NaN, Infinity, -Infinity not allowed/);
      expect(() => validateConstantValue(-Infinity)).toThrow(
        /NaN, Infinity, -Infinity not allowed/,
      );
    });

    it("rejects integers outside safe range", () => {
      expect(() => validateConstantValue(Number.MAX_SAFE_INTEGER + 1)).toThrow(/out of safe range/);
      expect(() => validateConstantValue(Number.MIN_SAFE_INTEGER - 1)).toThrow(/out of safe range/);
    });
  });

  describe("invalid strings", () => {
    it("rejects strings exceeding 64 KB", () => {
      // Create a string that's just over 64 KB
      const largeString = "a".repeat(65536);
      expect(() => validateConstantValue(largeString)).toThrow(/exceeds maximum length/);
    });

    it("accepts strings at exactly 64 KB", () => {
      // Create a string that's exactly 64 KB (65535 bytes)
      const maxString = "a".repeat(65535);
      expect(() => validateConstantValue(maxString)).not.toThrow();
    });

    it("correctly counts multi-byte UTF-8 characters", () => {
      // "🚀" is 4 bytes in UTF-8
      // So 16384 of them = 65536 bytes (just over limit)
      const justOverLimit = "🚀".repeat(16384);
      expect(() => validateConstantValue(justOverLimit)).toThrow(/exceeds maximum length/);

      // 16383 of them = 65532 bytes (just under limit)
      const justUnderLimit = "🚀".repeat(16383);
      expect(() => validateConstantValue(justUnderLimit)).not.toThrow();
    });
  });

  describe("invalid types", () => {
    it("rejects null", () => {
      expect(() => validateConstantValue(null)).toThrow(/Invalid constant value type/);
    });

    it("rejects undefined", () => {
      expect(() => validateConstantValue(undefined)).toThrow(/Invalid constant value type/);
    });

    it("rejects objects", () => {
      expect(() => validateConstantValue({})).toThrow(/Invalid constant value type/);
      expect(() => validateConstantValue({ key: "value" })).toThrow(/Invalid constant value type/);
    });

    it("rejects arrays", () => {
      expect(() => validateConstantValue([])).toThrow(/Invalid constant value type/);
      expect(() => validateConstantValue([1, 2, 3])).toThrow(/Invalid constant value type/);
    });
  });
});

describe("constant() helper", () => {
  it("creates valid constant terms", () => {
    expect(constant(true)).toEqual({ kind: "constant", value: true });
    expect(constant("view")).toEqual({ kind: "constant", value: "view" });
    expect(constant(42)).toEqual({ kind: "constant", value: 42 });
  });

  it("rejects invalid values", () => {
    expect(() => constant(3.14)).toThrow(/only integers allowed/);
    expect(() => constant(NaN)).toThrow(/NaN, Infinity, -Infinity not allowed/);
  });
});

describe("reserved identity types", () => {
  it.each(["String", "Integer", "number", "Bool", "BOOLEAN", "int"])(
    "rejects %s during ingestion",
    async (type) => {
      const { validateGroundTerm } = await import("./store/encoding.js");
      expect(() => validateGroundTerm({ kind: "identity", type, id: "one" })).toThrow(
        /reserved.*Use/,
      );
    },
  );
});

describe("reserved identities in direct policy inputs", () => {
  it("rejects reserved identity literals", async () => {
    const { compileProgram } = await import("./planning/query.js");
    expect(() =>
      compileProgram({
        rules: [{ head: { name: "p", terms: [{ kind: "identity", type: "Integer", id: "a" }] } }],
        programId: "reserved",
      }),
    ).toThrow(/reserved/);
  });
});
