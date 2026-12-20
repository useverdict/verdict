import { afterEach, describe, expect, it, vi } from "vitest";
import { runCli } from "./command-runner.js";
import { commandRegistry } from "./command-registry.js";
import { mkdtempSync, rmSync, writeFileSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

afterEach(() => {
  process.exitCode = 0;
  vi.restoreAllMocks();
  vi.clearAllMocks();
  vi.unstubAllEnvs();
});

async function invoke(path: string[], args: string[]) {
  const writes = vi.spyOn(process.stdout, "write").mockImplementation(() => true);
  const log = vi.spyOn(console, "log").mockImplementation(() => {});
  const error = vi.spyOn(console, "error").mockImplementation(() => {});
  try {
    await runCli([...path, ...args], commandRegistry, "test");
  } catch {
    process.exitCode = 1;
  }
  return {
    stdout: log.mock.calls.map(([value]) => String(value)),
    rawStdout: writes.mock.calls.map(([value]) => String(value)).join(""),
    stderr: error.mock.calls,
    exitCode: process.exitCode ?? 0,
  };
}

describe("shared command invocation", () => {
  it("generates a catalog via verdict generate and checks saved mappings for drift", async () => {
    const directory = mkdtempSync(join(tmpdir(), "verdict-catalog-"));
    const file = join(directory, "policy.vd");
    const config = join(directory, "verdict.gen.yaml");
    const output = join(directory, "verdict.catalog.json");
    writeFileSync(
      file,
      `@database("sqlite") @table("members", user_id:"text") declare member(User);
@context declare request(User);`,
    );
    writeFileSync(
      config,
      `version: 1
policy: ./policy.vd
catalog: ./verdict.catalog.json
`,
    );
    try {
      const generated = await invoke(["generate"], ["--config", config]);
      expect(generated.exitCode, JSON.stringify(generated.stderr)).toBe(0);
      expect(generated.rawStdout).toBe("");
      const catalog = JSON.parse(readFileSync(output, "utf8"));
      expect(catalog).toEqual([
        {
          predicate: "member",
          schema: "main",
          table: "members",
          provenance: { line: 1, column: 21 },
          terms: [
            {
              column: "user_id",
              physicalType: "text",
              type: { kind: "identity", type: "User" },
              provenance: { line: 1, column: 39 },
            },
          ],
        },
      ]);
      vi.restoreAllMocks();
      const checked = await invoke(["generate"], ["--config", config, "--check"]);
      expect(checked.exitCode).toBe(0);
      writeFileSync(output, "[]\n");
      vi.restoreAllMocks();
      const drift = await invoke(["generate"], ["--config", config, "--check"]);
      expect(drift.exitCode).toBe(1);
      expect(drift.stderr).toEqual([[expect.stringContaining("differs or is missing")]]);
    } finally {
      rmSync(directory, { recursive: true, force: true });
    }
  });
});

it("formats, validates, tests and exports a filtered authorization policy", async () => {
  const dir = mkdtempSync(join(tmpdir(), "verdict-where-"));
  const file = join(dir, "policy.vd");
  const config = join(dir, "verdict.gen.yaml");
  const catalogPath = join(dir, "verdict.catalog.json");
  try {
    writeFileSync(
      file,
      `@profile("authorization")
      @database("postgres")
      declare $org_id: Organization;
      const $excluded = "client";
      @table("documents", id: "varchar")
      @where(deleted_at==null and role!=$excluded)
      declare document(Document);
      allow(User:alice, "read", doc) if document(doc);
      test "uses supplied rows" {
        document(Document:report);
        assert allow(User:alice, "read", Document:report);
      }`,
    );
    writeFileSync(
      config,
      `version: 1
policy: ./policy.vd
catalog: ./verdict.catalog.json
`,
    );
    for (const [command, ...args] of [
      ["fmt", "--write"],
      ["fmt", "--check"],
      ["validate"],
      ["test"],
      ["run"],
    ]) {
      const result = await invoke([command], [file, ...args]);
      expect(result.exitCode, JSON.stringify(result.stderr)).toBe(0);
      if (command === "test")
        expect(result.stdout.join("")).toContain("uses supplied rows (1 assertion)");
      vi.restoreAllMocks();
    }
    const generated = await invoke(["generate"], ["--config", config]);
    expect(generated.exitCode, JSON.stringify(generated.stderr)).toBe(0);
    expect(JSON.parse(readFileSync(catalogPath, "utf8"))[0]).toMatchObject({
      terms: [{ physicalType: "text" }],
      where: { kind: "and", right: { value: "client" } },
    });
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
