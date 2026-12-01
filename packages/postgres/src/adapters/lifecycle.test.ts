import type { Sql, ReservedSql } from "postgres";
import { expect, it, vi } from "vitest";
import { createAdapter } from "./lifecycle.js";

function fixture() {
  const conn = { kind: "connection" };
  const tx = { kind: "transaction" };
  const statements: string[] = [];
  const release = vi.fn();
  const sql = {
    connection: "dedicated" as const,
    query: async (text: string) => {
      statements.push(text);
      return { rows: [] };
    },
  };
  const runner = vi.fn(
    async <R>(_connection: typeof conn, operation: (tx: typeof tx) => Promise<R>) => {
      statements.push("native begin");
      try {
        const result = await operation(tx);
        statements.push("native commit");
        return result;
      } catch (error) {
        statements.push("native rollback");
        throw error;
      }
    },
  );
  const adapter = createAdapter({
    acquire: async () => conn,
    release,
    executor: () => sql,
    transaction: runner,
  });
  return { adapter, conn, tx, sql, runner, release, statements };
}

it("uses the driver's native transaction handle and retains callback results", async () => {
  const f = fixture();
  const result = await f.adapter.transaction({}, async ({ tx, sql }) => {
    expect(tx).toBe(f.tx);
    await sql.query("application write", []);
    return 42;
  });
  expect(result).toBe(42);
  expect(f.statements).toEqual(["native begin", "application write", "native commit"]);
  expect(f.release).toHaveBeenCalledExactlyOnceWith(f.conn);
});

it("rolls back through the driver and releases an acquired connection on failure", async () => {
  const f = fixture();
  const failure = new Error("application failure");
  await expect(
    f.adapter.transaction({}, async () => {
      throw failure;
    }),
  ).rejects.toBe(failure);
  expect(f.statements).toEqual(["native begin", "native rollback"]);
  expect(f.release).toHaveBeenCalledExactlyOnceWith(f.conn);
});

it("uses a savepoint without ending or releasing a caller-owned outer transaction", async () => {
  const f = fixture();
  await f.adapter.transaction({ tx: f.tx }, async ({ tx, sql }) => {
    expect(tx).toBe(f.tx);
    await sql.query("application write", []);
  });
  expect(f.statements).toEqual([
    "SAVEPOINT verdict_transaction_1",
    "application write",
    "RELEASE SAVEPOINT verdict_transaction_1",
  ]);
  expect(f.runner).not.toHaveBeenCalled();
  expect(f.release).not.toHaveBeenCalled();
  await expect(
    f.adapter.transaction({ tx: f.tx }, async () => {
      throw new Error("inner failure");
    }),
  ).rejects.toThrow("inner failure");
  expect(f.statements.slice(-3)).toEqual([
    "SAVEPOINT verdict_transaction_2",
    "ROLLBACK TO SAVEPOINT verdict_transaction_2",
    "RELEASE SAVEPOINT verdict_transaction_2",
  ]);
  expect(f.release).not.toHaveBeenCalled();
});

it("runs Postgres.js default transactions through the pool's native callback API", async () => {
  const { createPostgresJsAdapter } = await import("./postgres-js.js");
  const tx = { unsafe: vi.fn() };
  const begin = vi.fn(async (operation: (value: typeof tx) => Promise<unknown>) => operation(tx));
  const reserve = vi.fn(() => {
    throw new Error("must not reserve before native begin");
  });
  const adapter = createPostgresJsAdapter({ begin, reserve } as unknown as Sql);
  expect(
    await adapter.transaction({}, async (context) => {
      expect(context.tx).toBe(tx);
      return [1, 2];
    }),
  ).toEqual([1, 2]);
  expect(begin).toHaveBeenCalledTimes(1);
  expect(reserve).not.toHaveBeenCalled();
  await expect(
    adapter.transaction({ conn: { unsafe: vi.fn() } as unknown as ReservedSql }, async () => 1),
  ).rejects.toMatchObject({ code: "transaction-unsupported" });
});

it("runs a snapshot on a Postgres.js reservation without releasing it", async () => {
  const { createPostgresJsAdapter } = await import("./postgres-js.js");
  const unsafe = vi.fn(() => ({ raw: async () => [] }));
  const release = vi.fn();
  const conn = { unsafe, release } as unknown as ReservedSql;
  const adapter = createPostgresJsAdapter();
  const failure = new Error("snapshot failed");
  await expect(
    adapter.snapshotTransaction!({ conn }, async (sql) => {
      await sql.query("SET TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY", []);
      throw failure;
    }),
  ).rejects.toBe(failure);
  expect(unsafe.mock.calls).toEqual([
    ["BEGIN", []],
    ["SET TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY", []],
    ["ROLLBACK", []],
  ]);
  expect(release).not.toHaveBeenCalled();
});
