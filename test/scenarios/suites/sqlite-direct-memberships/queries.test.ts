import type { EvaluationOptions } from "@useverdict/engine";
import { afterAll, expect, test } from "vitest";
import { createCompilationFixture } from "../../run.js";
import { captureCompiledSql, expectBindings } from "../../sql-assertions.js";
import { formatSqlForSnapshot, sqlSnapshotPath } from "../../sql-target.js";
import type { Fixture } from "../../suites.js";

const definition = {
  target: "embedded-sqlite",
  datasets: { base: "base.vd" },
} satisfies Fixture;
const fixture = createCompilationFixture(import.meta.url, definition, {
  datasets: ["base"],
});
afterAll(fixture.close);

const joinedCheck = fixture.sqlCase("joined-check");
test(`${joinedCheck.name} check joins mapped grants with context facts`, async () => {
  const query = "allow(User:alice)";
  const options = {
    contextFacts: [
      {
        name: "grant",
        terms: [
          { kind: "identity", type: "Team", id: "ops" },
          { kind: "constant", value: "read" },
        ],
      },
    ],
  } satisfies EvaluationOptions;

  // Bob requires the context grant. Capture Alice to snapshot the stored join path.
  expect(await fixture.client.check("allow(User:bob)", options)).toBe(true);
  expect(await fixture.client.check(query, options)).toBe(true);
  const { statements, runtimeMatch } = await captureCompiledSql(fixture, query, {
    ...options,
    result: "check",
  });
  expect(runtimeMatch, "prepared SQL and ordered parameters match execution").toBe(true);
  await expect(formatSqlForSnapshot(joinedCheck.target, statements)).toMatchFileSnapshot(
    sqlSnapshotPath(joinedCheck),
  );
});

const boundMemberships = fixture.sqlCase("bound-memberships");
test(`${boundMemberships.name} query deduplicates mapped and context memberships`, async () => {
  const query = "member(User:alice, team)";
  const infra = { kind: "identity", type: "Team", id: "infra" } as const;
  const options = {
    contextFacts: [
      {
        name: "member",
        terms: [{ kind: "identity", type: "User", id: "alice" }, infra],
      },
    ],
  } satisfies EvaluationOptions;

  expectBindings(await fixture.client.query(query, options), [{ team: infra }]);
  const { statements, runtimeMatch } = await captureCompiledSql(fixture, query, {
    ...options,
    result: "bindings",
  });
  expect(runtimeMatch, "prepared SQL and ordered parameters match execution").toBe(true);
  await expect(formatSqlForSnapshot(boundMemberships.target, statements)).toMatchFileSnapshot(
    sqlSnapshotPath(boundMemberships),
  );
});
