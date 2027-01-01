import { describe, expect, it } from "vitest";
import { CompileError, LexError, ParseError, ProgramValidationError } from "@useverdict/language";
import {
  campaignLevel2Bundle,
  generateLevel1Bundle,
  assessLevel1Result,
} from "@useverdict/conformance";
import { verifyProofWitness, evaluateBundle } from "@useverdict/oracle";
import type { SemanticBundle } from "@useverdict/oracle";
import {
  evaluateNegativeVd,
  evaluateWithPostgres1to1,
  evaluateWithPostgresMapped,
  evaluateWithSqliteMapped,
  evaluateWithSqliteSplit,
  isValidationDiagnostic,
} from "./src/index.js";

const LEVEL1_POLICY_VD = [
  "declare member(User, Document);",
  "allow(user:User, action:string, doc:Document) if",
  '  action = "read" and',
  "  member(user, doc);",
].join("\n");

function makeLevel1Bundle(): SemanticBundle {
  return {
    version: 1,
    seed: "unit-level1",
    level: "deductive",
    capabilities: ["core-deductive"],
    declarations: {
      entities: ["User", "Document"],
      globals: [],
      predicates: [
        { name: "member", kind: "fact", argTypes: ["User", "Document"], acceptContext: false },
      ],
      tables: [],
    },
    rules: {
      helpers: [],
      allows: [
        {
          id: "allow-read",
          head: {
            predicate: "allow",
            terms: [
              { kind: "var", name: "user", typeName: "User" },
              { kind: "var", name: "action", typeName: "string" },
              { kind: "var", name: "doc", typeName: "Document" },
            ],
          },
          body: {
            kind: "and",
            items: [
              {
                kind: "cmp",
                op: "eq",
                left: { kind: "var", name: "action", typeName: "string" },
                right: { kind: "const", value: { kind: "string", value: "read" } },
              },
              {
                kind: "atom",
                predicate: "member",
                terms: [
                  { kind: "var", name: "user", typeName: "User" },
                  { kind: "var", name: "doc", typeName: "Document" },
                ],
              },
            ],
          },
        },
      ],
      denies: [],
    },
    renderedPolicyVd: LEVEL1_POLICY_VD,
    physicalTables: [],
    groundFacts: [
      {
        predicate: "member",
        terms: [
          { kind: "identity", entityType: "User", id: "alice" },
          { kind: "identity", entityType: "Document", id: "d1" },
        ],
      },
    ],
    requests: [
      {
        id: "r0",
        runtimeBindings: {},
        contextFacts: [],
        operations: [
          {
            id: "auth_allow",
            kind: "authorize",
            actor: { kind: "identity", entityType: "User", id: "alice" },
            action: "read",
            resource: { kind: "identity", entityType: "Document", id: "d1" },
          },
          {
            id: "auth_deny",
            kind: "authorize",
            actor: { kind: "identity", entityType: "User", id: "alice" },
            action: "read",
            resource: { kind: "identity", entityType: "Document", id: "d2" },
          },
          {
            id: "enum",
            kind: "enumerate",
            actor: { kind: "identity", entityType: "User", id: "alice" },
            action: "read",
            resourceType: "Document",
          },
          {
            id: "filter",
            kind: "filter",
            actor: { kind: "identity", entityType: "User", id: "alice" },
            action: "read",
            candidates: [
              { kind: "identity", entityType: "Document", id: "d2" },
              { kind: "identity", entityType: "Document", id: "d1" },
            ],
          },
          {
            id: "sql_exists",
            kind: "sql.exists",
            actor: { kind: "identity", entityType: "User", id: "alice" },
            action: "read",
            candidateDomain: [
              { kind: "identity", entityType: "Document", id: "d1" },
              { kind: "identity", entityType: "Document", id: "d2" },
            ],
            correlated: false,
          },
          {
            id: "sql_enum",
            kind: "sql.enumerate",
            actor: { kind: "identity", entityType: "User", id: "alice" },
            action: "read",
            resourceType: "Document",
            candidateDomain: [
              { kind: "identity", entityType: "Document", id: "d1" },
              { kind: "identity", entityType: "Document", id: "d2" },
            ],
          },
          {
            id: "q",
            kind: "query",
            predicate: "member",
            args: [
              { bound: { kind: "identity", entityType: "User", id: "alice" } },
              { free: "doc", typeName: "Document" },
            ],
          },
        ],
      },
    ],
  };
}

