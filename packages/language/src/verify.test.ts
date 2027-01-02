import { expect, it } from "vitest";
import { describeProgram, parseProgram, validateProgramDeclarations } from "./index.js";

it("parses quantified assertions and assumptions", () => {
  const parsed = parseProgram(
    '@profile("general") declare owns(User, Document); verify "ownership" { assume a = b if owns(a: User, d: Document) and owns(b, d); assert owns(u: User, d: Document) if owns(u, d); }',
  );
  expect(parsed.ok).toBe(true);
  if (!parsed.ok) return;
  expect(parsed.program.verifications).toMatchObject([{ kind: "verify-block" }]);
  expect(validateProgramDeclarations(parsed.program)).toEqual([]);
});

it("parses conjunctive and disjunctive assume constraints", () => {
  const parsed = parseProgram(
    '@profile("general") declare p(User); declare q(User); verify "mix" { assume p(a) and q(a); assume (p(a) or q(a)) if p(a: User); assert not p(a) if q(a); }',
  );
  expect(parsed.ok).toBe(true);
  if (!parsed.ok) return;
  expect(parsed.program.verifications?.[0]?.statements).toHaveLength(3);
  expect(validateProgramDeclarations(parsed.program)).toEqual([]);
});

it("rejects a trailing semicolon after verify blocks", () => {
  expect(parseProgram('verify "block" { assert p(User:a); };').ok).toBe(false);
});

it("rejects fixture statements inside verifications", () => {
  expect(parseProgram('verify "invalid" { owns(User:a, Document:b); }').ok).toBe(false);
});

it("rejects undefined predicates and identity qualifiers", () => {
  const parsed = parseProgram(
    '@profile("general") declare p(User); verify "invalid" { assert missing(u: Unknown); assert p(u: Document); }',
  );
  expect(parsed.ok).toBe(true);
  if (!parsed.ok) return;
  expect(validateProgramDeclarations(parsed.program).length).toBeGreaterThanOrEqual(2);
});

it("parses file assumptions and contextual predicate names", () => {
  const parsed = parseProgram(
    '@profile("general") declare assume(User); verify: verify(User:a); assume assume(u) if verify(u); verify "check" { assert assume(User:a); }',
  );
  if (!parsed.ok) throw parsed.error;
  expect(parsed.program.assumptions).toHaveLength(1);
  expect(validateProgramDeclarations(parsed.program)).toEqual([]);
});

it("rejects legacy invariant blocks", () => {
  expect(parseProgram('invariant "old" { assert p(User:a); }').ok).toBe(false);
});

it("requires an assertion in a verify block", () => {
  const parsed = parseProgram('verify "empty" {}');
  if (!parsed.ok) throw parsed.error;
  expect(validateProgramDeclarations(parsed.program)).toContainEqual(
    expect.objectContaining({ code: "empty-verify" }),
  );
});

it("validates file assumptions even without verifications", () => {
  const parsed = parseProgram("assume missing(User:a);");
  if (!parsed.ok) throw parsed.error;
  const errors = validateProgramDeclarations(parsed.program);
  expect(errors.map((e) => e.message)).toContain("Undefined predicate missing/1");
});

it("accepts synthetic authorization predicates", () => {
  const parsed = parseProgram(
    'verify "check" { assert not allow(User:a, "read", Doc:d); assert not deny(User:a, "read", Doc:d); }',
  );
  if (!parsed.ok) throw parsed.error;
  expect(validateProgramDeclarations(parsed.program)).toEqual([]);
});

it("registers labels across transparent tag blocks and skipped verification blocks", () => {
  const source =
    'a: declare p(int); b: const $n = 1; c: verify "v" { a: assume p(1); b: assert p(1); } d: test "t" { a: commit { a: p(1); b: delete p(1); } }';
  expect(parseProgram(source).ok).toBe(true);
  for (const tail of ["@tag(#a) { a: p(1); }", "c: p(1);", "d: p(1);"])
    expect(parseProgram(source + tail, { skipVerification: true }).ok).toBe(false);
});

it("renders invariant metadata before constant substitution and counts bare assumptions", () => {
  const result = parseProgram(
    '@profile("general"); @context input: declare p(User); declare q(User); const $u = User:a; assume p(User:a); @data_invariant("reason") check: assume not not q(x: User) if p(x) and x = $u; @data_invariant assume not (p(x) and q(x));',
  );
  if (!result.ok) throw result.error;
  expect(describeProgram(result.program, { hostMode: "test" }).dataInvariants).toEqual([
    {
      id: "check",
      label: "check",
      rule: "assume q(x:User) if p(x) and x = $u",
      rationale: "reason",
      predicates: ["p", "q"],
      contextPredicates: ["p"],
    },
    {
      id: "#assume_3",
      rule: "assume not (p(x) and q(x))",
      predicates: ["p", "q"],
      contextPredicates: ["p"],
    },
  ]);
});

it.each([
  "assume p(y) if p(x);",
  "assume p(x) if p(x) or p(y);",
  "assume p(x) if p(x) and x = $runtime;",
  "assume p(x) if p(x) and x = true;",
  "assume p(x) if p(x) and x < User:a;",
  "assume p(x) if missing(x);",
])("rejects invalid invariant %s", (rule) => {
  const result = parseProgram("declare p(int); declare $runtime: int; @data_invariant " + rule);
  if (!result.ok) throw result.error;
  expect(validateProgramDeclarations(result.program, { hostMode: "managed" })).toContainEqual(
    expect.objectContaining({ code: "invalid-data-invariant" }),
  );
});

it("checks overloaded signatures and preserves dot attributes in canonical rules", () => {
  const parsed = parseProgram(
    '@profile("general"); declare p(User); declare p(int); declare has_attribute(User,string,int); @data_invariant assume x = User:"a b" if p(x) and x.age > 0;',
  );
  if (!parsed.ok) throw parsed.error;
  expect(describeProgram(parsed.program).dataInvariants).toEqual([
    {
      id: "#assume_1",
      rule: 'assume x = User:"a b" if p(x) and x.age > 0',
      predicates: ["has_attribute", "p"],
      contextPredicates: [],
    },
  ]);
});

it.each([
  "assume p(x);",
  "assume not (p(x) or p(y));",
  "assume not (p(x) and not p(y));",
  "assume p(x) and p(y) if p(x);",
  "assume not p(x)",
])("rejects malformed invariant syntax %s", (rule) => {
  expect(parseProgram("declare p(int); @data_invariant " + rule).ok).toBe(false);
});

it("accepts bare assumptions and labeled verification items without semicolons", () => {
  const source = `assume p(1)
    verify "v" { ok: assert p(1) }
    verify "w" { a1: assume p(1) if q(1) }`;
  const parsed = parseProgram(source);
  if (!parsed.ok) throw parsed.error;
  expect(parsed.program.assumptions).toHaveLength(1);
  expect(parsed.program.verifications?.map((block) => block.statements[0].label)).toEqual([
    "ok",
    "a1",
  ]);
  expect(
    parsed.program.verifications?.map((block) =>
      source.slice(block.statements[0].span.start, block.statements[0].span.end),
    ),
  ).toEqual(["assert p(1)", "assume p(1) if q(1)"]);
});
