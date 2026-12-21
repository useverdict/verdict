import { formatSqlForSnapshot, sqlSnapshotPath } from "../../sql-target.js";
import { afterAll, expect, test } from "vitest";
import { captureCompiledSql } from "../../sql-assertions.js";
import { createCompilationFixture } from "../../run.js";

const target = "sqlite-split";
const definition = { target, datasets: { base: "base.vd" } } as const;
const fixture = createCompilationFixture(import.meta.url, definition, {
  datasets: ["base"],
});
afterAll(() => fixture.close());

const check1 = fixture.sqlCase("check-1");
test(`${check1.name} check resolves a bound action with repeated matching rules through a helper`, async () => {
  // Action 1 repeats a permission rule, while action 2 has a single rule.
  const query = "allow(7, 1, 8)";

  expect(await fixture.client.check(query)).toBe(true);

  const { statements, runtimeMatch } = await captureCompiledSql(fixture, query, {
    result: "check",
  });
  expect(runtimeMatch, "prepared SQL and ordered parameters match execution").toBe(true);
  await expect(formatSqlForSnapshot(check1.target, statements)).toMatchFileSnapshot(
    sqlSnapshotPath(check1),
  );
});

const check2 = fixture.sqlCase("check-2");
test(`${check2.name} check resolves a bound action with a single matching rule through a helper`, async () => {
  const query = "allow(7, 2, 8)";

  expect(await fixture.client.check(query)).toBe(true);

  const { statements, runtimeMatch } = await captureCompiledSql(fixture, query, {
    result: "check",
  });
  expect(runtimeMatch, "prepared SQL and ordered parameters match execution").toBe(true);
  await expect(formatSqlForSnapshot(check2.target, statements)).toMatchFileSnapshot(
    sqlSnapshotPath(check2),
  );
});

const check99 = fixture.sqlCase("check-99");
test(`${check99.name} check returns false when no rule grants the bound action`, async () => {
  // Action 99 has no literal rule and no matching stored permission.
  const query = "allow(7, 99, 8)";

  expect(await fixture.client.check(query)).toBe(false);

  const { statements, runtimeMatch } = await captureCompiledSql(fixture, query, {
    result: "check",
  });
  expect(runtimeMatch, "prepared SQL and ordered parameters match execution").toBe(true);
  await expect(formatSqlForSnapshot(check99.target, statements)).toMatchFileSnapshot(
    sqlSnapshotPath(check99),
  );
});

// Proof cases validate grounded witnesses.
const proof1 = fixture.sqlCase("proof-1", false);
test(`${proof1.name} prove returns a grounded witness for action 1`, async () => {
  const query = "allow(7, 1, 8)";
  const proof = await fixture.client.prove(query);
  expect(proof.result).toBe(true);
  expect(fixture.validateProof(query, proof.evidence)).toEqual({
    kind: "valid",
    valid: true,
    issues: [],
  });
}, 30_000);

const proof2 = fixture.sqlCase("proof-2", false);
test(`${proof2.name} prove returns a grounded witness for action 2`, async () => {
  const query = "allow(7, 2, 8)";
  const proof = await fixture.client.prove(query);
  expect(proof.result).toBe(true);
  expect(fixture.validateProof(query, proof.evidence)).toEqual({
    kind: "valid",
    valid: true,
    issues: [],
  });
}, 30_000);

const proof99 = fixture.sqlCase("proof-99", false);
test(`${proof99.name} prove denies an action with no matching grant`, async () => {
  const query = "allow(7, 99, 8)";
  const proof = await fixture.client.prove(query);
  expect(proof.result).toBe(false);
  expect(proof.evidence).toBeNull();
}, 30_000);