function makeLevel2Bundle(dialect: "pg" | "sqlite"): SemanticBundle {
  const dbName = dialect === "pg" ? "postgres" : "sqlite";
  const capability = dialect === "pg" ? "core-mapped-pg" : "core-mapped-sqlite";
  const policyVd = [
    `@database("${dbName}")`,
    '@table("doc_members", user_id: "text", doc_id: "text")',
    "declare member(User, Document);",
    "allow(user:User, action:string, doc:Document) if",
    '  action = "read" and',
    "  member(user, doc);",
  ].join("\n");

  return {
    ...makeLevel1Bundle(),
    seed: `unit-level2-${dialect}`,
    level: "physical-sql",
    capabilities: [capability],
    declarations: {
      entities: ["User", "Document"],
      globals: [],
      predicates: [
        { name: "member", kind: "fact", argTypes: ["User", "Document"], acceptContext: false },
      ],
      tables: [
        {
          predicate: "member",
          tableName: "doc_members",
          columns: [
            { column: "user_id", termType: "User" },
            { column: "doc_id", termType: "Document" },
          ],
        },
      ],
    },
    renderedPolicyVd: policyVd,
    physicalTables: [
      {
        tableName: "doc_members",
        columns: [
          { name: "user_id", sqlType: "text", nullable: false },
          { name: "doc_id", sqlType: "text", nullable: false },
        ],
        rows: [
          {
            user_id: { kind: "identity", entityType: "User", id: "alice" },
            doc_id: { kind: "identity", entityType: "Document", id: "d1" },
          },
        ],
      },
    ],
    groundFacts: [],
  };
}

const expectedOperations = [
  { id: "auth_allow", result: { kind: "boolean", value: true } },
  { id: "auth_deny", result: { kind: "boolean", value: false } },
  {
    id: "enum",
    result: { kind: "values", values: [{ kind: "identity", entityType: "Document", id: "d1" }] },
  },
  {
    id: "filter",
    result: { kind: "values", values: [{ kind: "identity", entityType: "Document", id: "d1" }] },
  },
  {
    id: "sql_exists",
    result: { kind: "values", values: [{ kind: "identity", entityType: "Document", id: "d1" }] },
  },
  {
    id: "sql_enum",
    result: { kind: "values", values: [{ kind: "identity", entityType: "Document", id: "d1" }] },
  },
  {
    id: "q",
    result: { kind: "tuples", tuples: [[{ kind: "identity", entityType: "Document", id: "d1" }]] },
  },
];

function extendedBundle(dialect: "pg" | "sqlite"): SemanticBundle {
  const bundle: SemanticBundle = makeLevel2Bundle(dialect);
  const table = bundle.physicalTables[0]!;
  table.indexes = [{ name: "by_member", method: "btree", columns: ["user_id", "doc_id"] }];
  const request = bundle.requests[0]!;
  const exists = request.operations.find((op) => op.kind === "sql.exists")!;
  if (exists.kind !== "sql.exists") throw new Error("Missing exists operation");
  request.operations = [
    {
      kind: "prove",
      id: "member",
      predicate: "member",
      terms: [exists.actor, exists.candidateDomain[0]!],
    },
    {
      kind: "prove",
      id: "missing",
      predicate: "member",
      terms: [exists.actor, exists.candidateDomain[1]!],
    },
    ...(["correlated", "semi-join"] as const).map((mode) => ({
      ...exists,
      id: mode,
      mode,
      correlated: mode === "correlated",
      traversal: "actor" as const,
      actorColumn: "actor_id",
      resourceColumn: "resource_id",
      pairs: exists.candidateDomain.map(
        (resource) => [exists.actor, resource] as [typeof exists.actor, typeof resource],
      ),
      fragments: [{ action: "read" }, { action: "write" }] as [
        { action: string },
        { action: string },
      ],
    })),
  ];
  return bundle;
}

