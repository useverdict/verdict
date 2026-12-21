import { createPostgresSqlCompiler } from "@useverdict/postgres";
import { column, identity, wildcard } from "@useverdict/verdict";
import { afterAll, expect, test } from "vitest";
import { embeddedFixture } from "../../client-fixture.js";
import { openPostgresComposition } from "../../composition-fixture.js";
import { createCompilationFixture, sqlCase } from "../../run.js";
import { captureCompiledSql } from "../../sql-assertions.js";
import { formatSqlForSnapshot, sqlSnapshotPath } from "../../sql-target.js";
import { loadFixture } from "../../suites.js";

const definition = { target: "embedded-postgres", datasets: { seeded: [] } } as const;
const fixture = embeddedFixture(import.meta.url, definition, ["seeded"]);
const id = (suffix: number) => `00000000-0000-0000-0000-${String(suffix).padStart(12, "0")}`;
const user = identity("User", id(91));
const runtime = { runtimeBindings: { org_id: identity("Organization", id(98)) } };
const items = [1, 2, 3, 4, 5, 6, 7].map((index) => identity("Item", id(index)));
const editable = items.slice(2, 4);
const visible = items.slice(0, 5);

const queries = createCompilationFixture(import.meta.url, definition, {
  datasets: ["seeded"],
});

afterAll(fixture.close);
afterAll(() => queries.close());

const editAuthorize = sqlCase(import.meta.url, definition.target, "edit-authorize");
test(`${editAuthorize.name} checks a permitted item`, async () => {
  const { result, statements } = await fixture.call((client) =>
    client.authorize(user, "edit", items[3], runtime),
  );
  const expected = true;
  expect(result).toEqual(expected);
  expect(statements).not.toHaveLength(0);
  if (editAuthorize.trackSql) {
    await expect(formatSqlForSnapshot(editAuthorize.target, statements)).toMatchFileSnapshot(
      sqlSnapshotPath(editAuthorize),
    );
  }
}, 30_000);

const editFilter = sqlCase(import.meta.url, definition.target, "edit-filter");
test(`${editFilter.name} filters candidate items in input order`, async () => {
  const { result, statements } = await fixture.call((client) =>
    client.filter(user, "edit", items, runtime),
  );
  const expected = editable;
  expect(result).toEqual(expected);
  expect(statements).not.toHaveLength(0);
  if (editFilter.trackSql) {
    await expect(formatSqlForSnapshot(editFilter.target, statements)).toMatchFileSnapshot(
      sqlSnapshotPath(editFilter),
    );
  }
}, 30_000);

const editEnumerate = sqlCase(import.meta.url, definition.target, "edit-enumerate");
test(`${editEnumerate.name} enumerates permitted items`, async () => {
  const { result, statements } = await fixture.call((client) =>
    client.enumerate(user, "edit", wildcard("Item"), runtime),
  );
  const expected = new Set(editable);
  expect(result).toEqual(expected);
  expect(statements).not.toHaveLength(0);
  if (editEnumerate.trackSql) {
    await expect(formatSqlForSnapshot(editEnumerate.target, statements)).toMatchFileSnapshot(
      sqlSnapshotPath(editEnumerate),
    );
  }
}, 30_000);

const editEnumerateUsers = sqlCase(import.meta.url, definition.target, "edit-enumerate-users");
test(`${editEnumerateUsers.name} enumerates users and excludes suspended accounts`, async () => {
  const { result, statements } = await fixture.call((client) =>
    client.enumerate(wildcard("User"), "edit", items[3], runtime),
  );
  const expected = new Set([user]);
  expect(result).toEqual(expected);
  expect(statements).not.toHaveLength(0);
  if (editEnumerateUsers.trackSql) {
    await expect(formatSqlForSnapshot(editEnumerateUsers.target, statements)).toMatchFileSnapshot(
      sqlSnapshotPath(editEnumerateUsers),
    );
  }
}, 30_000);

const editExists = sqlCase(import.meta.url, definition.target, "edit-exists");
test(`${editExists.name} composes permissions into a native UUID item query`, async () => {
  const { program, postgres } = loadFixture(import.meta.url, definition);
  if (program === undefined || postgres?.schema === undefined)
    throw new Error("Missing item-role fixture");
  const db = await openPostgresComposition();
  try {
    await db.exec(postgres.schema);
    const client = await db.createClient({
      program,
      backend: createPostgresSqlCompiler({ sources: postgres.sources }),
    });
    const fragment = await client.sql.isAuthorized(user, "edit", column("i.id", "Item"), runtime);
    expect(fragment.physicalType).toBe("uuid");
    const { rows } = await db.query(
      `SELECT i.id::text AS id FROM items i WHERE ${fragment.sql} ORDER BY i.id`,
      [...fragment.parameters],
    );
    const expected = editable.map((item) => ({ id: item.id }));
    expect(rows).toEqual(expected);
    if (editExists.trackSql) {
      await expect(formatSqlForSnapshot(editExists.target, [fragment])).toMatchFileSnapshot(
        sqlSnapshotPath(editExists),
      );
    }
  } finally {
    await db.close();
  }
}, 30_000);

const viewAuthorize = sqlCase(import.meta.url, definition.target, "view-authorize");
test(`${viewAuthorize.name} checks a permitted item`, async () => {
  const { result, statements } = await fixture.call((client) =>
    client.authorize(user, "view", items[3], runtime),
  );
  const expected = true;
  expect(result).toEqual(expected);
  expect(statements).not.toHaveLength(0);
  if (viewAuthorize.trackSql) {
    await expect(formatSqlForSnapshot(viewAuthorize.target, statements)).toMatchFileSnapshot(
      sqlSnapshotPath(viewAuthorize),
    );
  }
}, 30_000);

