import { sqlitePreparationBackend } from "../../store/sqlite-preparation.js";
import { createEvaluationTermCodec } from "../../store/identity-codec.js";
import { describe, expect, it, vi } from "vitest";
import { DatabaseSync } from "node:sqlite";
import {
  compileProgram as compileActions,
  deriveSemanticCacheIdentity as deriveActions,
  specialize as specializeActions,
} from "../goal-ir/index.js";
import { createRelationalLowering } from "../relational-lowering.js";
import { c, v, p, f, rule, pred, identity } from "../../testing/ast.js";

import type { Query } from "../../types.js";
import type {
  ExecutionOutcome,
  Executable,
  OutputMapping,
  StoreCapabilities,
} from "../contracts.js";
import { createExperimentalRuntime, createSqlPreparation, decodePrepared } from "./execute.js";
import type { ProgramPlan, SemanticPlan, SpecializeInput } from "../goal-ir/types.js";

const fixtureRegistry = {
  encoding: "compact-v1" as const,
  allocationVersion: 1 as const,
  nextCode: 19,
  entries: [
    { code: 16, type: "User" },
    { code: 17, type: "Document" },
    { code: 18, type: "File" },
  ],
};
const fixtureCodec = createEvaluationTermCodec(fixtureRegistry);
const capabilities: StoreCapabilities = {
  identityCodec: fixtureRegistry,
  key: "store-v1",
  sqlite: { version: "3.47", sourceId: "test" },
  schemaRevision: "1",
  layout: {
    kind: "single-table",
    table: "facts",
    predicateColumn: "predicate",
    arityColumn: "arity",
    factIdColumn: null,
    terms: [],
  },
  recursiveCte: {
    supported: true,
    maxRecursiveReferences: 1,
    recursiveReferenceInSubquery: false,
    mutualRecursion: false,
    compoundRecursiveTerms: false,
  },
  limits: { maxParameters: 99, maxCompoundTerms: 99, maxSqlBytes: 1_000_000 },
};

const policy = {
  version: 1,
  producerVersion: "producer-v1",
  presentation: null,
  programId: "policy-v1",
  diagnostics: [],
  scopes: [],
  variables: [],
  literals: [],
  goals: [],
  definitions: [],
  regions: [],
  provenance: [],
} as unknown as ProgramPlan;

const successfulOutcome: ExecutionOutcome = {
  kind: "success",
  answer: { kind: "boolean", value: true },
  normalization: "typed-set",
  rawMultiplicity: { kind: "unavailable", reason: "test" },
};

