import { describe, expect, it } from "vitest";
import { buildResultCacheKey } from "./evaluation/cache-key.js";
import type { Query, Term } from "./types.js";

function constant(value: string | number | boolean): Term {
  return { kind: "constant", value };
}

function identity(type: string, id: string): Term {
  return { kind: "identity", type, id };
}

function variable(name: string, qualifier?: string): Term {
  return qualifier ? { kind: "variable", name, qualifier } : { kind: "variable", name };
}

function query(name: string, ...terms: Term[]): Query {
  return { name, terms };
}

describe("buildResultCacheKey", () => {
  it("includes identity IDs and policy identity", () => {
    const request = query(
      "allow",
      identity("User", "alice"),
      constant("read"),
      identity("Document", "doc1"),
    );
    expect(buildResultCacheKey(request, "v3")).not.toBe(buildResultCacheKey(request, "v4"));
  });

  it("distinguishes identity IDs and types", () => {
    const alice = buildResultCacheKey(query("member", identity("User", "same")));
    const bob = buildResultCacheKey(query("member", identity("User", "bob")));
    const team = buildResultCacheKey(query("member", identity("Team", "same")));
    expect(new Set([alice, bob, team])).toHaveLength(3);
  });

  it("encodes constant value types and qualified variables", () => {
    const values = [
      constant("1"),
      constant(1),
      constant(true),
      variable("x"),
      variable("x", "User"),
    ];
    expect(new Set(values.map((value) => buildResultCacheKey(query("q", value))))).toHaveLength(
      values.length,
    );
  });

  it("separates delimiters inside values from tuple and policy boundaries", () => {
    expect(buildResultCacheKey(query("q", identity("User", "a:b")))).not.toBe(
      buildResultCacheKey(query("q", identity("User:a", "b"))),
    );
    expect(buildResultCacheKey(query("q", constant("a|c:str:b"), constant("c")))).not.toBe(
      buildResultCacheKey(query("q", constant("a"), constant("b|c:str:c"))),
    );
    expect(buildResultCacheKey(query("q", constant("x")), "p:r")).not.toBe(
      buildResultCacheKey(query("r:q", constant("x")), "p"),
    );
  });
});
