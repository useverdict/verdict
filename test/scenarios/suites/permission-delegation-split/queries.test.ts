import { formatSqlForSnapshot, sqlSnapshotPath } from "../../sql-target.js";
import { afterAll, expect, test } from "vitest";
import { createCompilationFixture, sqlCase } from "../../run.js";
import { expectBindings, captureCompiledSql, expectRecursiveSql } from "../../sql-assertions.js";
import type { Fixture } from "../../suites.js";
import { datasets } from "../permission-delegation/datasets.js";
import { identity } from "../../terms.js";

const definition = {
  target: "sqlite-split",
  inputsFrom: "permission-delegation",
  datasets,
} satisfies Fixture;
const fixture = createCompilationFixture(import.meta.url, definition, {
  datasets: ["base"],
});
afterAll(fixture.close);

const taskRead = sqlCase(import.meta.url, definition.target, "task-read");
test(`${taskRead.name} check grants read through cross-entity delegation`, async () => {
  const query = 'allow(User:alice, "read", Task:agenda)';

  expect(await fixture.client.check(query)).toBe(true);
  const { statements, runtimeMatch } = await captureCompiledSql(fixture, query, {
    result: "check",
  });
  expect(runtimeMatch, "prepared SQL and ordered parameters match execution").toBe(true);
  expectRecursiveSql(statements, false);
  if (taskRead.trackSql) {
    await expect(formatSqlForSnapshot(taskRead.target, statements)).toMatchFileSnapshot(
      sqlSnapshotPath(taskRead),
    );
  }
}, 30_000);

const taskReadDenied = sqlCase(import.meta.url, definition.target, "task-read-denied");
test(`${taskReadDenied.name} check denies a task outside the delegated household`, async () => {
  const query = 'allow(User:carol, "read", Task:agenda)';

  expect(await fixture.client.check(query)).toBe(false);
  const { statements, runtimeMatch } = await captureCompiledSql(fixture, query, {
    result: "check",
  });
  expect(runtimeMatch, "prepared SQL and ordered parameters match execution").toBe(true);
  expectRecursiveSql(statements, false);
  if (taskReadDenied.trackSql) {
    await expect(formatSqlForSnapshot(taskReadDenied.target, statements)).toMatchFileSnapshot(
      sqlSnapshotPath(taskReadDenied),
    );
  }
}, 30_000);

const taskEnumerate = sqlCase(import.meta.url, definition.target, "task-enumerate");
test(`${taskEnumerate.name} query returns tasks delegated through household membership`, async () => {
  const query = 'allow(User:alice, "read", task: Task)';

  const result = await fixture.client.query(query);
  expectBindings(result, [
    { task: identity("Task", "agenda") },
    { task: identity("Task", "minutes") },
  ]);
  const { statements, runtimeMatch } = await captureCompiledSql(fixture, query, {
    result: "bindings",
  });
  expect(runtimeMatch, "prepared SQL and ordered parameters match execution").toBe(true);
  expectRecursiveSql(statements, false);
  if (taskEnumerate.trackSql) {
    await expect(formatSqlForSnapshot(taskEnumerate.target, statements)).toMatchFileSnapshot(
      sqlSnapshotPath(taskEnumerate),
    );
  }
}, 30_000);

const folderWriteFromAdmin = sqlCase(import.meta.url, definition.target, "folder-write-from-admin");
test(`${folderWriteFromAdmin.name} check grants write through same-entity cross-action delegation`, async () => {
  const query = 'allow(User:alice, "write", Folder:team)';

  expect(await fixture.client.check(query)).toBe(true);
  const { statements, runtimeMatch } = await captureCompiledSql(fixture, query, {
    result: "check",
  });
  expect(runtimeMatch, "prepared SQL and ordered parameters match execution").toBe(true);
  expectRecursiveSql(statements, false);
  if (folderWriteFromAdmin.trackSql) {
    await expect(formatSqlForSnapshot(folderWriteFromAdmin.target, statements)).toMatchFileSnapshot(
      sqlSnapshotPath(folderWriteFromAdmin),
    );
  }
}, 30_000);

const folderWriteWithoutAdmin = sqlCase(
  import.meta.url,
  definition.target,
  "folder-write-without-admin",
);
test(`${folderWriteWithoutAdmin.name} check denies write without an admin grant`, async () => {
  const query = 'allow(User:bob, "write", Folder:team)';

  expect(await fixture.client.check(query)).toBe(false);
  const { statements, runtimeMatch } = await captureCompiledSql(fixture, query, {
    result: "check",
  });
  expect(runtimeMatch, "prepared SQL and ordered parameters match execution").toBe(true);
  expectRecursiveSql(statements, false);
  if (folderWriteWithoutAdmin.trackSql) {
    await expect(
      formatSqlForSnapshot(folderWriteWithoutAdmin.target, statements),
    ).toMatchFileSnapshot(sqlSnapshotPath(folderWriteWithoutAdmin));
  }
}, 30_000);

const folderInheritedRead = sqlCase(import.meta.url, definition.target, "folder-inherited-read");
test(`${folderInheritedRead.name} check inherits read through the cyclic folder ancestry`, async () => {
  const query = 'allow(User:bob, "read", Folder:grandchild)';

  expect(await fixture.client.check(query)).toBe(true);
  const { statements, runtimeMatch } = await captureCompiledSql(fixture, query, {
    result: "check",
  });
  expect(runtimeMatch, "prepared SQL and ordered parameters match execution").toBe(true);
  expectRecursiveSql(statements, true);
  if (folderInheritedRead.trackSql) {
    await expect(formatSqlForSnapshot(folderInheritedRead.target, statements)).toMatchFileSnapshot(
      sqlSnapshotPath(folderInheritedRead),
    );
  }
}, 30_000);
