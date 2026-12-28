import { spawnSync, execFileSync } from "node:child_process";
import { appendFileSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import {
  buildConformanceReport,
  summarizeBaseline,
  shouldFailConformance,
  formatWorkflowAnnotation,
  renderJobSummary,
} from "./conformance-report.mjs";

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const baseline = JSON.parse(readFileSync(join(repoRoot, "conformance-baseline.json"), "utf8"));
const mode = process.argv[2] ?? "smoke";
if (!["smoke", "full"].includes(mode)) throw new Error("Expected smoke or full mode");

const reportDir = process.env.CONFORMANCE_REPORT_DIR;
const outDir = process.env.CONFORMANCE_OUT_DIR ?? join(tmpdir(), "verdict-conformance-reproducers");
const bin = join(repoRoot, "node_modules", ".bin");
const conformance = process.env.VERDICT_CONFORMANCE_BIN ?? join(bin, "verdict-conformance");
const cliArgs = /\.[cm]?js$/.test(conformance) ? [conformance] : [];
const executable = cliArgs.length ? process.execPath : conformance;
const baselineArgs = [
  "--require-telemetry",
  "--manifest",
  "conformance-manifest.json",
  "--baseline",
  "conformance-baseline.json",
];
const worker = (name, flags = `--stdio --backend ${name}`) => [
  "--worker",
  `${name}=node ./test/conformance-worker/dist/cli.js ${flags}`,
];

function prNumber() {
  let eventNumber;
  if (process.env.GITHUB_EVENT_PATH) {
    try {
      eventNumber = JSON.parse(readFileSync(process.env.GITHUB_EVENT_PATH, "utf8")).pull_request
        ?.number;
    } catch {
      /* Fall back to the pull request ref. */
    }
  }
  return (
    Number(
      process.env.CONFORMANCE_PR_NUMBER ||
        eventNumber ||
        /^refs\/pull\/(\d+)\//.exec(process.env.GITHUB_REF ?? "")?.[1],
    ) || null
  );
}

function runSuite(id, label, requested, args, names, compileError) {
  console.log(`\n==> ${label} (${requested} requested)`);
  const start = performance.now();
  const initialCount = requested;
  const replay = args.includes("--replay-baseline") && id.startsWith("level");
  const aotBudget = id === "level2-pg" && !replay ? 2 : initialCount;
  const result = compileError
    ? { error: compileError }
    : spawnSync(executable, [...cliArgs, ...args, "--json"], {
        cwd: repoRoot,
        encoding: "utf8",
        maxBuffer: 256 * 1024 * 1024,
      });
  const diagnostics = [result.stderr, result.error?.message].filter(Boolean);
  let summary;
  try {
    if (result.error || result.signal) {
      throw new Error(result.error?.message ?? `Process terminated by ${result.signal}`);
    }
    summary = JSON.parse(result.stdout);
    if (summary.issues?.length) diagnostics.push(...summary.issues);
    if (replay && summary.requested > requested) requested = summary.requested;
    const requiresGates = id.startsWith("level") || id.startsWith("scenarios");
    const requiresAot = names.includes("postgres-aot-shared");
    const validAotCount =
      Number.isSafeInteger(summary.aotRequested) &&
      (replay ? summary.aotRequested >= aotBudget : summary.aotRequested === aotBudget);
    if (
      (requiresGates &&
        (!Array.isArray(summary.issues) || (summary.issues.length && !summary.fatal))) ||
      (requiresAot && !validAotCount) ||
      !Number.isSafeInteger(summary.completed) ||
      summary.completed < 0 ||
      summary.completed > requested ||
      typeof summary.fatal !== "boolean" ||
      (result.status !== 0 && !summary.fatal) ||
      (id !== "reproducers" &&
        (summary.requested !== requested ||
          !names.every((name) => {
            const score = summary.scores?.[name];
            return (
              score &&
              [score.passed, score.failed, score.skipped ?? 0].every(
                (n) => Number.isSafeInteger(n) && n >= 0,
              )
            );
          })))
    )
      throw new Error("Invalid campaign summary");
  } catch (error) {
    diagnostics.push(`Invalid or missing suite JSON: ${error.message}`);
    summary = {
      completed: 0,
      fatal: true,
      scores: Object.fromEntries(
        names.map((name) => [
          name,
          { passed: 0, failed: 1, signatures: { "suite-execution-failed": 1 } },
        ]),
      ),
    };
  }
  const targets = names.map((target) => {
    const score = summary.scores?.[target] ?? { passed: summary.completed, failed: 0 };
    return {
      target,
      suiteId: id,
      suiteLabel: label,
      requested,
      completed: summary.completed,
      passed: score.passed + (score.partial ?? 0),
      failed: score.failed,
      skipped: score.skipped ?? 0,
      signatures: score.signatures ?? {},
    };
  });
  const suite = {
    id,
    label,
    ...(id.startsWith("level") ? { replayedSeeds: requested - initialCount } : {}),
    requested,
    completed: summary.completed,
    elapsedMs: performance.now() - start,
    fatal: summary.fatal || !!result.error || !!result.signal,
    exitCode: result.status ?? 1,
    diagnostics,
    targets,
  };
  console.error(diagnostics.slice(0, 10).join("\n"));
  console.log(`${label}: ${suite.completed}/${requested} completed`);
  for (const t of targets)
    console.log(
      `  ${t.target}: ${t.passed} passed, ${t.failed} failed, ${t.skipped} skipped ${JSON.stringify(t.signatures)}`,
    );
  if (!summary.aotRequested) return [suite];
  const aotTargets = targets.filter((t) => t.target.startsWith("postgres-aot-"));
  suite.targets = targets.filter((t) => !aotTargets.includes(t));
  const count = summary.aotRequested;
  const aotId = id + "-aot";
  const aotLabel = label + " AOT";
  const completed = Math.min(...aotTargets.map((t) => t.passed + t.failed + t.skipped));
  return [
    suite,
    {
      ...suite,
      id: aotId,
      ...(id === "level2-pg" ? { replayedSeeds: count - aotBudget } : {}),
      label: aotLabel,
      requested: count,
      completed,
      targets: aotTargets.map((t) => ({
        ...t,
        suiteId: aotId,
        suiteLabel: aotLabel,
        requested: count,
        completed,
      })),
    },
  ];
}

function runPass(pass, compileError) {
  const start = performance.now();
  const full = pass === "full";
  const [l1, pg, sqlite, negative] = full ? [250, 250, 125, 500] : [25, 25, 25, 150];
  const gates = full ? [...baselineArgs, "--replay-baseline"] : baselineArgs;
  const pgTargets = [
    "postgres-mapped",
    "sqlgen-inline",
    "postgres-aot-specialized",
    "postgres-aot-shared",
  ];
  const pgWorkers = [
    ...worker("postgres-mapped"),
    ...worker("sqlgen-inline", "--inline-sql"),
    "--aot-worker",
    "postgres-aot=node ./test/conformance-worker/dist/cli.js --aot-batch",
  ];
  const campaign = (args, seeds) => [
    ...args,
    ...(args[0] === "negative" ? [] : gates),
    "--seeds",
    String(seeds),
    "--out-dir",
    outDir,
  ];
  const definitions = [
    [
      "reproducers",
      "TypeScript reproducers",
      7,
      [
        "reproducers",
        "--suite",
        "ts",
        ...worker("postgres-1to1"),
        ...worker("sqlite-split"),
        ...worker("postgres-mapped"),
        ...worker("sqlite-mapped"),
      ],
      ["ts-reproducers"],
    ],
    [
      "level1-pg",
      "Level 1 PostgreSQL",
      l1,
      campaign(["level1", "--dialect", "pg", ...worker("postgres-1to1")], l1),
      ["postgres-1to1"],
    ],
    [
      "level1-sqlite",
      "Level 1 SQLite",
      l1,
      campaign(["level1", "--dialect", "sqlite", ...worker("sqlite-split")], l1),
      ["sqlite-split"],
    ],
    [
      "level2-pg",
      "Level 2 PostgreSQL",
      pg,
      campaign(
        ["level2", "--dialect", "pg", ...pgWorkers, "--aot-seeds", full ? String(pg) : "2"],
        pg,
      ),
      pgTargets,
    ],
    [
      "level2-sqlite",
      "Level 2 SQLite",
      sqlite,
      campaign(["level2", "--dialect", "sqlite", ...worker("sqlite-mapped")], sqlite),
      ["sqlite-mapped"],
    ],
    [
      "scenarios-pg",
      "PostgreSQL scenarios",
      19,
      ["scenarios", "--dialect", "pg", ...pgWorkers, ...gates],
      pgTargets,
    ],
    [
      "scenarios-sqlite",
      "SQLite scenarios",
      19,
      ["scenarios", "--dialect", "sqlite", ...worker("sqlite-mapped"), ...gates],
      ["sqlite-mapped"],
    ],
    [
      "negative",
      "Negative strict",
      negative,
      campaign(["negative", "--strict", ...worker("ts-negative", "--negative-stdio")], negative),
      ["ts-negative"],
    ],
  ];
  const suites = [];
  for (const args of definitions) suites.push(...runSuite(...args, compileError));
  const report = buildConformanceReport({
    mode: pass,
    headSha: process.env.GITHUB_SHA,
    prNumber: prNumber(),
    elapsedMs: performance.now() - start,
    suites,
    ...summarizeBaseline(suites, baseline),
  });
  if (reportDir) {
    mkdirSync(reportDir, { recursive: true });
    writeFileSync(
      join(reportDir, `conformance-${pass}.json`),
      JSON.stringify(report, null, 2) + "\n",
    );
  }
  console.log(
    `\n${pass}: ${report.totalPassed} passed, ${report.totalFailed} failed, ${report.totalSkipped} skipped`,
  );
  return report;
}

let compileError;
try {
  execFileSync(join(bin, "tsc"), ["-p", "test/conformance-worker/tsconfig.json"], {
    cwd: repoRoot,
    stdio: "inherit",
  });
} catch (error) {
  compileError = error;
}
const passes = mode === "full" && reportDir ? ["smoke", "full"] : [mode];
const reports = [];
for (const pass of passes) reports.push(runPass(pass, compileError));
const primaryReport = reports.find((report) => report.mode === mode);
if (process.env.GITHUB_ACTIONS === "true" || process.env.CONFORMANCE_EMIT_ANNOTATIONS === "1")
  console.log(formatWorkflowAnnotation(primaryReport));
if (process.env.GITHUB_STEP_SUMMARY)
  appendFileSync(
    process.env.GITHUB_STEP_SUMMARY,
    renderJobSummary(primaryReport, { headSha: process.env.GITHUB_SHA }) + "\n",
    "utf8",
  );
if (reports.some(shouldFailConformance)) process.exitCode = 1;
