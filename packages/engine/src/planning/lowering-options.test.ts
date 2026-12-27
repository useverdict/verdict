import { expect, it } from "vitest";
import { compileProgram, specialize } from "./goal-ir/index.js";
import { createRelationalLowering } from "./relational-lowering.js";
import { NodeSqliteAdapter } from "../store/node-adapter.js";
import { SqliteFactStore } from "../store/sqlite.js";
import { partitionStaticFacts } from "../static-facts.js";
import { compileRules } from "../../../../test/test-fixtures/src/compiler/compile-rules.js";
import { buildSqliteBudgetCase } from "../../../../test/test-fixtures/src/compiler/sqlite-budget-fixtures.js";

it("isolates SQL cache identities for independently selected budget rewrites", () => {
  const adapter = new NodeSqliteAdapter(":memory:");
  try {
    const store = new SqliteFactStore(adapter);
    const fixture = buildSqliteBudgetCase("roles", 24);
    const rules = compileRules(fixture.source);
    const prepared = partitionStaticFacts({ rules });
    store.replaceStaticFacts(prepared.facts);
    store.batch(fixture.facts, []);
    const capabilities = store.getCapabilities();
    const specialized = specialize(
      compileProgram({ programId: "options", rules }),
      { query: fixture.checks[0].query, result: "check" },
      capabilities,
    );
    if (specialized.kind !== "ok") throw Error(specialized.reason);
    const identities = [true, false].flatMap((inlinePolicyLiterals) =>
      [true, false].flatMap((policyLiteralParameterReuse) =>
        [true, false].map((unaryFusion) => {
          const lowering = createRelationalLowering("B0", {
            sqlite: { inlinePolicyLiterals, policyLiteralParameterReuse, unaryFusion },
          });
          return JSON.stringify(lowering.deriveSqlCacheIdentity(specialized.plan, capabilities));
        }),
      ),
    );
    expect(new Set(identities).size).toBe(8);
  } finally {
    adapter.close();
  }
});
