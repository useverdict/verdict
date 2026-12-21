import { describe, expect, it } from "vitest";
import {
  buildConformanceReport,
  formatWorkflowAnnotation,
  renderJobSummary,
  parseConformanceReport,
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
            failed,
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
    expect(renderConformanceComment(current, baseline)).toContain("+1 regressed, -11 resolved");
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
  expect(text).toContain("**+11 passed, -11 failed**");
  expect(text).toContain("**-11 (resolved)**");
});

it("shows failures without a baseline", () => {
  expect(renderConformanceComment(report(1, "old"))).toContain("Failing");
  expect(compareConformanceReports(report(1, "old"), null).status).toBe("failing-no-baseline");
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

it("classifies a partial fix as improved and an incomplete rerun as regressed", () => {
  const baseline = report(11, "old");
  const current = report(3, "old");
  expect(compareConformanceReports(current, baseline).status).toBe("improved");
  expect(renderConformanceComment(current, baseline)).toContain("**-8 (improved)**");
  baseline.suites[0].fatal = true;
  current.suites[0].completed = 19;
  expect(compareConformanceReports(current, baseline).status).toBe("regressed");
});

it("recomputes totals from normalized target scores", () => {
  const current = parseConformanceReport({
    ...report(3, "old"),
    totalFailed: 0,
    totalPassed: 999,
    signatures: {},
  });
  expect(current.totalFailed).toBe(3);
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
      r.suites[0].targets[0].failed = -1;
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
  expect(renderConformanceComment(skipped, baseline)).toContain("Regressed (-2 passed)");
  expect(renderConformanceComment(baseline, skipped)).toContain("Improved (+2 passed, 3 failing)");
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
  expect(failing).toContain("::error title=Conformance (smoke)%3A 1 failed::");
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
  expect(summary).toContain("Failing (1 failures)");
  expect(summary).toContain("20/20");
  expect(summary).toContain("Failure signature");
  expect(summary).toContain("abcdef1");
  expect(summary.length).toBeLessThanOrEqual(60000);
  expect(summary).toContain("\n```\n");
  expect(summary).toContain("</details>");
});
