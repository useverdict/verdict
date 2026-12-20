import { spawnSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { mkdir, readFile, readdir, rename, rm, writeFile } from "node:fs/promises";
import { dirname, isAbsolute, join, resolve } from "node:path";
import { createFactSources } from "@useverdict/language";
import { parseConfig } from "./config.js";
import { buildCodegenPlan } from "./model.js";
import {
  generateSqlTarget,
  loadSqlGenModule,
  readSqlOwner,
  SQL_GENERATED_HEADER,
  SQL_SUFFIX,
  type SqlGenModule,
} from "./sql-target.js";
import { emitTypeScriptClient, TS_FAKE_MARKER, TS_GENERATED_HEADER } from "./ts-emit.js";
import { emitTypeScriptFake } from "./ts-fake.js";

export type TargetName = "typescript" | "sql" | "catalog" | "go";

export interface GoRunner {
  (
    args: readonly string[],
    cwd: string,
  ): {
    readonly status: number | null;
    readonly stderr: string;
    readonly stdout: string;
    readonly error?: NodeJS.ErrnoException;
  };
}

export interface GenerateOptions {
  readonly configPath: string;
  readonly check?: boolean;
  readonly allowWarnings?: boolean;
  readonly targets?: readonly string[];
  readonly skip?: readonly string[];
  readonly onWarning?: (warning: Error | string) => void;
  /** Optional injectable `@useverdict/verdict/sqlgen` implementation (for testing). */
  readonly sqlGenModule?: SqlGenModule;
  /** Optional injectable `go` command runner (for testing). */
  readonly goRunner?: GoRunner;
}

const VALID_TARGETS: readonly TargetName[] = ["typescript", "sql", "catalog", "go"];

/** Runs unified code generation or drift checking for `verdict.gen.yaml`. */
export async function generate(options: GenerateOptions): Promise<void> {
  const targets = options.targets ?? [];
  const skip = options.skip ?? [];
  const check = options.check === true;
  const allowWarnings = options.allowWarnings === true;

  if (targets.length > 0 && skip.length > 0) {
    throw new Error("--target and --skip are mutually exclusive");
  }

  const configPath = resolve(options.configPath);
  const configDir = dirname(configPath);
  const cfg = await located(configPath, async () =>
    parseConfig(await readFile(configPath, "utf8")),
  );

  const configured: Record<TargetName, boolean> = {
    typescript: cfg.typescript.length > 0,
    sql: cfg.sql !== undefined,
    catalog: cfg.catalog.length > 0,
    go: cfg.hasGo,
  };

  const selected: Record<TargetName, boolean> = { ...configured };
  if (targets.length > 0) {
    for (const key of VALID_TARGETS) selected[key] = false;
    for (const raw of targets) {
      if (!VALID_TARGETS.includes(raw as TargetName)) {
        throw new Error(`Unsupported target "${raw}"`);
      }
      const key = raw as TargetName;
      if (!configured[key]) {
        throw new Error(`Target "${key}" is not configured in ${configPath}`);
      }
      selected[key] = true;
    }
  }
  for (const raw of skip) {
    if (!VALID_TARGETS.includes(raw as TargetName)) {
      throw new Error(`Unsupported target "${raw}"`);
    }
    selected[raw as TargetName] = false;
  }

  // Validate duplicate resolved output paths across targets up front
  const seenTsDirs = new Set<string>();
  for (const tsTarget of cfg.typescript) {
    const outDir = resolvePath(configDir, tsTarget.out);
    if (seenTsDirs.has(outDir)) {
      throw new Error(`Duplicate TypeScript output directory "${outDir}"`);
    }
    seenTsDirs.add(outDir);
  }
  const seenCatalogPaths = new Set<string>();
  for (const catOut of cfg.catalog) {
    const outPath = resolvePath(configDir, catOut);
    if (seenCatalogPaths.has(outPath)) {
      throw new Error(`Duplicate catalog output path "${outPath}"`);
    }
    seenCatalogPaths.add(outPath);
  }

  const policyPath = resolvePath(configDir, cfg.policy);
  const needsPolicy = selected.typescript || selected.sql || selected.catalog;
  const policySource = needsPolicy
    ? await located(policyPath, () => readFile(policyPath, "utf8"))
    : "";

  const files = new Map<string, string | undefined>();
  const catalogPaths = new Set<string>();

  const setOutput = (path: string, content: string) => {
    if (files.has(path)) {
      throw new Error(`${path}: multiple generated outputs use the same path`);
    }
    files.set(path, content);
  };

  const sqlGenModule =
    options.sqlGenModule ??
    (selected.typescript || selected.sql ? await loadSqlGenModule() : undefined);

  if (selected.typescript) {
    for (const tsTarget of cfg.typescript) {
      const plan = await located(policyPath, async () => buildCodegenPlan(tsTarget, policySource));
      const emitted = emitTypeScriptClient(plan, tsTarget, sqlGenModule?.formatSql);
      const outDir = resolvePath(configDir, tsTarget.out);
      const sqlDir = join(outDir, "sql");
      for (const sqlFile of emitted.sqlFiles) {
        setOutput(join(sqlDir, sqlFile.name), sqlFile.content);
      }
      setOutput(join(outDir, "templates.gen.ts"), emitted.templatesTs);
      setOutput(join(outDir, "verdict.gen.ts"), emitted.verdictTs);
      if (tsTarget.emit_test_fake) {
        setOutput(join(outDir, "fake.gen.ts"), emitTypeScriptFake(plan, tsTarget));
      }
      await collectStaleTsOutputs(outDir, files);
    }
  }

  if (selected.sql && cfg.sql) {
    await generateSqlTarget({
      configPath,
      policyPath,
      policySource,
      sqlConfig: cfg.sql,
      allowWarnings,
      onWarning: options.onWarning,
      sqlGenModule,
      files,
    });
  }

  if (selected.catalog) {
    const catalogJson = await located(policyPath, async () => renderCatalog(policySource));
    for (const catOut of cfg.catalog) {
      const outPath = resolvePath(configDir, catOut);
      catalogPaths.add(outPath);
      setOutput(outPath, catalogJson);
    }
  }

  if (files.size > 0) {
    await updateGeneratedFiles(files, check, catalogPaths);
  }

  if (selected.go) {
    runGoTarget(configPath, configDir, check, allowWarnings, options.goRunner);
  }
}

/** Delegates the "go" target to the external `go tool verdict-gen` and surfaces actionable failures. */
function runGoTarget(
  configPath: string,
  cwd: string,
  check: boolean,
  allowWarnings: boolean,
  runner?: GoRunner,
): void {
  const args = ["tool", "verdict-gen", "--target", "go", "--config", configPath];
  if (check) args.push("--check");
  if (allowWarnings) args.push("--allow-warnings");

  const exec: GoRunner =
    runner ??
    ((cmdArgs, execCwd) => {
      const result = spawnSync("go", [...cmdArgs], {
        cwd: execCwd,
        encoding: "utf8",
        maxBuffer: 64 * 1024 * 1024,
      });
      return {
        status: result.status,
        stderr: result.stderr ?? "",
        stdout: result.stdout ?? "",
        error: result.error as NodeJS.ErrnoException | undefined,
      };
    });

  const result = exec(args, cwd);
  if (result.error) {
    if (result.error.code === "ENOENT") {
      throw new Error(
        'Go toolchain ("go") was not found in PATH. Install Go to generate the "go" target, or re-run with --skip go.',
      );
    }
    throw new Error(`Failed to run go tool verdict-gen: ${result.error.message}`);
  }
  if (result.status !== 0) {
    const detail = (result.stderr || result.stdout).trim();
    throw new Error(
      detail
        ? `go tool verdict-gen failed (exit ${result.status ?? "unknown"}):\n${detail}`
        : `go tool verdict-gen failed with exit code ${result.status ?? "unknown"}`,
    );
  }
}

/** Renders the policy's mapped fact sources as a JSON catalog for runtime source construction. */
function renderCatalog(policySource: string): string {
  const sources = createFactSources(policySource, { sourceProvenance: true });
  return JSON.stringify(sources, null, 2) + "\n";
}

/** Validates that parsed JSON matches the Verdict source catalog array shape before overwriting. */
export function isValidCatalogJson(raw: string): boolean {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return false;
  }
  if (!Array.isArray(parsed)) return false;
  for (const item of parsed) {
    if (!item || typeof item !== "object" || Array.isArray(item)) return false;
    const entry = item as Record<string, unknown>;
    if (
      typeof entry.predicate !== "string" ||
      typeof entry.schema !== "string" ||
      typeof entry.table !== "string" ||
      !Array.isArray(entry.terms)
    ) {
      return false;
    }
    for (const term of entry.terms) {
      if (!term || typeof term !== "object" || Array.isArray(term)) return false;
      const t = term as Record<string, unknown>;
      if (
        typeof t.column !== "string" ||
        typeof t.physicalType !== "string" ||
        !t.type ||
        typeof t.type !== "object"
      ) {
        return false;
      }
    }
  }
  return true;
}

