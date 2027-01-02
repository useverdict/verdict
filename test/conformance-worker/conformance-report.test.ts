import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  buildConformanceReport,
  classifySeeds,
  summarizeBaseline,
  formatWorkflowAnnotation,
  renderJobSummary,
  parseConformanceReport,
  readArtifact,
  resolvePullRequest,
  upsertConformanceComment,
  COMMENT_MARKER,
  findBaseline,
  compareConformanceReports,
  renderConformanceComment,
  shouldFailConformance,
} from "../../scripts/conformance-report.mjs";

const report = (failed: number, signature: string) =>
  buildConformanceReport({
    mode: "smoke",
    elapsedMs: 1,
    suites: [
      {
        id: "s",
        label: "Suite",
        requested: 20,
        completed: 20,
        elapsedMs: 1,
        fatal: false,
        exitCode: 0,
        diagnostics: [],
        targets: [
          {
            target: "target",
            suiteId: "s",
            suiteLabel: "Suite",
            requested: 20,
            completed: 20,
            passed: 20 - failed,
            newFailed: failed,
            skipped: 0,
            signatures: failed ? { [signature]: failed } : {},
          },
        ],
      },
    ],
  });

describe("conformance report", () => {
  it("classifies simultaneous fixes and new failures as a regression", () => {
    const baseline = report(11, "old");
    const current = report(1, "new");
    expect(compareConformanceReports(current, baseline).status).toBe("regressed");
    expect(renderConformanceComment(current, baseline)).toContain("+1 new failed");
  });
  it("fails incomplete suites", () => {
    const current = report(0, "");
    current.suites[0].completed = 0;
    expect(shouldFailConformance(current)).toBe(true);
  });
});

it("shows resolved signatures and target count changes", () => {
  const text = renderConformanceComment(report(0, ""), report(11, "old"));
  expect(text).toContain("All passing");
  expect(text).toContain("**+11 passed, -11 new failed**");
  expect(text).toContain("**-11 (resolved)**");
});

it("shows failures without a baseline", () => {
  expect(renderConformanceComment(report(1, "old"))).toContain("Regressed (+1 new failed)");
  expect(compareConformanceReports(report(1, "old"), null).status).toBe("regressed");
});

it("bounds and sanitizes diagnostics and tables", () => {
  const current = report(1, "<img>|\n@everyone");
  current.suites[0].diagnostics = Array(100).fill("\n```\n</details>" + "x".repeat(1000));
  const text = renderConformanceComment(current);
  expect(text.length).toBeLessThanOrEqual(60000);
  expect(text).not.toContain("<img>");
  expect(text).not.toContain("@everyone");
  expect(text.match(/<\/details>/g)).toHaveLength(1);
  expect(text).toContain("pnpm test:conformance");
  expect(text).toContain("\n```\n");
});

it("rejects spoofed fork PR numbers and stale comment updates", async () => {
  const run = {
    head_sha: "expected",
    head_branch: "feature",
    head_repository: { id: 1 },
    pull_requests: [],
  };
  const current = report(1, "old");
  current.prNumber = 42;
  const pull = {
    number: 42,
    state: "open",
    head: { sha: "other", ref: "feature", repo: { id: 1 } },
    base: { ref: "main" },
  };
  const api = async (path: string) => (path.startsWith("/pulls?") ? [] : pull);
  expect(await resolvePullRequest(api, run, current)).toBeNull();
  expect(
    await upsertConformanceComment(
      async (path) => (path.includes("comments") ? [] : pull),
      pull,
      run,
      "body",
    ),
  ).toBe(false);
});

it("creates then updates the sticky bot comment for a verified fork PR", async () => {
  const run = {
    head_sha: "expected",
    head_branch: "feature",
    head_repository: { id: 1 },
    pull_requests: [],
  };
  const pull = {
    number: 42,
    state: "open",
    head: { sha: "expected", ref: "feature", repo: { id: 1 } },
    base: { ref: "main" },
  };
  const current = report(1, "old");
  current.prNumber = 42;
  const writes: string[] = [];
  let existing = false;
  const api = async (path: string, options?: { method: string; body: string }) => {
    if (options) {
      writes.push(options.method + " " + path);
      existing = true;
      return {};
    }
    if (path.includes("comments"))
      return existing
        ? [{ id: 123, user: { login: "github-actions[bot]" }, body: COMMENT_MARKER }]
        : [];
    return path.startsWith("/pulls?") ? [pull] : pull;
  };
  expect(await resolvePullRequest(api, run, current)).toEqual(pull);
  await upsertConformanceComment(api, pull, run, COMMENT_MARKER);
  await upsertConformanceComment(api, pull, run, COMMENT_MARKER);
  expect(writes).toEqual(["POST /issues/42/comments", "PATCH /issues/comments/123"]);
});

