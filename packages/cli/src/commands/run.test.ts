import { afterEach, expect, it, vi } from "vitest";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Ajv } from "ajv";
import command, { runDefinition } from "./run.js";

afterEach(() => {
  process.exitCode = 0;
  vi.restoreAllMocks();
});

async function run(source: string) {
  const dir = mkdtempSync(join(tmpdir(), "vdrt-cli-test-"));
  const file = join(dir, "program.vd");
  writeFileSync(file, source);
  const log = vi.spyOn(console, "log").mockImplementation(() => {});
  try {
    await command.run!({ args: { file, json: true } } as never);
    return { report: JSON.parse(String(log.mock.calls[0]?.[0])), exitCode: process.exitCode };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

it("runs fact mutations and query blocks with lossless values", async () => {
  const { report, exitCode } = await run(
    `value(1); commit { delete value(1); value(9223372036854775807); } query { selected: value(?v)?; }`,
  );
  expect(exitCode).toBe(0);
  expect(report).toMatchObject({
    passed: true,
    diagnostics: [],
    results: [
      { label: "0.selected", bindings: [{ v: { type: "int64", value: "9223372036854775807" } }] },
    ],
  });
  if (runDefinition.result.kind !== "json-schema") throw new Error("Expected JSON schema");
  expect(new Ajv({ strict: true }).compile(runDefinition.result.schema)(report)).toBe(true);
});

it("reports assertion failures without partial results", async () => {
  const { report, exitCode } = await run("value(1); value(v)?; assert value(2);");
  expect(exitCode).toBe(1);
  expect(report).toMatchObject({
    passed: false,
    results: [],
    diagnostics: [],
    assertions: [{ passed: false, predicate: "value" }],
  });
});

it("reports source diagnostics", async () => {
  const { report, exitCode } = await run("value(;");
  expect(exitCode).toBe(1);
  expect(report).toMatchObject({
    passed: false,
    results: [],
    diagnostics: [expect.objectContaining({ message: expect.any(String) })],
  });
});
