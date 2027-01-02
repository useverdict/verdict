import { testPostgresAdapter } from "../testing/adapter.js";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import pg from "pg";
import { NodeSqliteAdapter } from "@useverdict/engine/sqlite";
import { SqliteSplitFactStore } from "@useverdict/engine";
import { createSqliteProgramEvaluation } from "@useverdict/engine/internal";
import type { BoundQuery, GroundTerm } from "@useverdict/engine";
import { stringifyValues } from "@useverdict/values";
import { createPostgresProgramEvaluator } from "../backend/evaluation.js";
import type { GroundType } from "@useverdict/engine/internal";
import type { PostgresFactSource } from "../backend/config.js";
import { cases, facts } from "../testing/fixtures.js";
import { validateSuccessfulEvidence } from "../../../../test/test-fixtures/src/compiler/successful-evidence.js";

const identity = (type: string) => ({ kind: "identity" as const, type });
const text = { kind: "constant" as const, valueType: "string" as const };
const integer = { kind: "constant" as const, valueType: "number" as const };
const shape = (
  predicate: string,
  table: string,
  columns: string[],
  types: GroundType[],
): PostgresFactSource => ({
  predicate,
  schema: "pg_temp",
  table,
  terms: columns.map((column, i) => ({
    column,
    type: types[i],
    physicalType: types[i] === integer ? "bigint" : "text",
  })),
});
const sources = [
  shape(
    "role",
    "user_roles",
    ["actor", "role", "org"],
    [identity("User"), text, identity("Organization")],
  ),
  shape(
    "role",
    "service_roles",
    ["actor", "role", "org"],
    [identity("ServiceAccount"), text, identity("Organization")],
  ),
  shape(
    "access",
    "stored_access_service",
    ["actor", "org"],
    [identity("ServiceAccount"), identity("Organization")],
  ),
  shape("seed", "seed_users", ["id"], [identity("User")]),
  shape("reachable", "reachable_users", ["id"], [identity("User")]),
  shape("reachable", "reachable_services", ["id"], [identity("ServiceAccount")]),
  shape(
    "edge",
    "user_service_edges",
    ["source", "target"],
    [identity("User"), identity("ServiceAccount")],
  ),
  shape(
    "edge",
    "service_user_edges",
    ["source", "target"],
    [identity("ServiceAccount"), identity("User")],
  ),
  shape("value", "text_values", ["value"], [text]),
  shape("value", "integer_values", ["value"], [integer]),
  shape("blocked", "blocked_users", ["id"], [identity("User")]),
];
const setup = `
CREATE TEMP TABLE user_roles(actor text, role text, org text, PRIMARY KEY(actor,role,org));
CREATE TEMP TABLE service_roles(LIKE user_roles INCLUDING ALL);
CREATE TEMP TABLE stored_access_service(actor text,org text,PRIMARY KEY(actor,org));
CREATE TEMP TABLE seed_users(id text PRIMARY KEY);
CREATE TEMP TABLE reachable_users(id text PRIMARY KEY);
CREATE TEMP TABLE reachable_services(id text PRIMARY KEY);
CREATE TEMP TABLE user_service_edges(source text,target text,PRIMARY KEY(source,target));
CREATE TEMP TABLE service_user_edges(LIKE user_service_edges INCLUDING ALL);
CREATE TEMP TABLE text_values(value text PRIMARY KEY);
CREATE TEMP TABLE integer_values(value bigint PRIMARY KEY);
CREATE TEMP TABLE blocked_users(id text PRIMARY KEY);
INSERT INTO user_roles VALUES('same','reader','o1');
INSERT INTO service_roles VALUES('same','admin','o1');
INSERT INTO stored_access_service VALUES('extra','o2');
INSERT INTO seed_users VALUES('u1');
INSERT INTO reachable_users VALUES('u0');
INSERT INTO reachable_services VALUES('s0');
INSERT INTO user_service_edges VALUES('u1','s1'),('u2','s1');
INSERT INTO service_user_edges VALUES('s1','u2');
INSERT INTO text_values VALUES('9');
INSERT INTO integer_values VALUES(9);
INSERT INTO blocked_users VALUES('u2');
ANALYZE user_roles;
ANALYZE service_roles;
ANALYZE stored_access_service;
ANALYZE seed_users;
ANALYZE reachable_users;
ANALYZE reachable_services;
ANALYZE user_service_edges;
ANALYZE service_user_edges;
ANALYZE text_values;
ANALYZE integer_values;
ANALYZE blocked_users;`;
const embedded = process.env.VERDICT_PG_TEST_URL ? null : new PGlite();
const client = embedded ?? new pg.Client({ connectionString: process.env.VERDICT_PG_TEST_URL });
const executor = {
  query: async (sql: string, values: unknown[] = []) =>
    embedded
      ? embedded.query<Record<string, unknown>>(sql, values)
      : (client as pg.Client).query(sql, values),
};
const normalized = (rows: unknown[]) => rows.map(stringifyValues).sort();
beforeAll(async () => {
  if (!embedded) await (client as pg.Client).connect();
  if (embedded) await embedded.exec(setup);
  else await (client as pg.Client).query(setup);
}, 30000);
afterAll(async () => {
  if (embedded) await embedded.close();
  else await (client as pg.Client).end();
});