it("keeps remaining new failures blocking after a partial fix", () => {
  const baseline = report(11, "old");
  const current = report(3, "old");
  expect(compareConformanceReports(current, baseline).status).toBe("regressed");
  expect(renderConformanceComment(current, baseline)).toContain("**-8 (improved)**");
  baseline.suites[0].fatal = true;
  current.suites[0].completed = 19;
  expect(compareConformanceReports(current, baseline).status).toBe("regressed");
});

it("recomputes totals from normalized target scores", () => {
  const current = parseConformanceReport({
    ...report(3, "old"),
    totalNewFailed: 0,
    totalPassed: 999,
    signatures: {},
  });
  expect(current.totalNewFailed).toBe(3);
  expect(current.totalPassed).toBe(17);
  expect(current.signatures.old.count).toBe(3);
});

it("rejects spoofed, deleted, and ambiguous pull identities", async () => {
  const run = {
    head_sha: "expected",
    head_branch: "feature",
    head_repository: { id: 1 },
    pull_requests: [],
  };
  const pull = {
    number: 42,
    state: "open",
    head: { sha: "expected", ref: "feature", repo: { id: 1 } },
    base: { ref: "main" },
  };
  const current = report(1, "old");
  current.prNumber = 42;
  for (const bad of [
    { ...pull, head: { ...pull.head, ref: "other" } },
    { ...pull, head: { ...pull.head, repo: { id: 2 } } },
  ]) {
    expect(
      await resolvePullRequest(
        async (path) => (path.startsWith("/pulls?") ? [bad] : bad),
        run,
        current,
      ),
    ).toBeNull();
  }
  expect(
    await resolvePullRequest(async () => pull, { ...run, head_repository: null }, current),
  ).toBeNull();
  expect(
    await resolvePullRequest(
      async (path) => (path.startsWith("/pulls?") ? [pull, { ...pull, number: 43 }] : pull),
      run,
      current,
    ),
  ).toBeNull();
});

it("rejects invalid counts and inconsistent completion", () => {
  for (const mutate of [
    (r: ReturnType<typeof report>) => {
      r.suites[0].targets[0].newFailed = -1;
    },
    (r: ReturnType<typeof report>) => {
      r.suites[0].completed = 21;
    },
    (r: ReturnType<typeof report>) => {
      r.suites[0].targets[0].completed = 19;
    },
    (r: ReturnType<typeof report>) => {
      r.suites[0].targets[0].signatures.old = -1;
    },
  ]) {
    const r = report(3, "old");
    mutate(r);
    expect(() => parseConformanceReport(r)).toThrow("Invalid conformance report");
  }
});

it("describes passing and skipped seed transitions", () => {
  const baseline = report(3, "old");
  const skipped = report(3, "old");
  skipped.targets[0].passed -= 2;
  skipped.targets[0].skipped += 2;
  skipped.totalPassed -= 2;
  expect(renderConformanceComment(skipped, baseline)).toContain("-2 passed, +2 skipped");
  expect(renderConformanceComment(baseline, skipped)).toContain("+2 passed, -2 skipped");
});

it("bounds baseline artifact checks", async () => {
  const paths: string[] = [];
  const result = await findBaseline(
    async (path) => {
      paths.push(path);
      return path.includes("/runs?")
        ? { workflow_runs: Array.from({ length: 15 }, (_, id) => ({ id, conclusion: "success" })) }
        : { artifacts: [] };
    },
    "main",
    1,
  );
  expect(result).toBeNull();
  expect(paths).toHaveLength(11);
  expect(paths[0]).toContain("per_page=15&page=1");
});

