import { describe, expect, it } from "vitest";
import { compileRules } from "../../../test/test-fixtures/src/compiler/compile-rules.js";
import { SQLITE_BUDGET_CASES } from "../../../test/test-fixtures/src/compiler/sqlite-budget-fixtures.js";
import { validateGroundEvidence } from "../../../test/test-fixtures/src/compiler/ground-evidence.js";
import { createSqliteProgramEvaluation } from "./sql-engine.js";
import { partitionStaticFacts } from "./static-facts.js";
import { NodeSqliteAdapter } from "./store/node-adapter.js";
import { SqliteSplitFactStore } from "./store/sqlite-split.js";
import { SqliteFactStore } from "./store/sqlite.js";

describe.each(["split", "unified"] as const)("%s SQLite budget lowering", (layout) => {
  it.each(SQLITE_BUDGET_CASES)(
    "executes $id without changing authorization semantics",
    (fixture) => {
      const adapter = new NodeSqliteAdapter(":memory:");
      try {
        const store =
          layout === "split" ? new SqliteSplitFactStore(adapter) : new SqliteFactStore(adapter);
        const rules = compileRules(fixture.source);
        const prepared = partitionStaticFacts({ rules });
        store.replaceStaticFacts(prepared.facts);
        store.batch(fixture.facts, []);
        const evaluation = createSqliteProgramEvaluation(prepared.program, {
          adapter,
          getCapabilities: () => store.getCapabilities(),
        });
        for (const check of fixture.checks) {
          expect(evaluation.check(check.query), check.name).toBe(check.expected);
          const proof = evaluation.prove(check.query);
          expect(proof.result, check.name).toBe(check.expected);
          if (proof.evidence !== null) {
            const evidence = {
              ...proof.evidence.trace,
              nodes: proof.evidence.trace.nodes.map((node) => {
                if (node.claim.kind !== "absence") return node;
                expect(node.status).toBe("matched");
                return { ...node, status: "failed" as const };
              }),
            };
            expect(
              validateGroundEvidence({
                rules,
                facts: [...fixture.facts, ...prepared.facts],
                query: check.query,
                evidence,
                limits: { maxIterations: 200, maxTuples: 20_000 },
              }),
              check.name,
            ).toEqual({ kind: "valid", valid: true, issues: [] });
          } else {
            expect(
              check.expected ? ["incomplete"] : ["non-match", "incomplete"],
              check.name,
            ).toContain(
              proof.evidence !== null ? "proof" : proof.result ? "incomplete" : "non-match",
            );
          }
        }
        const result = evaluation.query(fixture.enumeration.query);
        expect(
          result
            .map((binding) => {
              const term = binding.user;
              expect(term).toMatchObject({ kind: "identity", type: "User" });
              if (term.kind !== "identity") throw new Error("Expected User identity");
              return term.id;
            })
            .sort(),
        ).toEqual(fixture.enumeration.expectedActorIds);
      } finally {
        adapter.close();
      }
    },
  );
});
