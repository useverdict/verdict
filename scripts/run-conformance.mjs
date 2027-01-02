import { generateInvariantCases, replaySeeds, scenarios } from "@useverdict/conformance";
import { spawnSync, execFileSync } from "node:child_process";
import { appendFileSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { reconcileCampaign } from "../test/conformance-worker/campaigns.mjs";
import {
  classifySeeds,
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
  const aotBudget = args.includes("--aot-seeds")
    ? Number(args[args.indexOf("--aot-seeds") + 1])
    : initialCount;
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
    if (args[0].endsWith("fanout")) {
      const measurements = args.includes("sqlite") ? summary.steps : summary.actualRows;
      const ids = Object.keys(measurements);
      if (
        !Array.isArray(summary.issues) ||
        ids.length > requested ||
        (!summary.fatal && ids.length !== requested) ||
        ids.some(
          (key) =>
            !key.startsWith(names[0] + "/") ||
            !Number.isFinite(measurements[key]) ||
            measurements[key] < 0,
        )
      )
        throw new Error("Invalid fan-out measurements");
      const failed = ids.filter((id) =>
        summary.issues.some((issue) => issue.startsWith(id + " ")),
      ).length;
      const passed = ids.length - failed;
      console.log(JSON.stringify({ actualRows: summary.actualRows, steps: summary.steps }));
      summary.completed = requested;
      summary.requested = requested;
      summary.scores = { [names[0]]: { passed, failed: requested - passed } };
    }
    if (summary.issues?.length) diagnostics.push(...summary.issues);
    if (replay && summary.requested > requested) requested = summary.requested;
    const requiresGates = id.startsWith("level") || id.startsWith("scenarios");
    const requiresAot = names.includes("postgres-aot-shared");
    const validAotCount =
      Number.isSafeInteger(summary.aotRequested) &&
      (replay ? summary.aotRequested >= aotBudget : summary.aotRequested === aotBudget);
    if (
      (requiresGates && !Array.isArray(summary.issues)) ||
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
              [score.passed, score.failed, score.partial ?? 0, score.skipped ?? 0].every(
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
          { passed: 0, failed: 0, signatures: { "suite-execution-failed": 1 } },
        ]),
      ),
    };
  }
  const suiteName = id.startsWith("level1") ? "level1" : id.replace(/-inline$/, "");
  const scenarioIds = id.startsWith("scenarios")
    ? scenarios(id.split("-")[1]).map((b) => b.seed)
    : null;
  const targets = names.map((target) => {
    const score = summary.scores?.[target] ?? { passed: summary.completed, failed: 0 };
    const aot = target.startsWith("postgres-aot-");
    const budget = aot ? aotBudget : initialCount;
    const prefix = id.split("-")[0] + (aot ? "-aot" : "");
    const seeds = scenarioIds ?? Array.from({ length: budget }, (_, i) => prefix + "-" + i);
    const group = names.filter((name) => name.startsWith("postgres-aot-") === aot);
    const evaluated = new Set(replay ? replaySeeds(baseline, suiteName, group, seeds, aot) : seeds);
    const entries = baseline.filter((e) => e.suite === suiteName && e.target === target);
    const expected = aot ? summary.aotRequested : requested;
    if (summary.completed === requested && evaluated.size !== expected)
      throw new Error("Unexpected evaluated seed count for " + target);
    const counts =
      summary.completed !== requested || (aot && !summary.aotRequested)
        ? {
            passed: score.passed,
            partial: score.partial ?? 0,
            knownFailed: 0,
            newFailed: score.failed,
            skipped: score.skipped ?? 0,
          }
        : classifySeeds(score, target, evaluated, entries, summary.issues ?? []);
    return {
      target,
      suiteId: id,
      suiteLabel: label,
      requested,
      completed:
        counts.passed + counts.partial + counts.knownFailed + counts.newFailed + counts.skipped,
      ...counts,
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
    fatal: summary.fatal || !!summary.issues?.length || !!result.error || !!result.signal,
    exitCode: result.status ?? 1,
    diagnostics,
    targets,
  };
  console.error(diagnostics.slice(0, 10).join("\n"));
  console.log(`${label}: ${suite.completed}/${requested} completed`);
  for (const t of targets)
    console.log(
      `  ${t.target}: ${t.passed} passed, ${t.partial} partial, ${t.knownFailed} known failed, ${t.newFailed} new failed, ${t.skipped} skipped ${JSON.stringify(t.signatures)}`,
    );
  if (!summary.aotRequested) return [suite];
  const aotTargets = targets.filter((t) => t.target.startsWith("postgres-aot-"));
  suite.targets = targets.filter((t) => !aotTargets.includes(t));
  const count = summary.aotRequested;
  const aotId = suiteName + "-aot";
  const aotLabel = label + " AOT";
  const completed = Math.min(...aotTargets.map((t) => t.completed));
  return [
    suite,
    {
      ...suite,
      id: aotId,
      ...(id.startsWith("level2-pg") ? { replayedSeeds: count - aotBudget } : {}),
      label: aotLabel,
      requested: count,
      completed,
      targets: aotTargets.map((t) => ({
        ...t,
        suiteId: aotId,
        suiteLabel: aotLabel,
        requested: count,
      })),
    },
  ];
}

// Campaigns report individual failures instead of per-worker scores.
function runCampaign(id, label, requested, args, cases, compileError, target) {
  console.log("\n==> " + label + " (" + requested + " requested)");
  const start = performance.now();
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
    summary = JSON.parse(result.stdout);
    if (args[0] === "invariants") {
      if (
        summary.cases !== requested ||
        !Number.isSafeInteger(summary.passed) ||
        summary.passed < 0 ||
        summary.passed + summary.failures.length !== requested ||
        summary.fatal !== Boolean(summary.failures.length)
      )
        throw new Error("Invalid invariant result");
      summary.completed = summary.cases;
      summary.issues = summary.failures;
    }
    if (!Array.isArray(summary.issues) || result.status !== Number(summary.fatal))
      throw new Error("Invalid campaign result or exit status");
  } catch (error) {
    diagnostics.push(String(error));
    summary = { completed: 0, issues: [], fatal: true };
  }
  const scores = reconcileCampaign(id, requested, summary, baseline, cases, target);
  const fatal = scores.fatal || !!result.error || !!result.signal;
  const targets = scores.targets.map((target) => ({ ...target, suiteId: id, suiteLabel: label }));
  return {
    id,
    label,
    requested,
    completed: summary.completed,
    elapsedMs: performance.now() - start,
    exitCode: fatal ? 1 : 0,
    fatal,
    diagnostics: [...diagnostics, ...scores.diagnostics],
    targets,
  };
}

