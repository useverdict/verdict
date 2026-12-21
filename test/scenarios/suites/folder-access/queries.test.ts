import { formatSqlForSnapshot, sqlSnapshotPath } from "../../sql-target.js";
import { afterAll, expect, test } from "vitest";
import { captureCompiledSql } from "../../sql-assertions.js";
import { createCompilationFixture, sqlCase } from "../../run.js";
import { datasets } from "./datasets.js";

const target = "embedded-postgres";
const fixture = createCompilationFixture(
  import.meta.url,
  { target, datasets },
  {
    datasets: ["hierarchy"],
  },
);
afterAll(fixture.close);

const inherited = sqlCase(import.meta.url, target, "inherited");
test(`${inherited.name} check inherits access from an ancestor grant`, async () => {
  const query = 'allow("alice", "child")';

  expect(await fixture.client.check(query)).toBe(true);
  const { statements, runtimeMatch } = await captureCompiledSql(fixture, query, {
    result: "check",
  });
  expect(runtimeMatch, "prepared SQL and ordered parameters match execution").toBe(true);
  if (inherited.trackSql) {
    await expect(formatSqlForSnapshot(inherited.target, statements)).toMatchFileSnapshot(
      sqlSnapshotPath(inherited),
    );
  }
}, 30_000);

const disconnected = sqlCase(import.meta.url, target, "disconnected");
test(`${disconnected.name} check denies access when the parent chain misses the grant`, async () => {
  // The orphan has a parent, but its chain does not reach Alice's grant on root.
  const query = 'allow("alice", "orphan")';

  expect(await fixture.client.check(query)).toBe(false);
  const { statements, runtimeMatch } = await captureCompiledSql(fixture, query, {
    result: "check",
  });
  expect(runtimeMatch, "prepared SQL and ordered parameters match execution").toBe(true);
  if (disconnected.trackSql) {
    await expect(formatSqlForSnapshot(disconnected.target, statements)).toMatchFileSnapshot(
      sqlSnapshotPath(disconnected),
    );
  }
}, 30_000);