describe("createExperimentalRuntime", () => {
  it("classifies a decoder result that violates the executable result contract", () => {
    const result = decodePrepared(
      {
        executable: executable({
          output: {
            result: {
              kind: "proof",
              outputs: [],
              evidence: "finite-success-or-coarse-denial",
              recursion: "finite-route",
            },
            bindings: [],
          },
        }),
        parameters: [],
        values: {},
      },
      [],
    );
    expect(result).toMatchObject({ kind: "execution-error", code: "decode-failed" });
  });
  it.each(["allow", "lookup"])(
    "reuses preparation for %s across literal classes and observes stored changes",
    (predicate) => {
      const a = v("actor"),
        x = v("action"),
        r = v("resource");
      const rules = [
        rule(p(predicate, a, x, r), pred("permission", a, x, r)),
        ...["read", "write"].map((action) =>
          rule(p("permission", a, c(action), r), pred("role", a, c(action), r)),
        ),
        rule(p("permission", a, x, r), pred("shared", a, x, r)),
      ];
      const actor = identity("User", "a"),
        resource = identity("File", "f");
      const facts = [
        f("role", actor, c("read"), resource),
        f("permission", actor, c("stored"), resource),
        f(predicate, actor, c("root-stored"), resource),
        f("shared", actor, c("shared-action"), resource),
      ];
      const db = new DatabaseSync(":memory:");
      db.exec("CREATE TABLE facts(p,a,k0,v0,k1,v1,k2,v2)");
      for (const fact of facts)
        db.prepare("INSERT INTO facts VALUES (?,?,?,?,?,?,?,?)").run(
          fact.name,
          3,
          ...fact.terms.flatMap((term) => {
            const encoded = fixtureCodec.encode(term);
            return [encoded.typeCode, encoded.val];
          }),
        );
      const caps: StoreCapabilities = {
        ...capabilities,
        limits: { ...capabilities.limits, maxParameters: 32766 },
        layout: {
          kind: "single-table",
          table: "facts",
          predicateColumn: "p",
          arityColumn: "a",
          factIdColumn: null,
          terms: [0, 1, 2].map((i) => ({
            typeCode: `k${i}`,
            val: `v${i}`,
          })),
        },
      };
      const specialize = vi.fn(specializeActions),
        lowering = createRelationalLowering("B0", { verifyPlan: true });
      const lower = vi.fn(lowering.lower);
      const runtime = createExperimentalRuntime({
        compileProgram: compileActions,
        deriveSemanticCacheIdentity: deriveActions,
        specialize,
        ...lowering,
        lower,
        cacheMode: "both",
        adapter: { query: (sql, ...parameters) => db.prepare(sql).all(...(parameters as never[])) },
      });
      let policy = compileActions({ rules, programId: "action-oracle" });
      const check = (query: Query, expected: boolean) => {
        const actual = runtime.evaluate({
          policy,
          query,
          result: "check",
          capabilities: caps,
          limits: { maxRows: 10, timeoutMs: 1000 },
        });
        expect(actual).toMatchObject({
          kind: "success",
          answer: { kind: "boolean", value: expected },
        });
      };
      try {
        for (const [actorId, action, resourceId, expected] of [
          ["a", "read", "f", true],
          ["a", "write", "f", false],
          ["b", "read", "f", false],
          ["a", "read", "other", false],
          ["a", "stored", "f", true],
          ["a", "absent", "f", false],
          ["a", "root-stored", "f", true],
          ["a", "shared-action", "f", true],
          ["a", "read", "f", true],
        ] as const) {
          const query = p(
            predicate,
            identity("User", actorId),
            c(action),
            identity("File", resourceId),
          );
          check(query, expected);
        }
        expect(specialize).toHaveBeenCalledTimes(3);
        expect(lower).toHaveBeenCalledTimes(3);
        const liveQuery = p(predicate, actor, c("live"), resource);
        check(liveQuery, false);
        db.prepare("INSERT INTO facts VALUES (?,?,?,?,?,?,?,?)").run(
          "permission",
          3,
          16,
          "a",
          1,
          "live",
          18,
          "f",
        );
        check(liveQuery, true);
        db.prepare("DELETE FROM facts WHERE p = ? AND v1 = ?").run("permission", "live");
        check(liveQuery, false);
        expect(specialize).toHaveBeenCalledTimes(3);
        expect(lower).toHaveBeenCalledTimes(3);
        rules.push(rule(p("permission", a, c("live"), r), pred("role", a, c("read"), r)));
        policy = compileActions({ rules, programId: "action-oracle-v2" });
        check(liveQuery, true);
        expect(specialize).toHaveBeenCalledTimes(4);
        expect(lower).toHaveBeenCalledTimes(4);
      } finally {
        db.close();
      }
    },
  );

  it.each(["constant", "absent"])(
    "rejects a captured value inconsistent with slot assumption %s",
    (slot) => {
      const action = { kind: "constant" as const, value: "read" };
      const query: Query = {
        name: "allow",
        terms: [{ kind: "identity", type: "User", id: "u" }, action],
      };
      const p = semanticPlan(policy, { query, result: "check" }, capabilities);
      const assumed = {
        ...p,
        specialization: {
          ...p.specialization,
          assumptions: [
            {
              kind: "slot-value" as const,
              slot,
              value: { kind: "constant" as const, value: "read" },
            },
          ],
        },
      };
      const lower = vi.fn(() => ({ kind: "ok" as const, executable: executable({}) }));
      const prepare = createSqlPreparation({
        compileProgram: () => policy,
        ...identityDependencies,
        deriveSemanticCacheIdentity: () => {
          action.value = "write";
          return {
            kind: "ok",
            identity: {
              contractVersion: assumed.version,
              producerVersion: assumed.producerVersion,
              programId: assumed.programId,
              specialization: assumed.specialization,
            },
          };
        },
        specialize: () => ({ kind: "ok", plan: assumed }),
        lower,
        cacheMode: "both",
      });
      expect(prepare.prepare({ policy, query, result: "check", capabilities })).toMatchObject({
        kind: "invalid",
        code: "slot-assumption-mismatch",
      });
      expect(lower).not.toHaveBeenCalled();
    },
  );

  it.each(
    (
      ["known-before-capture", "wrong-policy", "wrong-producer", "source-after-capture"] as const
    ).flatMap((change) =>
      (["check", "proof", "bindings"] as const).map((result) => [change, result] as const),
    ),
  )("validates the other-value class against captured values: %s, %s", (change, resultMode) => {
    const a = v("a"),
      x = v("x"),
      r = v("r");
    const policy = compileActions({
      programId: "other-capture",
      rules: [
        rule(p("lookup", a, r, x, v("z")), pred("variants", a, r, x, v("z"))),
        rule(p("variants", a, r, c("read"), v("z")), pred("base", a, r, c("reader"), v("z"))),
      ],
    });
    const action = { kind: "constant" as const, value: "unknown" };
    const query = p(
      "lookup",
      identity("User", "u"),
      identity("File", "f"),
      action,
      resultMode === "bindings" ? { kind: "variable", name: "z", qualifier: "boolean" } : c(true),
    );
    const caps: StoreCapabilities = {
      ...capabilities,
      layout: {
        kind: "single-table",
        table: "facts",
        predicateColumn: "p",
        arityColumn: "a",
        factIdColumn: null,
        terms: [0, 1, 2, 3].map((i) => ({
          typeCode: `k${i}`,
          val: `v${i}`,
        })),
      },
    };
    const lowering = createRelationalLowering("B0", { verifyPlan: true });
    let armed = false,
      calls = 0;
    const deriveSqlCacheIdentity = vi.fn(
      (
        plan: SemanticPlan,
        caps: StoreCapabilities,
        codec?: import("../../store/identity-codec.js").EvaluationTermCodec,
      ) => {
        if (armed && change === "source-after-capture") action.value = "read";
        return lowering.deriveSqlCacheIdentity(plan, caps, codec);
      },
    );
    const lower = vi.fn(lowering.lower);
    const preparation = createSqlPreparation({
      compileProgram: compileActions,
      specialize: specializeActions,
      ...lowering,
      lower,
      deriveSqlCacheIdentity,
      deriveSemanticCacheIdentity: (policy, input, caps) => {
        const result = deriveActions(policy, input, caps);
        if (armed) {
          calls++;
          if (calls === 1 && change === "known-before-capture") action.value = "read";
          if (calls === 2 && result.kind === "ok") {
            if (change === "wrong-policy")
              return { ...result, identity: { ...result.identity, programId: "wrong" } };
            if (change === "wrong-producer")
              return { ...result, identity: { ...result.identity, producerVersion: "wrong" } };
          }
        }
        return result;
      },
      cacheMode: "both",
    });
    const input = { policy, query, result: resultMode, capabilities: caps };
    expect(preparation.prepare(input)).toHaveProperty("executable");
    armed = true;
    lower.mockClear();
    deriveSqlCacheIdentity.mockClear();
    const result = preparation.prepare(input);
    if (change === "source-after-capture") {
      expect(result).toHaveProperty("values.query-slot:2", c("unknown"));
      expect("parameters" in result && result.parameters).toContain("unknown");
      expect(action.value).toBe("read");
    } else {
      expect(result).toMatchObject({ kind: "invalid", code: "slot-assumption-mismatch" });
      expect(deriveSqlCacheIdentity).not.toHaveBeenCalled();
    }
    expect(lower).not.toHaveBeenCalled();
  });

  it("binds captured primitive slot values despite mutation during SQL identity derivation", () => {
    const action = { kind: "constant" as const, value: "read" };
    const query: Query = {
      name: "allow",
      terms: [{ kind: "identity", type: "User", id: "u" }, action],
    };
    const prepare = createSqlPreparation({
      compileProgram: () => policy,
      ...identityDependencies,
      specialize: (p, input, caps) => ({ kind: "ok", plan: semanticPlan(p, input, caps) }),
      deriveSqlCacheIdentity: (p, caps) => {
        action.value = "write";
        return identityDependencies.deriveSqlCacheIdentity(p, caps);
      },
      lower: () => ({
        kind: "ok",
        executable: executable({
          parameters: [
            {
              kind: "query-slot",
              querySlot: "constant",
              type: constantString,
              encodedComponent: "val",
            },
          ],
        }),
      }),
      cacheMode: "both",
    });
    const result = prepare.prepare({ policy, query, result: "check", capabilities });
    expect(result).toHaveProperty("parameters", ["read"]);
    if ("values" in result) {
      expect(result.values.constant).not.toBe(action);
    }
  });

  it("binds declared query-slot origins in placeholder order without matching equal values", () => {
    const query = {
      name: "can_read",
      terms: [
        { kind: "identity", type: "User", id: "same" },
        { kind: "constant", value: "same" },
      ],
    } as Query;
    const adapter = { query: vi.fn(() => [{ selected: 1 }]) };
    const decode = vi.fn(() => successfulOutcome);
    const runtime = createExperimentalRuntime({
      compileProgram: vi.fn(() => policy),
      specialize: (specializedPolicy, input, specializedCapabilities) => ({
        kind: "ok",
        plan: semanticPlan(specializedPolicy, input, specializedCapabilities),
      }),
      ...identityDependencies,
      lower: () => ({
        kind: "ok",
        executable: executable({
          parameters: [
            {
              kind: "query-slot",
              querySlot: "constant",
              type: constantString,
              encodedComponent: "val",
            },
            {
              kind: "policy-literal",
              policyLiteral: { id: "literal", value: { kind: "constant", value: "same" } },
              encodedComponent: "val",
            },
            {
              kind: "query-slot",
              querySlot: "identity",
              type: identityUser,
              encodedComponent: "typeCode",
            },
            {
              kind: "query-slot",
              querySlot: "identity",
              type: identityUser,
              encodedComponent: "val",
            },
          ],
          decode,
        }),
      }),
      adapter,
      cacheMode: "uncached",
    });

    expect(
      runtime.evaluate({
        policy,
        query,
        result: "check",
        capabilities,
        limits: { maxRows: 10, timeoutMs: 1 },
      }),
    ).toEqual(successfulOutcome);
    expect(adapter.query).toHaveBeenCalledWith("SELECT 1", "same", "same", 16, "same");
    expect(decode).toHaveBeenCalledWith(
      expect.objectContaining({
        rows: [{ selected: 1 }],
        values: {
          identity: { kind: "identity", type: "User", id: "same" },
          constant: { kind: "constant", value: "same" },
        },
      }),
    );
  });

  it("separates cache entries by result mode, equality shape, policy, and capability", () => {
    const specialize = vi.fn(
      (
        specializedPolicy: ProgramPlan,
        input: SpecializeInput,
        specializedCapabilities: StoreCapabilities,
      ) => ({
        kind: "ok" as const,
        plan: semanticPlan(specializedPolicy, input, specializedCapabilities),
      }),
    );
    const lower = vi.fn((plan: SemanticPlan) => ({
      kind: "ok" as const,
      executable: executable({ output: outputFor(plan.result) }),
    }));
    const runtime = createExperimentalRuntime({
      compileProgram: vi.fn(() => policy),
      specialize,
      ...identityDependencies,
      lower,
      adapter: { query: vi.fn(() => []) },
      cacheMode: "both",
    });
    const query = {
      name: "can_read",
      terms: [
        { kind: "identity", type: "User", id: "one" },
        { kind: "identity", type: "User", id: "one" },
      ],
    } as Query;

    for (const result of ["check", "bindings", "proof", "check"] as const) {
      runtime.evaluate({
        policy,
        query,
        result,
        capabilities,
        limits: { maxRows: 10, timeoutMs: 1 },
      });
    }
    runtime.evaluate({
      policy,
      query: {
        ...query,
        terms: [
          { kind: "identity", type: "User", id: "one" },
          { kind: "identity", type: "User", id: "two" },
        ],
      },
      result: "check",
      capabilities,
      limits: { maxRows: 10, timeoutMs: 1 },
    });
    runtime.evaluate({
      policy: { ...policy, programId: "policy-v2" },
      query,
      result: "check",
      capabilities,
      limits: { maxRows: 10, timeoutMs: 1 },
    });
    runtime.evaluate({
      policy,
      query,
      result: "check",
      capabilities: { ...capabilities, key: "store-v2", schemaRevision: "2" },
      limits: { maxRows: 10, timeoutMs: 1 },
    });

    expect(specialize).toHaveBeenCalledTimes(5);
    expect(lower).toHaveBeenCalledTimes(6);
  });

  it.each([
    ["semantic", "semantic-only", 4, 5],
    ["SQL", "SQL-only", 5, 4],
  ] as const)(
    "evicts the least-recently-used %s entry instead of the oldest inserted entry",
    (_layer, cacheMode, expectedSpecializations, expectedLowerings) => {
      const specialize = vi.fn(
        (
          specializedPolicy: ProgramPlan,
          input: SpecializeInput,
          specializedCapabilities: StoreCapabilities,
        ) => ({
          kind: "ok" as const,
          plan: semanticPlan(specializedPolicy, input, specializedCapabilities),
        }),
      );
      const lower = vi.fn((plan: SemanticPlan) => ({
        kind: "ok" as const,
        executable: executable({ sql: `SELECT '${plan.specialization.query.name}'` }),
      }));
      const preparation = createSqlPreparation(
        {
          compileProgram: vi.fn(() => policy),
          specialize,
          ...identityDependencies,
          lower,
          cacheMode,
        },
        {
          cache: {
            maxSemanticEntries: 2,
            maxSqlEntries: 2,
            maxSqlBytes: 1_000_000,
          },
        },
      );

      for (const name of ["a", "b", "a", "c", "b"])
        expect(preparation.prepare(runtimeInput(name))).toHaveProperty("executable");

      expect(specialize).toHaveBeenCalledTimes(expectedSpecializations);
      expect(lower).toHaveBeenCalledTimes(expectedLowerings);
    },
  );

  it("evicts SQL entries by retained UTF-8 SQL and cache-key bytes", () => {
    const lower = vi.fn((plan: SemanticPlan) => ({
      kind: "ok" as const,
      executable: executable({
        sql: `SELECT '${plan.specialization.query.name}' /* ${"é".repeat(10_000)} */`,
      }),
    }));
    const preparation = createSqlPreparation(
      {
        compileProgram: vi.fn(() => policy),
        specialize: (specializedPolicy, input, specializedCapabilities) => ({
          kind: "ok",
          plan: semanticPlan(specializedPolicy, input, specializedCapabilities),
        }),
        ...identityDependencies,
        lower,
        cacheMode: "SQL-only",
      },
      { cache: { maxSqlEntries: 64, maxSqlBytes: 30_000 } },
    );

    for (const name of ["a", "a", "b", "a"])
      expect(preparation.prepare(runtimeInput(name))).toHaveProperty("executable");

    expect(lower).toHaveBeenCalledTimes(3);
  });

  it("includes cache-key bytes in the SQL byte budget", () => {
    const lower = vi.fn(() => ({
      kind: "ok" as const,
      executable: executable({ sql: "SELECT 1" }),
    }));
    const preparation = createSqlPreparation(
      {
        compileProgram: vi.fn(() => policy),
        specialize: (specializedPolicy, input, specializedCapabilities) => ({
          kind: "ok",
          plan: semanticPlan(specializedPolicy, input, specializedCapabilities),
        }),
        ...identityDependencies,
        lower,
        cacheMode: "SQL-only",
      },
      { cache: { maxSqlEntries: 64, maxSqlBytes: 10_000 } },
    );
    const a = `a${"x".repeat(5_000)}`;
    const b = `b${"x".repeat(5_000)}`;

    for (const name of [a, a, b, a])
      expect(preparation.prepare(runtimeInput(name))).toHaveProperty("executable");

    expect(lower).toHaveBeenCalledTimes(3);
  });

  it("executes a legal SQL entry larger than the cache budget without admitting it", () => {
    const lower = vi.fn(() => ({
      kind: "ok" as const,
      executable: executable({ sql: "SELECT 1" }),
    }));
    const preparation = createSqlPreparation(
      {
        compileProgram: vi.fn(() => policy),
        specialize: (specializedPolicy, input, specializedCapabilities) => ({
          kind: "ok",
          plan: semanticPlan(specializedPolicy, input, specializedCapabilities),
        }),
        ...identityDependencies,
        lower,
        cacheMode: "both",
      },
      { cache: { maxSqlBytes: 1 } },
    );

    expect(preparation.prepare(runtimeInput("a"))).toHaveProperty("executable");
    expect(preparation.prepare(runtimeInput("a"))).toHaveProperty("executable");
    expect(lower).toHaveBeenCalledTimes(2);
  });

  it.each([
    ["semantic", { maxSemanticEntries: 0 }, 2, 1],
    ["SQL", { maxSqlEntries: 0 }, 1, 2],
  ] as const)(
    "zero %s capacity disables only that cache",
    (_layer, cache, specializations, lowerings) => {
      const specialize = vi.fn(
        (
          specializedPolicy: ProgramPlan,
          input: SpecializeInput,
          specializedCapabilities: StoreCapabilities,
        ) => ({
          kind: "ok" as const,
          plan: semanticPlan(specializedPolicy, input, specializedCapabilities),
        }),
      );
      const lower = vi.fn(() => ({ kind: "ok" as const, executable: executable({}) }));
      const preparation = createSqlPreparation(
        {
          compileProgram: vi.fn(() => policy),
          specialize,
          ...identityDependencies,
          lower,
          cacheMode: "both",
        },
        { cache },
      );

      preparation.prepare(runtimeInput("a"));
      preparation.prepare(runtimeInput("a"));
      expect(specialize).toHaveBeenCalledTimes(specializations);
      expect(lower).toHaveBeenCalledTimes(lowerings);
    },
  );

  it.each([
    ["maxSemanticEntries", -1],
    ["maxSqlEntries", 0.5],
    ["maxSqlBytes", Number.POSITIVE_INFINITY],
    ["maxSqlBytes", Number.MAX_SAFE_INTEGER + 1],
  ] as const)("rejects invalid %s cache limit %s", (name, value) => {
    expect(() =>
      createSqlPreparation(
        {
          compileProgram: vi.fn(() => policy),
          specialize: vi.fn(),
          ...identityDependencies,
          lower: vi.fn(),
          cacheMode: "both",
        },
        { cache: { [name]: value } },
      ),
    ).toThrow(new RegExp(`${name}.*nonnegative safe integer`));
  });

  it("bounds capability-specific SQL entries without evicting the shared semantic plan", () => {
    const specialize = vi.fn(
      (
        specializedPolicy: ProgramPlan,
        input: SpecializeInput,
        specializedCapabilities: StoreCapabilities,
      ) => ({
        kind: "ok" as const,
        plan: semanticPlan(specializedPolicy, input, specializedCapabilities),
      }),
    );
    const lower = vi.fn(() => ({ kind: "ok" as const, executable: executable({}) }));
    const preparation = createSqlPreparation(
      {
        compileProgram: vi.fn(() => policy),
        specialize,
        ...identityDependencies,
        lower,
        cacheMode: "both",
      },
      { cache: { maxSemanticEntries: 1, maxSqlEntries: 2 } },
    );
    const changed = (key: string): StoreCapabilities => ({
      ...capabilities,
      key,
      schemaRevision: key,
    });

    for (const key of ["a", "b", "a", "c", "b"])
      preparation.prepare({ ...runtimeInput("query"), capabilities: changed(key) });

    expect(specialize).toHaveBeenCalledTimes(1);
    expect(lower).toHaveBeenCalledTimes(4);
  });

  it("clears Semantic and SQL caches independently", () => {
    const specialize = vi.fn(
      (
        specializedPolicy: ProgramPlan,
        input: SpecializeInput,
        specializedCapabilities: StoreCapabilities,
      ) => ({
        kind: "ok" as const,
        plan: semanticPlan(specializedPolicy, input, specializedCapabilities),
      }),
    );
    const lower = vi.fn(() => ({ kind: "ok" as const, executable: executable({}) }));
    const preparation = createSqlPreparation({
      compileProgram: vi.fn(() => policy),
      specialize,
      ...identityDependencies,
      lower,
      cacheMode: "both",
    });

    preparation.prepare(runtimeInput("a"));
    preparation.clearCaches("semantic");
    preparation.prepare(runtimeInput("a"));
    expect(specialize).toHaveBeenCalledTimes(2);
    expect(lower).toHaveBeenCalledTimes(1);

    preparation.clearCaches("sql");
    preparation.prepare(runtimeInput("a"));
    expect(specialize).toHaveBeenCalledTimes(2);
    expect(lower).toHaveBeenCalledTimes(2);
  });

  it("rejects cold semantic and SQL outputs whose identities differ from their declared cache identities", () => {
    const query = {
      name: "can_read",
      terms: [{ kind: "identity", type: "User", id: "one" }],
    } as Query;
    const semanticMismatch = createExperimentalRuntime({
      compileProgram: vi.fn(() => policy),
      specialize: (specializedPolicy, input, specializedCapabilities) => ({
        kind: "ok",
        plan: {
          ...semanticPlan(specializedPolicy, input, specializedCapabilities),
          programId: "other-policy",
        },
      }),
      ...identityDependencies,
      lower: vi.fn(() => ({ kind: "ok" as const, executable: executable({}) })),
      adapter: { query: vi.fn(() => []) },
      cacheMode: "both",
    });
    expect(
      semanticMismatch.evaluate({
        policy,
        query,
        result: "check",
        capabilities,
        limits: { maxRows: 1, timeoutMs: 1 },
      }),
    ).toMatchObject({ kind: "invalid", code: "semantic-identity-mismatch" });

    const sqlMismatch = createExperimentalRuntime({
      compileProgram: vi.fn(() => policy),
      specialize: (specializedPolicy, input, specializedCapabilities) => ({
        kind: "ok",
        plan: semanticPlan(specializedPolicy, input, specializedCapabilities),
      }),
      ...identityDependencies,
      lower: () => ({
        kind: "ok",
        executable: executable({
          strategy: { ...executable({}).strategy, renderer: "other-renderer" },
        }),
      }),
      adapter: { query: vi.fn(() => []) },
      cacheMode: "both",
    });
    expect(
      sqlMismatch.evaluate({
        policy,
        query,
        result: "check",
        capabilities,
        limits: { maxRows: 1, timeoutMs: 1 },
      }),
    ).toMatchObject({ kind: "invalid", code: "sql-identity-mismatch" });
  });

  it("reports incomplete when the adapter returns more rows than the execution limit", () => {
    const query = {
      name: "can_read",
      terms: [{ kind: "identity", type: "User", id: "one" }],
    } as Query;
    const input = {
      policy,
      query,
      result: "check" as const,
      capabilities,
      limits: { maxRows: 0, timeoutMs: 1 },
    };
    const runtime = createExperimentalRuntime({
      compileProgram: vi.fn(() => policy),
      specialize: (specializedPolicy, specializeInput, specializedCapabilities) => ({
        kind: "ok",
        plan: semanticPlan(specializedPolicy, specializeInput, specializedCapabilities),
      }),
      ...identityDependencies,
      lower: () => ({ kind: "ok", executable: executable({}) }),
      adapter: { query: vi.fn(() => [{ value: 1 }]) },
      cacheMode: "uncached",
    });
    expect(runtime.evaluate(input)).toMatchObject({
      kind: "incomplete",
      code: "max-rows-exceeded",
    });
  });

  it("reports an execution error when the adapter query throws", () => {
    const input = runtimeInput();
    const cause = new Error("database offline");
    const adapterFailure = createExperimentalRuntime({
      compileProgram: vi.fn(() => policy),
      specialize: (specializedPolicy, specializeInput, specializedCapabilities) => ({
        kind: "ok",
        plan: semanticPlan(specializedPolicy, specializeInput, specializedCapabilities),
      }),
      ...identityDependencies,
      lower: () => ({ kind: "ok", executable: executable({}) }),
      adapter: {
        query: () => {
          throw cause;
        },
      },
      cacheMode: "uncached",
    });
    expect(adapterFailure.evaluate(input)).toMatchObject({
      kind: "execution-error",
      code: "sql-query-failed",
      reason: "database offline",
      cause,
    });
  });

  it("reports an execution error when the candidate decoder throws", () => {
    const input = runtimeInput();
    const decoderFailure = createExperimentalRuntime({
      compileProgram: vi.fn(() => policy),
      specialize: (specializedPolicy, specializeInput, specializedCapabilities) => ({
        kind: "ok",
        plan: semanticPlan(specializedPolicy, specializeInput, specializedCapabilities),
      }),
      ...identityDependencies,
      lower: () => ({
        kind: "ok",
        executable: executable({
          decode: () => {
            throw new Error("bad row");
          },
        }),
      }),
      adapter: { query: () => [] },
      cacheMode: "uncached",
    });
    expect(decoderFailure.evaluate(input)).toMatchObject({
      kind: "execution-error",
      code: "decode-failed",
    });
  });

  it("rejects an executable that references an undeclared query slot", () => {
    const input = runtimeInput();
    const missingSlot = createExperimentalRuntime({
      compileProgram: vi.fn(() => policy),
      specialize: (specializedPolicy, specializeInput, specializedCapabilities) => ({
        kind: "ok",
        plan: semanticPlan(specializedPolicy, specializeInput, specializedCapabilities),
      }),
      ...identityDependencies,
      lower: () => ({
        kind: "ok",
        executable: executable({
          parameters: [
            {
              kind: "query-slot",
              querySlot: "missing",
              type: identityUser,
              encodedComponent: "val",
            },
          ],
        }),
      }),
      adapter: { query: () => [] },
      cacheMode: "uncached",
    });
    expect(missingSlot.evaluate(input)).toMatchObject({
      kind: "invalid",
      code: "missing-parameter-slot",
    });
  });

  it("reports unsupported when executable parameters exceed store capabilities", () => {
    const input = runtimeInput();
    const capabilityFailure = createExperimentalRuntime({
      compileProgram: vi.fn(() => policy),
      specialize: (specializedPolicy, specializeInput, specializedCapabilities) => ({
        kind: "ok",
        plan: semanticPlan(specializedPolicy, specializeInput, specializedCapabilities),
      }),
      ...identityDependencies,
      lower: () => ({
        kind: "ok",
        executable: executable({
          parameters: [
            {
              kind: "query-slot",
              querySlot: "identity",
              type: identityUser,
              encodedComponent: "val",
            },
          ],
        }),
      }),
      adapter: { query: () => [] },
      cacheMode: "uncached",
    });
    expect(
      capabilityFailure.evaluate({
        ...input,
        capabilities: { ...capabilities, limits: { ...capabilities.limits, maxParameters: 0 } },
        limits: { maxRows: 1, timeoutMs: 1 },
      }),
    ).toMatchObject({ kind: "unsupported", code: "parameter-limit-exceeded" });
  });

  it("rejects rendered SQL that exceeds the store UTF-8 byte limit before execution", () => {
    const input = runtimeInput();
    const query = vi.fn(() => []);
    const capabilityFailure = createExperimentalRuntime({
      compileProgram: vi.fn(() => policy),
      specialize: (specializedPolicy, specializeInput, specializedCapabilities) => ({
        kind: "ok",
        plan: semanticPlan(specializedPolicy, specializeInput, specializedCapabilities),
      }),
      ...identityDependencies,
      lower: () => ({ kind: "ok", executable: executable({ sql: "é" }) }),
      adapter: { query },
      cacheMode: "uncached",
    });

    expect(
      capabilityFailure.evaluate({
        ...input,
        capabilities: {
          ...capabilities,
          limits: { ...capabilities.limits, maxSqlBytes: 1 },
        } as StoreCapabilities,
      }),
    ).toMatchObject({ kind: "unsupported", code: "sql-length-limit-exceeded" });
    expect(query).not.toHaveBeenCalled();
  });

  it("preserves unsupported specialization outcomes", () => {
    const input = runtimeInput();
    const producerUnsupported = createExperimentalRuntime({
      compileProgram: vi.fn(() => policy),
      specialize: () => ({
        kind: "unsupported",
        code: "not-lowerable",
        reason: "producer boundary",
        nodeIds: [],
      }),
      ...identityDependencies,
      lower: vi.fn(),
      adapter: { query: () => [] },
      cacheMode: "uncached",
    });
    expect(producerUnsupported.evaluate(input)).toMatchObject({
      kind: "unsupported",
      code: "not-lowerable",
    });
  });
});

