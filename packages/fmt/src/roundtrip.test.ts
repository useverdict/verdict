import { describe, it, expect } from "vitest";
import { format } from "./index.js";
import { parseProgram } from "@useverdict/language";

/**
 * Roundtrip tests verify that formatting preserves semantics: the compiler
 * parser produces the same AST from the formatted output as from the original
 * input. This catches formatting bugs that would change the meaning of a
 * program (e.g. dropping a condition, reordering arguments).
 */

/** Strip spans from AST nodes so structural equality can be compared. */
function stripSpans(obj: unknown): unknown {
  if (obj === null || obj === undefined) return obj;
  if (typeof obj !== "object") return obj;
  if (Array.isArray(obj)) return obj.map(stripSpans);
  const result: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(obj as Record<string, unknown>)) {
    if (key === "span") continue;
    result[key] = stripSpans(value);
  }
  return result;
}

function parseToAst(source: string) {
  const result = parseProgram(source);
  if (!result.ok) throw result.error;
  return stripSpans(result.program);
}

const roundtripCases = [
  [
    "invariant with conditional assumptions and assertions",
    'invariant "ownership" { assume a=b if owns(a:User,d:Document) and owns(b,d); assert not owns(u:User,_) if not member(u); }',
  ],
  [
    "invariant with conjunctive and disjunctive assume constraints",
    'invariant "mix" { assume p(a) and q(a); assume (p(a) or q(a)) if p(a); assert not p(a) if q(a); }',
  ],
  [
    "advisory fact declarations",
    "declare member(User, Team); declare attr(Document, string, *); declare value(int, boolean, primitive); fact(User:alice);",
  ],
  ["simple fact", "allow(x)"],
  ["fact with identity", "admin(User:alice)"],
  ["fact with multiple args", 'allow(User:alice, "view", doc:Document)'],
  ["rule with single-atom body", "allow(x) if admin(x)"],
  ["rule with not", "allow(x) if not banned(x)"],
  ["rule with comparison", "check(x) if budget(x, n) and n > 1000"],
  ["rule with and body", "allow(x) if has_role(x) and is_active(x)"],
  ["rule with or body", "allow(x) if is_admin(x) or has_role(x)"],
  ["rule with nested precedence", "a(x) if b(x) or c(x) and d(x)"],
  ["rule with parenthesized group", "allow(x) if a(x) and (b(x) or c(x))"],
  ["labeled rule", "my_label: allow(x) if admin(x)"],
  ["multi-rule policy", 'allow(user, "view") if viewer(user)\nallow(user, "edit") if editor(user)'],
  [
    "complex policy",
    'admin(User:alice)\nviewer_read: allow(user, "view") if viewer(user)\nallow(user, "edit") if editor(user)',
  ],
  ["comparison operators", "check(x) if score(x, s) and s >= 50 and s <= 100"],
  ["qualified variables", "allow(user:User, resource:Document) if has_role(user, resource)"],
  ["identity with quoted value", 'notify(User:"alice@example.com", "login")'],
  ["boolean arguments", "active(true, false)"],
  ["negative integer", "offset(-7)"],
  ["empty predicate in body", "allow(x) if active()"],
  ["double not", "allow(x) if not not banned(x)"],
  ["not with parenthesized or", "allow(x) if not (a(x) or b(x))"],
  ["not with parenthesized and", "allow(x) if not (a(x) and b(x))"],
  ["parenthesized single atom body", "allow(x) if (admin(x))"],
  ["identity with quoted special chars", 'admin(User:"alice.smith")'],
  ["empty string argument", 'greet("")'],
  ["string with escapes", 'greet("hello \\"world\\"")'],
  [
    "inline test block",
    'allow(actor) if role(actor)\ntest "role check" { role(User:alice); assert allow(User:alice); assert not allow(User:bob); }',
  ],
];

describe("Roundtrip: formatted output parses to same AST", () => {
  for (const [name, input] of roundtripCases) {
    it(name, async () => {
      const formatted = await format(input);
      const originalAst = parseToAst(input);
      const formattedAst = parseToAst(formatted);
      expect(formattedAst).toEqual(originalAst);
    });
  }
});

describe("contextual mutation keyword labels", () => {
  it.each([
    ["commit: p(1); delete: p(2); p(x)?;", "commit: p(1);\n\ndelete: p(2);\n\np(x)?;\n"],
    ["commit: p(x)?; delete: p(?x)?;", "commit: p(x)?;\n\ndelete: p(?x)?;\n"],
  ])("preserves keyword labels and program semantics: %s", async (source, expected) => {
    const formatted = await format(source);
    expect(formatted).toBe(expected);
    expect(parseToAst(formatted)).toEqual(parseToAst(source));
  });
});

describe("query block scopes", () => {
  it.each(["query", "commit", "delete", "assert", "fact", "test"])(
    "preserves block labels, local statements, comments, and contextual %s names",
    async (keyword) => {
      const source = `${keyword}: p(1); snapshot: query { // context\n declare q(int); q(x) if p(x); selected: q(?x)?; assert q(1); }; test "t" { ${keyword}: query { query(2); ${keyword}: query(x)?; } }`;
      const formatted = await format(source);
      expect(parseToAst(formatted)).toEqual(parseToAst(source));
      expect(formatted).toContain("snapshot: query { // context");
      expect(formatted).toContain("  selected: q(?x)?;");
      expect(await format(formatted)).toBe(formatted);
    },
  );
});

it("roundtrips scalar definitions and sequential assignments across scopes", async () => {
  const source = `declare $time:int; const $limit=10;
let $time=1;
test "clock" {
  const $enabled=true;
  declare $user:User;
  let $user=User:alice;
  let $time=2;
  query { let $time=3; assert current($time); }
  let $time=4;
}`;
  const formatted = await format(source);
  expect(parseToAst(formatted)).toEqual(parseToAst(source));
  expect(await format(formatted)).toBe(formatted);
});
