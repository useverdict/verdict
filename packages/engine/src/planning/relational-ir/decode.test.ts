import { createEvaluationTermCodec } from "../../store/identity-codec.js";
import { describe, expect, it } from "vitest";
import { decode } from "./decode.js";

describe("ordinary relational binding decode", () => {
  it.each([
    ["floating-point", 1.5],
    ["unsafe-integer", Number.MAX_SAFE_INTEGER + 1],
  ])("rejects a tagged %s integer", (_description, value) => {
    expect(() =>
      decode({
        encoding: createEvaluationTermCodec({
          encoding: "compact-v1",
          allocationVersion: 1,
          nextCode: 16,
          entries: [],
        }),
        rows: [
          {
            term_typeCode: 3,
            term_val: value,
          },
        ],
        output: {
          result: { kind: "bindings", outputs: [] },
          bindings: [
            {
              name: "value",
              type: { kind: "constant", valueType: "number" },
              source: {
                kind: "columns",
                columns: {
                  typeCode: "term_typeCode",
                  val: "term_val",
                },
              },
            },
          ],
        },
        trace: null,
        values: {},
      }),
    ).toThrow("Invalid compact term payload");
  });
});
