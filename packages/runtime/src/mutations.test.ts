import { expect, it } from "vitest";
import { createSqliteEngine } from "@useverdict/engine";
import { NodeSqliteAdapter } from "@useverdict/engine/sqlite";
import { parseAndCompileScript, parseProgram, validateForTooling } from "@useverdict/language";
import { executeProgram, ProgramExecutionError } from "./index.js";
import { runSource, testSource } from "./node.js";

it("executes mutations between queries and assertions against the live evaluator", () => {
  const output = runSource(`
    p(1);
    allowed(x) if p(x);
    allowed(x)?;
    commit { delete p(1); p(2); }
    assert allowed(x) equals { allowed(2) };
    allowed(x)?;
    delete p(2);
    allowed(x)?;
    fresh(x)?;
    commit { fresh(42); }
    fresh(x)?;
  `);
  expect(output.results).toEqual([
    { label: "0", predicate: "allowed", rows: [[1]] },
    { label: "1", predicate: "allowed", rows: [[2]] },
    { label: "2", predicate: "allowed", rows: [] },
    { label: "3", predicate: "fresh", rows: [] },
    { label: "4", predicate: "fresh", rows: [[42]] },
  ]);
  expect(output.assertions?.map((assertion) => assertion.passed)).toEqual([true]);
});

it("deletes before inserting within a commit and treats repeated or missing facts as set operations", () => {
  expect(
    runSource(`
    p(1);
    commit { p(1); p(1); delete p(1); delete p(9); }
    p(x)?;
    delete p(9);
    delete p(1);
    commit {}
    p(x)?;
  `),
  ).toEqual({
    results: [
      { label: "0", predicate: "p", rows: [[1]] },
      { label: "1", predicate: "p", rows: [] },
    ],
  });
});

it("rolls back a failed commit after deletes and inserts while preserving earlier commits", () => {
  class FailingAdapter extends NodeSqliteAdapter {
    armed = false;
    deleted = false;
    inserted = false;

    override query(sql: string, ...params: unknown[]): Record<string, unknown>[] {
      const rows = super.query(sql, ...params);
      if (this.armed && /^\s*DELETE\b/i.test(sql) && rows.length) this.deleted = true;
      if (this.armed && this.deleted && /^\s*INSERT\b/i.test(sql) && rows.length) {
        this.inserted = true;
        this.armed = false;
        throw new Error("Injected mutation failure");
      }
      return rows;
    }
  }
  const adapter = new FailingAdapter();
  const program = parseAndCompileScript(`p(1); commit { p(9); } commit { delete p(1); p(2); }`);
  try {
    const engine = createSqliteEngine({ adapter });
    let failure: unknown;
    try {
      executeProgram(program, {
        fork: () => {
          throw new Error("Unexpected query scope");
        },
        createProgram: engine.createProgram,
        store: {
          batch: (inserts, deletes) => {
            if (deletes.length) adapter.armed = true;
            return engine.store.batch(inserts, deletes);
          },
        },
      });
    } catch (error) {
      failure = error;
    }
    expect(failure).toBeInstanceOf(ProgramExecutionError);
    expect(failure).toMatchObject({
      position: program.mutations[1].span.start,
      message: "Injected mutation failure",
    });
    expect([adapter.deleted, adapter.inserted]).toEqual([true, true]);
    expect(
      executeProgram(parseAndCompileScript("p(x)?;"), {
        ...engine,
        fork: () => {
          throw new Error("Unexpected query scope");
        },
      }),
    ).toEqual({
      results: [{ label: "0", predicate: "p", rows: [[1], [9]] }],
    });
  } finally {
    adapter.close();
  }
});

it("ignores root mutations when testing and isolates local transitions between siblings", () => {
  const report = testSource(`
    p(1);
    delete p(1);
    commit { p(99); }
    test "changed" {
      assert p(x) equals { p(1) };
      commit { delete p(1); p(2); }
      assert p(x) equals { p(2) };
      delete p(2);
      assert not p(x);
    }
    test "baseline" { assert p(x) equals { p(1) }; }
  `);
  expect(report.tests.map((test) => [test.name, test.passed, test.diagnostics])).toEqual([
    ["changed", true, []],
    ["baseline", true, []],
  ]);
});

it("applies authorization deny precedence to live queries and isolated test scopes", () => {
  const policy = `
    @profile("authorization")
    allow(User:alice, "read", Document:spec);
    allow(User:bob, "read", Document:spec);
    deny(actor, "read", Document:spec) if blocked(actor);
    blocked(User:bob);
  `;
  const output = runSource(
    policy +
      `
    assert authorize(actor, "read", Document:spec) equals {
      authorize(User:alice, "read", Document:spec)
    };
    commit { deny(User:alice, "read", Document:spec); }
    assert allow(User:alice, "read", Document:spec);
    assert deny(User:alice, "read", Document:spec);
    assert not authorize(User:alice, "read", Document:spec);
    delete deny(User:alice, "read", Document:spec);
    nested: query {
      authorize(?user, "read", Document:spec)?;
    }
  `,
  );
  expect(output.results).toEqual([
    { label: "nested.0", bindings: [{ user: { type: "User", id: "alice" } }] },
  ]);
  expect(
    testSource(
      policy +
        `
    test "local deny" {
      assert authorize(User:alice, "read", Document:spec);
      commit { deny(User:alice, "read", Document:spec); }
      assert not authorize(User:alice, "read", Document:spec);
    }
  `,
    ),
  ).toMatchObject({ passed: true });
});

