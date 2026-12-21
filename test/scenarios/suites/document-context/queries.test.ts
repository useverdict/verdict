import { formatSqlForSnapshot, sqlSnapshotPath } from "../../sql-target.js";
import { afterAll, expect, test } from "vitest";
import { captureCompiledSql } from "../../sql-assertions.js";
import type { EvaluationOptions } from "@useverdict/engine";
import { createCompilationFixture, sqlCase } from "../../run.js";
import type { Fixture } from "../../suites.js";
const alice = { kind: "identity", type: "User", id: "alice" } as const;

const definition = {
  target: "embedded-postgres",
  datasets: { base: "base.vd" },
} satisfies Fixture;
const fixture = createCompilationFixture(import.meta.url, definition, {
  datasets: ["base"],
});
afterAll(fixture.close);

const caseAuthenticated = sqlCase(import.meta.url, definition.target, "authenticated");
test(`${caseAuthenticated.name} check uses the request authentication fact`, async () => {
  const query = "allow(User:alice, Document:draft)";
  const options = {
    contextFacts: [{ name: "authenticated", terms: [alice] }],
  } satisfies EvaluationOptions;

  expect(await fixture.client.check(query, options)).toBe(true);
  const { statements, runtimeMatch } = await captureCompiledSql(fixture, query, {
    ...options,
    result: "check",
  });
  expect(runtimeMatch, "prepared SQL and ordered parameters match execution").toBe(true);
  if (caseAuthenticated.trackSql) {
    await expect(formatSqlForSnapshot(caseAuthenticated.target, statements)).toMatchFileSnapshot(
      sqlSnapshotPath(caseAuthenticated),
    );
  }
}, 30_000);

const caseAnonymous = sqlCase(import.meta.url, definition.target, "anonymous");
test(`${caseAnonymous.name} check denies access without a request authentication fact`, async () => {
  const query = "allow(User:alice, Document:draft)";

  expect(await fixture.client.check(query)).toBe(false);
  const { statements, runtimeMatch } = await captureCompiledSql(fixture, query, {
    result: "check",
  });
  expect(runtimeMatch, "prepared SQL and ordered parameters match execution").toBe(true);
  const populated = await fixture.compiler.compile(query, {
    result: "check",
    contextFacts: [{ name: "authenticated", terms: [alice] }],
  });
  expect(statements.map(({ sql }) => sql)).toEqual(populated.map(({ sql }) => sql));
  if (caseAnonymous.trackSql) {
    await expect(formatSqlForSnapshot(caseAnonymous.target, statements)).toMatchFileSnapshot(
      sqlSnapshotPath(caseAnonymous),
    );
  }
}, 30_000);
