import { expect } from "vitest";
import { normalizeBindings } from "./run.js";
import type { CapturedStatement, createCompilationFixture } from "./run.js";
import { equalStatements } from "./sql-target.js";
import type { Statement } from "./sql-target.js";

type BindingRows = Parameters<typeof normalizeBindings>[0];

/** Compare expected typed bindings without depending on row order. */
export function expectBindings(
  actual: BindingRows,
  expected: BindingRows,
  multiplicity?: "bag" | "set",
): void {
  expect(normalizeBindings(actual, multiplicity)).toEqual(
    normalizeBindings(expected, multiplicity),
  );
}

/** Assert whether captured statements contain a `WITH RECURSIVE` clause. */
export function expectRecursiveSql(statements: readonly Statement[], recursive: boolean): void {
  expect(
    statements.some(({ sql }) => /\bWITH RECURSIVE\b/i.test(sql)),
    `WITH RECURSIVE present should be ${recursive}`,
  ).toBe(recursive);
}

/** Compare prepared and executed SQL in order. */
export async function captureCompiledSql(
  fixture: ReturnType<typeof createCompilationFixture>,
  ...[query, options]: Parameters<
    ReturnType<typeof createCompilationFixture>["compiler"]["compile"]
  >
): Promise<{ statements: readonly CapturedStatement[]; runtimeMatch: boolean }> {
  const statements = await fixture.compiler.compile(query, options);
  const executed = await fixture.executedStatements();
  const runtimeMatch = equalStatements(statements, executed);
  return { statements, runtimeMatch };
}
