import { expect, it } from "vitest";
import { withCompilerObserver } from "./compiler-stages.js";
import * as specialization from "./goal-ir/specialize.js";
import { compileProgram } from "./goal-ir/compile-program.js";
import { createRelationalLowering } from "./experiments/relational.js";
import type { StoreCapabilities } from "./experiments/contracts.js";
import { c, v, pred, rule, and } from "../testing/ast.js";

const capabilities: StoreCapabilities = {
  identityCodec: { encoding: "compact-v1", allocationVersion: 1, nextCode: 16, entries: [] },
  key: "empty",
  sqlite: { version: "3.50", sourceId: "test" },
  schemaRevision: "1",
  layout: { kind: "split-table", tables: [] },
  recursiveCte: {
    supported: true,
    maxRecursiveReferences: 1,
    recursiveReferenceInSubquery: false,
    mutualRecursion: false,
    compoundRecursiveTerms: true,
  },
  limits: { maxParameters: 32766, maxCompoundTerms: 500, maxSqlBytes: 1_000_000 },
};

it("observes production and checked compiler passes without changing semantic plans or SQL", () => {
  const events: string[] = [];
  const compile = (verifyPlan?: true) => {
    const policy = compileProgram({
      programId: "profile-parity",
      rules: [
        rule(
          { name: "allow", terms: [v("x")] },
          and(pred("eq", v("x"), c(1)), pred("source", v("x"))),
        ),
      ],
    });
    const semantic = specialization.specialize(
      policy,
      {
        query: { name: "allow", terms: [c(1)] },
        result: "check",
      },
      capabilities,
    );
    if (semantic.kind !== "ok") throw Error(semantic.reason);
    const lowered = createRelationalLowering("B0", verifyPlan ? { verifyPlan } : {}).lower(
      semantic.plan,
      capabilities,
    );
    if (lowered.kind !== "ok") throw Error(lowered.reason);
    return {
      semantic: semantic.plan,
      sql: lowered.executable.sql,
      parameters: lowered.executable.parameters,
    };
  };
  const plain = compile();
  const profiled = withCompilerObserver(
    {
      enter: (id) => events.push(`enter:${id}`),
      exit: (id, status) => events.push(`exit:${id}:${status}`),
    },
    compile,
  );
  expect(profiled).toEqual(plain);
  expect(events).toContain("enter:specialization.equality-normalization");
  expect(events).toContain("exit:lowering.semantic-verification:reused");
  expect(events).toContain("exit:lowering.sqlite-render:ran");
  expect(events).toContain("exit:lowering.relational-verification:skipped");
  events.length = 0;
  const checked = withCompilerObserver(
    {
      enter: (id) => events.push(`enter:${id}`),
      exit: (id, status) => events.push(`exit:${id}:${status}`),
    },
    () => compile(true),
  );
  expect(checked).toEqual(plain);
  expect(events).toContain("exit:lowering.relational-verification:ran");
  expect(events).toContain("exit:specialization.demand-sips:skipped");
});
