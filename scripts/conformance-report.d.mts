export const COMMENT_MARKER: string;
export const MAX_COMMENT_LENGTH: number;
export type Target = {
  target: string;
  baselineEntries: number;
  suiteId: string;
  suiteLabel: string;
  requested: number;
  completed: number;
  passed: number;
  failed: number;
  skipped: number;
  signatures: Record<string, number>;
};
export type Suite = {
  id: string;
  replayedSeeds?: number;
  label: string;
  requested: number;
  completed: number;
  elapsedMs: number;
  fatal: boolean;
  exitCode: number;
  diagnostics: string[];
  targets: Target[];
};
export type Baseline = {
  totalBaselineEntries: number;
  baselineChecks: { category: string; targets: string[]; entries: number }[];
};
export function summarizeBaseline(
  suites: ReportInput["suites"],
  entries: { suite: string; target: string; check_id: string }[],
): Baseline;
export type ReportInput = Partial<Baseline> & {
  mode: "smoke" | "full";
  headSha?: string | null;
  prNumber?: number | null;
  elapsedMs: number;
  suites: (Omit<Suite, "targets"> & {
    targets: (Omit<Target, "baselineEntries"> & { baselineEntries?: number })[];
  })[];
};
export type Report = ReportInput &
  Baseline & {
    suites: Suite[];
    schemaVersion: 1;
    headSha: string | null;
    prNumber: number | null;
    fatal: boolean;
    targets: Target[];
    totalPassed: number;
    totalFailed: number;
    totalSkipped: number;
    signatures: Record<string, { count: number; targets: string[] }>;
  };
export function parseConformanceReport(raw: unknown): Report;
export function buildConformanceReport(input: ReportInput): Report;
export function formatWorkflowAnnotation(report: Report): string;
export function renderJobSummary(report: Report, context?: { headSha?: string | null }): string;
export function shouldFailConformance(report: Report): boolean;
export function compareConformanceReports(
  current: Report,
  baseline?: Report | null,
): {
  targetDeltas: {
    target: string;
    suiteLabel?: string;
    current: Target | null;
    baseline: Target | null;
    baselineEntriesDelta: number | null;
    passedDelta: number | null;
    failedDelta: number | null;
    skippedDelta: number | null;
  }[];
  signatureDeltas: {
    signature: string;
    targets: string[];
    baselineCount: number | null;
    currentCount: number;
    delta: number | null;
    state: "active" | "new" | "resolved" | "regressed" | "improved" | "unchanged";
  }[];
  baselineEntriesDelta: number | null;
  regressedFailureCount: number;
  resolvedFailureCount: number;
  status: "regressed" | "improved" | "all-passing" | "unchanged-failing" | "failing-no-baseline";
};
export function renderConformanceComment(
  current: Report,
  baseline?: Report | null,
  context?: { baseRef?: string; headSha?: string; runUrl?: string },
): string;
export type Pull = {
  number: number;
  state: string;
  head: { sha: string; ref: string; repo: { id: number } | null };
  base: { ref: string };
};
export type Run = {
  head_sha: string;
  head_branch: string;
  head_repository: { id: number } | null;
  pull_requests?: { number: number }[];
};
export type Api = (path: string, options?: { method: string; body: string }) => Promise<unknown>;
export function resolvePullRequest(api: Api, run: Run, report: Report): Promise<Pull | null>;
export function upsertConformanceComment(
  api: Api,
  pull: Pull,
  run: Run,
  body: string,
): Promise<boolean>;

export function readArtifact(
  api: (path: string, options?: { binary?: boolean }) => Promise<unknown>,
  runId: number,
): Promise<Report | null>;

export function findBaseline(api: Api, ref: string, workflowId: number): Promise<Report | null>;
