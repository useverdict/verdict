import { afterEach, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Ajv } from "ajv";
import command, { diffDefinition } from "./diff.js";
import { CommandFailure } from "../command-definition.js";

const basePolicy = `declare owner(User, Document);
allow(u, "read", d) if owner(u, d);
`;

const passingHeadPolicy = `declare owner(User, Document);
can_read(u, d) if owner(u, d);
allow(u, "read", d) if can_read(u, d);
`;

const leakingHeadPolicy = `declare owner(User, Document);
declare editor(User, Document);
allow(u, "read", d) if owner(u, d);
allow(u, "read", d) if editor(u, d);
`;

afterEach(() => {
  process.exitCode = 0;
  vi.restoreAllMocks();
});

const writePolicies = (base: string, head: string) => {
  const dir = mkdtempSync(join(tmpdir(), "verdict-diff-"));
  const baseFile = join(dir, "base.vd");
  const headFile = join(dir, "head.vd");
  writeFileSync(baseFile, base);
  writeFileSync(headFile, head);
  return { dir, baseFile, headFile };
};

describe("verdict diff", () => {
  it("exits 0 when a top-level assumption makes the policies equivalent", async () => {
    const head = leakingHeadPolicy + "assume owner(u, d) if editor(u, d);\n";
    const { dir, baseFile, headFile } = writePolicies(basePolicy, head);
    const log = vi.spyOn(console, "log").mockImplementation(() => {});
    try {
      await command.run!({ args: { base: baseFile, head: headFile, json: true } } as never);
      expect(process.exitCode).toBe(0);
      const report = JSON.parse(String(log.mock.calls[0]?.[0]));
      expect(report).toMatchObject({
        baseFile,
        headFile,
        equivalent: true,
        status: "equivalent",
        diagnostics: [],
        predicates: [
          {
            predicate: "authorize/3",
            status: "equivalent",
            widened: { status: "equivalent" },
            narrowed: { status: "equivalent" },
          },
        ],
      });
      expect(report.solverStartupMs).toBeGreaterThan(0);
      if (diffDefinition.result.kind !== "json-schema") throw Error("Expected JSON schema");
      expect(new Ajv({ strict: true }).compile(diffDefinition.result.schema)(report)).toBe(true);
      expect(log.mock.calls[0]?.[0]).not.toContain("baseSource");
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }, 120000);

  it("exits 1 with the JSON contract for a diverging policy", async () => {
    const { dir, baseFile, headFile } = writePolicies(basePolicy, leakingHeadPolicy);
    const log = vi.spyOn(console, "log").mockImplementation(() => {});
    try {
      await command.run!({ args: { base: baseFile, head: headFile, json: true } } as never);
      expect(process.exitCode).toBe(1);
      const report = JSON.parse(String(log.mock.calls[0]?.[0]));
      expect(report).toMatchObject({
        baseFile,
        headFile,
        equivalent: false,
        status: "different",
        diagnostics: [],
        predicates: [
          {
            predicate: "authorize/3",
            status: "different",
            widened: {
              status: "different",
              counterexample: {
                facts: ["editor(User:u1, Document:d1);"],
                runtime: {},
                violatedCall: 'authorize(User:u1, "read", Document:d1)',
                implicatedHeadRules: [{ summary: "allow/3" }],
              },
            },
            narrowed: { status: "equivalent" },
          },
        ],
      });
      if (diffDefinition.result.kind !== "json-schema") throw Error("Expected JSON schema");
      const validate = new Ajv({ strict: true }).compile(diffDefinition.result.schema);
      expect(validate(report)).toBe(true);
      delete report.predicates[0].widened.durationMs;
      expect(validate(report)).toBe(false);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }, 120000);

  it("prints human output with counterexamples, implicated rules, and regression tests", async () => {
    const { dir, baseFile, headFile } = writePolicies(basePolicy, leakingHeadPolicy);
    const log = vi.spyOn(console, "log").mockImplementation(() => {});
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      await command.run!({ args: { base: baseFile, head: headFile } } as never);
      expect(process.exitCode).toBe(1);
      const text = error.mock.calls.flat().join("\n");
      expect(text).toContain(`DIFF ${baseFile} ${headFile}`);
      expect(text).toContain("DIFF authorize/3");
      expect(text).toContain("widened: authorize(User:u1");
      expect(text).toContain("editor(User:u1, Document:d1);");
      expect(text).toContain(`Implicated head rule: ${headFile}`);
      expect(text).toContain("allow/3");
      expect(text).toContain('assert not authorize(User:u1, "read", Document:d1);');
      expect(log).not.toHaveBeenCalled();
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }, 120000);

  it("prints EQUIVALENT and exits 0 for a passing refactor in human mode", async () => {
    const { dir, baseFile, headFile } = writePolicies(basePolicy, passingHeadPolicy);
    const log = vi.spyOn(console, "log").mockImplementation(() => {});
    try {
      await command.run!({ args: { base: baseFile, head: headFile } } as never);
      expect(process.exitCode).toBe(0);
      expect(log.mock.calls.flat().join("\n")).toContain(`EQUIVALENT ${baseFile} ${headFile}`);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }, 120000);

  it("reports diagnostics for invalid policies with source locations", async () => {
    const { dir, baseFile, headFile } = writePolicies(
      basePolicy,
      'allow(u, "read", d) if editor(u, d);\n',
    );
    const log = vi.spyOn(console, "log").mockImplementation(() => {});
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      await command.run!({ args: { base: baseFile, head: headFile, json: true } } as never);
      expect(process.exitCode).toBe(1);
      const report = JSON.parse(String(log.mock.calls[0]?.[0]));
      // Each validation error keeps its own source position instead of collapsing to 0.
      expect(report.diagnostics).toEqual([
        {
          position: 'allow(u, "read", d) if editor(u, d);'.indexOf("editor"),
          message: expect.stringMatching(/editor/i),
          source: "head",
        },
      ]);
      expect(report.equivalent).toBe(false);
      expect(report.predicates).toEqual([]);
      // In human mode the same diagnostic renders with a head-file location.
      await command.run!({ args: { base: baseFile, head: headFile } } as never);
      expect(process.exitCode).toBe(1);
      expect(error.mock.calls.flat().join("\n")).toContain(`${headFile}:`);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }, 120000);

  it("reads the base policy from a git revision", async () => {
    const dir = mkdtempSync(join(tmpdir(), "verdict-diff-git-"));
    const file = join(dir, "policy.vd");
    writeFileSync(file, leakingHeadPolicy);
    const git = (...args: string[]) =>
      execFileSync("git", args, {
        cwd: dir,
        env: { ...process.env, GIT_CONFIG_GLOBAL: "/dev/null" },
      });
    git("init");
    git("add", "policy.vd");
    git("-c", "user.email=verdict@example.com", "-c", "user.name=verdict", "commit", "-m", "base");
    // Tighten the working tree: base is the committed revision, head is the working tree.
    writeFileSync(file, basePolicy);
    const log = vi.spyOn(console, "log").mockImplementation(() => {});
    try {
      await command.run!({ args: { git: true, base: "HEAD", head: file, json: true } } as never);
      expect(process.exitCode).toBe(1);
      const report = JSON.parse(String(log.mock.calls[0]?.[0]));
      expect(report.baseFile).toBe("HEAD:policy.vd");
      expect(report.headFile).toBe(file);
      expect(report.status).toBe("different");
      expect(report.predicates[0].narrowed.status).toBe("different");
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }, 120000);

  it("rejects an invalid recursion bound", async () => {
    // Empty and whitespace strings coerce to 0 with plain Number(), so they must be
    // rejected by the digit-pattern check before conversion.
    for (const bound of ["", "   ", "-1", "1.5", "8px", "0x10"])
      expect(() =>
        diffDefinition.normalize({
          base: "base.vd",
          head: "head.vd",
          "recursion-bound": bound,
        } as never),
      ).toThrow(/Invalid recursion bound/);
    expect(() =>
      diffDefinition.normalize({
        base: "base.vd",
        head: "head.vd",
        "recursion-bound": "99999999999999999999999",
      } as never),
    ).toThrow(/Invalid recursion bound/);
  });

  it("wraps git failures as io-error command failures without leaking stderr", async () => {
    const dir = mkdtempSync(join(tmpdir(), "verdict-diff-git-invalid-"));
    const file = join(dir, "policy.vd");
    writeFileSync(file, leakingHeadPolicy);
    const git = (...args: string[]) =>
      execFileSync("git", args, {
        cwd: dir,
        env: { ...process.env, GIT_CONFIG_GLOBAL: "/dev/null" },
      });
    git("init");
    git("add", "policy.vd");
    git("-c", "user.email=verdict@example.com", "-c", "user.name=verdict", "commit", "-m", "base");
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      let failure: unknown;
      try {
        diffDefinition.normalize({ git: true, base: "no-such-revision", head: file } as never);
      } catch (thrown) {
        failure = thrown;
      }
      expect(failure).toBeInstanceOf(CommandFailure);
      expect((failure as CommandFailure).code).toBe("io-error");
      // The message carries git's trimmed stderr instead of spewing it to the console.
      expect((failure as CommandFailure).message).toMatch(/no-such-revision/);
      expect((failure as CommandFailure).message).toBe((failure as CommandFailure).message.trim());
      expect(error).not.toHaveBeenCalled();
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }, 120000);

  it("renders cross-file diff errors without a bogus source location prefix", async () => {
    // The two policies disagree on the declared argument type of a shared predicate;
    // the error comes from the equivalence check, not from either source file.
    const { dir, baseFile, headFile } = writePolicies(
      "declare owner(User, Document);\n",
      "declare owner(Admin, Document);\n",
    );
    const log = vi.spyOn(console, "log").mockImplementation(() => {});
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      await command.run!({ args: { base: baseFile, head: headFile } } as never);
      expect(process.exitCode).toBe(1);
      const text = error.mock.calls.flat().join("\n");
      expect(text).toContain("incompatible declarations");
      expect(text).not.toContain(`${baseFile}:1:1:`);
      // JSON mode reports the same cross-file diagnostic without a diff side.
      await command.run!({ args: { base: baseFile, head: headFile, json: true } } as never);
      const report = JSON.parse(String(log.mock.calls.at(-1)?.[0]));
      expect(report.diagnostics).toHaveLength(1);
      expect(report.diagnostics[0]).toMatchObject({
        message: expect.stringMatching(/incompatible declarations/i),
      });
      expect(report.diagnostics[0].source).toBeUndefined();
      expect(report.predicates).toEqual([]);
      if (diffDefinition.result.kind !== "json-schema") throw Error("Expected JSON schema");
      expect(new Ajv({ strict: true }).compile(diffDefinition.result.schema)(report)).toBe(true);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }, 120000);
});

it.each([false, true])(
  "rejects contradictory diff assumptions across files: %s",
  async (split) => {
    const positive = "assume owner(User:a, Document:d);";
    const negative = "assume not owner(User:a, Document:d);";
    const { dir, baseFile, headFile } = writePolicies(
      basePolicy + positive + (split ? "" : negative),
      basePolicy + (split ? negative : ""),
    );
    const log = vi.spyOn(console, "log").mockImplementation(() => {});
    try {
      await command.run!({ args: { base: baseFile, head: headFile, json: true } } as never);
      expect(process.exitCode).toBe(1);
      const stderr = vi.spyOn(console, "error").mockImplementation(() => {});
      process.exitCode = 0;
      await command.run!({ args: { base: baseFile, head: headFile } } as never);
      expect(process.exitCode).toBe(1);
      expect(stderr.mock.calls.flat().join("\n")).toContain("contradictory");
      const report = JSON.parse(String(log.mock.calls[0]?.[0]));
      expect(report).toMatchObject({
        equivalent: false,
        status: "unknown",
        diagnostics: [{ message: expect.stringMatching(/contradictory/) }],
      });
      if (diffDefinition.result.kind !== "json-schema") throw Error("Expected JSON schema");
      expect(new Ajv({ strict: true }).compile(diffDefinition.result.schema)(report)).toBe(true);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  },
  30000,
);
