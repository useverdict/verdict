import { formatSqlForSnapshot, sqlSnapshotPath } from "../../sql-target.js";
import { afterAll, expect, test } from "vitest";
import { createCompilationFixture, sqlCase } from "../../run.js";
import { expectBindings, captureCompiledSql } from "../../sql-assertions.js";
import type { Fixture } from "../../suites.js";

const definition = {
  target: "embedded-postgres",
  datasets: { base: "base.vd" },
} satisfies Fixture;
const fixture = createCompilationFixture(import.meta.url, definition, {
  datasets: ["base"],
});
afterAll(fixture.close);

const caseViewCheck = sqlCase(import.meta.url, definition.target, "view-check");
test(`${caseViewCheck.name} check finds membership through a mapped view`, async () => {
  const query = "allow(User:alice, Team:infra)";

  expect(await fixture.client.check(query)).toBe(true);
  const { statements, runtimeMatch } = await captureCompiledSql(fixture, query, {
    result: "check",
  });
  expect(runtimeMatch, "prepared SQL and ordered parameters match execution").toBe(true);
  if (caseViewCheck.trackSql) {
    await expect(formatSqlForSnapshot(caseViewCheck.target, statements)).toMatchFileSnapshot(
      sqlSnapshotPath(caseViewCheck),
    );
  }
}, 30_000);

const caseViewMemberships = sqlCase(import.meta.url, definition.target, "view-memberships");
test(`${caseViewMemberships.name} query returns membership bindings from a mapped view`, async () => {
  const query = "allow(User:alice, team)";

  const result = await fixture.client.query(query);
  expectBindings(result, [{ team: { kind: "identity", type: "Team", id: "infra" } }]);
  const { statements, runtimeMatch } = await captureCompiledSql(fixture, query, {
    result: "bindings",
  });
  expect(runtimeMatch, "prepared SQL and ordered parameters match execution").toBe(true);
  if (caseViewMemberships.trackSql) {
    await expect(formatSqlForSnapshot(caseViewMemberships.target, statements)).toMatchFileSnapshot(
      sqlSnapshotPath(caseViewMemberships),
    );
  }
}, 30_000);
