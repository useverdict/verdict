import { expect, it } from "vitest";
import { withCompilerObserver } from "./compiler-stages.js";
import * as specialization from "./query.js";
import { compileProgram } from "./query.js";
import { createSqliteLowering } from "./sqlite-lowering.js";
import type { StoreCapabilities } from "./contracts.js";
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

it("observes clause and SQL planning without changing the executable", () => {
  const rules = [
    rule({ name: "allow", terms: [v("x")] }, and(pred("eq", v("x"), c(1)), pred("source", v("x")))),
  ];
  const compile = () => {
    const policy = compileProgram({ rules, programId: "profile-parity" });
    const query = specialization.specialize(
      policy,
      { query: { name: "allow", terms: [c(1)] }, result: "check" },
      capabilities,
    );
    if (query.kind !== "ok") throw Error(query.reason);
    const lowering = createSqliteLowering({ rules });
    const codec = lowering.backend.prepareEncoding({
      policy,
      query: { name: "allow", terms: [c(1)] },
      result: "check",
      capabilities,
    });
    if ("kind" in codec) throw Error(codec.reason);
    const lowered = lowering.lower(query.plan, capabilities, codec);
    if (lowered.kind !== "ok") throw Error(lowered.reason);
    return { sql: lowered.executable.sql, parameters: lowered.executable.parameters };
  };
  const plain = compile();
  const events: string[] = [];
  const profiled = withCompilerObserver(
    {
      enter: (id) => events.push(id),
      exit() {},
      artifact(stage, value) {
        if (stage === "lowering.clauses") expect(value).toMatchObject({ root: "allow/1" });
        if (stage === "lowering.sql-plan") expect(value).toMatchObject({ body: { op: "select" } });
      },
    },
    compile,
  );
  expect(profiled).toEqual(plain);
  expect(events).toEqual([
    "policy.capture",
    "lowering.clauses",
    "lowering.sql-plan",
    "lowering.sqlite-render",
  ]);
});
