import { execFileSync, spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const mode = process.argv[2] ?? "smoke";

if (mode !== "smoke" && mode !== "full") {
  console.error(`Invalid mode "${mode}" (expected "smoke" or "full").`);
  process.exit(1);
}

const seeds =
  mode === "full"
    ? { level1: 250, level2Pg: 250, level2Sqlite: 125, negative: 500 }
    : { level1: 25, level2Pg: 20, level2Sqlite: 15, negative: 150 };

const tscBin = join(repoRoot, "node_modules", ".bin", "tsc");
const conformanceBin = join(repoRoot, "node_modules", ".bin", "verdict-conformance");
const workerEntry = "./test/conformance-worker/dist/cli.js";
const outDir = process.env.CONFORMANCE_OUT_DIR ?? join(tmpdir(), "verdict-conformance-reproducers");

if (!existsSync(conformanceBin)) {
  console.error(`Missing ${conformanceBin}. Run "pnpm install" first.`);
  process.exit(1);
}

const failedSuites = [];

function runRequired(command, args, label) {
  console.log(`\n==> ${label}`);
  execFileSync(command, args, {
    cwd: repoRoot,
    stdio: "inherit",
    env: process.env,
  });
}

function runSuite(command, args, label) {
  console.log(`\n==> ${label}`);
  const result = spawnSync(command, args, {
    cwd: repoRoot,
    stdio: "inherit",
    env: process.env,
  });
  if (result.error) {
    console.error(`Failed to run ${label}: ${result.error.message}`);
    failedSuites.push(label);
    return;
  }
  if (result.status !== 0 || result.signal !== null) {
    failedSuites.push(label);
  }
}

function workerSpec(name, flagArgs) {
  return `${name}=node ${workerEntry} ${flagArgs}`;
}

runRequired(tscBin, ["-p", "test/conformance-worker/tsconfig.json"], "Compile conformance worker");

runSuite(
  conformanceBin,
  [
    "reproducers",
    "--suite",
    "ts",
    "--worker",
    workerSpec("postgres-1to1", "--stdio --backend postgres-1to1"),
  ],
  "Replay TypeScript regression reproducers",
);

runSuite(
  conformanceBin,
  [
    "level1",
    "--strict",
    "--worker",
    workerSpec("sqlite-split", "--stdio --backend sqlite-split"),
    "--worker",
    workerSpec("postgres-1to1", "--stdio --backend postgres-1to1"),
    "--seeds",
    String(seeds.level1),
    "--out-dir",
    outDir,
  ],
  `Level 1 strict (${mode}: ${seeds.level1} seeds)`,
);

runSuite(
  conformanceBin,
  [
    "level2",
    "--strict",
    "--dialect",
    "pg",
    "--worker",
    workerSpec("postgres-mapped", "--stdio --backend postgres-mapped"),
    "--seeds",
    String(seeds.level2Pg),
    "--out-dir",
    outDir,
  ],
  `Level 2 PostgreSQL strict (${mode}: ${seeds.level2Pg} seeds)`,
);

runSuite(
  conformanceBin,
  [
    "level2",
    "--strict",
    "--dialect",
    "sqlite",
    "--worker",
    workerSpec("sqlite-mapped", "--stdio --backend sqlite-mapped"),
    "--seeds",
    String(seeds.level2Sqlite),
    "--out-dir",
    outDir,
  ],
  `Level 2 SQLite strict (${mode}: ${seeds.level2Sqlite} seeds)`,
);

runSuite(
  conformanceBin,
  [
    "negative",
    "--strict",
    "--worker",
    workerSpec("ts-negative", "--negative-stdio"),
    "--seeds",
    String(seeds.negative),
    "--out-dir",
    outDir,
  ],
  `Negative strict (${mode}: ${seeds.negative} seeds)`,
);

if (failedSuites.length > 0) {
  console.error(`\nConformance failed in ${failedSuites.length} suite(s):`);
  for (const label of failedSuites) {
    console.error(`  - ${label}`);
  }
  process.exit(1);
}
