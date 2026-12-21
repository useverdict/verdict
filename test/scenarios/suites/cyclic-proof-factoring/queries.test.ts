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

const caseCyclicRead = sqlCase(import.meta.url, definition.target, "cyclic-read");
test(`${caseCyclicRead.name} check finds an inherited read grant through the cycle`, async () => {
  const query = 'allow(User:u, "read", Document:start)';

  expect(await fixture.client.check(query)).toBe(true);
  const { statements, runtimeMatch } = await captureCompiledSql(fixture, query, {
    result: "check",
  });
  expect(runtimeMatch, "prepared SQL and ordered parameters match execution").toBe(true);
  await expect(formatSqlForSnapshot(caseCyclicRead.target, statements)).toMatchFileSnapshot(
    sqlSnapshotPath(caseCyclicRead),
  );
}, 30_000);

const caseCyclicWrite = sqlCase(import.meta.url, definition.target, "cyclic-write", false);
test(`${caseCyclicWrite.name} check evaluates a write grant through the cycle`, async () => {
  const query = 'allow(User:u, "write", Document:start)';

  expect(await fixture.client.check(query)).toBe(true);
  const { runtimeMatch } = await captureCompiledSql(fixture, query, {
    result: "check",
  });
  expect(runtimeMatch, "prepared SQL and ordered parameters match execution").toBe(true);
}, 30_000);

const caseNonrecursiveLiteralInRecursivePredicate = sqlCase(
  import.meta.url,
  definition.target,
  "nonrecursive-literal-in-recursive-predicate",
  false,
);
test(`${caseNonrecursiveLiteralInRecursivePredicate.name} check accepts a nonrecursive literal in a recursive predicate`, async () => {
  const query = 'allow(User:u, "manage", Document:seed)';

  expect(await fixture.client.check(query)).toBe(true);
  const { runtimeMatch } = await captureCompiledSql(fixture, query, {
    result: "check",
  });
  expect(runtimeMatch, "prepared SQL and ordered parameters match execution").toBe(true);
}, 30_000);

const caseStoredRecursivePermission = sqlCase(
  import.meta.url,
  definition.target,
  "stored-recursive-permission",
  false,
);
test(`${caseStoredRecursivePermission.name} check accepts a stored permission in a recursive predicate`, async () => {
  const query = 'allow(User:stored, "read", Document:start)';

  expect(await fixture.client.check(query)).toBe(true);
  const { runtimeMatch } = await captureCompiledSql(fixture, query, {
    result: "check",
  });
  expect(runtimeMatch, "prepared SQL and ordered parameters match execution").toBe(true);
}, 30_000);

const caseUnsupportedInheritedAction = sqlCase(
  import.meta.url,
  definition.target,
  "unsupported-inherited-action",
  false,
);
test(`${caseUnsupportedInheritedAction.name} check denies an action without an inherited grant`, async () => {
  const query = 'allow(User:u, "manage", Document:start)';

  expect(await fixture.client.check(query)).toBe(false);
  const { runtimeMatch } = await captureCompiledSql(fixture, query, {
    result: "check",
  });
  expect(runtimeMatch, "prepared SQL and ordered parameters match execution").toBe(true);
}, 30_000);

const caseUnrelatedUser = sqlCase(import.meta.url, definition.target, "unrelated-user", false);
test(`${caseUnrelatedUser.name} check denies access for a user outside the cycle`, async () => {
  const query = 'allow(User:other, "read", Document:start)';

  expect(await fixture.client.check(query)).toBe(false);
  const { runtimeMatch } = await captureCompiledSql(fixture, query, {
    result: "check",
  });
  expect(runtimeMatch, "prepared SQL and ordered parameters match execution").toBe(true);
}, 30_000);