it("evaluates user-defined authorize independently of allow and deny in the general profile", () => {
  const output = runSource(`
    @profile("general")
    allow(User:alice, "read", Document:spec);
    authorize(User:bob, "read", Document:spec);
    authorize(?user, "read", Document:spec)?;
  `);
  expect(output.results).toEqual([
    { label: "0", bindings: [{ user: { type: "User", id: "bob" } }] },
  ]);
});

it("validates and runs headerless policy tests under the same authorization profile", () => {
  const source = `
    allow(User:alice, "read", Document:spec);
    allow(User:bob, "read", Document:spec);
    deny(User:bob, "read", Document:spec);
    test "policy" {
      assert authorize(User:alice, "read", Document:spec);
      assert not authorize(User:bob, "read", Document:spec);
    }
  `;
  const parsed = parseProgram(source);
  if (!parsed.ok) throw parsed.error;
  expect(validateForTooling(parsed.program)).toEqual([]);
  expect(testSource(source)).toMatchObject({
    passed: true,
    tests: [{ assertions: [{ passed: true }, { passed: true }] }],
  });
});

it("keeps independent owners and matches repeated variables by typed value", () => {
  const output = runSource(
    `
    @tag(#_program) { p(1, 1); }
    commit { @tag(#a) { p(2, 2) #b; p(2, 3); } }
    delete p(x: int, x) #a;
    assert p(2, 2);
    delete #b;
    delete p(x, x);
    p(x, y)?;
  `,
    { protectedTags: ["_program"] },
  );
  expect(output.results).toEqual([
    {
      label: "0",
      predicate: "p",
      rows: [
        [1, 1],
        [2, 3],
      ],
    },
  ]);
});

it("removes bare and tagged root assertions while preserving protected program ownership", () => {
  const output = runSource(
    `
    @tag(#_program) { p(1); }
    p(1) #sync;
    p(2);
    p(3) #sync;
    p(4) #sync;
    p(4);
    delete #sync;
    p(x)?;
    delete p(_);
    p(x)?;
  `,
    { protectedTags: ["_program"] },
  );
  expect(output.results).toEqual([
    { label: "0", predicate: "p", rows: [[1], [2], [4]] },
    { label: "1", predicate: "p", rows: [[1]] },
  ]);
});

it("removes the last rule owner before evaluating later snapshots", () => {
  const result = runSource(
    `
 @tag(#_program) { stable(x) if p(x) #a; }
 p(1);
 active(x) if p(x) #a #b;
 delete #a;
 assert active(1);
 commit { delete #b; }
 assert not active(1);
 query { assert not active(1); assert stable(1); }
 `,
    { protectedTags: ["_program"] },
  );
  expect(result.assertions?.every((item) => item.passed)).toBe(true);
});

it("deletes untagged facts inside tagged commits and honors explicit tag selectors", () => {
  const output = runSource(`
    commit { p(1); p(3) #old; }
    @tag(#batch) { delete #old; p(4); }
    commit { @tag(#batch) { delete p(1); p(2); } }
    p(x)?;
    delete #batch;
    p(x)?;
  `);
  expect(output.results).toEqual([
    { label: "0", predicate: "p", rows: [[2], [4]] },
    { label: "1", predicate: "p", rows: [] },
  ]);
});

it("removes ordinary policy and program tags in standalone scripts and tests", () => {
  const source = `
    @tag(#policy) { p(1); derived(x) if p(x); }
    p(2) #program;
    commit { p(3) #policy; }
    delete #policy;
    delete #program;
    assert not p(x);
    assert not derived(1);
  `;
  expect(runSource(source).assertions?.every((item) => item.passed)).toBe(true);
  expect(testSource('test "local" { ' + source + " }").passed).toBe(true);
});

it.each([
  "commit { p(1) #_program; }",
  "delete #_program;",
  "delete p(1) #_program;",
  "commit { @tag(#_other) { p(1); } }",
  "delete #_other;",
])("rejects protected mutation %s only with host protection", (source) => {
  expect(() => runSource(source)).not.toThrow();
  expect(() => runSource(source, { protectedTags: ["_program"] })).toThrow(/protected|reserved/i);
});

it("checks the entire batch before applying a deletion with a protected insert", () => {
  const batches: unknown[] = [];
  const program = parseAndCompileScript("p(1); commit { delete p(1); p(2) #base; }");
  expect(() =>
    executeProgram(
      program,
      {
        fork: () => {
          throw new Error("Unexpected scope");
        },
        createProgram: () => ({ query: () => [] }),
        store: { batch: (inserts, deletes) => batches.push([inserts, deletes]) },
      },
      { protectedTags: ["base"] },
    ),
  ).toThrow(/protected/i);
  expect(batches).toEqual([[program.facts, []]]);
});