it("formats safe workflow annotations for passing, failing, and incomplete runs", () => {
  expect(formatWorkflowAnnotation(report(0, ""))).toContain(
    "::notice title=Conformance (smoke)%3A All passing::20 passed",
  );
  const failing = formatWorkflowAnnotation(report(1, "bad%\n::error, x"));
  expect(failing).toContain("::error title=Conformance (smoke)%3A 1 new failed::");
  expect(failing).toContain("bad%25-::error, x (1)");
  expect(failing).not.toContain("\n");
  const incomplete = report(0, "");
  incomplete.suites[0].completed = 0;
  expect(formatWorkflowAnnotation(incomplete)).toContain("Incomplete or fatal suite");
});

it("renders bounded job summaries with target and failure details", () => {
  expect(renderJobSummary(report(0, ""))).toContain("All passing");
  const current = report(1, "bad|signature");
  current.suites[0].diagnostics = ["x".repeat(100000)];
  const summary = renderJobSummary(current, { headSha: "abcdef123456" });
  expect(summary).toContain("Regressed (+1 new failed)");
  expect(summary).toContain("20/20");
  expect(summary).toContain("Failure signature");
  expect(summary).toContain("abcdef1");
  expect(summary.length).toBeLessThanOrEqual(60000);
  expect(summary).toContain("\n```\n");
  expect(summary).toContain("</details>");
});

const smokeReport = (reproducerCount: number, includeCampaigns = false) => {
  const suite = (id: string, label: string, requested: number, names: string[]) => ({
    id,
    label,
    requested,
    completed: requested,
    elapsedMs: 1,
    fatal: false,
    exitCode: 0,
    diagnostics: [],
    targets: names.map((target) => ({
      target,
      suiteId: id,
      suiteLabel: label,
      requested,
      completed: requested,
      passed: requested,
      newFailed: 0,
      skipped: 0,
      signatures: {},
    })),
  });
  return buildConformanceReport({
    mode: "smoke",
    elapsedMs: 1,
    suites: [
      suite("reproducers", "TypeScript reproducers", reproducerCount, ["ts-reproducers"]),
      suite("level1-pg", "Level 1 PostgreSQL", 25, ["postgres-1to1"]),
      suite("level1-sqlite", "Level 1 SQLite", 25, ["sqlite-split"]),
      suite("level2-pg", "Level 2 PostgreSQL", 25, ["postgres-mapped"]),
      suite("level2-pg-inline", "Level 2 PostgreSQL inline SQL", 25, ["sqlgen-inline"]),
      suite("level2-pg-aot", "Level 2 PostgreSQL AOT", 2, [
        "postgres-aot-specialized",
        "postgres-aot-shared",
      ]),
      suite("level2-sqlite", "Level 2 SQLite", 25, ["sqlite-mapped"]),
      suite("scenarios-pg", "PostgreSQL scenarios", 19, ["postgres-mapped", "sqlgen-inline"]),
      suite("scenarios-pg-aot", "PostgreSQL scenarios AOT", 19, [
        "postgres-aot-specialized",
        "postgres-aot-shared",
      ]),
      suite("scenarios-sqlite", "SQLite scenarios", 19, ["sqlite-mapped"]),
      suite("fanout", "PostgreSQL fan-out", 8, ["postgres-mapped"]),
      ...["postgres-mapped", "sqlite-mapped", "postgres-1to1", "sqlite-split"].map((target) =>
        suite("prove-fanout-" + target, "Proof fan-out " + target, 8, [target]),
      ),
      suite("negative", "Negative strict", 150, ["ts-negative"]),
      ...(includeCampaigns
        ? [
            suite("frontend-pg", "Frontend pg", 289, ["ts-lang", "ts-treesitter"]),
            suite("frontend-sqlite", "Frontend sqlite", 289, ["ts-lang", "ts-treesitter"]),
            suite("scripts", "Scripts", 25, ["vdrt"]),
            suite("scripts-mutable-rules", "Scripts with mutable rules", 25, ["vdrt"]),
          ]
        : []),
    ],
  });
};

