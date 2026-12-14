import { afterEach, describe, expect, it, vi } from "vitest";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import command from "./validate.js";

afterEach(() => {
  process.exitCode = 0;
  vi.restoreAllMocks();
});

async function validate(source: string, flags: Record<string, boolean | string> = {}) {
  const dir = mkdtempSync(join(tmpdir(), "verdict-validate-"));
  const file = join(dir, "policy.vd");
  writeFileSync(file, source);
  const log = vi.spyOn(console, "log").mockImplementation(() => {});
  const error = vi.spyOn(console, "error").mockImplementation(() => {});
  // The old command exits immediately on errors. Capture that as an exit code.
  vi.spyOn(process, "exit").mockImplementation((code) => {
    process.exitCode = Number(code);
    throw new Error("immediate exit");
  });
  try {
    await command.run!({
      args: { file, json: true, ...flags },
    } as never);
    return {
      file,
      result: JSON.parse(String(log.mock.calls[0]?.[0])),
      stderr: error.mock.calls,
      exitCode: process.exitCode ?? 0,
    };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

describe("verdict validate", () => {
  it("accepts intentionally unused predicate arguments without warnings", async () => {
    const output = await validate(`
      @database("postgres")
      @table("secrets", id: "text", env_id: "text", archived: "boolean")
      declare secret(Secret, Environment, boolean);
      @context declare restricted(User);
      deny(user: User, _: string, _resource: Secret) if
        restricted(user) and secret(_, _env: Environment, false);
    `);
    expect(output.result.diagnostics).toEqual([]);
    expect(output.exitCode).toBe(0);
  });

  it("reports a used underscore-prefixed variable as a warning", async () => {
    const output = await validate(`
      declare member(User);
      allow(_user: User) if member(_user);
    `);
    expect(output.result.diagnostics).toEqual([
      expect.objectContaining({ code: "used-underscore-variable", severity: "warning" }),
    ]);
    expect(output.exitCode).toBe(1);
  });

  it.each([
    [{}, 1, 1],
    [{ "allow-warnings": true }, 0, 1],
    [{ "skip-warnings": true }, 0, 0],
    [{ "skip-warnings": true, "allow-warnings": true }, 0, 0],
  ])("controls warning output and exit status with %j", async (flags, exitCode, count) => {
    const output = await validate("member(User:alice); member(User:alice, Team:core);", flags);
    expect(output.exitCode).toBe(exitCode);
    expect(output.result.valid).toBe(true);
    expect(output.result.diagnostics).toHaveLength(count);
    expect(output.stderr).toEqual([]);
    if (count) {
      expect(output.result.diagnostics[0]).toMatchObject({
        severity: "warning",
      });
    }
  });

  it("reports program defaults for a file with no top-level imperative statements", async () => {
    const output = await validate("declare member(User);\nallow(actor) if member(actor);");
    expect(output.exitCode).toBe(0);
    expect(output.result).toMatchObject({
      file: output.file,
      valid: true,
      diagnostics: [],
      warnings: [],
      ruleCount: 1,
      mode: "program",
      profile: "authorization",
      modeSource: "detected",
      profileSource: "detected",
    });
  });

  it("uses a mode override for admission and a host profile for warnings", async () => {
    const output = await validate("// @verdict:validate mode=program\np(1); p(1,2); p(x)?;", {
      mode: "script",
      profile: "authorization",
    });
    expect(output.result).toMatchObject({
      valid: true,
      mode: "script",
      profile: "authorization",
      modeSource: "flag",
      profileSource: "flag",
    });
    expect(output.result.warnings).toEqual([
      `--mode script overrides the comment directive (program) in ${output.file}.`,
    ]);
    expect(output.result.diagnostics).toEqual([
      expect.objectContaining({ code: "mixed-arity", severity: "warning" }),
    ]);
  });

  it.each([{}, { "skip-warnings": true }])(
    "keeps directive overrides outside lint and exit status with %j",
    async (flags) => {
      const output = await validate("// @verdict:validate mode=program\np(1);", {
        mode: "script",
        ...flags,
      });
      expect(output.result.valid).toBe(true);
      expect(output.exitCode).toBe(0);
      expect(output.result.diagnostics).toEqual([]);
      expect(output.result.warnings).toEqual([
        `--mode script overrides the comment directive (program) in ${output.file}.`,
      ]);
      expect(output.stderr).toEqual([]);
    },
  );

  it.each(["p(1);", '@profile("general")\np(1);'])(
    "omits the override warning without a conflicting directive for %s",
    async (source) => {
      const output = await validate(source, { profile: "general" });
      expect(output.result.warnings).toEqual([]);
    },
  );

  it.each([
    ["authorization", "general"],
    ["general", "authorization"],
  ])("rejects a %s header with --profile %s", async (declared, profile) => {
    const header = `@profile("${declared}")`;
    const output = await validate(`${header}\np(1);`, { profile });
    expect(output.exitCode).toBe(1);
    expect(output.result).toMatchObject({
      valid: false,
      warnings: [],
      diagnostics: [
        {
          code: "profile-mismatch",
          severity: "error",
          range: { start: { line: 0, character: 0 }, end: { line: 0, character: header.length } },
        },
      ],
    });
  });

  it("reports a comment directive separately from a detected profile", async () => {
    const output = await validate("// @verdict:validate mode=script\np(1);");
    expect(output.result).toMatchObject({
      mode: "script",
      modeSource: "directive",
      profile: "general",
      profileSource: "detected",
    });
  });

  it.each([
    ['@database("sqlite") declare p(int); p(x)?;', "imperative-program-statement"],
    ["// @verdict:validate mode=invalid\np(1);", "invalid-validation-directive"],
  ])("reports source-derived mode diagnostics: %s", async (source, code) => {
    const output = await validate(source);
    expect(output.exitCode).toBe(1);
    expect(output.result.diagnostics).toContainEqual(expect.objectContaining({ code }));
  });

  it.each([
    ["allow(;", "policy-syntax"],
    ['allow("unterminated);', "policy-syntax"],
    ["allow(actor);", "policy-semantic"],
    ["allow(actor) if member(actor);", "undefined-predicate"],
    ["allow(x) if not blocked(x); blocked(x) if banned(x);", "negated-derived-predicate"],
  ])("reports errors even when warnings are skipped: %s", async (source, code) => {
    const output = await validate(source, { "skip-warnings": true, "allow-warnings": true });
    expect(output.exitCode).toBe(1);
    expect(output.result.valid).toBe(false);
    expect(output.result.diagnostics).toContainEqual(
      expect.objectContaining({ code, severity: "error", range: expect.any(Object) }),
    );
    expect(output.stderr).toEqual([]);
  });
});

it("reports mixed arity as a warning after successful compilation", async () => {
  const output = await validate("member(User:alice); member(User:alice, Organization:acme);", {
    "allow-warnings": true,
  });
  expect(output.result.valid).toBe(true);
  expect(output.result.ruleCount).toBe(2);
  expect(output.exitCode).toBe(0);
  expect(output.result.diagnostics).toEqual([
    expect.objectContaining({
      code: "mixed-arity",
      severity: "warning",
    }),
  ]);
});

it.each([
  ["p(1); p(x)?;", {}, "Validating policy.vd as a script with the general profile (detected)."],
  [
    '@profile("general")\n// @verdict:validate mode=script\np(1);',
    {},
    "Validating policy.vd as a script with the general profile.",
  ],
  [
    "p(1); p(x)?;",
    { profile: "general" },
    "Validating policy.vd as a script with the general profile (mode detected).",
  ],
])("reports resolved settings in the human header for %s", async (source, flags, header) => {
  const directory = mkdtempSync(join(tmpdir(), "verdict-validate-"));
  const file = join(directory, "policy.vd");
  writeFileSync(file, source);
  const log = vi.spyOn(console, "log").mockImplementation(() => {});
  try {
    await command.run!({ args: { file, ...flags } } as never);
    expect(log.mock.calls[0]?.[0]).toBe(header.replace("policy.vd", file));
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

it("leaves the resolved settings empty when the source cannot be parsed", async () => {
  const output = await validate("p(;");
  expect(output.result).toMatchObject({
    mode: null,
    profile: null,
    modeSource: null,
    profileSource: null,
  });
});

it("writes operational warnings to stderr in human output", async () => {
  const directory = mkdtempSync(join(tmpdir(), "verdict-validate-"));
  const file = join(directory, "policy.vd");
  writeFileSync(file, "// @verdict:validate mode=program\np(1);");
  const log = vi.spyOn(console, "log").mockImplementation(() => {});
  const error = vi.spyOn(console, "error").mockImplementation(() => {});
  try {
    await command.run!({ args: { file, mode: "script" } } as never);
    expect(error.mock.calls).toEqual([
      [`Warning: --mode script overrides the comment directive (program) in ${file}.`],
    ]);
    expect(log.mock.calls.flat()).not.toContainEqual(expect.stringContaining("overrides"));
    expect(process.exitCode).toBe(0);
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

it.each([
  ["valid", "", 0, []],
  ["mistyped", "query { let $clock = true; }", 1, ["runtime-variable-type-mismatch"]],
])("validates a script with a %s scalar assignment", async (_name, suffix, exitCode, codes) => {
  const source = "declare $clock: int; const $limit = 2; let $clock = 1; current($clock);";
  const output = await validate(source + suffix);
  expect(output.exitCode).toBe(exitCode);
  expect(output.result).toMatchObject({
    valid: exitCode === 0,
    mode: "script",
    diagnostics: codes.map((code) => expect.objectContaining({ code })),
  });
});
