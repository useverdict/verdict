import { createMaintainedClosureAnalysis } from "../goal-ir/maintained-closure.js";
import { expect, it } from "vitest";
import { evaluateReference } from "../../../../../test/test-fixtures/src/compiler/reference-evaluator.js";
import { validateSuccessfulEvidence } from "../../../../../test/test-fixtures/src/compiler/successful-evidence.js";
import { NodeSqliteAdapter } from "../../store/node-adapter.js";
import { createAsyncTestAdapter } from "../../testing/async-sqlite.js";
import { SqliteFactStore } from "../../store/sqlite.js";
import { SqliteSplitFactStore } from "../../store/sqlite-split.js";
import { SqliteFactStoreAsync } from "../../store/sqlite-async.js";
import { SqliteSplitFactStoreAsync } from "../../store/sqlite-split-async.js";
import { constant, type Condition, type Fact, type Rule } from "../../types.js";
import { compileProgram, specialize, deriveSemanticCacheIdentity } from "../goal-ir/index.js";
import { createSqlRuntime, createSqlRuntimeAsync } from "../experiments/execute.js";
import { createRelationalLowering } from "../experiments/relational.js";

const variable = (name: string) => ({ kind: "variable" as const, name });
const atom = (name: string, ...terms: Rule["head"]["terms"]): Condition => ({
  kind: "predicate",
  predicate: { name, terms },
});
const fact = (name: string, ...values: (string | number)[]): Fact => ({
  name,
  terms: values.map(constant),
});
function policyRules(name: string, reverse: boolean): Rule[] {
  const [x, y, z] = [variable("x"), variable("y"), variable("z")];
  const recursive: Rule[] = [
    { head: { name, terms: [x, y] }, body: atom("edge", x, y) },
    {
      head: { name, terms: [x, y] },
      body: { kind: "and", conditions: [atom("edge", x, z), atom(name, z, y)] },
    },
  ];
  return [
    ...(reverse ? recursive.reverse() : recursive),
    {
      head: { name: "allow", terms: [x, y] },
      body: { kind: "and", conditions: [atom(name, x, z), atom("grant", z, y)] },
    },
    { head: { name: "allow", terms: [x, y] }, body: atom("direct", x, y) },
  ];
}

it.each(["sync-unified", "sync-split", "async-unified", "async-split"] as const)(
  "matches original-rule truth and complete evidence through mutation and policy sequences (%s)",
  async (composition) => {
    const asynchronous = composition.startsWith("async");
    const adapter = asynchronous ? createAsyncTestAdapter() : new NodeSqliteAdapter();
    const store =
      adapter instanceof NodeSqliteAdapter
        ? new (composition.endsWith("split") ? SqliteSplitFactStore : SqliteFactStore)(adapter)
        : await (
            composition.endsWith("split") ? SqliteSplitFactStoreAsync : SqliteFactStoreAsync
          ).create(adapter);
    const dependencies = {
      compileProgram,
      specialize,
      deriveSemanticCacheIdentity,
      ...createRelationalLowering("B0", {
        maintainedClosure: "persisted-witness-v1",
        verifyPlan: true,
      }),
      cacheMode: "both" as const,
    };
    const runtime =
      adapter instanceof NodeSqliteAdapter
        ? createSqlRuntime({ ...dependencies, adapter })
        : createSqlRuntimeAsync({ ...dependencies, adapter });
    const limits = { maxIterations: 100, maxTuples: 10000 };
    let facts = [
      fact("edge", "a", "b"),
      fact("edge", "a", "c"),
      fact("edge", "b", "d"),
      fact("edge", "c", "d"),
      fact("edge", "d", "a"),
      fact("edge", "self", "self"),
      fact("edge", 1, "d"),
      fact("path", "d", "terminal"),
      fact("grant", "terminal", "read"),
      fact("grant", "d", "read"),
      fact("direct", "isolated", "write"),
    ];
    let rules = policyRules("path", false);
    let policy = compileProgram({ programId: "sequence-0", rules });
    try {
      await store.batch(facts, []);
      await store.buildMaintainedClosure(createMaintainedClosureAnalysis(policy).graphs[0]);
      for (let step = 0; step < 5; step++) {
        if (step === 1 || step === 2) {
          const removed = step === 1 ? fact("edge", "b", "d") : fact("edge", "a", "d");
          const added = step === 1 ? [fact("edge", "a", "d")] : [];
          await store.batch(added, [removed]);
          facts = [
            ...facts.filter((entry) => JSON.stringify(entry) !== JSON.stringify(removed)),
            ...added,
          ];
        }
        if (step === 3) {
          rules = policyRules("reaches", true);
          policy = compileProgram({ programId: "sequence-3", rules });
        }
        if (step === 4) {
          const removed = fact("grant", "d", "read");
          await store.batch([], [removed]);
          facts = facts.filter((entry) => JSON.stringify(entry) !== JSON.stringify(removed));
        }
        for (const source of ["a", "self", "isolated", 1, "1"] as const) {
          for (const action of ["read", "write"] as const) {
            const query = fact("allow", source, action);
            const expected = evaluateReference({ rules, facts, query, result: "check", limits });
            if (expected.kind !== "success" || expected.answer.kind !== "boolean")
              throw Error(JSON.stringify(expected));
            const capabilities = await store.getCapabilities();
            const check = await runtime.evaluate({ policy, query, result: "check", capabilities });
            expect(check, `${composition}/${step}/${source}/${action}`).toMatchObject({
              kind: "success",
              answer: expected.answer,
            });
            const proof = await runtime.evaluate({ policy, query, result: "proof", capabilities });
            expect(proof).toMatchObject({
              kind: "success",
              answer: { kind: "proof", value: expected.answer.value },
            });
            if (proof.kind === "success" && proof.answer.kind === "proof" && proof.answer.value) {
              expect(
                validateSuccessfulEvidence({
                  rules,
                  facts,
                  query,
                  evidence: proof.answer.evidence!,
                  limits,
                }),
              ).toMatchObject({ kind: "valid" });
            }
          }
        }
      }
    } finally {
      await adapter.close();
    }
  },
);