const zipSmokeReport = (data: ReturnType<typeof smokeReport>) => {
  const dir = mkdtempSync(join(tmpdir(), "conformance-report-test-"));
  try {
    const jsonPath = join(dir, "conformance-smoke.json");
    const zipPath = join(dir, "report.zip");
    writeFileSync(jsonPath, JSON.stringify(data));
    execFileSync("zip", ["-j", zipPath, jsonPath]);
    return readFileSync(zipPath);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
};

const makeApi = (bytes: Buffer) => async (path: string, options?: { binary?: boolean }) => {
  if (options?.binary) return bytes;
  if (path.includes("/artifacts?")) {
    return {
      artifacts: [
        {
          id: 7,
          name: "conformance-report",
          expired: false,
          size_in_bytes: bytes.length,
        },
      ],
    };
  }
  return null;
};

it("accepts 7-fixture and 1-fixture smoke reproducer artifacts while rejecting mismatched suite counts", async () => {
  const seven = smokeReport(7);
  const one = smokeReport(1);
  const two = smokeReport(2);
  const expanded = smokeReport(7);
  const aot = expanded.suites.find((s) => s.id === "level2-pg-aot")!;
  aot.requested = aot.completed = 25;
  for (const target of aot.targets) target.requested = target.completed = target.passed = 25;
  expect(await readArtifact(makeApi(zipSmokeReport(expanded)), 1)).toBeNull();
  const missing = smokeReport(7);
  missing.suites = missing.suites.filter((suite) => suite.id !== "scenarios-pg-aot");
  expect(await readArtifact(makeApi(zipSmokeReport(missing)), 1)).toBeNull();

  expect((await readArtifact(makeApi(zipSmokeReport(seven)), 1))?.suites[0].requested).toBe(7);
  expect((await readArtifact(makeApi(zipSmokeReport(one)), 1))?.suites[0].requested).toBe(1);
  expect(await readArtifact(makeApi(zipSmokeReport(two)), 1)).toBeNull();
});

it("finds a pre-0.7.0 baseline and accepts a complete 0.7.0 smoke artifact", async () => {
  const api = makeApi(zipSmokeReport(smokeReport(7)));
  const baseline = await findBaseline(
    async (path: string, options?: { binary?: boolean }) =>
      path.includes("/runs?")
        ? { workflow_runs: [{ id: 1, head_sha: "abc123" }] }
        : api(path, options),
    "main",
    1,
  );
  expect(baseline?.headSha).toBe("abc123");
  const current = smokeReport(7, true);
  expect(await readArtifact(makeApi(zipSmokeReport(current)), 1)).toEqual(current);
});

it("requires both invariant dialects and both levels in 0.8.0 smoke artifacts", async () => {
  const current = smokeReport(7, true);
  for (const [dialect, targets] of [
    ["pg", ["postgres-1to1", "postgres-mapped"]],
    ["sqlite", ["sqlite-split", "sqlite-mapped"]],
  ] as const) {
    for (const [index, target] of targets.entries()) {
      const id = "invariants-" + dialect + "-" + (index + 1);
      const suite = structuredClone(current.suites.find((s) => s.id === "scripts")!);
      Object.assign(suite, { id, label: id, requested: 55, completed: 55 });
      Object.assign(suite.targets[0], {
        suiteId: id,
        suiteLabel: id,
        target,
        requested: 55,
        completed: 55,
        passed: 55,
      });
      current.suites.push(suite);
    }
  }
  expect(await readArtifact(makeApi(zipSmokeReport(current)), 1)).toEqual(
    buildConformanceReport(current),
  );
  current.suites.pop();
  expect(await readArtifact(makeApi(zipSmokeReport(current)), 1)).toBeNull();
});

it("rejects incomplete or unknown campaign sets and mismatched campaign targets or counts", async () => {
  const partial = smokeReport(7, true);
  partial.suites.pop();
  const unknown = smokeReport(7, true);
  unknown.suites.push({ ...unknown.suites.at(-1)!, id: "extra" });
  const wrongTarget = smokeReport(7, true);
  wrongTarget.suites.find((s) => s.id === "frontend-pg")!.targets[1].target = "other";
  const wrongCount = smokeReport(7, true);
  const scripts = wrongCount.suites.find((s) => s.id === "scripts")!;
  scripts.requested = scripts.completed = 100;
  scripts.targets[0].requested = scripts.targets[0].completed = scripts.targets[0].passed = 100;
  for (const data of [partial, unknown, wrongTarget, wrongCount]) {
    expect(await readArtifact(makeApi(zipSmokeReport(data)), 1)).toBeNull();
  }
});

it("distinguishes repaired replays from lost coverage and new baseline entries", () => {
  const previous = report(0, "");
  const suite = previous.suites[0];
  const target = suite.targets[0];
  suite.requested = suite.completed = target.requested = target.completed = 30;
  target.passed = 28;
  target.skipped = 2;
  const withEntries = (count: number) =>
    parseConformanceReport({
      ...previous,
      totalKnownCheckFailures: count,
      knownCheckFailures: { cte: { targets: ["target"], count } },
      suites: [{ ...suite, targets: [{ ...target, knownCheckCount: count }] }],
    });
  const before = withEntries(72555);
  before.suites[0].replayedSeeds = 10;
  const after = report(0, "");
  after.suites[0].replayedSeeds = 0;
  expect(renderConformanceComment(after, before)).toContain(
    "All passing (-8 passed; 72555 known check failures fixed)",
  );
  expect(renderConformanceComment(withEntries(10), before)).toContain(
    "Improved (72545 known check failures fixed, 10 remaining)",
  );
  expect(renderConformanceComment(before, withEntries(10))).toContain(
    "Regressed (+72545 known check failures added)",
  );
  expect(renderConformanceComment(withEntries(10), before)).toContain(
    "-72545 known check failures",
  );
  expect(compareConformanceReports(after, report(0, "")).status).toBe("all-passing");
  expect(compareConformanceReports(after, previous).status).toBe("regressed");
  expect(renderConformanceComment(after, before)).toContain("Known check failures (full corpus)");
  expect(renderJobSummary(before)).toContain("30/30 | 28 | 0 | 0 | 0 | 2");
  before.suites[0].replayedSeeds = 9;
  expect(compareConformanceReports(after, before).status).toBe("regressed");
  expect(() => parseConformanceReport({ ...before, totalKnownCheckFailures: 1 })).toThrow();
});

it("attributes checks to the matching suite and target, including AOT", () => {
  const { suites } = smokeReport(7);
  const summary = summarizeBaseline(suites, [
    { suite: "level1", target: "sqlite-split", check_id: "req/cte" },
    { suite: "level2", target: "postgres-aot-shared", check_id: "error/EVALUATION_ERROR" },
    { suite: "scenarios-pg", target: "postgres-aot-shared", check_id: "req/cte" },
  ]);
  expect(Object.entries(summary.knownCheckFailures).map(([name, c]) => [name, c.count])).toEqual([
    ["cte", 2],
    ["error/EVALUATION_ERROR", 1],
  ]);
  expect(suites.filter((s) => s.targets.some((t) => t.knownCheckCount)).map((s) => s.id)).toEqual([
    "level1-sqlite",
    "level2-pg-aot",
    "scenarios-pg-aot",
  ]);
});

it("accepts separate target replay counts and rejects incomplete evaluations", () => {
  const raw = report(0, "");
  const target = raw.suites[0].targets[0];
  target.requested = target.completed = target.passed = 25;
  expect(shouldFailConformance(parseConformanceReport(raw))).toBe(false);
  target.completed = target.passed = 24;
  expect(shouldFailConformance(parseConformanceReport(raw))).toBe(true);
});

it("counts distinct evaluated waivers and gives new issues priority", () => {
  const entries = [
    ["level1-0", "error/UNSUPPORTED_CAPABILITY"],
    ["level1-1", "req/cte"],
    ["level1-1", "req/native"],
    ["level1-2", "req/cte"],
    ["level1-3", "skip-budget"],
    ["level1-9", "req/cte"],
  ].map(([seed_or_scenario, check_id]) => ({
    target: "sdk",
    suite: "level1",
    seed_or_scenario,
    check_id,
  }));
  const result = classifySeeds(
    { passed: 1, partial: 1, failed: 1, skipped: 2 },
    "sdk",
    new Set(["level1-0", "level1-1", "level1-2", "level1-3", "level1-4"]),
    entries,
    ["sdk level1-2 req/native failed"],
  );
  const expected = { passed: 0, partial: 1, knownFailed: 2, newFailed: 1, skipped: 1 };
  expect(result).toEqual(expected);
});

it("distinguishes seed repairs from checks fixed outside the smoke sample", () => {
  const before = report(0, "");
  const target = before.targets[0];
  target.passed = 0;
  target.knownFailed = 20;
  target.knownCheckCount = 42;
  const previous = parseConformanceReport({
    ...before,
    totalKnownCheckFailures: 42,
    knownCheckFailures: { cte: { targets: ["target"], count: 42 } },
  });
  const text = renderConformanceComment(report(0, ""), previous);
  expect(text).toContain(
    "All passing (+20 passed, -20 known failed; 42 known check failures fixed)",
  );
  expect(text).toContain("**+20 passed, -20 known failed**");
  expect(text).toContain("| cte | target | 42 | 0 | **-42 fixed** |");
  expect(shouldFailConformance(previous)).toBe(false);
});

it("reconciles script reproducers by seed and limits stale checks to the evaluated budget", async () => {
  const { reconcileCampaign } = await import("./campaigns.mjs");
  const baseline = [0, 24, 25, 99].map((i) => ({
    target: "vdrt",
    suite: "scripts",
    seed_or_scenario: "scripts" + i,
    check_id: "script-unsupported-tag",
  }));
  const issues = [0, 24].map(
    (i) => "vdrt Error: LexError: Unexpected character: '#' /tmp/a b/script-" + i + "-vdrt.json",
  );
  const smoke = reconcileCampaign("scripts", 25, { completed: 25, issues, fatal: true }, baseline);
  expect(smoke.fatal).toBe(false);
  expect(smoke.targets[0]).toMatchObject({ knownFailed: 2, newFailed: 0, passed: 23 });
  const repaired = reconcileCampaign(
    "scripts",
    25,
    { completed: 25, issues: [], fatal: false },
    baseline,
  );
  expect(repaired.fatal).toBe(true);
  expect(repaired.targets[0]).toMatchObject({ knownFailed: 0, newFailed: 0, passed: 25 });
  const changed = [issues[0].replace("LexError", "TypeError"), issues[1]];
  const regression = reconcileCampaign(
    "scripts",
    25,
    { completed: 25, issues: changed, fatal: true },
    baseline,
  );
  expect(regression.fatal).toBe(true);
  expect(regression.targets[0]).toMatchObject({ knownFailed: 1, newFailed: 1 });
  const full = reconcileCampaign("scripts", 100, { completed: 100, issues, fatal: true }, baseline);
  expect(full.fatal).toBe(true);
  expect(full.diagnostics.join("\n")).toContain("scripts99");
});

it("distinguishes frontend acceptance failures from metadata changes and unrecognized issues", async () => {
  const { reconcileCampaign } = await import("./campaigns.mjs");
  const cases = [{ name: "one", syntaxOnlyCheck: true }, { name: "two" }];
  const baseline = [
    {
      target: "ts-lang",
      suite: "frontend-pg",
      seed_or_scenario: "one",
      check_id: "frontend-acceptance",
    },
  ];
  const issues = ['ts-lang one: {"expected":{"accepted":true},"actual":{"accepted":true}}'];
  const result = reconcileCampaign(
    "frontend-pg",
    2,
    { completed: 2, issues, fatal: true },
    baseline,
    cases,
  );
  expect(result.fatal).toBe(true);
  expect(result.targets[0]).toMatchObject({ knownFailed: 0, newFailed: 1 });
  expect(result.targets[1]).toMatchObject({ passed: 1, skipped: 1 });
  expect(
    reconcileCampaign(
      "frontend-pg",
      2,
      { completed: 2, issues: ["oracle error"], fatal: true },
      [],
      cases,
    ).fatal,
  ).toBe(true);
});

it("matches invariant failures by worker, seed, request, invariant state and reason", async () => {
  const { reconcileCampaign } = await import("./campaigns.mjs");
  const suite = "invariants-pg-1";
  const target = "postgres-1to1";
  const seed = "invariant-1-showcase-valid";
  const issue = {
    worker: target,
    seed,
    failure: { request: "active", holds: true, reason: "Invalid result authorization" },
  };
  const baseline = [
    {
      suite,
      target,
      seed_or_scenario: seed,
      check_id: "invariant/active/true/Invalid result authorization",
    },
  ];
  const reconcile = (issues: unknown[]) =>
    reconcileCampaign(
      suite,
      1,
      { completed: 1, fatal: !!issues.length, issues },
      baseline,
      [{ seed }],
      target,
    );
  expect(reconcile([issue])).toMatchObject({
    fatal: false,
    targets: [{ knownFailed: 1, newFailed: 0 }],
  });
  expect(reconcile([{ ...issue, failure: { ...issue.failure, holds: false } }]).fatal).toBe(true);
  expect(reconcile([]).fatal).toBe(true);
  expect(reconcile([issue, issue]).fatal).toBe(true);
});
