import { appendFile, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, it, vi } from "vitest";
import { commandRegistry } from "../command-registry.js";
import { runCli } from "../command-runner.js";

it("generates a typed Go query and detects output drift", async () => {
  const dir = await mkdtemp(join(tmpdir(), "verdict-sdk-"));
  const config = join(dir, "verdict.gen.yaml");
  const output = join(dir, "authz", "verdict.gen.go");
  const fake = join(dir, "authz", "authztest", "verdict.gen.go");
  const report = vi.spyOn(console, "error").mockImplementation(() => {});
  try {
    await writeFile(join(dir, "go.mod"), "module example.test/app\n");
    await writeFile(
      join(dir, "policy.vd"),
      `
      @database("postgres")
      @profile("general")
      @table("incidents", id: "text", service: "text")
      declare incident(id: Incident, service: Service);
    `,
    );
    await writeFile(
      config,
      `
version: 1
policy: policy.vd
go:
  package: authz
  out: authz
  emit_test_fake: true
  queries:
    - name: ImpactedServices
      query: "incident(id: Incident, service: Service)"
      inputs: [id]
      mode: query
`,
    );
    const run = async (...flags: string[]) => {
      process.exitCode = 0;
      await runCli(["generate", "sdk", "--config", config, ...flags], commandRegistry, "test");
      return process.exitCode;
    };
    expect(await run(), report.mock.calls.flat().join("\n")).toBe(0);
    const generated = await readFile(output, "utf8");
    expect(generated).toContain(
      "ImpactedServices(ctx context.Context, id string, opts ...CallOption) ([]string, error)",
    );
    expect(generated).toContain("useverdict.dev/go/verdict/aot");
    expect(await run("--check")).toBe(0);
    await writeFile(output, generated + "\n");
    expect(await run("--check")).toBe(1);
    expect(await readFile(output, "utf8")).toBe(generated + "\n");
    await writeFile(output, generated);
    await appendFile(join(dir, "policy.vd"), "\n");
    expect(await run("--check")).toBe(1);
    expect(await readFile(output, "utf8")).toBe(generated);

    await run();
    const previousFake = await readFile(fake, "utf8");
    await writeFile(
      config,
      (await readFile(config, "utf8")).replace("emit_test_fake: true", "emit_test_fake: false"),
    );
    expect(await run("--check")).toBe(1);
    expect(await readFile(fake, "utf8")).toBe(previousFake);
    expect(await run()).toBe(0);
    await expect(readFile(fake, "utf8")).rejects.toMatchObject({ code: "ENOENT" });
    expect(await run("--check")).toBe(0);
  } finally {
    report.mockRestore();
    process.exitCode = 0;
    await rm(dir, { recursive: true, force: true });
  }
});