const selected = process.env.CONFORMANCE_SUITES?.split(",");
const enabled = (id) => !selected || selected.includes(id);
const frontendSeeds = 200;
const frontendCases =
  enabled("frontend-pg") || enabled("frontend-sqlite")
    ? (
        await import(
          cliArgs.length
            ? pathToFileURL(join(dirname(resolve(conformance)), "index.js")).href
            : "@useverdict/conformance"
        )
      ).frontendCases(frontendSeeds)
    : [];

function runPass(pass, compileError) {
  const start = performance.now();
  const full = pass === "full";
  const [l1, pg, sqlite, negative] = full ? [250, 250, 125, 500] : [25, 25, 25, 150];
  const gates = [
    ...baselineArgs,
    ...(full ? ["--replay-baseline"] : []),
    "--quality-gates",
    "--max-union-branches",
    "10",
    "--max-repeated-table-refs",
    "4",
    "--max-sql-bytes",
    "12000",
  ];
  const oracle = [
    "--sql-oracle",
    "blood",
    "--sql-oracle-release",
    "test/conformance-worker/verdict-blood-v0.0.10.json",
  ];
  const inlineTargets = ["sqlgen-inline", "postgres-aot-specialized", "postgres-aot-shared"];
  const inlineWorkers = [
    ...worker("sqlgen-inline", "--inline-sql"),
    "--aot-worker",
    "postgres-aot=node ./test/conformance-worker/dist/cli.js --aot-batch",
  ];
  const campaign = (args, seeds, prove = true) => [
    ...args,
    ...(args[0] === "level2" ? oracle : []),
    ...(args[0] === "negative" ? [] : gates),
    ...(prove && args[0] !== "negative" ? ["--include-prove"] : []),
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
      campaign(["level2", "--dialect", "pg", ...worker("postgres-mapped")], pg),
      ["postgres-mapped"],
    ],
    [
      "level2-pg-inline",
      "Level 2 PostgreSQL inline SQL",
      pg,
      // The CLI generates one operation batch for every worker in a campaign.
      // Keep the AOT checks on the same seeds without requesting proof methods.
      campaign(
        ["level2", "--dialect", "pg", ...inlineWorkers, "--aot-seeds", full ? String(pg) : "2"],
        pg,
        false,
      ),
      inlineTargets,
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
      [
        "scenarios",
        "--dialect",
        "pg",
        ...worker("postgres-mapped"),
        ...inlineWorkers,
        ...gates,
        ...oracle,
      ],
      ["postgres-mapped", ...inlineTargets],
    ],
    [
      "scenarios-sqlite",
      "SQLite scenarios",
      19,
      ["scenarios", "--dialect", "sqlite", ...worker("sqlite-mapped"), ...gates, ...oracle],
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
  definitions.push([
    "fanout",
    "PostgreSQL fan-out",
    8,
    ["fanout", ...worker("postgres-mapped"), "--rows", "5000", "--max-actual-rows", "50"],
    ["postgres-mapped"],
  ]);
  for (const [target, dialect, level] of [
    ["postgres-mapped", "pg", "2"],
    ["sqlite-mapped", "sqlite", "2"],
    ["postgres-1to1", "pg", "1"],
    ["sqlite-split", "sqlite", "1"],
  ]) {
    definitions.push([
      "prove-fanout-" + target,
      "Proof fan-out " + target,
      8,
      [
        "prove-fanout",
        ...worker(target),
        "--dialect",
        dialect,
        "--level",
        level,
        ...(dialect === "pg" ? ["--max-actual-rows", "5000"] : []),
      ],
      [target],
    ]);
  }
  const suites = [];
  for (const args of definitions) {
    if (enabled(args[0])) suites.push(...runSuite(...args, compileError));
  }
  for (const dialect of ["pg", "sqlite"]) {
    const id = "frontend-" + dialect;
    if (!enabled(id)) continue;
    const args = [
      "frontend",
      "--dialect",
      dialect,
      "--seeds",
      String(frontendSeeds),
      "--worker",
      "ts-lang=node ./test/conformance-worker/dist/frontend.js",
      "--syntax-only-worker",
      "ts-treesitter=node ./test/conformance-worker/dist/frontend.js --syntax-only-worker",
    ];
    suites.push(
      runCampaign(
        id,
        "Frontend " + dialect,
        frontendCases.length,
        args,
        frontendCases,
        compileError,
      ),
    );
  }
  const invariantSeeds = full ? 100 : 25;
  for (const [dialect, level, target] of [
    ["pg", 1, "postgres-1to1"],
    ["pg", 2, "postgres-mapped"],
    ["sqlite", 1, "sqlite-split"],
    ["sqlite", 2, "sqlite-mapped"],
  ]) {
    const id = "invariants-" + dialect + "-" + level;
    if (!enabled(id)) continue;
    const cases = generateInvariantCases({ dialect, level, seeds: invariantSeeds });
    const args = [
      "invariants",
      "--dialect",
      dialect,
      "--level",
      String(level),
      "--seeds",
      String(invariantSeeds),
      ...worker(target),
    ];
    suites.push(
      runCampaign(
        id,
        "Invariants " + dialect + " level " + level,
        cases.length,
        args,
        cases,
        compileError,
        target,
      ),
    );
  }
  const scriptSeeds = full ? 100 : 25;
  for (const id of ["scripts", "scripts-mutable-rules"]) {
    if (!enabled(id)) continue;
    const mutable = id === "scripts-mutable-rules";
    const args = [
      "scripts",
      "--seeds",
      String(scriptSeeds),
      "--worker",
      "vdrt=node ./test/conformance-worker/dist/scripts.js",
      "--out-dir",
      join(outDir, id),
      ...(mutable ? ["--allow-mutable-rules"] : []),
    ];
    suites.push(
      runCampaign(
        id,
        mutable ? "Scripts with mutable rules" : "Scripts",
        scriptSeeds,
        args,
        [],
        compileError,
      ),
    );
  }
  if (selected?.some((id) => !suites.some((suite) => suite.id === id)))
    throw new Error("Unknown conformance suite");
  const report = buildConformanceReport({
    mode: pass,
    headSha: process.env.GITHUB_SHA,
    prNumber: prNumber(),
    elapsedMs: performance.now() - start,
    suites,
    ...summarizeBaseline(
      suites,
      selected ? baseline.filter((entry) => enabled(entry.suite)) : baseline,
    ),
  });
  if (reportDir) {
    mkdirSync(reportDir, { recursive: true });
    writeFileSync(
      join(reportDir, `conformance-${pass}.json`),
      JSON.stringify(report, null, 2) + "\n",
    );
  }
  console.log(
    `\n${pass}: ${report.totalPassed} passed, ${report.totalPartial} partial, ${report.totalKnownFailed} known failed, ${report.totalNewFailed} new failed, ${report.totalSkipped} skipped`,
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
