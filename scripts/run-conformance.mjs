import { spawnSync, execFileSync } from "node:child_process";
import { appendFileSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import {
  buildConformanceReport,
  shouldFailConformance,
  formatWorkflowAnnotation,
  renderJobSummary,
} from "./conformance-report.mjs";

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const mode = process.argv[2] ?? "smoke";
if (!["smoke", "full"].includes(mode)) throw new Error("Expected smoke or full mode");

const reportDir = process.env.CONFORMANCE_REPORT_DIR;
const outDir = process.env.CONFORMANCE_OUT_DIR ?? join(tmpdir(), "verdict-conformance-reproducers");
const bin = join(repoRoot, "node_modules", ".bin");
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
  const result = compileError
    ? { error: compileError }
    : spawnSync(join(bin, "verdict-conformance"), [...args, "--json"], {
        cwd: repoRoot,
        encoding: "utf8",
        maxBuffer: 16 * 1024 * 1024,
      });
  const diagnostics = [result.stderr, result.error?.message].filter(Boolean);
  let summary;
  try {
    if (result.error || result.signal) {
      throw new Error(result.error?.message ?? `Process terminated by ${result.signal}`);
    }
    summary = JSON.parse(result.stdout);
    if (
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
      passed: score.passed,
      failed: score.failed,
      skipped: score.skipped ?? 0,
      signatures: score.signatures ?? {},
    };
  });
  const suite = {
    id,
    label,
    requested,
    completed: summary.completed,
    elapsedMs: performance.now() - start,
    fatal: summary.fatal || !!result.error || !!result.signal,
    exitCode: result.status ?? 1,
    diagnostics,
    targets,
  };
  console.error(diagnostics.join("\n"));
  console.log(`${label}: ${suite.completed}/${requested} completed`);
  for (const t of targets)
    console.log(
      `  ${t.target}: ${t.passed} passed, ${t.failed} failed, ${t.skipped} skipped ${JSON.stringify(t.signatures)}`,
    );
  return suite;
}

function runPass(pass, compileError) {
  const start = performance.now();
  const [l1, pg, sqlite, negative] = pass === "full" ? [250, 250, 125, 500] : [25, 20, 15, 150];
  const campaign = (args, seeds) => [...args, "--seeds", String(seeds), "--out-dir", outDir];
  const suites = [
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
      "level1",
      "Level 1",
      l1,
      campaign(["level1", ...worker("sqlite-split"), ...worker("postgres-1to1")], l1),
      ["sqlite-split", "postgres-1to1"],
    ],
    [
      "level2-pg",
      "Level 2 PostgreSQL",
      pg,
      campaign(["level2", "--dialect", "pg", ...worker("postgres-mapped")], pg),
      ["postgres-mapped"],
    ],
    [
      "level2-sqlite",
      "Level 2 SQLite",
      sqlite,
      campaign(["level2", "--dialect", "sqlite", ...worker("sqlite-mapped")], sqlite),
      ["sqlite-mapped"],
    ],
    [
      "negative",
      "Negative strict",
      negative,
      campaign(["negative", "--strict", ...worker("ts-negative", "--negative-stdio")], negative),
      ["ts-negative"],
    ],
  ].map((args) => runSuite(...args, compileError));
  const report = buildConformanceReport({
    mode: pass,
    headSha: process.env.GITHUB_SHA,
    prNumber: prNumber(),
    elapsedMs: performance.now() - start,
    suites,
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
const reports = passes.map((pass) => runPass(pass, compileError));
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
