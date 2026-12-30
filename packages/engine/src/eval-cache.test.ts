import { describe, expect, it } from "vitest";
import { buildFactKey } from "./evaluation/cache-key.js";
import type { Fact, GroundTerm } from "./types.js";

function constant(value: string | number | boolean): GroundTerm {
  return { kind: "constant", value };
}

function identity(type: string, id: string): GroundTerm {
  return { kind: "identity", type, id };
}

function query(name: string, ...terms: GroundTerm[]): Fact {
  return { name, terms };
}

describe("buildFactKey", () => {
  it("distinguishes identity IDs and types", () => {
    const alice = buildFactKey(query("member", identity("User", "same")));
    const bob = buildFactKey(query("member", identity("User", "bob")));
    const team = buildFactKey(query("member", identity("Team", "same")));
    expect(new Set([alice, bob, team])).toHaveLength(3);
  });

  it("encodes constant value types", () => {
    const values = [constant("1"), constant(1), constant(true)];
    expect(new Set(values.map((value) => buildFactKey(query("q", value))))).toHaveLength(
      values.length,
    );
  });

  it("separates delimiters inside values from tuple boundaries", () => {
    expect(buildFactKey(query("q", identity("User", "a:b")))).not.toBe(
      buildFactKey(query("q", identity("User:a", "b"))),
    );
    expect(buildFactKey(query("q", constant("a|c:str:b"), constant("c")))).not.toBe(
      buildFactKey(query("q", constant("a"), constant("b|c:str:c"))),
    );
  });
});
