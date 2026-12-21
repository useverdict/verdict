import { formatSqlForSnapshot, sqlSnapshotPath } from "../../sql-target.js";
import { afterAll, expect, test } from "vitest";
import { captureCompiledSql } from "../../sql-assertions.js";
import { createCompilationFixture, sqlCase } from "../../run.js";
import type { Fixture } from "../../suites.js";

const definition = {
  target: "sqlite-split",
  datasets: { base: "base.vd" },
} satisfies Fixture;
const fixture = createCompilationFixture(import.meta.url, definition, {
  datasets: ["base"],
});
afterAll(fixture.close);

const caseUnexcludedTeam = sqlCase(import.meta.url, definition.target, "unexcluded-team");
test(`${caseUnexcludedTeam.name} check finds a team that passes the correlated exclusion`, async () => {
  const query = 'allow(User:alice, "read", Document:guide)';

  expect(await fixture.client.check(query)).toBe(true);
  const { statements, runtimeMatch } = await captureCompiledSql(fixture, query, {
    result: "check",
  });
  expect(runtimeMatch, "prepared SQL and ordered parameters match execution").toBe(true);
  await expect(formatSqlForSnapshot(caseUnexcludedTeam.target, statements)).toMatchFileSnapshot(
    sqlSnapshotPath(caseUnexcludedTeam),
  );
}, 30_000);

const caseLastExclusion = sqlCase(import.meta.url, definition.target, "last-exclusion", false);
test(`${caseLastExclusion.name} check denies access when the final matching team is excluded`, async () => {
  const query = 'allow(User:blocked, "read", Document:guide)';

  expect(await fixture.client.check(query)).toBe(false);
  const { runtimeMatch } = await captureCompiledSql(fixture, query, {
    result: "check",
  });
  expect(runtimeMatch, "prepared SQL and ordered parameters match execution").toBe(true);
}, 30_000);

const caseNoMembership = sqlCase(import.meta.url, definition.target, "no-membership", false);
test(`${caseNoMembership.name} check denies access without team membership`, async () => {
  const query = 'allow(User:outsider, "read", Document:guide)';

  expect(await fixture.client.check(query)).toBe(false);
  const { runtimeMatch } = await captureCompiledSql(fixture, query, {
    result: "check",
  });
  expect(runtimeMatch, "prepared SQL and ordered parameters match execution").toBe(true);
}, 30_000);
