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

const caseFirstAlternative = sqlCase(import.meta.url, definition.target, "first-alternative");
test(`${caseFirstAlternative.name} check finds a grant in the first alternative`, async () => {
  const query = 'allow(User:"user-0", "read", Document:guide)';

  expect(await fixture.client.check(query)).toBe(true);
  const { statements, runtimeMatch } = await captureCompiledSql(fixture, query, {
    result: "check",
  });
  expect(runtimeMatch, "prepared SQL and ordered parameters match execution").toBe(true);
  await expect(formatSqlForSnapshot(caseFirstAlternative.target, statements)).toMatchFileSnapshot(
    sqlSnapshotPath(caseFirstAlternative),
  );
}, 30_000);

const caseLastAlternative = sqlCase(import.meta.url, definition.target, "last-alternative", false);
test(`${caseLastAlternative.name} check finds a grant in the last alternative`, async () => {
  const query = 'allow(User:"user-7", "read", Document:guide)';

  expect(await fixture.client.check(query)).toBe(true);
  const { runtimeMatch } = await captureCompiledSql(fixture, query, {
    result: "check",
  });
  expect(runtimeMatch, "prepared SQL and ordered parameters match execution").toBe(true);
}, 30_000);

const caseMissingGrant = sqlCase(import.meta.url, definition.target, "missing-grant", false);
test(`${caseMissingGrant.name} check denies access without a matching grant`, async () => {
  const query = 'allow(User:outsider, "read", Document:guide)';

  expect(await fixture.client.check(query)).toBe(false);
  const { runtimeMatch } = await captureCompiledSql(fixture, query, {
    result: "check",
  });
  expect(runtimeMatch, "prepared SQL and ordered parameters match execution").toBe(true);
}, 30_000);

const caseBlockedGrant = sqlCase(import.meta.url, definition.target, "blocked-grant", false);
test(`${caseBlockedGrant.name} check denies access when a matching grant is blocked`, async () => {
  const query = 'allow(User:blocked, "read", Document:guide)';

  expect(await fixture.client.check(query)).toBe(false);
  const { runtimeMatch } = await captureCompiledSql(fixture, query, {
    result: "check",
  });
  expect(runtimeMatch, "prepared SQL and ordered parameters match execution").toBe(true);
}, 30_000);

const caseDifferentActorType = sqlCase(
  import.meta.url,
  definition.target,
  "different-actor-type",
  false,
);
test(`${caseDifferentActorType.name} check rejects an actor with a different type`, async () => {
  const query = 'allow("user-0", "read", Document:guide)';

  expect(await fixture.client.check(query)).toBe(false);
  const { runtimeMatch } = await captureCompiledSql(fixture, query, { result: "check" });
  expect(runtimeMatch, "prepared SQL and ordered parameters match execution").toBe(true);
}, 30_000);

const caseDifferentAction = sqlCase(import.meta.url, definition.target, "different-action", false);
test(`${caseDifferentAction.name} check rejects a grant for a different action`, async () => {
  const query = 'allow(User:"user-0", "write", Document:guide)';

  expect(await fixture.client.check(query)).toBe(false);
  const { runtimeMatch } = await captureCompiledSql(fixture, query, {
    result: "check",
  });
  expect(runtimeMatch, "prepared SQL and ordered parameters match execution").toBe(true);
}, 30_000);

const caseDifferentResource = sqlCase(
  import.meta.url,
  definition.target,
  "different-resource",
  false,
);
test(`${caseDifferentResource.name} check rejects a grant for a different resource`, async () => {
  const query = 'allow(User:"user-0", "read", Document:other)';

  expect(await fixture.client.check(query)).toBe(false);
  const { runtimeMatch } = await captureCompiledSql(fixture, query, { result: "check" });
  expect(runtimeMatch, "prepared SQL and ordered parameters match execution").toBe(true);
}, 30_000);

const caseGrantWithoutMembership = sqlCase(
  import.meta.url,
  definition.target,
  "grant-without-membership",
  false,
);
test(`${caseGrantWithoutMembership.name} check denies access when a grant lacks the required membership`, async () => {
  const query = 'allow(User:"user-1", "read", Document:guide)';

  expect(await fixture.client.check(query)).toBe(false);
  const { runtimeMatch } = await captureCompiledSql(fixture, query, { result: "check" });
  expect(runtimeMatch, "prepared SQL and ordered parameters match execution").toBe(true);
}, 30_000);
