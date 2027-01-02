import { afterEach, describe, expect, it, vi } from "vitest";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { Ajv } from "ajv";
import command, { testDefinition } from "./test.js";

afterEach(() => {
  process.exitCode = 0;
  vi.restoreAllMocks();
});

describe("verdict test", () => {
  it("reports fixture warnings with a passing exit code in both formats", async () => {
    const dir = mkdtempSync(join(tmpdir(), "verdict-warning-"));
    const file = join(dir, "program.vd");
    const source = `@profile("general")
declare p(User);
assume p(User:a);
test "defense" { assert not p(User:a); }`;
    writeFileSync(file, source);
    const log = vi.spyOn(console, "log").mockImplementation(() => {});
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      await command.run!({ args: { file, json: true } } as never);
      expect(process.exitCode).toBe(0);
      const report = JSON.parse(String(log.mock.calls[0]?.[0]));
      expect(report.tests[0].warnings).toEqual([
        { position: source.indexOf("assume"), message: expect.stringContaining("assume") },
      ]);
      if (testDefinition.result.kind !== "json-schema") throw new Error("Expected JSON schema");
      expect(new Ajv({ strict: true }).compile(testDefinition.result.schema)(report)).toBe(true);
      await command.run!({ args: { file, json: false } } as never);
      expect(process.exitCode).toBe(0);
      expect(error.mock.calls.flat().join("\n")).toContain(`${file}:3:1`);
      expect(log.mock.calls.flat().join("\n")).toContain("PASS");
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("fails fixture invariant violations after commits and deletes", async () => {
    const dir = mkdtempSync(join(tmpdir(), "verdict-invariant-"));
    const file = join(dir, "program.vd");
    writeFileSync(
      file,
      `@profile("general")
      declare p(User); declare q(User);
      @data_invariant("required") assume p(u) if q(u);
      test "commit" { commit { q(User:a); } commit { p(User:a); } delete p(User:a); }
      test "delete" { p(User:a); q(User:a); delete p(User:a); }`,
    );
    const log = vi.spyOn(console, "log").mockImplementation(() => {});
    vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      await command.run!({ args: { file, json: true } } as never);
      expect(process.exitCode).toBe(1);
      const report = JSON.parse(String(log.mock.calls[0]?.[0]));
      expect(report.passed).toBe(false);
      expect(report.tests.map((test: { diagnostics: unknown[] }) => test.diagnostics)).toEqual([
        [expect.objectContaining({ message: expect.stringContaining("@data_invariant") })],
        [expect.objectContaining({ message: expect.stringContaining("@data_invariant") })],
      ]);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("runs the document-sharing policy tests against their local facts", async () => {
    const file = fileURLToPath(
      new URL("../../../../examples/document-sharing/policy.vd", import.meta.url),
    );
    const log = vi.spyOn(console, "log").mockImplementation(() => {});
    await command.run!({ args: { file, json: true } } as never);
    expect(process.exitCode).toBe(0);
    const report = JSON.parse(String(log.mock.calls[0]?.[0]));
    expect(report).toMatchObject({
      passed: true,
      tests: [{ name: "membership and direct sharing", passed: true }],
    });
    expect(report.tests[0].assertions).toHaveLength(4);
  });

  it("reports runtime-owned open set tests with lossless JSON values", async () => {
    const dir = mkdtempSync(join(tmpdir(), "verdict-runtime-test-"));
    const file = join(dir, "program.vd");
    writeFileSync(
      file,
      `
      seed(9223372036854775807);
      assert not seed(value);
      test "open set" {
        value(item) if seed(item);
        assert value(item) equals { value(9223372036854775807) };
      }
    `,
    );
    const log = vi.spyOn(console, "log").mockImplementation(() => {});
    try {
      await command.run!({ args: { file, json: true } } as never);
      expect(process.exitCode).toBe(0);
      const report = JSON.parse(String(log.mock.calls[0]?.[0]));
      expect(report).toMatchObject({
        file,
        passed: true,
        tests: [
          {
            name: "open set",
            passed: true,
            assertions: [
              {
                comparison: "equals",
                actual: [
                  { predicate: "value", terms: [{ type: "int64", value: "9223372036854775807" }] },
                ],
              },
            ],
          },
        ],
      });
      if (testDefinition.result.kind !== "json-schema") throw new Error("Expected JSON schema");
      expect(new Ajv({ strict: true }).compile(testDefinition.result.schema)(report)).toBe(true);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("reports isolated test fact transitions through the runtime", async () => {
    const dir = mkdtempSync(join(tmpdir(), "verdict-fact-transitions-"));
    const file = join(dir, "program.vd");
    writeFileSync(
      file,
      `
      public(Document:report);
      readable(document) if public(document);
      delete public(Document:report);

      test "replace and revoke" {
        assert readable(document) equals { readable(Document:report) };
        commit {
          delete public(Document:report);
          public(Document:other);
        }
        assert readable(document) equals { readable(Document:other) };
        delete public(Document:other);
        assert not readable(document);
      }

      test "independent baseline" {
        assert readable(document) equals { readable(Document:report) };
      }
    `,
    );
    const log = vi.spyOn(console, "log").mockImplementation(() => {});
    try {
      await command.run!({ args: { file, json: true } } as never);
      expect(process.exitCode).toBe(0);
      const report = JSON.parse(String(log.mock.calls[0]?.[0]));
      expect(report).toMatchObject({
        passed: true,
        diagnostics: [],
        tests: [
          {
            name: "replace and revoke",
            passed: true,
            diagnostics: [],
            assertions: [
              { actual: [{ predicate: "readable", terms: [{ type: "Document", id: "report" }] }] },
              { actual: [{ predicate: "readable", terms: [{ type: "Document", id: "other" }] }] },
              { actual: [] },
            ],
          },
          {
            name: "independent baseline",
            passed: true,
            diagnostics: [],
            assertions: [
              { actual: [{ predicate: "readable", terms: [{ type: "Document", id: "report" }] }] },
            ],
          },
        ],
      });
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("reports query-block paths and requires labels in the JSON contract", async () => {
    const dir = mkdtempSync(join(tmpdir(), "verdict-query-scopes-"));
    const file = join(dir, "program.vd");
    writeFileSync(
      file,
      `
      seed(User:alice, 9223372036854775807);
      query { assert not seed(User:alice, 9223372036854775807); }
      test "context" {
        snapshot: query {
          local(user, amount) if seed(user, amount);
          selected: local(?user, ?amount)?;
          assert local(User:alice, 9223372036854775807);
        }
        seed(?user, amount)?;
      }
    `,
    );
    const log = vi.spyOn(console, "log").mockImplementation(() => {});
    try {
      await command.run!({ args: { file, json: true } } as never);
      expect(process.exitCode).toBe(0);
      const report = JSON.parse(String(log.mock.calls[0]?.[0]));
      expect(report.tests[0].results).toEqual([
        {
          label: "snapshot.selected",
          bindings: [
            {
              user: { type: "User", id: "alice" },
              amount: { type: "int64", value: "9223372036854775807" },
            },
          ],
        },
        { label: "1", bindings: [{ user: { type: "User", id: "alice" } }] },
      ]);
      if (testDefinition.result.kind !== "json-schema") throw new Error("Expected JSON schema");
      const validate = new Ajv({ strict: true }).compile(testDefinition.result.schema);
      expect(validate(report)).toBe(true);
      delete report.tests[0].results[0].label;
      expect(validate(report)).toBe(false);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("prints named failures with source locations and exits nonzero", async () => {
    const dir = mkdtempSync(join(tmpdir(), "verdict-inline-test-"));
    const file = join(dir, "policy.vd");
    writeFileSync(
      file,
      'declare role(User); allow(actor) if role(actor);\ntest "missing role" {\n  assert allow(User:alice);\n}\n',
    );
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      await command.run!({ args: { file } } as never);
      expect(process.exitCode).toBe(1);
      expect(error.mock.calls[0]?.[0]).toContain(`${file}:2:1`);
      expect(error.mock.calls.flat().join("\n")).toContain(`${file}:3:`);
      expect(error.mock.calls.flat().join("\n")).toContain("missing role");
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("prints a source location for a passing named test", async () => {
    const dir = mkdtempSync(join(tmpdir(), "verdict-inline-test-"));
    const file = join(dir, "policy.vd");
    writeFileSync(file, 'test "nothing allowed" {\n  assert not allow(User:alice);\n}\n');
    const log = vi.spyOn(console, "log").mockImplementation(() => {});
    try {
      await command.run!({ args: { file } } as never);
      expect(process.exitCode).toBe(0);
      expect(log.mock.calls[0]?.[0]).toContain(`${file}:1:1`);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("reports the term location for an out-of-range fixture integer", async () => {
    const dir = mkdtempSync(join(tmpdir(), "verdict-inline-test-"));
    const file = join(dir, "policy.vd");
    writeFileSync(file, 'test "large" {\n  role(9223372036854775808);\n}\n');
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      await command.run!({ args: { file } } as never);
      expect(process.exitCode).toBe(1);
      expect(error.mock.calls[0]?.[0]).toContain(`${file}:2:8`);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("reports locations in files with carriage-return line endings", async () => {
    const dir = mkdtempSync(join(tmpdir(), "verdict-inline-test-"));
    const file = join(dir, "policy.vd");
    writeFileSync(
      file,
      'declare admin(User); role(actor) if admin(actor);\rtest "cr" {\r  assert role(User:alice);\r}\r',
    );
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      await command.run!({ args: { file } } as never);
      expect(process.exitCode).toBe(1);
      expect(error.mock.calls[0]?.[0]).toContain(`${file}:2:1`);
      expect(error.mock.calls[1]?.[0]).toContain(`${file}:3:3`);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

it("runs inline tests with local scalar definitions and sequential assignments", async () => {
  const dir = mkdtempSync(join(tmpdir(), "verdict-scalar-test-"));
  const file = join(dir, "program.vd");
  const log = vi.spyOn(console, "log").mockImplementation(() => {});
  try {
    writeFileSync(
      file,
      `
      test "clock progression" {
        declare $clock: int;
        const $label = "clock";
        reading($label, $clock);
        let $clock = 1;
        assert reading("clock", 1);
        let $clock = 2;
        assert reading("clock", 2);
        assert not reading("clock", 1);
      }
    `,
    );
    await command.run!({ args: { file, json: true } } as never);
    expect(process.exitCode).toBe(0);
    expect(JSON.parse(String(log.mock.calls[0]?.[0]))).toMatchObject({
      passed: true,
      tests: [{ name: "clock progression", passed: true }],
    });
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

it("reports concrete tests and verify blocks together", async () => {
  const dir = mkdtempSync(join(tmpdir(), "verdict-verify-test-"));
  const file = join(dir, "policy.vd");
  const policy = `
    declare contractor(User);
    declare internal(Document);
    declare attached(Document, Milestone);
    declare review(User, Milestone);
    allow(u, "read", d) if attached(d,m) and review(u,m);
  `;
  writeFileSync(
    file,
    policy +
      `
    test "fixture" { attached(Document:report, Milestone:launch); review(User:alice, Milestone:launch); assert authorize(User:alice, "read", Document:report); }
    verify "pass" { assert not authorize(u: User, action: string, d: Document) if action != "read"; }
    verify "fail" { assert not authorize(u: User, _, d: Document) if contractor(u) and internal(d); }
  `,
  );
  const log = vi.spyOn(console, "log").mockImplementation(() => {});
  try {
    await command.run!({ args: { file, json: true } } as never);
    expect(process.exitCode).toBe(1);
    const report = JSON.parse(String(log.mock.calls[0]?.[0]));
    expect(report).toMatchObject({
      passed: false,
      tests: [{ passed: true }],
      verifications: [{ status: "pass" }, { status: "fail" }],
    });
    const regression = report.verifications[1].assertions[0].counterexample.regressionTestSource;
    const { testSource } = await import("@useverdict/runtime/node");
    const replay = testSource(policy + regression);
    expect(replay.tests[0]).toMatchObject({
      passed: false,
      assertions: [{ passed: false }],
      diagnostics: [],
    });
    if (testDefinition.result.kind !== "json-schema") throw new Error("Expected JSON schema");
    expect(new Ajv({ strict: true }).compile(testDefinition.result.schema)(report)).toBe(true);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}, 30000);

it("reports contradictory assumptions as a failed verification", async () => {
  const dir = mkdtempSync(join(tmpdir(), "verdict-verify-"));
  const file = join(dir, "policy.vd");
  writeFileSync(
    file,
    '@profile("general") p(User:a); assume not p(User:a); verify "scope" { assert p(User:a); }',
  );
  const log = vi.spyOn(console, "log").mockImplementation(() => {});
  try {
    await command.run!({ args: { file, json: true } } as never);
    expect(process.exitCode).toBe(1);
    const stderr = vi.spyOn(console, "error").mockImplementation(() => {});
    process.exitCode = 0;
    await command.run!({ args: { file } } as never);
    expect(process.exitCode).toBe(1);
    expect(stderr.mock.calls.flat().join("\n")).toContain("contradictory");
    const report = JSON.parse(String(log.mock.calls[0]?.[0]));
    expect(report).toMatchObject({
      passed: false,
      verifications: [
        { status: "fail", assertions: [{ error: expect.stringMatching(/contradictory/) }] },
      ],
    });
    if (testDefinition.result.kind !== "json-schema") throw Error("Expected JSON schema");
    expect(new Ajv({ strict: true }).compile(testDefinition.result.schema)(report)).toBe(true);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}, 30000);
