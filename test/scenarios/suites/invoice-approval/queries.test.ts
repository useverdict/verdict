import { formatSqlForSnapshot, sqlSnapshotPath } from "../../sql-target.js";
import { afterAll, expect, test } from "vitest";
import { createCompilationFixture, sqlCase } from "../../run.js";
import { expectBindings, captureCompiledSql } from "../../sql-assertions.js";
import type { Fixture } from "../../suites.js";
const actor = 'User:"00000000-0000-0000-0000-000000000001"';

const definition = {
  target: "embedded-postgres",
  datasets: { base: "base.vd" },
} satisfies Fixture;
const fixture = createCompilationFixture(import.meta.url, definition, {
  datasets: ["base"],
});
afterAll(fixture.close);

const caseMatchesBigint = sqlCase(import.meta.url, definition.target, "matches-bigint");
test(`${caseMatchesBigint.name} check matches a mapped bigint invoice identifier`, async () => {
  const query = `approval_amount(${actor}, Invoice:open, 9223372036854775807)`;

  expect(await fixture.client.check(query)).toBe(true);
  const { statements, runtimeMatch } = await captureCompiledSql(fixture, query, {
    result: "check",
  });
  expect(runtimeMatch, "prepared SQL and ordered parameters match execution").toBe(true);
  if (caseMatchesBigint.trackSql) {
    await expect(formatSqlForSnapshot(caseMatchesBigint.target, statements)).toMatchFileSnapshot(
      sqlSnapshotPath(caseMatchesBigint),
    );
  }
}, 30_000);

const caseClosedInvoice = sqlCase(import.meta.url, definition.target, "closed-invoice");
test(`${caseClosedInvoice.name} check denies approval of a closed invoice`, async () => {
  const query = `approval_amount(${actor}, Invoice:closed, 17)`;

  expect(await fixture.client.check(query)).toBe(false);
  const { statements, runtimeMatch } = await captureCompiledSql(fixture, query, {
    result: "check",
  });
  expect(runtimeMatch, "prepared SQL and ordered parameters match execution").toBe(true);
  if (caseClosedInvoice.trackSql) {
    await expect(formatSqlForSnapshot(caseClosedInvoice.target, statements)).toMatchFileSnapshot(
      sqlSnapshotPath(caseClosedInvoice),
    );
  }
}, 30_000);

const caseReturnsBigint = sqlCase(import.meta.url, definition.target, "returns-bigint");
test(`${caseReturnsBigint.name} query preserves bigint invoice identifiers in returned bindings`, async () => {
  const query = `approval_amount(${actor}, Invoice:open, amount)`;

  const result = await fixture.client.query(query);
  expectBindings(result, [{ amount: { kind: "constant", value: 9223372036854775807n } }]);
  const { statements, runtimeMatch } = await captureCompiledSql(fixture, query, {
    result: "bindings",
  });
  expect(runtimeMatch, "prepared SQL and ordered parameters match execution").toBe(true);
  if (caseReturnsBigint.trackSql) {
    await expect(formatSqlForSnapshot(caseReturnsBigint.target, statements)).toMatchFileSnapshot(
      sqlSnapshotPath(caseReturnsBigint),
    );
  }
}, 30_000);
