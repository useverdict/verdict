import { formatSqlForSnapshot, sqlSnapshotPath } from "../../sql-target.js";
import { afterAll, expect, test } from "vitest";
import { wildcard } from "@useverdict/verdict";
import { embeddedFixture } from "../../client-fixture.js";
import { sqlCase } from "../../run.js";
import { expectRecursiveSql } from "../../sql-assertions.js";
import { identity } from "../../terms.js";

const target = "embedded-postgres";
const fixture = embeddedFixture(import.meta.url, { target, datasets: { base: "base.vd" } }, [
  "base",
]);
afterAll(fixture.close);

const alice = identity("User", "alice");
const bob = identity("User", "bob");
const carol = identity("User", "carol");
const agenda = identity("Task", "agenda");
const team = identity("Folder", "team");
const grandchild = identity("Folder", "grandchild");

const taskRead = sqlCase(import.meta.url, target, "task-read");
test(`${taskRead.name} authorize resolves cross-entity delegation without recursion`, async () => {
  const { result, statements } = await fixture.call((client) =>
    client.authorize(alice, "read", agenda),
  );

  expect(result).toBe(true);
  expectRecursiveSql(statements, false);
  if (taskRead.trackSql) {
    await expect(formatSqlForSnapshot(taskRead.target, statements)).toMatchFileSnapshot(
      sqlSnapshotPath(taskRead),
    );
  }
}, 30_000);

const taskReadDenied = sqlCase(import.meta.url, target, "task-read-denied");
test(`${taskReadDenied.name} authorize denies a task outside the delegated household`, async () => {
  const { result, statements } = await fixture.call((client) =>
    client.authorize(carol, "read", agenda),
  );

  expect(result).toBe(false);
  expectRecursiveSql(statements, false);
  if (taskReadDenied.trackSql) {
    await expect(formatSqlForSnapshot(taskReadDenied.target, statements)).toMatchFileSnapshot(
      sqlSnapshotPath(taskReadDenied),
    );
  }
}, 30_000);

const taskEnumerate = sqlCase(import.meta.url, target, "task-enumerate");
test(`${taskEnumerate.name} enumerate returns tasks delegated through household membership`, async () => {
  const { result, statements } = await fixture.call((client) =>
    client.enumerate(alice, "read", wildcard("Task")),
  );

  expect(result).toEqual(new Set([identity("Task", "agenda"), identity("Task", "minutes")]));
  expectRecursiveSql(statements, false);
  if (taskEnumerate.trackSql) {
    await expect(formatSqlForSnapshot(taskEnumerate.target, statements)).toMatchFileSnapshot(
      sqlSnapshotPath(taskEnumerate),
    );
  }
}, 30_000);

const folderWriteFromAdmin = sqlCase(import.meta.url, target, "folder-write-from-admin");
test(`${folderWriteFromAdmin.name} authorize grants write through same-entity cross-action delegation`, async () => {
  const { result, statements } = await fixture.call((client) =>
    client.authorize(alice, "write", team),
  );

  expect(result).toBe(true);
  expectRecursiveSql(statements, false);
  if (folderWriteFromAdmin.trackSql) {
    await expect(formatSqlForSnapshot(folderWriteFromAdmin.target, statements)).toMatchFileSnapshot(
      sqlSnapshotPath(folderWriteFromAdmin),
    );
  }
}, 30_000);

const folderWriteWithoutAdmin = sqlCase(import.meta.url, target, "folder-write-without-admin");
test(`${folderWriteWithoutAdmin.name} authorize denies write without an admin grant`, async () => {
  const { result, statements } = await fixture.call((client) =>
    client.authorize(bob, "write", team),
  );

  expect(result).toBe(false);
  expectRecursiveSql(statements, false);
  if (folderWriteWithoutAdmin.trackSql) {
    await expect(
      formatSqlForSnapshot(folderWriteWithoutAdmin.target, statements),
    ).toMatchFileSnapshot(sqlSnapshotPath(folderWriteWithoutAdmin));
  }
}, 30_000);

const folderInheritedRead = sqlCase(import.meta.url, target, "folder-inherited-read");
test(`${folderInheritedRead.name} authorize inherits read through the cyclic folder ancestry`, async () => {
  const { result, statements } = await fixture.call((client) =>
    client.authorize(bob, "read", grandchild),
  );

  expect(result).toBe(true);
  expectRecursiveSql(statements, true);
  if (folderInheritedRead.trackSql) {
    await expect(formatSqlForSnapshot(folderInheritedRead.target, statements)).toMatchFileSnapshot(
      sqlSnapshotPath(folderInheritedRead),
    );
  }
}, 30_000);
