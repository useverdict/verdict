import { formatSqlForSnapshot, sqlSnapshotPath } from "../../sql-target.js";
import { afterAll, expect, test } from "vitest";
import { captureCompiledSql } from "../../sql-assertions.js";
import { createCompilationFixture } from "../../run.js";
import { constant } from "../../terms.js";

const target = "sqlite-split";
const definition = { target, datasets: { base: "base.vd" } } as const;
const fixture = createCompilationFixture(import.meta.url, definition, {
  datasets: ["base"],
});
afterAll(() => fixture.close());

const bag = fixture.sqlCase("bag");
test(`${bag.name} query preserves binding multiplicity across alternatives`, async () => {
  const query = "p(x)";

  expect(await fixture.client.query(query)).toEqual([{ x: constant(7) }, { x: constant(7) }]);

  const { statements, runtimeMatch } = await captureCompiledSql(fixture, query, {
    result: "bindings",
  });
  expect(runtimeMatch, "prepared SQL and ordered parameters match execution").toBe(true);
  await expect(formatSqlForSnapshot(bag.target, statements)).toMatchFileSnapshot(
    sqlSnapshotPath(bag),
  );
});