const constantString = { kind: "constant", valueType: "string" } as const;
const identityUser = { kind: "identity", type: "User" } as const;

function runtimeInput(name = "can_read") {
  return {
    policy,
    query: {
      name,
      terms: [{ kind: "identity", type: "User", id: "one" }],
    } as Query,
    result: "check" as const,
    capabilities,
    limits: { maxRows: 1, timeoutMs: 1 },
  };
}

const identityDependencies = {
  backend: sqlitePreparationBackend,
  deriveSemanticCacheIdentity: (
    inputPolicy: ProgramPlan,
    input: SpecializeInput,
    inputCapabilities: StoreCapabilities,
  ) => ({
    kind: "ok" as const,
    identity: semanticCacheIdentity(inputPolicy, input, inputCapabilities),
  }),
  deriveSqlCacheIdentity: (plan: SemanticPlan, inputCapabilities: StoreCapabilities) => ({
    kind: "ok" as const,
    identity: sqlCacheIdentity(plan, inputCapabilities),
  }),
};

function semanticPlan(
  inputPolicy: ProgramPlan,
  input: SpecializeInput,
  inputCapabilities: StoreCapabilities,
): SemanticPlan {
  const identity = semanticCacheIdentity(inputPolicy, input, inputCapabilities);
  return {
    ...inputPolicy,
    root: "root",
    demands: [],
    parameters: identity.specialization.slots,
    result: identity.specialization.result,
    specializationKey: identity.specialization.key,
    specialization: identity.specialization,
  } as SemanticPlan;
}

