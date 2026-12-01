import { expect, it } from "vitest";
import { compileRules } from "../../../../../test/test-fixtures/src/compiler/compile-rules.js";
import { c, f, p, v } from "../../testing/ast.js";

import { NodeSqliteAdapter } from "../../store/node-adapter.js";
import { SqliteFactStore } from "../../store/sqlite.js";
import type { Fact, Query } from "../../types.js";
import { compileProgram, specialize, deriveSemanticCacheIdentity } from "../goal-ir/index.js";
import { createExperimentalRuntime } from "../experiments/execute.js";
import { createRelationalLowering } from "../experiments/relational.js";
import { formatPublicResult } from "../public-results.js";
import { lowerRelational, findCommonLiteralBodies } from "./lower.js";
import { findCommonRelationProbes } from "./factor-common-relation-probes.js";
import { verifyRelational } from "./verify.js";
import { renderSqlite } from "./sqlite.js";
import { operatorChildren } from "./sqlite-physical.js";
import type { Operator } from "./types.js";

it.each([false, true])(
  "pushes a shared actor slot only through compatible callers (conflict: %s)",
  (conflict) => {
    withEvaluation(
      `helper(actor, doc) if grant(actor, doc);
     helper(actor, doc) if grant(actor, doc);
     available(actor, doc) if helper(actor, doc);
     available(actor, doc) if helper(${conflict ? '"bob"' : "actor"}, doc) and member(actor);`,
      [
        f("grant", c("alice"), c("a")),
        f("grant", c("bob"), c("b")),
        f("helper", c("alice"), c("stored")),
        f("member", c("alice")),
      ],
      p("available", c("alice"), v("doc")),
      ({ relational, result, sql }) => {
        const helper = relational.definitions.find((d) => d.id === '["helper",2]')!;
        const slots: string[] = [];
        const visit = (op: Operator) => {
          if (
            op.kind === "select" &&
            op.predicate.kind === "equal" &&
            op.predicate.right.kind === "query-slot"
          )
            slots.push(op.predicate.right.slot);
          operatorChildren(op).forEach(visit);
        };
        visit(helper.input);
        expect(slots).toEqual(conflict ? [] : ["query-slot:0"]);
        expect(sql).toContain("AS MATERIALIZED");
        expect(sorted(result)).toEqual(
          sorted(
            (conflict
              ? ["a", "a", "stored", "b", "b"]
              : ["a", "a", "stored", "a", "a", "stored"]
            ).map((doc) => ({ doc: c(doc) })),
          ),
        );
      },
    );
  },
);

it.each([
  {
    name: "role alternatives and duplicate clauses",
    policy: `
      allow(user, "read", doc) if role(user, "viewer", doc);
      allow(user, "read", doc) if role(user, "viewer", doc);
      allow(user, "read", doc) if role(user, "editor", doc);
      allow(user, "write", doc) if role(user, "editor", doc);
    `,
    query: p("allow", c("alice"), v("action"), c("guide")),
    facts: [
      f("role", c("alice"), c("viewer"), c("guide")),
      f("role", c("alice"), c("editor"), c("guide")),
      f("allow", c("alice"), c("read"), c("guide")),
    ],
    expected: [...Array.from({ length: 4 }, () => ({ action: c("read") })), { action: c("write") }],
  },
  {
    name: "local conjunction matches multiply source occurrences",
    policy: `
      allow(user, "read", doc) if document_org(doc, org) and role(user, "member", org);
      allow(actor, "write", item) if document_org(item, organization) and role(actor, "member", organization);
      allow(user, "read", doc) if document_org(doc, org) and role(user, "member", org);
    `,
    query: p("allow", c("alice"), v("action"), c("guide")),
    facts: [
      f("document_org", c("guide"), c("org1")),
      f("document_org", c("guide"), c("org2")),
      f("role", c("alice"), c("member"), c("org1")),
      f("role", c("alice"), c("member"), c("org2")),
      f("allow", c("alice"), c("read"), c("guide")),
    ],
    expected: [
      ...Array.from({ length: 5 }, () => ({ action: c("read") })),
      ...Array.from({ length: 2 }, () => ({ action: c("write") })),
    ],
  },
  {
    name: "correlated tagged literal tuples",
    policy: `
      available("1", "published", doc) if enabled(doc);
      available(1, "review", doc) if enabled(doc);
      available("1", "published", doc) if enabled(doc);
    `,
    query: p("available", v("action"), v("stage"), c("guide")),
    facts: [f("enabled", c("guide")), f("available", c(1), c("published"), c("guide"))],
    expected: [
      { action: c("1"), stage: c("published") },
      { action: c("1"), stage: c("published") },
      { action: c(1), stage: c("review") },
      { action: c(1), stage: c("published") },
    ],
  },
])("factors Bindings bodies preserving $name", ({ policy, facts, query, expected }) => {
  withEvaluation(policy, facts, query, ({ semantic, relational, result, sql }) => {
    const groups = [...findCommonLiteralBodies(semantic).values()].flat();
    expect(groups.length).toBeGreaterThan(0);
    expect(groups.some((group) => group.length >= 2)).toBe(true);
    for (const group of groups) {
      const lowered = relational.definitions.find(
        (definition) =>
          definition.id ===
          semantic.definitions.find((definition) =>
            definition.clauses.some((clause) => clause.id === group[0].clause.id),
          )!.id,
      )!;
      expect(
        lowered.clauses.some((clause) => group.some((body) => body.clause.id === clause.id)),
      ).toBe(false);
      for (const body of group)
        expect(relational.semanticToOperators[body.clause.id].length).toBeGreaterThan(0);
    }
    expect(sql).toContain("UNION ALL");
    expect(sorted(result)).toEqual(sorted(expected));
  });
});

