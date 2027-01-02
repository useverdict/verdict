import { testPostgresAdapter } from "../testing/adapter.js";
import { afterAll, expect, it, vi } from "vitest";
import pg from "pg";
import { PGlite } from "@electric-sql/pglite";
import { createPostgresProgramEvaluator } from "./evaluation.js";
import type { Fact } from "@useverdict/engine";
const embedded = process.env.VERDICT_PG_TEST_URL ? null : new PGlite();
const client = embedded ?? new pg.Client({ connectionString: process.env.VERDICT_PG_TEST_URL });
const ready = embedded ? Promise.resolve() : (client as pg.Client).connect();
const executor = {
  query: async (sql: string, values: unknown[]) => {
    await ready;
    return embedded
      ? embedded.query<Record<string, unknown>>(sql, values)
      : (client as pg.Client).query(sql, values);
  },
};
afterAll(async () => {
  await ready;
  if (embedded) await embedded.close();
  else await (client as pg.Client).end();
});
const fact = (value: string): Fact => ({
  name: "grant",
  terms: [{ kind: "identity", type: "User", id: value }],
});
it("captures request facts and rebinds cached context parameters without persisting them", async () => {
  const evaluation = createPostgresProgramEvaluator(
    { rules: [] },
    { sources: [], adapter: testPostgresAdapter(executor) },
  );
  expect(await evaluation.check(fact("alice"), { contextFacts: [fact("alice")] })).toBe(true);
  expect(await evaluation.check(fact("alice"), { contextFacts: [fact("bob")] })).toBe(false);
  expect(await evaluation.check(fact("alice"))).toBe(false);
  expect(
    (await evaluation.prove(fact("bob"), { contextFacts: [fact("bob")] })).evidence,
  ).toMatchObject({ trace: expect.any(Object) });
  expect(
    await evaluation.query(
      { name: "grant", terms: [{ kind: "variable", name: "actor" }] },
      { contextFacts: [fact("alice"), fact("alice")] },
    ),
  ).toEqual([{ actor: fact("alice").terms[0] }]);
  const integer: Fact = { name: "grant", terms: [{ kind: "constant", value: 1 }] };
  expect(await evaluation.check(integer, { contextFacts: [integer] })).toBe(true);
  expect(
    await evaluation.check(integer, {
      contextFacts: [{ name: "grant", terms: [{ kind: "constant", value: true }] }],
    }),
  ).toBe(false);
  await expect(
    evaluation.check(fact("alice"), {
      contextFacts: [{ name: "unused", terms: [{ kind: "constant", value: 1.5 }] }],
    }),
  ).rejects.toThrow();
});
it("rebinds explicit runtime values for rule and query terms", async () => {
  const evaluation = createPostgresProgramEvaluator(
    { rules: [{ head: { name: "now", terms: [{ kind: "runtime", name: "current_unix_time" }] } }] },
    { sources: [], adapter: testPostgresAdapter(executor) },
  );
  const runtimeBindings = { current_unix_time: { kind: "constant" as const, value: 10 } };
  expect(
    await evaluation.check(
      { name: "now", terms: [{ kind: "constant", value: 10 }] },
      { runtimeBindings },
    ),
  ).toBe(true);
  runtimeBindings.current_unix_time.value = 20;
  expect(
    await evaluation.check(
      { name: "now", terms: [{ kind: "constant", value: 10 }] },
      { runtimeBindings },
    ),
  ).toBe(false);
  expect(
    await evaluation.check(
      { name: "now", terms: [{ kind: "runtime", name: "current_unix_time" }] },
      { runtimeBindings },
    ),
  ).toBe(true);
  expect(
    (
      await evaluation.prove(
        { name: "now", terms: [{ kind: "constant", value: 20 }] },
        { runtimeBindings },
      )
    ).result,
  ).toBe(true);
});

it("isolates captured query and context from caller mutation during asynchronous execution", async () => {
  let release!: () => void;
  const waiting = new Promise<void>((resolve) => {
    release = resolve;
  });
  const delayed = {
    query: async (sql: string, values: unknown[]) => {
      await waiting;
      return executor.query(sql, values);
    },
  };
  let seconds = 30;
  const evaluation = createPostgresProgramEvaluator(
    { rules: [{ head: { name: "now", terms: [{ kind: "runtime", name: "current_unix_time" }] } }] },
    {
      sources: [],
      adapter: testPostgresAdapter(delayed),
    },
  );
  const query = fact("alice");
  const context = [fact("alice")];
  const pending = evaluation.check(query, { contextFacts: context });
  const runtimeBindings = { current_unix_time: { kind: "constant" as const, value: seconds } };
  const clockPending = evaluation.check(
    { name: "now", terms: [{ kind: "constant", value: 30 }] },
    { runtimeBindings },
  );
  runtimeBindings.current_unix_time.value = 40;
  query.terms[0] = { kind: "identity", type: "User", id: "bob" };
  context[0].terms[0] = { kind: "identity", type: "User", id: "bob" };
  release();
  expect(await pending).toBe(true);
  expect(await clockPending).toBe(true);
});

it("rejects reserved clock predicates in policy and unused request facts", async () => {
  const reserved: Fact = {
    name: "verdict_runtime_current_unix_time",
    terms: [{ kind: "constant", value: 1 }],
  };
  expect(() =>
    createPostgresProgramEvaluator(
      { rules: [{ head: reserved }] },
      { sources: [], adapter: testPostgresAdapter(executor) },
    ),
  ).toThrow();
  const evaluation = createPostgresProgramEvaluator(
    { rules: [] },
    { sources: [], adapter: testPostgresAdapter(executor) },
  );
  await expect(evaluation.check(fact("alice"), { contextFacts: [reserved] })).rejects.toThrow();
});

it("rejects duplicate and invalid fixed policy facts before accessing a database", () => {
  const fixed: Fact = { name: "fixed", terms: [{ kind: "constant", value: "x" }] };
  expect(() =>
    createPostgresProgramEvaluator(
      { rules: [{ head: fixed }, { head: structuredClone(fixed) }] },
      { sources: [], adapter: testPostgresAdapter(executor) },
    ),
  ).toThrow(expect.objectContaining({ code: "duplicate-policy-fact" }));
  expect(() =>
    createPostgresProgramEvaluator(
      { rules: [{ head: { name: "invalid", terms: [] } }] },
      { sources: [], adapter: testPostgresAdapter(executor) },
    ),
  ).toThrow(expect.objectContaining({ code: "invalid-fact" }));
});

it("validates named runtime bindings before PostgreSQL execution and binds identity inputs", async () => {
  const queryExecutor = { query: vi.fn(executor.query) };
  const evaluation = createPostgresProgramEvaluator(
    { rules: [{ head: { name: "actor", terms: [{ kind: "runtime", name: "current_actor" }] } }] },
    { sources: [], adapter: testPostgresAdapter(queryExecutor) },
  );
  const query = { name: "actor", terms: fact("alice").terms };
  await expect(evaluation.check(query)).rejects.toMatchObject({ category: "invalid_input" });
  expect(queryExecutor.query).not.toHaveBeenCalled();
  const options = { runtimeBindings: { current_actor: fact("alice").terms[0] } };
  expect(await evaluation.check(query, options)).toBe(true);
  expect((await evaluation.prove(query, options)).evidence).toMatchObject({
    trace: expect.any(Object),
  });
});
