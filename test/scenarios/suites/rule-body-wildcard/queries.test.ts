import { afterAll, expect, test } from "vitest";
import { createCompilationFixture } from "../../run.js";
import { captureCompiledSql, expectBindings } from "../../sql-assertions.js";
import { formatSqlForSnapshot, sqlSnapshotPath } from "../../sql-target.js";
import type { Fixture } from "../../suites.js";

const definition = {
  target: "embedded-postgres",
  datasets: { base: "base.vd" },
} satisfies Fixture;
const fixture = createCompilationFixture(import.meta.url, definition, {
  datasets: ["base"],
});
afterAll(fixture.close);

const caseNonNullEnvironment = fixture.sqlCase("requires-non-null-wildcard-column");
test(`${caseNonNullEnvironment.name} query skips rows missing a value at the wildcard position`, async () => {
  const query = "visible(secret_id)";
  expectBindings(await fixture.client.query(query), [
    { secret_id: { kind: "identity", type: "Secret", id: "assigned" } },
  ]);

  const { statements, runtimeMatch } = await captureCompiledSql(fixture, query, {
    result: "bindings",
  });
  expect(runtimeMatch, "prepared SQL and ordered parameters match execution").toBe(true);
  if (caseNonNullEnvironment.trackSql) {
    await expect(
      formatSqlForSnapshot(caseNonNullEnvironment.target, statements),
    ).toMatchFileSnapshot(sqlSnapshotPath(caseNonNullEnvironment));
  }
}, 30_000);

const caseHeadWildcard = fixture.sqlCase("supplies-head-wildcards");
test(`${caseHeadWildcard.name} check supplies independent head values and honors the qualifier`, async () => {
  const query = 'blocked(Secret:assigned, "edit", Environment:other)';
  expect(await fixture.client.check(query)).toBe(true);

  const { statements, runtimeMatch } = await captureCompiledSql(fixture, query, {
    result: "check",
  });
  expect(runtimeMatch, "prepared SQL and ordered parameters match execution").toBe(true);
  if (caseHeadWildcard.trackSql) {
    await expect(formatSqlForSnapshot(caseHeadWildcard.target, statements)).toMatchFileSnapshot(
      sqlSnapshotPath(caseHeadWildcard),
    );
  }
  expect(await fixture.client.check('blocked(Secret:assigned, "edit", Secret:other)')).toBe(false);
}, 30_000);