async function collectStaleTsOutputs(
  outDir: string,
  files: Map<string, string | undefined>,
): Promise<void> {
  // Stale fake.gen.ts when emit_test_fake toggled off
  const fakePath = join(outDir, "fake.gen.ts");
  if (!files.has(fakePath)) {
    const existingFake = await readExisting(fakePath);
    if (
      existingFake !== undefined &&
      existingFake.startsWith(TS_GENERATED_HEADER) &&
      existingFake.includes(TS_FAKE_MARKER)
    ) {
      files.set(fakePath, undefined);
    }
  }

  // Stale sql/*.gen.sql owned by this TS target (no -- Verdict config: marker)
  const sqlDir = join(outDir, "sql");
  let entries;
  try {
    entries = await readdir(sqlDir, { withFileTypes: true });
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return;
    throw error;
  }
  for (const entry of entries) {
    if (!entry.isFile() || !entry.name.endsWith(SQL_SUFFIX)) continue;
    const fullPath = join(sqlDir, entry.name);
    if (files.has(fullPath)) continue;
    const existingSql = await readExisting(fullPath);
    if (
      existingSql !== undefined &&
      existingSql.startsWith(SQL_GENERATED_HEADER) &&
      readSqlOwner(existingSql) === ""
    ) {
      files.set(fullPath, undefined);
    }
  }
}