function semanticCacheIdentity(
  inputPolicy: ProgramPlan,
  input: SpecializeInput,
  inputCapabilities: StoreCapabilities,
) {
  const slots = input.query.terms.map((term, argumentPosition) => ({
    id: argumentPosition === 0 ? "identity" : "constant",
    argumentPosition,
    type:
      term.kind === "identity" ? { kind: "identity" as const, type: term.type } : constantString,
  }));
  const result = resultFor(input.result);
  const equal =
    input.query.terms.length > 1 && sameTerm(input.query.terms[0], input.query.terms[1]);
  return {
    contractVersion: 1 as const,
    producerVersion: inputPolicy.producerVersion,
    programId: inputPolicy.programId,
    specialization: {
      key: `specialization-${input.result}-${equal}`,
      query: { name: input.query.name, arity: input.query.terms.length },
      arguments: [],
      variables: [],
      slots,
      assumptions:
        input.query.terms.length > 1
          ? [
              {
                kind: "equality" as const,
                left: { kind: "query-slot" as const, slot: "identity" },
                right: { kind: "query-slot" as const, slot: "constant" },
                equal,
              },
            ]
          : [],
      result,
      capabilityKey: input.result === "check" ? null : inputCapabilities.key,
      presentation: null,
    },
  };
}

