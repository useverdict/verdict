import { expect, it } from "vitest";
import { parseProgram, validateProgramDeclarations } from "./index.js";

it("parses quantified assertions and assumptions", () => {
  const parsed = parseProgram(
    '@profile("general") declare owns(User, Document); invariant "ownership" { assume a = b if owns(a: User, d: Document) and owns(b, d); assert owns(u: User, d: Document) if owns(u, d); }',
  );
  expect(parsed.ok).toBe(true);
  if (!parsed.ok) return;
  expect(parsed.program.invariants).toHaveLength(1);
  expect(validateProgramDeclarations(parsed.program)).toEqual([]);
});

it("parses conjunctive and disjunctive assume constraints", () => {
  const parsed = parseProgram(
    '@profile("general") declare p(User); declare q(User); invariant "mix" { assume p(a) and q(a); assume (p(a) or q(a)) if p(a: User); assert not p(a) if q(a); }',
  );
  expect(parsed.ok).toBe(true);
  if (!parsed.ok) return;
  expect(parsed.program.invariants?.[0]?.statements).toHaveLength(3);
  expect(validateProgramDeclarations(parsed.program)).toEqual([]);
});

it("rejects a trailing semicolon after invariant blocks", () => {
  expect(parseProgram('invariant "block" { assert p(User:a); };').ok).toBe(false);
});

it("rejects fixture statements inside invariants", () => {
  expect(parseProgram('invariant "invalid" { owns(User:a, Document:b); }').ok).toBe(false);
});

it("rejects undefined predicates and identity qualifiers", () => {
  const parsed = parseProgram(
    '@profile("general") declare p(User); invariant "invalid" { assert missing(u: Unknown); assert p(u: Document); }',
  );
  expect(parsed.ok).toBe(true);
  if (!parsed.ok) return;
  expect(validateProgramDeclarations(parsed.program).length).toBeGreaterThanOrEqual(2);
});

it("parses file assumptions and contextual predicate names", () => {
  const parsed = parseProgram(
    '// @verdict:validate top_level_assumptions=allow\n@profile("general") declare assume(User); invariant(User:a); assume assume(u) if invariant(u); invariant "check" { assert assume(User:a); }',
  );
  if (!parsed.ok) throw parsed.error;
  expect(parsed.program.assumptions).toHaveLength(1);
  expect(validateProgramDeclarations(parsed.program)).toEqual([]);
});

it("rejects file assumptions by default", () => {
  const parsed = parseProgram(
    '@profile("general") declare assume(User); invariant(User:a); assume assume(u) if invariant(u); invariant "check" { assert assume(User:a); }',
  );
  if (!parsed.ok) throw parsed.error;
  expect(parsed.program.assumptions).toHaveLength(1);
  expect(validateProgramDeclarations(parsed.program)).toEqual([
    expect.objectContaining({
      code: "top-level-assumption",
      message: expect.stringContaining(
        "opt in with '// @verdict:validate top_level_assumptions=allow'",
      ),
    }),
  ]);
});

it("admits file assumptions through the host option", () => {
  const parsed = parseProgram(
    '@profile("general") declare assume(User); invariant(User:a); assume assume(u) if invariant(u); invariant "check" { assert assume(User:a); }',
  );
  if (!parsed.ok) throw parsed.error;
  expect(validateProgramDeclarations(parsed.program, { topLevelAssumptions: "allow" })).toEqual([]);
});

it("validates file assumptions even without invariants", () => {
  const parsed = parseProgram(
    "// @verdict:validate top_level_assumptions=allow\nassume missing(User:a);",
  );
  if (!parsed.ok) throw parsed.error;
  const errors = validateProgramDeclarations(parsed.program);
  expect(errors.map((e) => e.message)).toContain("Undefined predicate missing/1");
  expect(errors.every((e) => e.code !== "top-level-assumption")).toBe(true);
});

it("accepts synthetic authorization predicates", () => {
  const parsed = parseProgram(
    'invariant "check" { assert not allow(User:a, "read", Doc:d); assert not deny(User:a, "read", Doc:d); }',
  );
  if (!parsed.ok) throw parsed.error;
  expect(validateProgramDeclarations(parsed.program)).toEqual([]);
});