function expectExtended(results: ReturnType<typeof evaluateWithSqliteSplit>) {
  const [member, missing, ...pairs] = results[0]!.operations;
  const actor = { kind: "identity", entityType: "User", id: "alice" };
  const doc = { kind: "identity", entityType: "Document", id: "d1" };
  expect(member?.result).toEqual({
    kind: "proof",
    value: true,
    steps: [{ predicate: "member", terms: [actor, doc] }],
  });
  expect(missing?.result).toEqual({ kind: "proof", value: false, steps: [] });
  const yes = { kind: "bool", value: true };
  const no = { kind: "bool", value: false };
  for (const operation of pairs) {
    expect(operation.result).toEqual({
      kind: "tuples",
      tuples: [
        [actor, doc, yes, no],
        [actor, { ...doc, id: "d2" }, no, no],
      ],
    });
    expect(operation.telemetry?.sql).toHaveLength(1);
  }
}

function expectOperations(results: ReturnType<typeof evaluateWithSqliteSplit>) {
  expect(results).toMatchObject([{ id: "r0", operations: expectedOperations }]);
  for (const operation of results[0]!.operations) {
    expect(operation).toMatchObject({
      telemetry: {
        sql: expect.arrayContaining([expect.any(String)]),
        paramCount: expect.any(Number),
        explain: expect.arrayContaining([expect.any(Object)]),
      },
    });
    expect(operation.telemetry!.sql[0]).not.toMatch(/^EXPLAIN/i);
  }
}

