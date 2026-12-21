import { formatSqlForSnapshot, sqlSnapshotPath } from "../../sql-target.js";
import { afterAll, expect, test } from "vitest";
import { createCompilationFixture, sqlCase } from "../../run.js";
import { expectBindings, captureCompiledSql } from "../../sql-assertions.js";
import type { Fixture } from "../../suites.js";
const base = ["base"] as const;

const definition = {
  target: "embedded-postgres",
  datasets: { base: "base.vd" },
} satisfies Fixture;
const fixture = createCompilationFixture(import.meta.url, definition, {
  datasets: base,
});
afterAll(fixture.close);

const caseViewerReads = sqlCase(import.meta.url, definition.target, "viewer-reads");
test(`${caseViewerReads.name} check grants read access to a viewer`, async () => {
  const query = 'allow(User:alice, "read", Document:overview)';

  expect(await fixture.client.check(query)).toBe(true);
  const { statements, runtimeMatch } = await captureCompiledSql(fixture, query, {
    result: "check",
  });
  expect(runtimeMatch, "prepared SQL and ordered parameters match execution").toBe(true);
  if (caseViewerReads.trackSql) {
    await expect(formatSqlForSnapshot(caseViewerReads.target, statements)).toMatchFileSnapshot(
      sqlSnapshotPath(caseViewerReads),
    );
  }
}, 30_000);

const caseViewerCannotWrite = sqlCase(import.meta.url, definition.target, "viewer-cannot-write");
test(`${caseViewerCannotWrite.name} check denies write access to a viewer`, async () => {
  const query = 'allow(User:alice, "write", Document:overview)';

  expect(await fixture.client.check(query)).toBe(false);
  const { statements, runtimeMatch } = await captureCompiledSql(fixture, query, {
    result: "check",
  });
  expect(runtimeMatch, "prepared SQL and ordered parameters match execution").toBe(true);
  if (caseViewerCannotWrite.trackSql) {
    await expect(
      formatSqlForSnapshot(caseViewerCannotWrite.target, statements),
    ).toMatchFileSnapshot(sqlSnapshotPath(caseViewerCannotWrite));
  }
}, 30_000);

const caseEditorWrites = sqlCase(import.meta.url, definition.target, "editor-writes");
test(`${caseEditorWrites.name} check grants write access to an editor`, async () => {
  const query = 'allow(User:bob, "write", Document:overview)';

  expect(await fixture.client.check(query)).toBe(true);
  const { statements, runtimeMatch } = await captureCompiledSql(fixture, query, {
    result: "check",
  });
  expect(runtimeMatch, "prepared SQL and ordered parameters match execution").toBe(true);
  if (caseEditorWrites.trackSql) {
    await expect(formatSqlForSnapshot(caseEditorWrites.target, statements)).toMatchFileSnapshot(
      sqlSnapshotPath(caseEditorWrites),
    );
  }
}, 30_000);

const caseBlockedEditor = sqlCase(import.meta.url, definition.target, "blocked-editor");
test(`${caseBlockedEditor.name} check gives a block precedence over an editor grant`, async () => {
  const query = 'allow(User:bob, "read", Document:draft)';

  expect(await fixture.client.check(query)).toBe(false);
  const { statements, runtimeMatch } = await captureCompiledSql(fixture, query, {
    result: "check",
  });
  expect(runtimeMatch, "prepared SQL and ordered parameters match execution").toBe(true);
  if (caseBlockedEditor.trackSql) {
    await expect(formatSqlForSnapshot(caseBlockedEditor.target, statements)).toMatchFileSnapshot(
      sqlSnapshotPath(caseBlockedEditor),
    );
  }
}, 30_000);

const caseDocumentsForEditor = sqlCase(import.meta.url, definition.target, "documents-for-editor");
test(`${caseDocumentsForEditor.name} query returns the documents an editor may access`, async () => {
  const query = 'allow(User:bob, "read", document)';

  const result = await fixture.client.query(query);
  expectBindings(result, [{ document: { kind: "identity", type: "Document", id: "overview" } }]);
  const { statements, runtimeMatch } = await captureCompiledSql(fixture, query, {
    result: "bindings",
  });
  expect(runtimeMatch, "prepared SQL and ordered parameters match execution").toBe(true);
  if (caseDocumentsForEditor.trackSql) {
    await expect(
      formatSqlForSnapshot(caseDocumentsForEditor.target, statements),
    ).toMatchFileSnapshot(sqlSnapshotPath(caseDocumentsForEditor));
  }
}, 30_000);
