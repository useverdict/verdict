import { formatSqlForSnapshot, sqlSnapshotPath } from "../../sql-target.js";
import { afterAll, expect, test } from "vitest";
import { createCompilationFixture, sqlCase } from "../../run.js";
import { expectBindings, captureCompiledSql } from "../../sql-assertions.js";
import type { Fixture } from "../../suites.js";
import { datasets } from "../folder-access/datasets.js";
import { constant } from "../../terms.js";

const definition = {
  target: "sqlite-split",
  inputsFrom: "folder-access",
  datasets,
} satisfies Fixture;
const fixture = createCompilationFixture(import.meta.url, definition, {
  datasets: ["hierarchy"],
});
afterAll(fixture.close);
const localGrantFixture = createCompilationFixture(import.meta.url, definition, {
  datasets: ["hierarchy", "localGrant"],
});
afterAll(localGrantFixture.close);

const caseDirect = sqlCase(import.meta.url, definition.target, "direct");
test(`${caseDirect.name} check grants access on the folder with a direct grant`, async () => {
  const query = 'allow("alice", "root")';

  expect(await fixture.client.check(query)).toBe(true);
  const { statements, runtimeMatch } = await captureCompiledSql(fixture, query, {
    result: "check",
  });
  expect(runtimeMatch, "prepared SQL and ordered parameters match execution").toBe(true);
  await expect(formatSqlForSnapshot(caseDirect.target, statements)).toMatchFileSnapshot(
    sqlSnapshotPath(caseDirect),
  );
}, 30_000);

const caseInherited = sqlCase(import.meta.url, definition.target, "inherited");
test(`${caseInherited.name} check inherits access from an ancestor grant`, async () => {
  const query = 'allow("alice", "child")';

  expect(await fixture.client.check(query)).toBe(true);
  const { statements, runtimeMatch } = await captureCompiledSql(fixture, query, {
    result: "check",
  });
  expect(runtimeMatch, "prepared SQL and ordered parameters match execution").toBe(true);
  await expect(formatSqlForSnapshot(caseInherited.target, statements)).toMatchFileSnapshot(
    sqlSnapshotPath(caseInherited),
  );
}, 30_000);

const caseDisconnected = sqlCase(import.meta.url, definition.target, "disconnected");
test(`${caseDisconnected.name} check denies access when the parent chain misses the grant`, async () => {
  const query = 'allow("alice", "orphan")';

  expect(await fixture.client.check(query)).toBe(false);
  const { statements, runtimeMatch } = await captureCompiledSql(fixture, query, {
    result: "check",
  });
  expect(runtimeMatch, "prepared SQL and ordered parameters match execution").toBe(true);
  await expect(formatSqlForSnapshot(caseDisconnected.target, statements)).toMatchFileSnapshot(
    sqlSnapshotPath(caseDisconnected),
  );
}, 30_000);

const caseLocalGrant = sqlCase(import.meta.url, definition.target, "local-grant");
test(`${caseLocalGrant.name} check uses a direct grant on a disconnected folder`, async () => {
  const query = 'allow("alice", "orphan")';

  expect(await localGrantFixture.client.check(query)).toBe(true);
  const { statements, runtimeMatch } = await captureCompiledSql(localGrantFixture, query, {
    result: "check",
  });
  expect(runtimeMatch, "prepared SQL and ordered parameters match execution").toBe(true);
  await expect(formatSqlForSnapshot(caseLocalGrant.target, statements)).toMatchFileSnapshot(
    sqlSnapshotPath(caseLocalGrant),
  );
}, 30_000);

const caseFolders = sqlCase(import.meta.url, definition.target, "folders");
test(`${caseFolders.name} query returns folders with direct or inherited grants`, async () => {
  const query = 'allow("alice", folder)';

  const result = await fixture.client.query(query);
  expectBindings(result, [{ folder: constant("root") }, { folder: constant("child") }]);
  const { statements, runtimeMatch } = await captureCompiledSql(fixture, query, {
    result: "bindings",
  });
  expect(runtimeMatch, "prepared SQL and ordered parameters match execution").toBe(true);
  await expect(formatSqlForSnapshot(caseFolders.target, statements)).toMatchFileSnapshot(
    sqlSnapshotPath(caseFolders),
  );
}, 30_000);
