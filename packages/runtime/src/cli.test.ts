import { spawnSync } from "node:child_process";
import { copyFileSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, it } from "vitest";

it("runs the bundled executable outside the workspace and never emits partial success JSON", () => {
  const directory = mkdtempSync(join(tmpdir(), "vdrt-"));
  try {
    const runner = join(directory, "runner.mjs");
    const file = join(directory, "example.vd");
    copyFileSync(new URL("../dist/cli.mjs", import.meta.url), runner);
    writeFileSync(
      file,
      `
      all: value(v)?;
      value(9223372036854775807);
      value(42);
      value(42);
      projected: value(?v)?;
    `,
    );
    const result = spawnSync(process.execPath, [runner, file], {
      cwd: directory,
      encoding: "utf8",
    });
    expect(result.status).toBe(0);
    expect(JSON.parse(result.stdout)).toEqual({
      results: [
        {
          label: "all",
          predicate: "value",
          rows: [[42], [{ type: "int64", value: "9223372036854775807" }]],
        },
        {
          label: "projected",
          bindings: [{ v: 42 }, { v: { type: "int64", value: "9223372036854775807" } }],
        },
      ],
    });
    expect(result.stdout.endsWith("\n")).toBe(true);

    writeFileSync(file, "value(1);\nvalue(v)?;\nsession { value(2); }");
    const failure = spawnSync(process.execPath, [runner, file], {
      cwd: directory,
      encoding: "utf8",
    });
    expect(failure.status).toBe(1);
    expect(failure.stdout).toBe("");
    expect(failure.stderr).toContain(`${file}:3:1:`);
    expect(failure.stderr).toMatch(/unsupported/i);
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

it("emits a complete failing test report while ignoring root imperative statements", () => {
  const directory = mkdtempSync(join(tmpdir(), "verdict-test-"));
  try {
    const runner = join(directory, "runner.mjs");
    const file = join(directory, "tests.vd");
    copyFileSync(new URL("../dist/cli.mjs", import.meta.url), runner);
    writeFileSync(
      file,
      `
      value(1);
      assert value(x) equals {};
      test "fails" {
        assert value(x) equals {};
        assert value(1);
      }
      test "passes" { assert value(x) equals { value(1) }; }
    `,
    );
    const output = spawnSync(process.execPath, [runner, "test", file], {
      cwd: directory,
      encoding: "utf8",
    });
    expect(output.error).toBeUndefined();
    expect(output.status).toBe(1);
    expect(output.stdout).not.toBe("");
    const report = JSON.parse(output.stdout);
    expect(report.passed).toBe(false);
    expect(
      report.tests.map((test: { name: string; passed: boolean }) => [test.name, test.passed]),
    ).toEqual([
      ["fails", false],
      ["passes", true],
    ]);
    expect(
      report.tests[0].assertions.map((assertion: { passed: boolean }) => assertion.passed),
    ).toEqual([false, true]);
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

it("prints vdrt usage for invalid arguments", () => {
  const result = spawnSync(
    process.execPath,
    [new URL("../dist/cli.mjs", import.meta.url).pathname],
    { encoding: "utf8" },
  );
  expect(result.status).toBe(1);
  expect(result.stderr).toContain("Usage: vdrt [test] <file.vd>");
});
