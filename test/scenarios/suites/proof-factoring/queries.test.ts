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

const caseUReadOrganisation = sqlCase(import.meta.url, definition.target, "u-read-organisation");
test(`${caseUReadOrganisation.name} check finds the read grant for the granted user on the organization`, async () => {
  const query = 'allow(User:u, "read", Organisation:o)';

  expect(await fixture.client.check(query)).toBe(true);
  const { statements, runtimeMatch } = await captureCompiledSql(fixture, query, {
    result: "check",
  });
  expect(runtimeMatch, "prepared SQL and ordered parameters match execution").toBe(true);
  await expect(formatSqlForSnapshot(caseUReadOrganisation.target, statements)).toMatchFileSnapshot(
    sqlSnapshotPath(caseUReadOrganisation),
  );
}, 30_000);

const caseOtherReadOrganisation = sqlCase(
  import.meta.url,
  definition.target,
  "other-read-organisation",
  false,
);
test(`${caseOtherReadOrganisation.name} check rejects the read grant for the unrelated user on the organization`, async () => {
  const query = 'allow(User:other, "read", Organisation:o)';

  expect(await fixture.client.check(query)).toBe(false);
  const { runtimeMatch } = await captureCompiledSql(fixture, query, { result: "check" });
  expect(runtimeMatch, "prepared SQL and ordered parameters match execution").toBe(true);
}, 30_000);

const caseUWriteOrganisation = sqlCase(
  import.meta.url,
  definition.target,
  "u-write-organisation",
  false,
);
test(`${caseUWriteOrganisation.name} check finds the write grant for the granted user on the organization`, async () => {
  const query = 'allow(User:u, "write", Organisation:o)';

  expect(await fixture.client.check(query)).toBe(true);
  const { runtimeMatch } = await captureCompiledSql(fixture, query, { result: "check" });
  expect(runtimeMatch, "prepared SQL and ordered parameters match execution").toBe(true);
}, 30_000);

const caseOtherWriteOrganisation = sqlCase(
  import.meta.url,
  definition.target,
  "other-write-organisation",
  false,
);
test(`${caseOtherWriteOrganisation.name} check rejects the write grant for the unrelated user on the organization`, async () => {
  const query = 'allow(User:other, "write", Organisation:o)';

  expect(await fixture.client.check(query)).toBe(false);
  const { runtimeMatch } = await captureCompiledSql(fixture, query, { result: "check" });
  expect(runtimeMatch, "prepared SQL and ordered parameters match execution").toBe(true);
}, 30_000);

const caseUReadInstance = sqlCase(import.meta.url, definition.target, "u-read-instance", false);
test(`${caseUReadInstance.name} check finds the read grant for the granted user on the instance`, async () => {
  const query = 'allow(User:u, "read", Instance:i)';

  expect(await fixture.client.check(query)).toBe(true);
  const { runtimeMatch } = await captureCompiledSql(fixture, query, {
    result: "check",
  });
  expect(runtimeMatch, "prepared SQL and ordered parameters match execution").toBe(true);
}, 30_000);

const caseOtherReadInstance = sqlCase(
  import.meta.url,
  definition.target,
  "other-read-instance",
  false,
);
test(`${caseOtherReadInstance.name} check rejects the read grant for the unrelated user on the instance`, async () => {
  const query = 'allow(User:other, "read", Instance:i)';

  expect(await fixture.client.check(query)).toBe(false);
  const { runtimeMatch } = await captureCompiledSql(fixture, query, { result: "check" });
  expect(runtimeMatch, "prepared SQL and ordered parameters match execution").toBe(true);
}, 30_000);

const caseUWriteInstance = sqlCase(import.meta.url, definition.target, "u-write-instance", false);
test(`${caseUWriteInstance.name} check finds the write grant for the granted user on the instance`, async () => {
  const query = 'allow(User:u, "write", Instance:i)';

  expect(await fixture.client.check(query)).toBe(true);
  const { runtimeMatch } = await captureCompiledSql(fixture, query, {
    result: "check",
  });
  expect(runtimeMatch, "prepared SQL and ordered parameters match execution").toBe(true);
}, 30_000);

const caseOtherWriteInstance = sqlCase(
  import.meta.url,
  definition.target,
  "other-write-instance",
  false,
);
test(`${caseOtherWriteInstance.name} check rejects the write grant for the unrelated user on the instance`, async () => {
  const query = 'allow(User:other, "write", Instance:i)';

  expect(await fixture.client.check(query)).toBe(false);
  const { runtimeMatch } = await captureCompiledSql(fixture, query, { result: "check" });
  expect(runtimeMatch, "prepared SQL and ordered parameters match execution").toBe(true);
}, 30_000);
