import { sql as prismaSql } from "@prisma/client-runtime-utils";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { pgTable, text } from "drizzle-orm/pg-core";
import { Kysely, PostgresDialect } from "kysely";
import type { PostgresPool } from "kysely";
import { expect, expectTypeOf, it, vi } from "vitest";
import { PostgresBackendError } from "../errors.js";
import { verdictDrizzle } from "../drizzle.js";
import { verdictKysely } from "../kysely.js";
import { prismaSqlFormatter, verdictPrisma } from "../prisma.js";
import type { AotSqlChunkTemplate } from "./aot.js";

vi.setConfig({ testTimeout: 60000 });

const template: AotSqlChunkTemplate = {
  chunks: ["", " = ", "::text"],
  slots: [
    { kind: "column", index: 0 },
    { kind: "parameter", index: 0 },
  ],
  parameterOrigins: ["id"],
  physicalType: "text",
};
const documents = pgTable("documents", { id: text("id").notNull() });

it("executes Drizzle templates on the caller transaction and composes native predicates", async () => {
  const database = new PGlite();
  try {
    await database.exec("CREATE TABLE documents(id text)");
    const db = drizzle(database);
    const adapter = verdictDrizzle(db);
    await db.transaction(async (tx) => {
      await tx.insert(documents).values({ id: "a" });
      const rows = await adapter
        .withTx(tx)
        .withConnection({}, ({ executor }) =>
          executor.query("SELECT id FROM documents WHERE id = $1::text", ["a"]),
        );
      expect(rows.rows).toEqual([{ id: "a" }]);
      const predicate = adapter.sqlFormatter.isAuthorized(template, ["a"], {
        columns: [documents.id],
      });
      expect(await tx.select().from(documents).where(predicate)).toEqual([{ id: "a" }]);
    });
  } finally {
    await database.close();
  }
});

it("executes Kysely templates and composes native predicates", async () => {
  const database = new PGlite();
  const pool = {
    async connect() {
      return {
        async query(text: string, values: unknown[]) {
          const result = await database.query(text, values);
          return {
            rows: result.rows,
            rowCount: result.affectedRows ?? result.rows.length,
            command: "SELECT",
          };
        },
        release() {},
      };
    },
    async end() {},
  } as unknown as PostgresPool;
  const db = new Kysely<{ documents: { id: string } }>({ dialect: new PostgresDialect({ pool }) });
  try {
    await database.exec(
      "CREATE TABLE documents(id text); INSERT INTO documents VALUES ('a'), ('b')",
    );
    const adapter = verdictKysely(db);
    await db.transaction().execute(async (tx) => {
      const result = await adapter
        .withTx(tx)
        .withConnection({}, ({ executor }) =>
          executor.query("SELECT id FROM documents WHERE id=$1", ["a"]),
        );
      expect(result.rows).toEqual([{ id: "a" }]);
      expect(
        await tx
          .selectFrom("documents")
          .selectAll()
          .where(adapter.sqlFormatter.isAuthorized(template, ["a"], { columns: ["documents.id"] }))
          .execute(),
      ).toEqual([{ id: "a" }]);
    });
  } finally {
    await db.destroy();
    await database.close();
  }
});

it("binds Prisma values separately and uses the interactive transaction handle", async () => {
  const calls: unknown[][] = [];
  const tx = {
    async $queryRawUnsafe<T>(query: string, ...args: unknown[]): Promise<T> {
      calls.push([query, ...args]);
      return [{ result: true }] as T;
    },
    async $executeRawUnsafe() {
      return 0;
    },
  };
  const db = {
    ...tx,
    async $transaction<R>(operation: (transaction: typeof tx) => Promise<R>) {
      return operation(tx);
    },
  };
  const adapter = verdictPrisma(db, prismaSql);
  const predicate = adapter.sqlFormatter.isAuthorized(template, ["a'"], {
    columns: ["documents.id"],
  });
  expect(predicate.text).toBe('"documents"."id" = $1::text');
  expect(predicate.values).toEqual(["a'"]);
  const nested = prismaSql`SELECT * FROM documents WHERE ${predicate}`;
  expect(nested.text).toBe('SELECT * FROM documents WHERE "documents"."id" = $1::text');
  expect(nested.values).toEqual(["a'"]);
  await adapter
    .withTx(tx)
    .withConnection({}, ({ executor }) => executor.query("SELECT $1::boolean AS result", [true]));
  expect(calls).toEqual([["SELECT $1::boolean AS result", true]]);

  // Custom Prisma.sql tag receives a frozen TemplateStringsArray (with .raw) and preserves TSql inference.
  interface CustomSql {
    readonly strings: readonly string[];
    readonly values: readonly unknown[];
    readonly brand: "custom";
  }
  let capturedStrings: TemplateStringsArray | undefined;
  const customSqlTag = (strings: TemplateStringsArray, ...values: unknown[]): CustomSql => {
    capturedStrings = strings;
    return { strings, values, brand: "custom" };
  };
  const customAdapter = verdictPrisma(db, customSqlTag);
  const customFragment = customAdapter.sqlFormatter.isAuthorized(template, ["a'"], {
    columns: ["documents.id"],
  });
  expectTypeOf(customFragment).toEqualTypeOf<CustomSql>();
  expect(customFragment.brand).toBe("custom");
  expect(capturedStrings).toBeDefined();
  expect(Object.isFrozen(capturedStrings)).toBe(true);
  expect(Array.isArray(capturedStrings?.raw)).toBe(true);
  expect(Object.isFrozen(capturedStrings?.raw)).toBe(true);
  expect([...capturedStrings!]).toEqual(['"documents"."id" = ', "::text"]);
  expect([...capturedStrings!.raw]).toEqual(['"documents"."id" = ', "::text"]);

  const formatterFragment = prismaSqlFormatter(customSqlTag).authorizedIds(template, ["b"], {
    columns: ["documents.id"],
  });
  expectTypeOf(formatterFragment).toEqualTypeOf<CustomSql>();
  expect(formatterFragment.values).toEqual(["b"]);

  // Without sqlTag, query/withTx continue working while sqlFormatter throws a clear TypeError.
  const queryOnlyAdapter = verdictPrisma(db);
  await queryOnlyAdapter
    .withTx(tx)
    .withConnection({}, ({ executor }) => executor.query("SELECT $1::boolean AS result", [false]));
  expect(calls.at(-1)).toEqual(["SELECT $1::boolean AS result", false]);
  expect(() =>
    queryOnlyAdapter.sqlFormatter.isAuthorized(template, ["a"], { columns: ["documents.id"] }),
  ).toThrow(
    new TypeError(
      "Supply Prisma.sql to verdictPrisma(prisma, Prisma.sql) to compose Prisma SQL fragments",
    ),
  );
  expect(() =>
    queryOnlyAdapter.sqlFormatter.authorizedIds(template, ["a"], { columns: ["documents.id"] }),
  ).toThrow(
    new TypeError(
      "Supply Prisma.sql to verdictPrisma(prisma, Prisma.sql) to compose Prisma SQL fragments",
    ),
  );
});