function generalBundle(dialect: "pg" | "sqlite"): SemanticBundle {
  const bundle: SemanticBundle = makeLevel2Bundle(dialect);
  bundle.renderedPolicyVd = bundle.renderedPolicyVd.replace(
    /allow\([\s\S]*$/,
    "allow(user, doc) if member(user, doc);",
  );
  if (dialect === "sqlite")
    bundle.renderedPolicyVd = '@profile("general")\n' + bundle.renderedPolicyVd;
  bundle.rules.allows = [];
  bundle.requests[0]!.operations = [
    {
      id: "access",
      kind: "query",
      predicate: "allow",
      args: [
        { bound: { kind: "identity", entityType: "User", id: "alice" } },
        { free: "doc", typeName: "Document" },
      ],
    },
  ];
  return bundle;
}

function expectGeneralQuery(results: ReturnType<typeof evaluateWithSqliteMapped>) {
  expect(results[0]!.operations[0]).toMatchObject({
    result: { kind: "tuples", tuples: [[{ kind: "identity", entityType: "Document", id: "d1" }]] },
    telemetry: { sql: expect.arrayContaining([expect.any(String)]) },
  });
}

describe("conformance-worker", () => {
  it("queries a general policy on SQLite", () => {
    expectGeneralQuery(evaluateWithSqliteMapped(generalBundle("sqlite")));
  });
  it("evaluates Level 1 bundles on sqlite-split", () => {
    const results = evaluateWithSqliteSplit(makeLevel1Bundle());
    expectOperations(results);
  });

  it("evaluates Level 2 bundles on sqlite-mapped", () => {
    const results = evaluateWithSqliteMapped(makeLevel2Bundle("sqlite"));
    expectOperations(results);
  });

  it("distinguishes a local join variable from a caller output with the same name", () => {
    const bundle = generateLevel1Bundle("level1-1", { includeProve: true });
    const requests = evaluateWithSqliteSplit(bundle);
    expect(
      assessLevel1Result("sqlite-split", bundle, evaluateBundle(bundle), { ok: true, requests }),
    ).toBeNull();
  });

  it("binds only surviving SQLite inputs after a rule alternative is pruned", () => {
    const bundle = campaignLevel2Bundle("level2-62", "sqlite", false, true);
    expect(evaluateWithSqliteMapped(bundle)).toHaveLength(bundle.requests.length);
  });

  it("verifies comparison and negation proofs alongside positive support steps", () => {
    const bundle = campaignLevel2Bundle("level2-4", "sqlite", false, true);
    const results = evaluateWithSqliteMapped(bundle);
    for (const [i, request] of bundle.requests.entries()) {
      for (const [j, operation] of request.operations.entries()) {
        if (operation.kind !== "prove") continue;
        const result = results[i].operations[j].result;
        expect(result.kind).toBe("proof");
        if (result.kind === "proof")
          expect(verifyProofWitness(bundle, request, operation, result)).toBe(true);
      }
    }
  });

  it("returns ordered proof steps and paired decisions on SQLite", () => {
    expectExtended(evaluateWithSqliteMapped(extendedBundle("sqlite")));
  });

  describe("negative validation classification", () => {
    it("accepts valid policies and rejects malformed policy and inline SQL inputs", () => {
      expect(evaluateNegativeVd(LEVEL1_POLICY_VD)).toEqual({ rejected: false });

      const badPolicy = evaluateNegativeVd("allow(x if");
      expect(badPolicy.rejected).toBe(true);
      expect(badPolicy.errorName).toBeDefined();

      const badSql = evaluateNegativeVd(
        makeLevel2Bundle("pg").renderedPolicyVd,
        "SELECT * FROM doc WHERE verdict.unknown_fn(id)",
      );
      expect(badSql.rejected).toBe(true);
      expect(badSql.errorName).toBe("Error");
    });

    it("recognizes SDK validation diagnostics and lets internal exceptions escape", () => {
      expect(isValidationDiagnostic(new LexError("bad token", 0))).toBe(true);
      expect(isValidationDiagnostic(new ParseError("bad syntax", 0))).toBe(true);
      expect(isValidationDiagnostic(new CompileError("compile failure"))).toBe(true);
      expect(isValidationDiagnostic(new ProgramValidationError([]))).toBe(true);

      const wrappedSqlError = new Error("fuzz.sql:1:1: invalid SQL", {
        cause: new Error("unknown Verdict SQL function verdict.foo"),
      });
      expect(isValidationDiagnostic(wrappedSqlError)).toBe(true);

      const unknownCauseSqlError = new Error("fuzz.sql:1:1: unexpected crash", {
        cause: new Error("cannot read properties of undefined"),
      });
      expect(isValidationDiagnostic(unknownCauseSqlError)).toBe(false);
      expect(isValidationDiagnostic(new Error("internal bug"))).toBe(false);
      expect(isValidationDiagnostic(new TypeError("unexpected null"))).toBe(false);
    });
  });

  describe.runIf(Boolean(process.env.VERDICT_PG_TEST_URL || process.env.DATABASE_URL))(
    "postgres workers",
    () => {
      const postgresUrl = process.env.VERDICT_PG_TEST_URL || process.env.DATABASE_URL;

      it("evaluates Level 1 bundles on postgres-1to1", async () => {
        const results = await evaluateWithPostgres1to1(makeLevel1Bundle(), { postgresUrl });
        expectOperations(results);
      });

      it("returns ordered proof steps and paired decisions on PostgreSQL", async () => {
        expectExtended(await evaluateWithPostgresMapped(extendedBundle("pg"), { postgresUrl }));
      });

      it("queries a general policy on PostgreSQL", async () => {
        expectGeneralQuery(await evaluateWithPostgresMapped(generalBundle("pg"), { postgresUrl }));
      });

      it("evaluates Level 2 bundles on postgres-mapped", async () => {
        const results = await evaluateWithPostgresMapped(makeLevel2Bundle("pg"), { postgresUrl });
        expectOperations(results);
      });
    },
  );
});