const viewFilter = sqlCase(import.meta.url, definition.target, "view-filter");
test(`${viewFilter.name} filters candidate items in input order`, async () => {
  const { result, statements } = await fixture.call((client) =>
    client.filter(user, "view", items, runtime),
  );
  const expected = visible;
  expect(result).toEqual(expected);
  expect(statements).not.toHaveLength(0);
  if (viewFilter.trackSql) {
    await expect(formatSqlForSnapshot(viewFilter.target, statements)).toMatchFileSnapshot(
      sqlSnapshotPath(viewFilter),
    );
  }
}, 30_000);

const viewEnumerate = sqlCase(import.meta.url, definition.target, "view-enumerate");
test(`${viewEnumerate.name} enumerates permitted items`, async () => {
  const { result, statements } = await fixture.call((client) =>
    client.enumerate(user, "view", wildcard("Item"), runtime),
  );
  const expected = new Set(visible);
  expect(result).toEqual(expected);
  expect(statements).not.toHaveLength(0);
  if (viewEnumerate.trackSql) {
    await expect(formatSqlForSnapshot(viewEnumerate.target, statements)).toMatchFileSnapshot(
      sqlSnapshotPath(viewEnumerate),
    );
  }
}, 30_000);

const viewEnumerateUsers = sqlCase(import.meta.url, definition.target, "view-enumerate-users");
test(`${viewEnumerateUsers.name} enumerates users and excludes suspended accounts`, async () => {
  const { result, statements } = await fixture.call((client) =>
    client.enumerate(wildcard("User"), "view", items[3], runtime),
  );
  const expected = new Set([user]);
  expect(result).toEqual(expected);
  expect(statements).not.toHaveLength(0);
  if (viewEnumerateUsers.trackSql) {
    await expect(formatSqlForSnapshot(viewEnumerateUsers.target, statements)).toMatchFileSnapshot(
      sqlSnapshotPath(viewEnumerateUsers),
    );
  }
}, 30_000);

const viewExists = sqlCase(import.meta.url, definition.target, "view-exists");
test(`${viewExists.name} composes permissions into a native UUID item query`, async () => {
  const { program, postgres } = loadFixture(import.meta.url, definition);
  if (program === undefined || postgres?.schema === undefined)
    throw new Error("Missing item-role fixture");
  const db = await openPostgresComposition();
  try {
    await db.exec(postgres.schema);
    const client = await db.createClient({
      program,
      backend: createPostgresSqlCompiler({ sources: postgres.sources }),
    });
    const fragment = await client.sql.isAuthorized(user, "view", column("i.id", "Item"), runtime);
    expect(fragment.physicalType).toBe("uuid");
    const { rows } = await db.query(
      `SELECT i.id::text AS id FROM items i WHERE ${fragment.sql} ORDER BY i.id`,
      [...fragment.parameters],
    );
    const expected = visible.map((item) => ({ id: item.id }));
    expect(rows).toEqual(expected);
    if (viewExists.trackSql) {
      await expect(formatSqlForSnapshot(viewExists.target, [fragment])).toMatchFileSnapshot(
        sqlSnapshotPath(viewExists),
      );
    }
  } finally {
    await db.close();
  }
}, 30_000);

// The compiler emits the same statement as view-exists for this invocation.
const viewCorrelated = sqlCase(import.meta.url, definition.target, "view-exists-correlated", false);
test(`${viewCorrelated.name} probes lineage for each candidate item`, async () => {
  const { program, postgres } = loadFixture(import.meta.url, definition);
  if (program === undefined || postgres?.schema === undefined)
    throw new Error("Missing item-role fixture");
  const db = await openPostgresComposition();
  try {
    await db.exec(postgres.schema);
    const client = await db.createClient({
      program,
      backend: createPostgresSqlCompiler({ sources: postgres.sources }),
    });
    const fragment = await client.sql.isAuthorized(user, "view", column("i.id", "Item"), {
      ...runtime,
      correlated: true,
    });
    const { rows } = await db.query(
      `SELECT i.id::text AS id FROM items i WHERE ${fragment.sql} AND i.kind = 'folder' ORDER BY i.id`,
      [...fragment.parameters],
    );
    const expected = [items[0], items[2], items[4]].map((item) => ({ id: item.id }));
    expect(rows).toEqual(expected);
  } finally {
    await db.close();
  }
}, 30_000);

const knownFolder = queries.sqlCase("same-key-folder");
test(`${knownFolder.name} checks a folder through two item mappings`, async () => {
  const query = `known_folder(Item:"${id(1)}")`;
  expect(await queries.client.check(query)).toBe(true);
  const { statements, runtimeMatch } = await captureCompiledSql(queries, query, {
    result: "check",
  });
  expect(runtimeMatch).toBe(true);
  if (knownFolder.trackSql) {
    await expect(formatSqlForSnapshot(knownFolder.target, statements)).toMatchFileSnapshot(
      sqlSnapshotPath(knownFolder),
    );
  }
}, 30_000);

const splitRoles = queries.sqlCase("same-key-distinct-rows");
test(`${splitRoles.name} checks roles stored on separate rows for one item`, async () => {
  const query = `shared_with_both_roles(Item:"${id(6)}")`;
  expect(await queries.client.check(query)).toBe(true);
  const { statements, runtimeMatch } = await captureCompiledSql(queries, query, {
    result: "check",
  });
  expect(runtimeMatch).toBe(true);
  if (splitRoles.trackSql) {
    await expect(formatSqlForSnapshot(splitRoles.target, statements)).toMatchFileSnapshot(
      sqlSnapshotPath(splitRoles),
    );
  }
  expect(await queries.client.check(`shared_with_both_roles(Item:"${id(3)}")`)).toBe(false);
});