function sqlCacheIdentity(plan: SemanticPlan, inputCapabilities: StoreCapabilities) {
  return {
    contractVersion: plan.version,
    producerVersion: plan.producerVersion,
    programId: plan.programId,
    specialization: plan.specialization,
    candidate: "A" as const,
    renderer: "test-renderer",
    recursion: "none",
    rewrites: [],
    result: plan.result,
    capabilityKey: inputCapabilities.key,
    encodingKey: createEvaluationTermCodec(inputCapabilities.identityCodec).key,
  };
}

function sameTerm(left: Query["terms"][number], right: Query["terms"][number]): boolean {
  return JSON.stringify(left) === JSON.stringify(right);
}

function executable(overrides: Partial<Executable>): Executable {
  return {
    version: 1,
    sql: "SELECT 1",
    parameters: [],
    output: outputFor({ kind: "check" }),
    trace: null,
    strategy: {
      candidate: "A",
      renderer: "test-renderer",
      recursion: "none",
      rewrites: [],
      applications: [],
      rejectedGuards: [],
    },
    diagnostics: [],
    decode: () => successfulOutcome,
    ...overrides,
  };
}

function resultFor(kind: SpecializeInput["result"]): OutputMapping["result"] {
  return kind === "check"
    ? { kind: "check" }
    : kind === "bindings"
      ? { kind: "bindings", outputs: [] }
      : {
          kind: "proof",
          outputs: [],
          evidence: "finite-success-or-coarse-denial",
          recursion: "finite-route",
        };
}

function outputFor(result: OutputMapping["result"]): OutputMapping {
  return { result, bindings: [] };
}
