import { expect, it } from "vitest";
import { parseProgram, validateProgramDeclarations } from "./index.js";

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