/**
 * Commits generated outputs transactionally: in `--check` mode reports drift without
 * writing, otherwise refuses to clobber non-Verdict files and applies all changes or
 * restores previous content on failure.
 */
async function updateGeneratedFiles(
  files: ReadonlyMap<string, string | undefined>,
  check: boolean,
  catalogPaths: ReadonlySet<string>,
): Promise<void> {
  const sortedPaths = [...files.keys()].sort();
  const entries = await Promise.all(
    sortedPaths.map(async (path) => ({
      path,
      content: files.get(path),
      previous: await readExisting(path),
    })),
  );

  const differences = entries.filter(({ content, previous }) => content !== previous);

  for (const { path, content, previous } of differences) {
    if (path.endsWith(SQL_SUFFIX) && previous !== undefined && content !== undefined) {
      if (readSqlOwner(previous) !== readSqlOwner(content)) {
        throw new Error(`${path}: generated SQL is owned by a different target`);
      }
    }
  }

  if (check) {
    if (differences.length > 0) {
      throw new Error(
        differences
          .map(({ path }) => {
            const kind = catalogPaths.has(path)
              ? "catalog"
              : path.endsWith(SQL_SUFFIX)
                ? "SQL"
                : "TypeScript source";
            return `${path}: generated ${kind} differs or is missing`;
          })
          .join("\n"),
      );
    }
    return;
  }

  for (const { path, previous } of differences) {
    if (previous === undefined) continue;
    if (catalogPaths.has(path)) {
      if (!isValidCatalogJson(previous)) {
        throw new Error(`${path}: refusing to overwrite non-catalog JSON file`);
      }
    } else if (path.endsWith(SQL_SUFFIX)) {
      if (!previous.startsWith(SQL_GENERATED_HEADER)) {
        throw new Error(
          `${path}: refusing to overwrite a file without the Verdict generated header`,
        );
      }
    } else if (!previous.startsWith(TS_GENERATED_HEADER)) {
      throw new Error(`${path}: refusing to overwrite a file without the Verdict generated header`);
    }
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
      if (item.content === undefined) {
        await rename(item.path, item.temporary);
      } else {
        await rename(item.temporary, item.path);
      }
      item.replaced = true;
    }
  } catch (error) {
    for (const { path, content, previous, temporary, replaced } of [...pending].reverse()) {
      if (!replaced) continue;
      if (content === undefined) {
        await rename(temporary, path);
      } else if (previous === undefined) {
        await rm(path, { force: true });
      } else {
        await writeFile(temporary, previous, { flag: "wx" });
        await rename(temporary, path);
      }
    }
    throw error;
  } finally {
    await Promise.all(pending.map(({ temporary }) => rm(temporary, { force: true })));
  }
}

function resolvePath(base: string, target: string): string {
  return isAbsolute(target) ? resolve(target) : resolve(base, target);
}

async function readExisting(path: string): Promise<string | undefined> {
  try {
    return await readFile(path, "utf8");
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return undefined;
    throw error;
  }
}

async function located<T>(file: string, run: () => Promise<T>): Promise<T> {
  try {
    return await run();
  } catch (error) {
    throw new Error(`${file}: ${error instanceof Error ? error.message : String(error)}`, {
      cause: error,
    });
  }
}
