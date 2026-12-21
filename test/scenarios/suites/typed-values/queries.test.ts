import { formatSqlForSnapshot, sqlSnapshotPath } from "../../sql-target.js";
import { afterAll, expect, test } from "vitest";
import { createCompilationFixture } from "../../run.js";
import { expectBindings, captureCompiledSql } from "../../sql-assertions.js";
import type { Fixture } from "../../suites.js";
import { constant, identity } from "../../terms.js";

const definition = {
  target: "sqlite-split",
  datasets: { base: "base.vd" },
} satisfies Fixture;
const fixture = createCompilationFixture(import.meta.url, definition, {
  datasets: ["base"],
});
afterAll(fixture.close);

const caseBag = fixture.sqlCase("bag");
test(`${caseBag.name} query preserves scalar and identity types in returned bindings`, async () => {
  const query = "value(x)";

  const result = await fixture.client.query(query);
  expectBindings(result, [
    { x: constant("1") },
    { x: constant(true) },
    { x: constant(1) },
    { x: identity("User", "1") },
    { x: identity("Team", "1") },
    { x: constant(-9223372036854775808n) },
    { x: constant(9223372036854775807n) },
  ]);
  const { statements, runtimeMatch } = await captureCompiledSql(fixture, query, {
    result: "bindings",
  });
  expect(runtimeMatch, "prepared SQL and ordered parameters match execution").toBe(true);
  await expect(formatSqlForSnapshot(caseBag.target, statements)).toMatchFileSnapshot(
    sqlSnapshotPath(caseBag),
  );
}, 30_000);

const caseCheck0 = fixture.sqlCase("check0");
test(`${caseCheck0.name} check finds the string with the same payload as a number`, async () => {
  const query = 'value("1")';

  expect(await fixture.client.check(query)).toBe(true);
  const { statements, runtimeMatch } = await captureCompiledSql(fixture, query, {
    result: "check",
  });
  expect(runtimeMatch, "prepared SQL and ordered parameters match execution").toBe(true);
  await expect(formatSqlForSnapshot(caseCheck0.target, statements)).toMatchFileSnapshot(
    sqlSnapshotPath(caseCheck0),
  );
}, 30_000);

const caseCheck1 = fixture.sqlCase("check1");
test(`${caseCheck1.name} check finds a boolean value`, async () => {
  const query = "value(true)";

  expect(await fixture.client.check(query)).toBe(true);
  const { statements, runtimeMatch } = await captureCompiledSql(fixture, query, {
    result: "check",
  });
  expect(runtimeMatch, "prepared SQL and ordered parameters match execution").toBe(true);
  await expect(formatSqlForSnapshot(caseCheck1.target, statements)).toMatchFileSnapshot(
    sqlSnapshotPath(caseCheck1),
  );
}, 30_000);

const caseCheck2 = fixture.sqlCase("check2");
test(`${caseCheck2.name} check finds the numeric value with the same payload as a string`, async () => {
  const query = "value(1)";

  expect(await fixture.client.check(query)).toBe(true);
  const { statements, runtimeMatch } = await captureCompiledSql(fixture, query, {
    result: "check",
  });
  expect(runtimeMatch, "prepared SQL and ordered parameters match execution").toBe(true);
  await expect(formatSqlForSnapshot(caseCheck2.target, statements)).toMatchFileSnapshot(
    sqlSnapshotPath(caseCheck2),
  );
}, 30_000);

const caseCheck3 = fixture.sqlCase("check3");
test(`${caseCheck3.name} check finds the user identity with a shared payload`, async () => {
  const query = 'value(User:"1")';

  expect(await fixture.client.check(query)).toBe(true);
  const { statements, runtimeMatch } = await captureCompiledSql(fixture, query, {
    result: "check",
  });
  expect(runtimeMatch, "prepared SQL and ordered parameters match execution").toBe(true);
  await expect(formatSqlForSnapshot(caseCheck3.target, statements)).toMatchFileSnapshot(
    sqlSnapshotPath(caseCheck3),
  );
}, 30_000);

const caseCheck4 = fixture.sqlCase("check4");
test(`${caseCheck4.name} check finds the team identity with a shared payload`, async () => {
  const query = 'value(Team:"1")';

  expect(await fixture.client.check(query)).toBe(true);
  const { statements, runtimeMatch } = await captureCompiledSql(fixture, query, {
    result: "check",
  });
  expect(runtimeMatch, "prepared SQL and ordered parameters match execution").toBe(true);
  await expect(formatSqlForSnapshot(caseCheck4.target, statements)).toMatchFileSnapshot(
    sqlSnapshotPath(caseCheck4),
  );
}, 30_000);

const caseCheck5 = fixture.sqlCase("check5");
test(`${caseCheck5.name} check accepts the minimum signed 64-bit integer`, async () => {
  const query = "value(-9223372036854775808)";

  expect(await fixture.client.check(query)).toBe(true);
  const { statements, runtimeMatch } = await captureCompiledSql(fixture, query, {
    result: "check",
  });
  expect(runtimeMatch, "prepared SQL and ordered parameters match execution").toBe(true);
  await expect(formatSqlForSnapshot(caseCheck5.target, statements)).toMatchFileSnapshot(
    sqlSnapshotPath(caseCheck5),
  );
}, 30_000);

const caseCheck6 = fixture.sqlCase("check6");
test(`${caseCheck6.name} check accepts the maximum signed 64-bit integer`, async () => {
  const query = "value(9223372036854775807)";

  expect(await fixture.client.check(query)).toBe(true);
  const { statements, runtimeMatch } = await captureCompiledSql(fixture, query, {
    result: "check",
  });
  expect(runtimeMatch, "prepared SQL and ordered parameters match execution").toBe(true);
  await expect(formatSqlForSnapshot(caseCheck6.target, statements)).toMatchFileSnapshot(
    sqlSnapshotPath(caseCheck6),
  );
}, 30_000);

const caseMissing = fixture.sqlCase("missing");
test(`${caseMissing.name} check rejects an identity type absent from the facts`, async () => {
  const query = 'value(Unknown:"1")';

  expect(await fixture.client.check(query)).toBe(false);
  const { statements, runtimeMatch } = await captureCompiledSql(fixture, query, {
    result: "check",
  });
  expect(runtimeMatch, "prepared SQL and ordered parameters match execution").toBe(true);
  await expect(formatSqlForSnapshot(caseMissing.target, statements)).toMatchFileSnapshot(
    sqlSnapshotPath(caseMissing),
  );
}, 30_000);
