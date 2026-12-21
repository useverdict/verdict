import { readFileSync } from "node:fs";
import { format } from "@useverdict/fmt";
import { runSource, testSource } from "@useverdict/runtime/node";
import { expect, test } from "vitest";

test("authorization resolves folder ancestry, attributes, stored negation, and denies", async () => {
  await checkRoundTrip("authorization", (source) => {
    expect(runSource(source).results).toEqual([
      { label: "readable", bindings: [{ folder: { type: "Folder", id: "docs" } }] },
    ]);
  });
});

test("general profile uses the authored authorize relation", async () => {
  await checkRoundTrip("general", (source) => {
    expect(runSource(source).results).toEqual([
      { label: "readable", bindings: [{ user: { type: "User", id: "bob" } }] },
    ]);
  });
});

test("query blocks discard local facts and scalar assignments", async () => {
  await checkRoundTrip("scoped-clock", (source) => {
    expect(runSource(source).results).toEqual([
      { label: "before", predicate: "active", rows: [["base"]] },
      { label: "preview.clock", predicate: "current", rows: [[5]] },
      { label: "after", predicate: "current", rows: [[6]] },
    ]);
  });
});

test("ordered mutations affect the run while each test inherits only declarative state", async () => {
  await checkRoundTrip("state-transitions", (source) => {
    expect(runSource(source).results).toEqual([
      { label: "before", predicate: "status", rows: [["queued"], ["retained"]] },
      { label: "after", predicate: "status", rows: [["running"]] },
    ]);
    const report = testSource(source);
    expect(report.passed).toBe(false);
    expect(report.tests.map(({ name, passed, results }) => ({ name, passed, results }))).toEqual([
      {
        name: "local transition",
        passed: true,
        results: [
          { label: "preview.clock", predicate: "revision", rows: [[4]] },
          { label: "clock", predicate: "revision", rows: [[3]] },
        ],
      },
      {
        name: "fresh baseline",
        passed: true,
        results: [{ label: "baseline", predicate: "status", rows: [["queued"], ["retained"]] }],
      },
      { name: "unassigned revision", passed: false, results: [] },
    ]);
    expect(report.tests[2].diagnostics.map(({ message }) => message)).toEqual([
      expect.stringContaining("Missing runtime bindings: revision"),
    ]);
  });
});

test("an unassigned scalar fails when a query reaches the rule that uses it", async () => {
  await checkRoundTrip("missing-binding", (source) => {
    expect(() => runSource(source)).toThrow(
      expect.objectContaining({
        code: "missing-runtime-bindings",
        position: source.indexOf("blocked:"),
      }),
    );
  });
});

test("a failed assertion aborts a run but permits subsequent steps and sibling tests", async () => {
  await checkRoundTrip("failing-assertion", (source) => {
    const mismatch = {
      passed: false,
      comparison: "equals",
      actual: [{ predicate: "item", terms: ["actual"] }],
      expected: [{ predicate: "item", terms: ["expected"] }],
    };
    expect(() => runSource(source)).toThrow(
      expect.objectContaining({
        name: "AssertionFailure",
        assertion: expect.objectContaining(mismatch),
      }),
    );
    expect(testSource(source)).toMatchObject({
      passed: false,
      tests: [
        {
          name: "reports mismatch",
          passed: false,
          diagnostics: [],
          assertions: [mismatch],
          results: [{ label: "continued", predicate: "item", rows: [["actual"]] }],
        },
        { name: "still runs", passed: true },
      ],
    });
  });
});

test.each([
  ["undeclared-variable", "undeclared-runtime-variable"],
  ["immutable-variable", "immutable-runtime-variable"],
  ["variable-type-mismatch", "runtime-variable-type-mismatch"],
])("%s reports %s", (fixture, code) => {
  expect(() => runSource(readScript(fixture))).toThrow(
    expect.objectContaining({ errors: [expect.objectContaining({ code })] }),
  );
});

/** Check independent runtime expectations before and after formatting. */
async function checkRoundTrip(fixture: string, check: (source: string) => void): Promise<void> {
  const source = readScript(fixture);
  check(source);
  const formatted = await format(source);
  expect(await format(formatted)).toBe(formatted);
  check(formatted);
}

function readScript(fixture: string): string {
  return readFileSync(new URL(`./fixtures/${fixture}.vd`, import.meta.url), "utf8");
}
