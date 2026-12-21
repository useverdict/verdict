import { formatSqlForSnapshot, sqlSnapshotPath } from "../../sql-target.js";
import { afterAll, expect, test } from "vitest";
import { parseQuery } from "@useverdict/language";
import { isBoundQuery } from "@useverdict/engine";
import { validateSuccessfulEvidence } from "../../../test-fixtures/src/compiler/successful-evidence.js";
import { embeddedFixture } from "../../client-fixture.js";
import { sqlCase } from "../../run.js";
import { identity } from "../../terms.js";

const target = "embedded-postgres";
const fixture = embeddedFixture(import.meta.url, { target, datasets: { base: "base.vd" } }, [
  "base",
]);
const alice = identity("User", "alice");
const root = identity("Document", "root");
const leaf = identity("Document", "leaf");
const blocked = identity("Document", "blocked");
const missing = identity("Document", "missing");
afterAll(fixture.close);

const allow = sqlCase(import.meta.url, target, "allow");
test(`${allow.name} authorize resolves inherited grants`, async () => {
  const { result, statements } = await fixture.call((client) =>
    client.authorize(alice, "read", leaf),
  );

  expect(result).toBe(true);
  expect(statements.length).toBeGreaterThan(0);
  if (allow.trackSql) {
    await expect(formatSqlForSnapshot(allow.target, statements)).toMatchFileSnapshot(
      sqlSnapshotPath(allow),
    );
  }
}, 30_000);

const denial = sqlCase(import.meta.url, target, "deny-precedence");
test(`${denial.name} authorize gives explicit denials precedence over inherited grants`, async () => {
  const { result, statements } = await fixture.call((client) =>
    client.authorize(alice, "read", blocked),
  );

  expect(result).toBe(false);
  expect(statements.length).toBeGreaterThan(0);
  if (denial.trackSql) {
    await expect(formatSqlForSnapshot(denial.target, statements)).toMatchFileSnapshot(
      sqlSnapshotPath(denial),
    );
  }
}, 30_000);

const noGrant = sqlCase(import.meta.url, target, "no-grant", false);
test(`${noGrant.name} authorize denies access when no grant applies`, async () => {
  const { result, statements } = await fixture.call((client) =>
    client.authorize(alice, "read", missing),
  );

  expect(result).toBe(false);
  expect(statements.length).toBeGreaterThan(0);
}, 30_000);

const enumeration = sqlCase(import.meta.url, target, "enumerate-distinct");
test(`${enumeration.name} enumerate deduplicates authorized resources`, async () => {
  const { result, statements } = await fixture.call((client) =>
    client.enumerate(alice, "read", { type: "Document" }),
  );
  expect(result).toEqual(new Set([root, leaf]));
  expect(statements.length).toBeGreaterThan(0);
  if (enumeration.trackSql) {
    await expect(formatSqlForSnapshot(enumeration.target, statements)).toMatchFileSnapshot(
      sqlSnapshotPath(enumeration),
    );
  }
}, 30_000);

const filtering = sqlCase(import.meta.url, target, "filter-candidates");
test(`${filtering.name} filter preserves order and multiplicity of authorized candidates`, async () => {
  const { result, statements } = await fixture.call((client) =>
    client.filter(alice, "read", [leaf, blocked, root, leaf, missing]),
  );
  expect(result).toEqual([leaf, root, leaf]);
  expect(statements.length).toBeGreaterThan(0);
  if (filtering.trackSql) {
    await expect(formatSqlForSnapshot(filtering.target, statements)).toMatchFileSnapshot(
      sqlSnapshotPath(filtering),
    );
  }
}, 30_000);

const proof = sqlCase(import.meta.url, target, "prove-inherited-grant");
test(`${proof.name} prove returns a valid witness for an inherited grant`, async () => {
  const query = parseQuery('allow(User:alice, "read", Document:leaf)');
  if (!isBoundQuery(query)) throw new Error("Proof case needs a bound query");
  const { result, facts, rules, statements } = await fixture.call((client) => client.prove(query));
  expect(result.result).toBe(true);
  expect(result.evidence).not.toBeNull();
  if (!result.evidence) throw new Error("Missing successful proof");
  expect(
    validateSuccessfulEvidence({
      rules,
      facts,
      query,
      evidence: result.evidence.trace,
      limits: { maxIterations: 100, maxTuples: 1_000 },
    }).kind,
  ).toBe("valid");
  if (proof.trackSql) {
    await expect(formatSqlForSnapshot(proof.target, statements)).toMatchFileSnapshot(
      sqlSnapshotPath(proof),
    );
  }
}, 30_000);