describe("representative PostgreSQL evaluation", () => {
  for (const fixture of cases) {
    it(fixture.name, async () => {
      const adapter = new NodeSqliteAdapter();
      try {
        const store = new SqliteSplitFactStore(adapter);
        facts.forEach((fact) => store.insert(fact));
        const sqlite = createSqliteProgramEvaluation(
          { rules: fixture.rules, key: fixture.name },
          {
            adapter,
            getCapabilities: () => store.getCapabilities(),
          },
        );
        const expected = sqlite.query(fixture.query);
        const evaluation = createPostgresProgramEvaluator(
          { rules: fixture.rules, key: fixture.name },
          { sources, adapter: testPostgresAdapter(executor) },
        );
        expect(normalized(await evaluation.query(fixture.query))).toEqual(normalized(expected));
        for (const row of expected) {
          const query: BoundQuery = {
            name: fixture.query.name,
            terms: fixture.query.terms.map((term) =>
              term.kind === "variable" ? row[term.name] : term,
            ) as GroundTerm[],
          };
          expect(await evaluation.check(query)).toBe(true);
          const result = await evaluation.prove(query);
          expect(result.result).toBe(true);
          expect(result.evidence).not.toBeNull();
          if (result.evidence !== null) {
            expect(
              result.evidence.trace.nodes.filter((node) => node.claim.kind === "fact").length,
            ).toBeGreaterThan(0);
            if (fixture.name !== "negated-typed-recursion") {
              const validation = validateSuccessfulEvidence({
                rules: fixture.rules,
                facts,
                query,
                evidence: result.evidence.trace,
                limits: { maxIterations: 100, maxTuples: 1000 },
              });
              expect(validation, stringifyValues(validation)).toMatchObject({ kind: "valid" });
            } else {
              expect(result.evidence.trace.nodes.map((node) => node.claim)).toContainEqual(
                expect.objectContaining({
                  kind: "absence",
                  query: {
                    name: "blocked",
                    terms: query.terms,
                  },
                }),
              );
            }
          }
        }
        const missing: BoundQuery = {
          name: fixture.query.name,
          terms: fixture.query.terms.map((term) =>
            term.kind === "variable"
              ? { kind: "identity", type: term.qualifier ?? "User", id: "missing" }
              : term,
          ) as GroundTerm[],
        };
        expect(await evaluation.check(missing)).toBe(false);
        expect((await evaluation.prove(missing)).result).toBe(false);
      } finally {
        adapter.close();
      }
    });
  }
  it("uses the caller transaction and sees rollback without cached answers", async () => {
    const evaluation = createPostgresProgramEvaluator(
      { rules: [] },
      { sources, adapter: testPostgresAdapter(executor) },
    );
    const query: BoundQuery = {
      name: "seed",
      terms: [{ kind: "identity", type: "User", id: "transaction" }],
    };
    expect(await evaluation.check(query)).toBe(false);
    await executor.query("BEGIN");
    try {
      await executor.query("INSERT INTO seed_users VALUES('transaction')");
      expect(await evaluation.check(query, { tx: executor })).toBe(true);
      expect((await evaluation.prove(query, { tx: executor })).evidence).not.toBeNull();
    } finally {
      await executor.query("ROLLBACK");
    }
    expect(await evaluation.check(query)).toBe(false);
  });
});
