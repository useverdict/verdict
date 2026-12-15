import { spawnSync } from "node:child_process";
import { mkdir, readFile, readdir, rename, rm, writeFile } from "node:fs/promises";
import { dirname, relative, resolve, sep } from "node:path";
import { createHash, randomUUID } from "node:crypto";
import { parseConfig } from "./config.js";
import { emitGo, generatedHeader } from "./go.js";
import { modelSdk } from "./model.js";
import { emitFake } from "./fake.js";

export async function generateSdk(configPath: string, check: boolean) {
  const path = resolve(configPath);
  const directory = dirname(path);
  const config = await located(path, async () => parseConfig(await readFile(path, "utf8")));
  const policy = resolve(directory, config.policy);
  const source = await located(policy, () => readFile(policy, "utf8"));
  const model = await located(policy, async () => modelSdk(config.go, source));
  const digest = createHash("sha256").update(source).digest("hex");
  const format = (generated: string) =>
    formatGo(
      generated.replace(generatedHeader, `${generatedHeader}\n// Policy SHA-256: ${digest}`),
    );
  const out = resolve(directory, config.go.out);
  const file = resolve(out, "verdict.gen.go");
  const files = new Map<string, string | undefined>([[file, format(emitGo(model))]]);
  if (config.go.emit_test_fake) {
    const name = config.go.test_package ?? config.go.package + "test";
    const path = await goImportPath(out, directory);
    files.set(resolve(out, name, "verdict.gen.go"), format(emitFake(model, name, path)));
  }
  for (const stale of await fakeOutputs(out)) {
    if (!files.has(stale)) files.set(stale, undefined);
  }
  await writeGenerated(files, check);
}

async function fakeOutputs(out: string) {
  try {
    const directories = await readdir(out, { withFileTypes: true });
    const found: string[] = [];
    for (const directory of directories) {
      if (!directory.isDirectory()) continue;
      const path = resolve(out, directory.name, "verdict.gen.go");
      const source = await existing(path);
      if (
        source?.startsWith(generatedHeader + "\n") &&
        source.includes("\n// Verdict SDK fake package.\n")
      )
        found.push(path);
    }
    return found;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return [];
    throw error;
  }
}

async function goImportPath(out: string, directory: string) {
  for (let current = directory; ; current = dirname(current)) {
    const manifest = await existing(resolve(current, "go.mod"));
    if (manifest !== undefined) {
      const module = /^module\s+"?([^"\s]+)"?/m.exec(manifest)?.[1];
      const subdir = relative(current, out);
      if (!module || subdir === ".." || subdir.startsWith(".." + sep))
        throw new Error("Go output must be inside the consuming module");
      return [module, ...subdir.split(sep).filter(Boolean)].join("/");
    }
    if (current === dirname(current))
      throw new Error("Cannot find go.mod for the generated fake package");
  }
}

async function located<T>(file: string, run: () => Promise<T>) {
  try {
    return await run();
  } catch (error) {
    throw new Error(`${file}: ${error instanceof Error ? error.message : String(error)}`, {
      cause: error,
    });
  }
}

function formatGo(source: string) {
  const formatted = spawnSync("gofmt", [], {
    input: source,
    encoding: "utf8",
    maxBuffer: 64 * 1024 * 1024,
  });
  if (formatted.error) throw formatted.error;
  if (formatted.status !== 0) throw new Error(formatted.stderr.trim() || "gofmt failed");
  return formatted.stdout;
}

async function existing(path: string) {
  try {
    return await readFile(path, "utf8");
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return undefined;
    throw error;
  }
}

async function writeGenerated(files: ReadonlyMap<string, string | undefined>, check: boolean) {
  const output = await Promise.all(
    [...files].map(async ([path, content]) => ({ path, content, previous: await existing(path) })),
  );
  const differences = output.filter(({ content, previous }) => content !== previous);
  if (check) {
    if (differences.length)
      throw new Error(
        differences
          .map(({ path }) => `${path}: generated Go source differs or is missing`)
          .join("\n"),
      );
    return;
  }
  for (const { path, previous } of differences) {
    if (previous !== undefined && !previous.startsWith(generatedHeader + "\n"))
      throw new Error(`${path}: refusing to overwrite a file without the Verdict generated header`);
  }
  const transaction = randomUUID();
  const pending = differences.map((file) => ({
    ...file,
    temporary: `${file.path}.${transaction}.tmp`,
    replaced: false,
  }));
  try {
    for (const { path, content, temporary } of pending) {
      if (content === undefined) continue;
      await mkdir(dirname(path), { recursive: true });
      await writeFile(temporary, content, { flag: "wx" });
    }
    for (const item of pending) {
      if (item.content === undefined) await rename(item.path, item.temporary);
      else await rename(item.temporary, item.path);
      item.replaced = true;
    }
  } catch (error) {
    for (const { path, content, previous, temporary, replaced } of pending.reverse()) {
      if (!replaced) continue;
      if (content === undefined) await rename(temporary, path);
      else if (previous === undefined) await rm(path);
      else {
        await writeFile(temporary, previous, { flag: "wx" });
        await rename(temporary, path);
      }
    }
    throw error;
  } finally {
    await Promise.all(pending.map(({ temporary }) => rm(temporary, { force: true })));
  }
}
