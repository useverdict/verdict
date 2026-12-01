import { describe, it, expect } from "vitest";
import {
  discoverFixtures,
  loadFixture,
  byteOffsetToLineCol,
} from "../../../test/test-fixtures/src/index.js";
import { parseProgram } from "./parser.js";
import { validateProgramDeclarations, type ValidationError } from "./validate.js";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const fixturesDir = join(
  dirname(fileURLToPath(import.meta.url)),
  "../../../test/test-fixtures/fixtures",
);

/**
 * Convert a ValidationError to the format used by fixture expectations.
 * Maps byte-offset spans to line numbers for comparison.
 */
function toExpected(source: string, error: ValidationError) {
  const start = byteOffsetToLineCol(source, error.span.start);
  return {
    line: start.line,
    severity: "error" as const,
    message: error.message,
  };
}

describe("validateProgramDeclarations (error fixtures)", () => {
  const fixtures = discoverFixtures(join(fixturesDir, "errors"));

  for (const fixturePath of fixtures) {
    const name = fixturePath.split("/").pop()!.replace(".vd", "");

    it(name, () => {
      const { source, expected } = loadFixture(fixturePath);
      const result = parseProgram(source);
      expect(result.ok).toBe(true);
      if (!result.ok) return;

      const errors = validateProgramDeclarations(result.program);
      const actual = errors.map((e) => toExpected(source, e));

      // The compiler path only produces errors, not warnings.
      // Filter expected diagnostics to errors only for comparison.
      // Sort both by line+message for order-independent comparison.
      const expectedErrors = expected.filter((e) => e.severity === "error");
      const sort = <T extends { line: number; message: string }>(arr: T[]) =>
        [...arr].sort((a, b) => a.line - b.line || a.message.localeCompare(b.message));
      expect(sort(actual)).toEqual(sort(expectedErrors));
    });
  }
});

describe("validateProgramDeclarations (valid fixtures)", () => {
  const fixtures = discoverFixtures(join(fixturesDir, "valid"));

  for (const fixturePath of fixtures) {
    const name = fixturePath.split("/").pop()!.replace(".vd", "");

    it(name, () => {
      const { source } = loadFixture(fixturePath);
      const result = parseProgram(source);
      expect(result.ok).toBe(true);
      if (!result.ok) return;

      const errors = validateProgramDeclarations(result.program);
      expect(errors).toEqual([]);
    });
  }
});

describe("inline test validation", () => {
  it("rejects unsafe local clauses while accepting open assertion variables", () => {
    const source = 'test "invalid" { role(actor, "editor"); assert allow(User:alice, action); }';
    const parsed = parseProgram(source);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(validateProgramDeclarations(parsed.program)).toMatchObject([
      {
        message: expect.stringMatching(/Unsafe variable/i),
        span: { start: source.indexOf("actor") },
      },
    ]);
  });

  it("accepts exact int64 integers in inline tests", () => {
    const parsed = parseProgram(
      'test "large" { role(9223372036854775807); assert not role(-9223372036854775808); }',
    );
    expect(parsed.ok).toBe(true);
    if (parsed.ok) expect(validateProgramDeclarations(parsed.program)).toEqual([]);
  });
});

it("rejects duplicate typed policy facts while allowing distinct types and conditional heads", () => {
  const parsed = parseProgram(
    'p("a"); second: p( "a" ); p(User:a); p(true); p(1); p("a") if q("yes");',
  );
  expect(parsed.ok).toBe(true);
  if (!parsed.ok) return;
  expect(
    validateProgramDeclarations(parsed.program).filter((e) => e.code === "duplicate-policy-fact"),
  ).toHaveLength(1);
});

it("rejects duplicate int64 policy facts without rejecting distinct integers", () => {
  const parsed = parseProgram(
    "p(9223372036854775807); p(9223372036854775806); p(9223372036854775807);",
  );
  expect(parsed.ok).toBe(true);
  if (!parsed.ok) return;
  expect(validateProgramDeclarations(parsed.program)).toMatchObject([
    { code: "duplicate-policy-fact" },
  ]);
});

it("keeps qualifier names independent across existential negation scopes", () => {
  const parsed = parseProgram(
    "declare known(User); declare first(User); declare second(Group); p(x) if known(x) and not first(local:User) and not second(local:Group);",
  );
  if (!parsed.ok) throw parsed.error;
  expect(validateProgramDeclarations(parsed.program)).toEqual([]);
});
