import { expect, it } from "vitest";
import { executeProgram, ProgramExecutionError } from "./index.js";
import { parseAndCompileScript } from "@useverdict/language";
import { runSource, testSource } from "./node.js";

it("labels flat results with source-positioned query paths and reserves slots for named and empty blocks", () => {
  const output = runSource(`
    p(1); named_fact: other(2); assert p(1);
    p(x)?;
    query { p(x)?; selected: p(?x)?; }
    snapshot: query { selected: p(?x)?; }
    selected: p(x)?;
    query {}
    commit { p(2); }
    delete p(2);
    missing(x)?;
  `);
  expect(output.results).toEqual([
    { label: "0", predicate: "p", rows: [[1]] },
    { label: "1.0", predicate: "p", rows: [[1]] },
    { label: "1.selected", bindings: [{ x: 1 }] },
    { label: "snapshot.selected", bindings: [{ x: 1 }] },
    { label: "selected", predicate: "p", rows: [[1]] },
    { label: "5", predicate: "missing", rows: [] },
  ]);
});

it("evaluates local facts and arbitrary rules over current parent state without leaking to the parent or siblings", () => {
  const output = runSource(`
    p(1); inherited(x) if p(x);
    commit { delete p(1); p(2); }
    query {
      combined(x) if inherited(x) or p(x);
      combined(?x)?;
      p(3); p(2);
      assert combined(x) equals { combined(2), combined(3) };
    }
    query { assert p(x) equals { p(2) }; assert not combined(x); }
    assert not combined(x);
    p(x)?;
  `);
  expect(output.results).toEqual([
    { label: "0.0", bindings: [{ x: 2 }, { x: 3 }] },
    { label: "2", predicate: "p", rows: [[2]] },
  ]);
  expect(output.assertions?.every((assertion) => assertion.passed)).toBe(true);
});

it("ignores root blocks in tests, resets result namespaces, and collects local assertion failures without leaking state", () => {
  const report = testSource(`
    p(1);
    query { assert p(99); }
    test "failed" {
      named: query { p(2); assert p(99); p(x)?; }
      assert p(x) equals { p(1) };
      p(x)?;
    }
    test "baseline" { query { p(x)?; assert p(x) equals { p(1) }; } }
  `);
  expect(report.tests.map((test) => test.passed)).toEqual([false, true]);
  expect(report.tests[0].assertions.map((assertion) => assertion.passed)).toEqual([false, true]);
  expect(report.tests[0].results).toEqual([
    { label: "named.0", predicate: "p", rows: [[1], [2]] },
    { label: "1", predicate: "p", rows: [[1]] },
  ]);
  expect(report.tests[1].results[0].label).toBe("0.0");
  expect(() => runSource("query { assert p(99); }")).toThrow(/assertion/i);
});

it("closes a child scope after evaluation errors and retains the inner source location", () => {
  const program = parseAndCompileScript("query { local(2); local(x)?; }");
  let closed = 0;
  const dependencies = {
    store: { batch: () => undefined },
    createProgram: () => ({ query: () => [] }),
    fork: () => ({
      dependencies: {
        store: { batch: () => undefined },
        createProgram: () => ({
          query: () => {
            throw new Error("Child evaluation failed");
          },
        }),
        fork: () => {
          throw new Error("Unexpected nested fork");
        },
      },
      close: () => {
        closed++;
      },
    }),
  };
  let failure: unknown;
  try {
    executeProgram(program, dependencies);
  } catch (error) {
    failure = error;
  }
  expect(failure).toBeInstanceOf(ProgramExecutionError);
  expect(failure).toMatchObject({ position: program.queryBlocks[0].program.queries[0].span.start });
  expect(closed).toBe(1);
});

it.each([runSource, testSource])(
  "preserves profile-mismatch from source compilation in %p",
  (execute) => {
    expect(() => execute('@profile("authorization") p(1); p(x)?;', { profile: "general" })).toThrow(
      expect.objectContaining({
        name: "ProgramValidationError",
        errors: [expect.objectContaining({ code: "profile-mismatch" })],
      }),
    );
  },
);

it("rebinds declared scalars in source order and restores the parent after a query block", () => {
  const output = runSource(`
    let $now = 1;
    current($now);
    before: current($now)?;
    inner: query {
      assert current(1);
      let $now = 2;
      current(value)?;
      assert current(value) equals { current($now) };
    }
    assert current(1);
    let $now = 3;
    after: current(value)?;
    declare $now: int;
  `);
  expect(output.results).toEqual([
    { label: "before", predicate: "current", rows: [[1]] },
    { label: "inner.0", predicate: "current", rows: [[2]] },
    { label: "after", predicate: "current", rows: [[3]] },
  ]);
});

it("fails only when a query reaches an unassigned scalar", () => {
  const source = "declare $now: int; current($now); fixed(1);";
  expect(runSource(source + "fixed(value)?;").results).toHaveLength(1);
  expect(() => runSource(source + "current(value)?;")).toThrow(
    expect.objectContaining({
      code: "missing-runtime-bindings",
    }),
  );
});

it("isolates test bindings from the root and siblings", () => {
  const report = testSource(`
    declare $now: int;
    let $now = 10;
    current($now);
    test "assigned" {
      let $now = 20;
      assert current(20);
    }
    test "unassigned" { assert not current(10); }
  `);
  expect(report.tests.map(({ passed }) => passed)).toEqual([true, false]);
  expect(report.tests[1].diagnostics[0].message).toMatch(/Missing runtime bindings: now/);
});