it.each([
  {
    name: "duplicate correlated tuples",
    body: 'source("read", "published", doc) or source("read", "published", doc) or source("write", "review", doc)',
    facts: [
      f("seed", c("read"), c("published"), c("guide")),
      f("source", c("read"), c("published"), c("guide")),
      f("source", c("write"), c("review"), c("guide")),
      f("source", c("read"), c("review"), c("crossed")),
      f("source", c("write"), c("published"), c("crossed")),
    ],
    expected: Array.from({ length: 5 }, () => ({ doc: c("guide") })),
  },
  {
    name: "identical source arms",
    body: 'source("read", "published", doc) or source("read", "published", doc)',
    facts: [f("source", c("read"), c("published"), c("guide"))],
    expected: [{ doc: c("guide") }, { doc: c("guide") }],
  },
])("factors Bindings probes preserving $name", ({ body, facts, expected }) => {
  withEvaluation(
    `source(action, stage, doc) if seed(action, stage, doc); available(doc) if ${body};`,
    facts,
    p("available", v("doc")),
    ({ semantic, result, sql }) => {
      expect(findCommonRelationProbes(semantic)).toHaveLength(1);
      expect(sql).toContain("UNION ALL");
      expect(sorted(result)).toEqual(sorted(expected));
    },
  );
});

it("keeps recursive Bindings membership set-valued while ordinary callers retain occurrences", () => {
  withEvaluation(
    `
    reach(doc) if seed(doc);
    reach(doc) if reach(doc);
    available("read", doc) if reach(doc);
    available("write", doc) if reach(doc);
    available("read", doc) if reach(doc);
  `,
    [f("seed", c("guide"))],
    p("available", v("action"), v("doc")),
    ({ semantic, result }) => {
      expect(findCommonLiteralBodies(semantic).size).toBe(0);
      expect(findCommonRelationProbes(semantic)).toEqual([]);
      expect(sorted(result)).toEqual(
        sorted([
          { action: c("read"), doc: c("guide") },
          { action: c("write"), doc: c("guide") },
          { action: c("read"), doc: c("guide") },
        ]),
      );
    },
  );
});

/** Executes the verified compiler with the public bag contract and actual SQLite facts. */
function withEvaluation(
  policy: string,
  facts: Fact[],
  query: Query,
  inspect: (value: {
    semantic: ReturnType<typeof lowerRelational>["semantic"];
    relational: ReturnType<typeof lowerRelational>;
    result: unknown[];
    sql: string;
  }) => void,
) {
  const adapter = new NodeSqliteAdapter(":memory:");
  const store = new SqliteFactStore(adapter);
  try {
    facts.forEach((fact) => store.insert(fact));
    // Reinsertion is not an additional source occurrence.
    facts.forEach((fact) => store.insert(fact));
    const capabilities = store.getCapabilities();
    const program = compileProgram({
      rules: compileRules(policy),
      programId: "bindings-factoring",
    });
    const selected = specialize(program, { query, result: "bindings" }, capabilities);
    if (selected.kind !== "ok") throw Error(selected.reason);
    const semantic = selected.plan;
    const relational = lowerRelational(semantic, "public-bag");
    expect(verifyRelational(relational)).toEqual([]);
    const sql = renderSqlite(relational, capabilities).sql;
    const runtime = createExperimentalRuntime({
      compileProgram,
      specialize,
      deriveSemanticCacheIdentity,
      ...createRelationalLowering("B0", { enumeration: "public-bag", verifyPlan: true }),
      adapter,
      cacheMode: "both",
    });
    const outcome = runtime.evaluate({
      policy: program,
      query,
      result: "bindings",
      capabilities,
      limits: { maxRows: 100, timeoutMs: 1000 },
    });
    const output = formatPublicResult(outcome, query);
    if (output.kind !== "bindings") throw Error("Expected public Bindings");
    inspect({ semantic, relational, result: output.bindings, sql });
  } finally {
    adapter.clearStatementCache();
  }
}

/** Compares complete tagged bags without depending on row order. */
function sorted(rows: readonly unknown[]) {
  return rows.map((row) => JSON.stringify(row)).sort();
}