it("preserves withTx when re-scoping an ORM adapter", async () => {
  const calls: string[] = [];
  const makeTx = (label: string) => ({
    async $queryRawUnsafe<T>(): Promise<T> {
      calls.push(label);
      return [{ ok: true }] as T;
    },
    async $executeRawUnsafe() {
      return 0;
    },
  });
  const tx1 = makeTx("tx1");
  const tx2 = makeTx("tx2");
  const db = {
    ...makeTx("db"),
    async $transaction<R>(operation: (transaction: typeof tx1) => Promise<R>) {
      return operation(tx1);
    },
  };
  const adapter = verdictPrisma(db);
  await adapter
    .withTx(tx1)
    .withTx(tx2)
    .withConnection({}, ({ executor }) => executor.query("SELECT 1", []));
  expect(calls).toEqual(["tx2"]);
});

it("rejects unsafe integer inputs before reaching Drizzle, Kysely, or Prisma", async () => {
  const unsafe = Number.MAX_SAFE_INTEGER + 1;
  const isDriverIntegerError = (error: unknown): boolean =>
    error instanceof PostgresBackendError && error.code === "driver-integer";

  // Drizzle
  const drizzleExecute = vi.fn(async () => ({ rows: [] }));
  const drizzleAdapter = verdictDrizzle({
    execute: drizzleExecute,
    transaction: async (op: (tx: unknown) => Promise<unknown>) => op({ execute: drizzleExecute }),
  } as never);
  await expect(
    drizzleAdapter.withConnection({}, ({ executor }) => executor.query("SELECT $1", [unsafe])),
  ).rejects.toSatisfy(isDriverIntegerError);
  expect(() =>
    drizzleAdapter.sqlFormatter.isAuthorized(template, [unsafe], { columns: ["documents.id"] }),
  ).toThrow(PostgresBackendError);
  expect(() =>
    drizzleAdapter.sqlFormatter.authorizedIds(template, [unsafe], { columns: ["documents.id"] }),
  ).toThrow(PostgresBackendError);
  expect(drizzleExecute).not.toHaveBeenCalled();

  // Kysely
  const kyselyExecute = vi.fn(async () => ({ rows: [] }));
  const kyselyAdapter = verdictKysely({
    isTransaction: false,
    executeQuery: kyselyExecute,
    transaction: () => ({ execute: async (op: (tx: unknown) => Promise<unknown>) => op({}) }),
  } as never);
  await expect(
    kyselyAdapter.withConnection({}, ({ executor }) => executor.query("SELECT $1", [unsafe])),
  ).rejects.toSatisfy(isDriverIntegerError);
  expect(() =>
    kyselyAdapter.sqlFormatter.isAuthorized(template, [unsafe], { columns: ["documents.id"] }),
  ).toThrow(PostgresBackendError);
  expect(() =>
    kyselyAdapter.sqlFormatter.authorizedIds(template, [unsafe], { columns: ["documents.id"] }),
  ).toThrow(PostgresBackendError);
  expect(kyselyExecute).not.toHaveBeenCalled();

  // Prisma
  const prismaQuery = vi.fn(async () => []);
  const prismaExecute = vi.fn(async () => 0);
  const prismaAdapter = verdictPrisma(
    {
      $queryRawUnsafe: prismaQuery,
      $executeRawUnsafe: prismaExecute,
      $transaction: async (op: (tx: unknown) => Promise<unknown>) =>
        op({ $queryRawUnsafe: prismaQuery, $executeRawUnsafe: prismaExecute }),
    },
    prismaSql,
  );
  await expect(
    prismaAdapter.withConnection({}, ({ executor }) => executor.query("SELECT $1", [unsafe])),
  ).rejects.toSatisfy(isDriverIntegerError);
  expect(() =>
    prismaAdapter.sqlFormatter.isAuthorized(template, [unsafe], { columns: ["documents.id"] }),
  ).toThrow(PostgresBackendError);
  expect(() =>
    prismaAdapter.sqlFormatter.authorizedIds(template, [unsafe], { columns: ["documents.id"] }),
  ).toThrow(PostgresBackendError);
  expect(prismaQuery).not.toHaveBeenCalled();
  expect(prismaExecute).not.toHaveBeenCalled();
});
