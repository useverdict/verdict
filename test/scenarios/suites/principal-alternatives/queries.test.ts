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

const caseUserGrant = sqlCase(import.meta.url, definition.target, "user-grant");
test(`${caseUserGrant.name} check accepts a grant to a user`, async () => {
  const query = "allow(User:reviewer, Document:draft)";

  expect(await fixture.client.check(query)).toBe(true);
  const { statements, runtimeMatch } = await captureCompiledSql(fixture, query, {
    result: "check",
  });
  expect(runtimeMatch, "prepared SQL and ordered parameters match execution").toBe(true);
  if (caseUserGrant.trackSql) {
    await expect(formatSqlForSnapshot(caseUserGrant.target, statements)).toMatchFileSnapshot(
      sqlSnapshotPath(caseUserGrant),
    );
  }
}, 30_000);

const caseServiceGrant = sqlCase(import.meta.url, definition.target, "service-grant");
test(`${caseServiceGrant.name} check accepts a grant to a service account`, async () => {
  const query = "allow(ServiceAccount:reviewer, Document:status)";

  expect(await fixture.client.check(query)).toBe(true);
  const { statements, runtimeMatch } = await captureCompiledSql(fixture, query, {
    result: "check",
  });
  expect(runtimeMatch, "prepared SQL and ordered parameters match execution").toBe(true);
  if (caseServiceGrant.trackSql) {
    await expect(formatSqlForSnapshot(caseServiceGrant.target, statements)).toMatchFileSnapshot(
      sqlSnapshotPath(caseServiceGrant),
    );
  }
}, 30_000);

const caseSameIdWrongType = sqlCase(import.meta.url, definition.target, "same-id-wrong-type");
test(`${caseSameIdWrongType.name} check rejects a grant to a different principal type with the same ID`, async () => {
  const query = "allow(ServiceAccount:reviewer, Document:draft)";

  expect(await fixture.client.check(query)).toBe(false);
  const { statements, runtimeMatch } = await captureCompiledSql(fixture, query, {
    result: "check",
  });
  expect(runtimeMatch, "prepared SQL and ordered parameters match execution").toBe(true);
  if (caseSameIdWrongType.trackSql) {
    await expect(formatSqlForSnapshot(caseSameIdWrongType.target, statements)).toMatchFileSnapshot(
      sqlSnapshotPath(caseSameIdWrongType),
    );
  }
}, 30_000);

const caseListGrantees = sqlCase(import.meta.url, definition.target, "list-grantees");
test(`${caseListGrantees.name} query preserves principal types in returned grants`, async () => {
  const query = "allow(actor, Document:draft)";

  const result = await fixture.client.query(query);
  expectBindings(result, [{ actor: { kind: "identity", type: "User", id: "reviewer" } }]);
  const { statements, runtimeMatch } = await captureCompiledSql(fixture, query, {
    result: "bindings",
  });
  expect(runtimeMatch, "prepared SQL and ordered parameters match execution").toBe(true);
  if (caseListGrantees.trackSql) {
    await expect(formatSqlForSnapshot(caseListGrantees.target, statements)).toMatchFileSnapshot(
      sqlSnapshotPath(caseListGrantees),
    );
  }
}, 30_000);
