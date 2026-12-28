import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

export const COMMENT_MARKER = "<!-- verdict-conformance-report -->";
export const MAX_COMMENT_LENGTH = 60000;

/** Normalize an untrusted conformance artifact and recompute its totals. */
export function parseConformanceReport(raw) {
  const value = typeof raw === "string" ? JSON.parse(raw) : raw;
  if (
    !value ||
    value.schemaVersion !== 1 ||
    !["smoke", "full"].includes(value.mode) ||
    !Array.isArray(value.suites) ||
    !value.suites.length
  )
    throw new Error("Invalid conformance report");
  const number = (n) => {
    if (!Number.isSafeInteger(n) || n < 0 || n > 1000000)
      throw new Error("Invalid conformance report");
    return n;
  };
  for (const s of value.suites) {
    if (
      number(s?.requested) < 1 ||
      (s.replayedSeeds !== undefined && number(s.replayedSeeds) >= s.requested) ||
      number(s?.completed) > s.requested ||
      (s?.exitCode !== undefined && !Number.isSafeInteger(s.exitCode)) ||
      !Array.isArray(s?.targets) ||
      !s.targets.length
    )
      throw new Error("Invalid conformance report");
    for (const t of s.targets) {
      if (value.totalBaselineEntries !== undefined && t?.baselineEntries === undefined)
        throw new Error("Invalid conformance report");
      if (
        typeof t?.target !== "string" ||
        !t.target.trim() ||
        number(t.requested) < 1 ||
        number(t.completed) > t.requested ||
        (t.requested === s.requested && t.completed !== s.completed) ||
        number(t.passed) + number(t.failed) + number(t.skipped) > t.requested
      )
        throw new Error("Invalid conformance report");
      if (
        t.signatures !== undefined &&
        (!t.signatures ||
          typeof t.signatures !== "object" ||
          Array.isArray(t.signatures) ||
          ![Object.prototype, null].includes(Object.getPrototypeOf(t.signatures)))
      )
        throw new Error("Invalid conformance report");
      for (const [k, v] of Object.entries(t.signatures ?? {}))
        if (!k.trim() || !Number.isSafeInteger(v) || v <= 0 || v > 1000000)
          throw new Error("Invalid conformance report");
    }
  }
  const suites = (Array.isArray(value.suites) ? value.suites : []).map((s) => ({
    id: String(s?.id ?? ""),
    label: String(s?.label ?? ""),
    requested: number(s?.requested),
    ...(s.replayedSeeds === undefined ? {} : { replayedSeeds: number(s.replayedSeeds) }),
    completed: number(s?.completed),
    elapsedMs: Number.isFinite(s?.elapsedMs) && s.elapsedMs >= 0 ? s.elapsedMs : 0,
    fatal: Boolean(s?.fatal),
    exitCode: Number.isSafeInteger(s?.exitCode) ? s.exitCode : 0,
    diagnostics: (Array.isArray(s?.diagnostics) ? s.diagnostics : [])
      .filter((x) => typeof x === "string")
      .flatMap((x) => x.split("\n"))
      .map((x) => x.trim().slice(0, 1000))
      .filter(Boolean)
      .slice(0, 50),
    targets: (Array.isArray(s?.targets) ? s.targets : []).map((t) => ({
      target: String(t?.target ?? ""),
      suiteId: String(t?.suiteId ?? ""),
      suiteLabel: String(t?.suiteLabel ?? ""),
      requested: number(t?.requested),
      completed: number(t?.completed),
      passed: number(t?.passed),
      failed: number(t?.failed),
      skipped: number(t?.skipped),
      baselineEntries: number(t.baselineEntries === undefined ? 0 : t.baselineEntries),
      signatures: Object.fromEntries(
        Object.entries(
          t?.signatures && typeof t.signatures === "object" ? t.signatures : {},
        ).filter(([k, v]) => k.trim() && Number.isSafeInteger(v) && v > 0),
      ),
    })),
  }));
  const targets = suites.flatMap((s) => s.targets);
  if (new Set(targets.map((t) => JSON.stringify([t.suiteId, t.target]))).size !== targets.length)
    throw new Error("Invalid conformance report");
  const totalBaselineEntries = targets.reduce((n, t) => n + t.baselineEntries, 0);
  const categories = new Set();
  const invalid = () => {
    throw new Error("Invalid conformance report");
  };
  const legacy =
    value.baselineChecks === undefined &&
    value.totalBaselineEntries === undefined &&
    !totalBaselineEntries;

  if (
    !legacy &&
    (!Array.isArray(value.baselineChecks) ||
      number(value.totalBaselineEntries) !== totalBaselineEntries)
  )
    invalid();
  const baselineChecks = (legacy ? [] : value.baselineChecks).map((check) => {
    if (
      typeof check?.category !== "string" ||
      !check.category.trim() ||
      categories.has(check.category) ||
      !Array.isArray(check.targets) ||
      !check.targets.length ||
      !number(check.entries) ||
      new Set(check.targets).size !== check.targets.length ||
      check.targets.some((name) => !targets.some((t) => t.target === name && t.baselineEntries > 0))
    )
      invalid();
    categories.add(check.category);
    return { category: check.category, targets: check.targets, entries: check.entries };
  });
  if (
    baselineChecks.reduce((n, c) => n + c.entries, 0) !== totalBaselineEntries ||
    targets.some(
      (t) => t.baselineEntries && !baselineChecks.some((c) => c.targets.includes(t.target)),
    )
  )
    invalid();
  const signatures = Object.create(null);
  for (const t of targets)
    for (const [key, count] of Object.entries(t.signatures)) {
      signatures[key] ??= { count: 0, targets: [] };
      signatures[key].count += count;
      if (!signatures[key].targets.includes(t.target)) signatures[key].targets.push(t.target);
    }
  return {
    schemaVersion: 1,
    mode: value.mode,
    headSha:
      typeof value.headSha === "string" && /^[a-f\d]{1,40}$/i.test(value.headSha)
        ? value.headSha
        : null,
    prNumber: Number.isSafeInteger(value.prNumber) && value.prNumber > 0 ? value.prNumber : null,
    elapsedMs: Number.isFinite(value.elapsedMs) && value.elapsedMs >= 0 ? value.elapsedMs : 0,
    fatal:
      Boolean(value.fatal) ||
      suites.some(
        (s) =>
          s.fatal ||
          s.exitCode !== 0 ||
          s.completed < s.requested ||
          !s.targets.length ||
          s.targets.some(
            (t) => t.completed < t.requested || t.passed + t.failed + t.skipped !== t.completed,
          ),
      ),
    suites,
    targets,
    totalBaselineEntries,
    baselineChecks,
    ...(legacy ? { legacyBaseline: true } : {}),
    totalPassed: targets.reduce((n, t) => n + t.passed, 0),
    totalFailed: targets.reduce((n, t) => n + t.failed, 0),
    totalSkipped: targets.reduce((n, t) => n + t.skipped, 0),
    signatures,
  };
}
/** Attribute each check to its campaign and target, including separate AOT campaigns. */
export function summarizeBaseline(suites, entries) {
  const rows = new Map();
  const replays = new Map();
  for (const suite of suites) {
    for (const row of suite.targets) {
      row.baselineEntries = 0;
      const id = suite.id.replace(/-aot$/, "");
      for (const name of new Set([id, id.split("-")[0]])) {
        rows.set(JSON.stringify([name, row.target]), row);
      }
    }
  }
  const checks = new Map();
  for (const entry of entries) {
    const row = rows.get(JSON.stringify([entry.suite, entry.target]));
    if (!row) throw new Error("Unknown baseline target: " + entry.suite + "/" + entry.target);
    row.baselineEntries++;
    if (entry.seed_or_scenario && row.suiteId.startsWith("level")) {
      const seeds = replays.get(row.suiteId) ?? new Set();
      seeds.add(entry.seed_or_scenario);
      replays.set(row.suiteId, seeds);
    }
    const parts = entry.check_id.split("/");
    const last = parts.at(-1);
    const category = parts.at(-2) === "error" ? "error/" + last : last;
    if (!checks.has(category)) checks.set(category, { category, targets: new Set(), entries: 0 });
    const check = checks.get(category);
    check.targets.add(row.target);
    check.entries++;
  }
  for (const suite of suites) {
    if (suite.seedBudget === undefined) continue;
    const seeds = replays.get(suite.id) ?? new Set();
    suite.replayedSeeds = [...seeds].filter(
      (seed) => Number(seed.split("-").at(-1)) >= suite.seedBudget,
    ).length;
  }
  return {
    totalBaselineEntries: entries.length,
    baselineChecks: [...checks.values()]
      .map((c) => ({ ...c, targets: [...c.targets].sort() }))
      .sort((a, b) => b.entries - a.entries || a.category.localeCompare(b.category)),
  };
}

/** Construct a normalized report. */
export function buildConformanceReport({
  mode,
  headSha = null,
  prNumber = null,
  elapsedMs,
  suites,
  totalBaselineEntries = 0,
  baselineChecks = [],
}) {
  return parseConformanceReport({
    schemaVersion: 1,
    mode,
    headSha,
    prNumber,
    elapsedMs,
    totalBaselineEntries,
    baselineChecks,
    fatal: false,
    suites: suites.map((s) => ({
      ...s,
      targets: s.targets.map((t) => ({ baselineEntries: 0, ...t })),
    })),
  });
}
/** Determine whether a report must fail CI. */
export function shouldFailConformance(report) {
  return (
    report.fatal ||
    report.totalFailed > 0 ||
    report.suites.some((s) => s.exitCode !== 0 || s.fatal || s.completed < s.requested)
  );
}
/** A campaign replays the union of its targets’ baseline seeds. */
function repairedReplay(delta, current, baseline) {
  const { current: c, baseline: b } = delta;
  if (
    !c ||
    !b ||
    current.mode !== "smoke" ||
    baseline.mode !== "smoke" ||
    c.requested >= b.requested ||
    c.completed !== c.requested ||
    delta.failedDelta > 0 ||
    delta.baselineEntriesDelta === null ||
    delta.baselineEntriesDelta > 0 ||
    c.requested - c.passed > b.requested - b.passed
  )
    return false;
  const replayCount = (report) => report.suites.find((s) => s.id === c.suiteId)?.replayedSeeds;
  const previous = replayCount(baseline);
  const next = replayCount(current);
  if (previous !== undefined && next !== undefined)
    return previous - next === b.requested - c.requested && previous > next;
  const count = (report) =>
    report.targets
      .filter((t) => t.suiteId === c.suiteId)
      .reduce((sum, t) => sum + t.baselineEntries, 0);
  return count(baseline) - count(current) >= b.requested - c.requested;
}

/** Compare targets and failure signatures against a baseline. */
export function compareConformanceReports(current, baseline) {
  const hasCounts = baseline && !baseline.legacyBaseline && !current.legacyBaseline;
  const key = (t) => JSON.stringify([t.suiteId, t.target]);
  const names = [...new Set([...current.targets.map(key), ...(baseline?.targets ?? []).map(key)])];
  const targetDeltas = names.map((id) => {
    const c = current.targets.find((t) => key(t) === id) ?? null;
    const b = baseline?.targets.find((t) => key(t) === id) ?? null;
    const delta = {
      target: (c ?? b).target,
      baselineEntriesDelta: hasCounts
        ? (c?.baselineEntries ?? 0) - (b?.baselineEntries ?? 0)
        : null,
      suiteLabel: c?.suiteLabel ?? b?.suiteLabel,
      current: c,
      baseline: b,
      passedDelta: baseline ? (c?.passed ?? 0) - (b?.passed ?? 0) : null,
      failedDelta: baseline ? (c?.failed ?? 0) - (b?.failed ?? 0) : null,
      skippedDelta: baseline ? (c?.skipped ?? 0) - (b?.skipped ?? 0) : null,
    };
    return { ...delta, repairedReplay: baseline && repairedReplay(delta, current, baseline) };
  });
  const keys = new Set([
    ...Object.keys(current.signatures),
    ...Object.keys(baseline?.signatures ?? {}),
  ]);
  const signatureDeltas = [...keys]
    .map((signature) => {
      const c = current.signatures[signature]?.count ?? 0;
      const b = baseline?.signatures[signature]?.count ?? 0;
      return {
        signature,
        targets: [
          ...new Set([
            ...(current.signatures[signature]?.targets ?? []),
            ...(baseline?.signatures[signature]?.targets ?? []),
          ]),
        ],
        baselineCount: baseline ? b : null,
        currentCount: c,
        delta: baseline ? c - b : null,
        state: !baseline
          ? "active"
          : !b
            ? "new"
            : !c
              ? "resolved"
              : c > b
                ? "regressed"
                : c < b
                  ? "improved"
                  : "unchanged",
      };
    })
    .sort(
      (a, b) =>
        b.currentCount - a.currentCount ||
        (b.baselineCount ?? 0) - (a.baselineCount ?? 0) ||
        a.signature.localeCompare(b.signature),
    );
  const targetSignatureDeltas = targetDeltas.flatMap(({ current, baseline: previous }) => {
    const before = new Map(Object.entries(previous?.signatures ?? {}));
    const after = new Map(Object.entries(current?.signatures ?? {}));
    return [...new Set([...before.keys(), ...after.keys()])].map(
      (key) => (after.get(key) ?? 0) - (before.get(key) ?? 0),
    );
  });
  const regressedFailureCount = baseline
    ? Math.max(
        targetSignatureDeltas.reduce((n, delta) => n + Math.max(0, delta), 0),
        targetDeltas.reduce((n, t) => n + Math.max(0, t.failedDelta ?? 0), 0),
      )
    : 0;
  const resolvedFailureCount = baseline
    ? Math.max(
        targetSignatureDeltas.reduce((n, delta) => n + Math.max(0, -delta), 0),
        targetDeltas.reduce((n, t) => n + Math.max(0, -(t.failedDelta ?? 0)), 0),
      )
    : 0;
  const baselineEntriesDelta = hasCounts
    ? current.totalBaselineEntries - baseline.totalBaselineEntries
    : null;
  const regressed =
    baseline &&
    (baselineEntriesDelta > 0 ||
      regressedFailureCount > 0 ||
      targetDeltas.some(
        (t) =>
          (t.passedDelta < 0 && !t.repairedReplay) ||
          !t.current ||
          t.current.completed < t.current.requested ||
          (t.baseline && t.current.completed < t.baseline.completed && !t.repairedReplay),
      ) ||
      current.fatal ||
      current.suites.some((s) => s.completed < s.requested || s.exitCode !== 0 || s.fatal) ||
      baseline.suites.some((s) => !current.suites.some((c) => c.id === s.id)) ||
      (!shouldFailConformance(baseline) && shouldFailConformance(current)));
  const status = regressed
    ? "regressed"
    : baselineEntriesDelta < 0 && current.totalBaselineEntries && !shouldFailConformance(current)
      ? "improved"
      : !shouldFailConformance(current)
        ? "all-passing"
        : baseline &&
            (current.totalFailed < baseline.totalFailed ||
              resolvedFailureCount > 0 ||
              (baseline.fatal && !current.fatal) ||
              current.totalPassed > baseline.totalPassed)
          ? "improved"
          : baseline
            ? "unchanged-failing"
            : "failing-no-baseline";
  return {
    baselineEntriesDelta,
    targetDeltas,
    signatureDeltas,
    regressedFailureCount,
    resolvedFailureCount,
    status,
  };
}
/** Render bounded Markdown from normalized scores and diagnostic text. */
export function renderConformanceComment(current, baseline = null, context = {}) {
  const d = compareConformanceReports(current, baseline);
  const ref = String(context.baseRef ?? "main")
    .slice(0, 1000)
    .replaceAll("`", "'")
    .replaceAll("<", "‹")
    .replaceAll(">", "›")
    .replaceAll("@", "＠")
    .replaceAll("\u2014", "-")
    .replace(/\s/g, " ");
  const failDiff = current.totalFailed - (baseline?.totalFailed ?? 0);
  const change = d.baselineEntriesDelta;
  const entries = Math.abs(change).toLocaleString("en-US");
  const title =
    change > 0
      ? `Regressed (+${entries} baseline entries)`
      : change < 0 && d.status === "all-passing"
        ? `All passing (-${entries} baseline entries)`
        : change < 0 && d.status === "improved" && !current.totalFailed
          ? `Improved (-${entries} baseline entries, ${current.totalBaselineEntries.toLocaleString("en-US")} remaining)`
          : {
              regressed:
                d.regressedFailureCount > 0 && d.resolvedFailureCount > 0
                  ? `Regressed (+${d.regressedFailureCount} regressed, -${d.resolvedFailureCount} resolved)`
                  : d.regressedFailureCount > 0
                    ? `Regressed (+${d.regressedFailureCount} failures)`
                    : baseline && current.totalPassed < baseline.totalPassed
                      ? `Regressed (${current.totalPassed - baseline.totalPassed} passed)`
                      : "Regressed (incomplete or fatal suite)",
              improved:
                failDiff < 0
                  ? `Improved (${failDiff} failures)`
                  : baseline && current.totalPassed > baseline.totalPassed
                    ? `Improved (+${current.totalPassed - baseline.totalPassed} passed, ${current.totalFailed} failing)`
                    : `Improved (${current.totalFailed} failures)`,
              "all-passing":
                baseline && baseline.totalFailed > 0
                  ? `All passing (-${baseline.totalFailed} failures)`
                  : baseline && current.totalPassed > baseline.totalPassed
                    ? `All passing (+${current.totalPassed - baseline.totalPassed} passed)`
                    : "All passing",
              "unchanged-failing": `Unchanged (${current.totalFailed} failures)`,
              "failing-no-baseline": `Failing (${current.totalFailed} failures)`,
            }[d.status];
  const short = (sha) => (/^[a-f0-9]{7,40}$/i.test(sha ?? "") ? sha.slice(0, 7) : "unknown");
  const runLink = /^https:\/\/github\.com\/[\w.-]+\/[\w.-]+\/actions\/runs\/\d+$/.test(
    context.runUrl ?? "",
  )
    ? ` [CI run](${context.runUrl})`
    : "";
  let out = `${COMMENT_MARKER}\n### Conformance Report: ${title}\n\n`;
  out += baseline
    ? `Compared \`${short(context.headSha ?? current.headSha)}\` against \`${ref}\` (\`${short(baseline.headSha)}\`).${runLink}\n`
    : `No baseline available for \`${ref}\`.${runLink}\n`;
  const append = (line) => {
    if (out.length + line.length < 40000) out += line;
  };
  const signed = (n) => (n > 0 ? `+${n}` : String(n));
  out +=
    "\n| Target | Suite | Evaluated | Baseline | Passed | Failed | Skipped | Delta |\n| --- | --- | ---: | ---: | ---: | ---: | ---: | --- |\n";
  for (const t of d.targetDeltas) {
    const changes = [
      ["baseline", t.baselineEntriesDelta],
      ["passed", t.repairedReplay ? 0 : t.passedDelta],
      ["failed", t.failedDelta],
      ["skipped", t.skippedDelta],
    ]
      .filter(([, n]) => n)
      .map(([label, n]) => `${signed(n)} ${label}`);
    const delta = !baseline ? "n/a" : changes.length ? `**${changes.join(", ")}**` : "unchanged";
    append(
      `| ${escapeCell(t.target)} | ${escapeCell(t.suiteLabel)} | ${t.current ? t.current.completed + "/" + t.current.requested : "—"} | ${t.current?.baselineEntries ?? 0} | ${t.current?.passed ?? 0} | ${t.current?.failed ?? 0} | ${t.current?.skipped ?? 0} | ${delta} |\n`,
    );
  }
  baselineBreakdown(append, current, baseline);
  if (d.signatureDeltas.length) {
    append(
      "\n| Failure signature | Target(s) | Baseline | This PR | Change |\n| --- | --- | ---: | ---: | --- |\n",
    );
    for (const s of d.signatureDeltas) {
      const change = !baseline
        ? "n/a"
        : s.delta
          ? `**${signed(s.delta)} (${s.state})**`
          : "unchanged";
      append(
        `| ${escapeCell(s.signature)} | ${s.targets.map(escapeCell).join(", ")} | ${s.baselineCount ?? "n/a"} | ${s.currentCount} | ${change} |\n`,
      );
    }
  }
  out += `\n<details>\n<summary>Full conformance breakdown and diagnostics (${(current.elapsedMs / 1000).toFixed(1)}s)</summary>\n\n`;
  for (const s of current.suites) {
    append(
      `- ${escapeCell(s.label)}: ${s.completed}/${s.requested} completed, ${(s.elapsedMs / 1000).toFixed(1)}s, exit ${s.exitCode}${s.fatal ? ", fatal" : ""}\n`,
    );
  }
  const diagnostics = current.suites
    .flatMap((s) => s.diagnostics)
    .join("\n")
    // oxlint-disable-next-line no-control-regex -- Strip control characters from untrusted Markdown.
    .replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, " ")
    .replaceAll("\u2014", "-")
    .replaceAll("`", "'")
    .replaceAll("<", "‹")
    .replaceAll(">", "›")
    .replaceAll("@", "＠");
  const closing =
    "\n```\n\nRun locally with `pnpm test:conformance` (requires `VERDICT_PG_TEST_URL` or `DATABASE_URL`).\n</details>\n";
  out += "\n```text\n";
  const budget = MAX_COMMENT_LENGTH - out.length - closing.length;
  return (
    out +
    (diagnostics.length > budget
      ? diagnostics.slice(0, budget - 20) + "\n[truncated]"
      : diagnostics) +
    closing
  );
}

/** Format a single safe GitHub Actions workflow command. */
export function formatWorkflowAnnotation(report) {
  const failed = shouldFailConformance(report);
  const elapsed = (report.elapsedMs / 1000).toFixed(1) + "s";
  const title = `Conformance (${report.mode}): ${failed ? (report.totalFailed > 0 ? `${report.totalFailed} failed` : "Incomplete or fatal suite") : "All passing"}`;
  const signatures = Object.entries(report.signatures)
    .sort(([a, x], [b, y]) => y.count - x.count || a.localeCompare(b))
    .slice(0, 6)
    .map(([name, entry]) => `${name} (${entry.count})`)
    .join(", ");
  const message = `${report.totalPassed} passed, ${report.totalFailed} failed, ${report.totalSkipped} skipped in ${elapsed}${failed && signatures ? `; signatures: ${signatures}` : ""}.`;
  // oxlint-disable-next-line no-control-regex -- Prevent workflow command injection.
  const clean = (value) =>
    String(value)
      // oxlint-disable-next-line no-control-regex -- Prevent workflow command injection.
      .replace(/[\u0000-\u001f\u007f\u2014]/g, "-")
      .replaceAll("%", "%25");
  return `::${failed ? "error" : "notice"} title=${clean(title).replaceAll(":", "%3A").replaceAll(",", "%2C")}::${clean(message)}`;
}

/** Render a bounded GitHub Actions job summary. */
export function renderJobSummary(report, context = {}) {
  const elapsed = (report.elapsedMs / 1000).toFixed(1);
  const status = shouldFailConformance(report)
    ? report.totalFailed > 0
      ? `Failing (${report.totalFailed} failures)`
      : "Incomplete or fatal suite"
    : "All passing";
  const sha = context.headSha ?? report.headSha;
  const shortSha = /^[a-f0-9]{7,40}$/i.test(sha ?? "") ? ` \`${escapeCell(sha.slice(0, 7))}\`` : "";
  let out = `### Conformance Summary (${escapeCell(report.mode)}): ${status}\n\nEvaluated${shortSha} in \`${elapsed}s\` (\`${report.totalPassed}\` passed, \`${report.totalFailed}\` failed, \`${report.totalSkipped}\` skipped).\n\n| Target | Suite | Evaluated | Baseline | Passed | Failed | Skipped |\n| --- | --- | ---: | ---: | ---: | ---: | ---: |\n`;
  const append = (line) => {
    if (out.length + line.length < 40000) out += line;
  };
  for (const t of report.targets)
    append(
      `| ${escapeCell(t.target)} | ${escapeCell(t.suiteLabel)} | ${t.completed}/${t.requested} | ${t.baselineEntries} | ${t.passed} | ${t.failed} | ${t.skipped} |\n`,
    );
  baselineBreakdown(append, report);
  const signatures = Object.entries(report.signatures).sort(
    ([a, x], [b, y]) => y.count - x.count || a.localeCompare(b),
  );
  if (signatures.length) {
    append("\n| Failure signature | Target(s) | Failures |\n| --- | --- | ---: |\n");
    for (const [name, entry] of signatures)
      append(
        `| ${escapeCell(name)} | ${entry.targets.map(escapeCell).join(", ")} | ${entry.count} |\n`,
      );
  }
  out += `\n<details>\n<summary>Full conformance breakdown and diagnostics (${elapsed}s)</summary>\n\n`;
  for (const s of report.suites)
    append(
      `- ${escapeCell(s.label)}: ${s.completed}/${s.requested} completed, ${(s.elapsedMs / 1000).toFixed(1)}s, exit ${s.exitCode}${s.fatal ? ", fatal" : ""}\n`,
    );
  const diagnostics = report.suites
    .flatMap((s) => s.diagnostics)
    .join("\n")
    // oxlint-disable-next-line no-control-regex -- Sanitize untrusted diagnostics.
    .replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, " ")
    .replaceAll("\u2014", "-")
    .replaceAll("`", "'")
    .replaceAll("<", "‹")
    .replaceAll(">", "›")
    .replaceAll("@", "＠");
  const closing = `\n\`\`\`\n\nRun locally with \`pnpm test:conformance${report.mode === "full" ? ":full" : ""}\`.\n</details>\n`;
  out += "\n```text\n";
  const budget = Math.max(0, MAX_COMMENT_LENGTH - out.length - closing.length);
  return (
    out +
    (diagnostics.length > budget
      ? diagnostics.slice(0, Math.max(0, budget - 12)) + "\n[truncated]"
      : diagnostics) +
    closing
  );
}

/** Include resolved categories and bound untrusted Markdown like the failure table. */
function baselineBreakdown(append, current, baseline) {
  if (baseline?.legacyBaseline) baseline = null;
  const before = new Map(baseline?.baselineChecks.map((c) => [c.category, c]));
  const after = new Map(current.baselineChecks.map((c) => [c.category, c]));
  const categories = new Set([...after.keys(), ...before.keys()]);
  if (!categories.size) return;
  append(
    "\n### Known-failure baseline breakdown\n\n| Check category | Target(s) | Baseline | This PR | Change |\n| --- | --- | ---: | ---: | ---: |\n",
  );
  for (const category of categories) {
    const b = before.get(category);
    const c = after.get(category);
    const targets = [...new Set([...(c?.targets ?? []), ...(b?.targets ?? [])])];
    const delta = (c?.entries ?? 0) - (b?.entries ?? 0);
    append(
      `| ${escapeCell(category)} | ${targets.map(escapeCell).join(", ")} | ${baseline ? (b?.entries ?? 0) : "n/a"} | ${c?.entries ?? 0} | ${baseline ? (delta > 0 ? "+" : "") + delta : "n/a"} |\n`,
    );
  }
}

/** Encode punctuation so artifact text cannot introduce Markdown or mentions. */
function escapeCell(value) {
  return (
    String(value ?? "")
      .slice(0, 1000)
      // oxlint-disable-next-line no-control-regex -- Strip control characters from untrusted Markdown.
      .replace(/[\u0000-\u001f\u007f]/g, " ")
      .replaceAll("\u2014", "-")
      .replace(/[&<>|\\`*_[\]()!@~:#/]/g, (c) => `&#${c.charCodeAt(0)};`)
  );
}

const MAX_ARTIFACT_BYTES = 5 * 1024 * 1024;

function matchesWorkflowRunPull(pull, run) {
  return (
    pull?.state === "open" &&
    Number.isSafeInteger(run?.head_repository?.id) &&
    run.head_repository.id > 0 &&
    typeof run?.head_branch === "string" &&
    run.head_branch.length > 0 &&
    pull.head?.sha === run.head_sha &&
    pull.head?.ref === run.head_branch &&
    pull.head?.repo?.id === run.head_repository.id
  );
}

/** Validate the current pull request before allowing a comment mutation. */
export async function resolvePullRequest(api, run, report) {
  if (
    !Number.isSafeInteger(run?.head_repository?.id) ||
    run.head_repository.id <= 0 ||
    !run?.head_branch
  )
    return null;
  for (const number of new Set((run.pull_requests ?? []).map((p) => p.number))) {
    const pull = await api(`/pulls/${number}`);
    if (matchesWorkflowRunPull(pull, run)) return pull;
  }
  const matches = new Map();
  for (let page = 1; page <= 5; page++) {
    const pulls = await api(`/pulls?state=open&per_page=100&page=${page}`);
    if (!Array.isArray(pulls)) return null;
    for (const pull of pulls) if (matchesWorkflowRunPull(pull, run)) matches.set(pull.number, pull);
    if (pulls.length < 100) break;
    if (page === 5) return null;
  }
  if (matches.size !== 1) return null;
  const candidate = matches.get(report.prNumber) ?? [...matches.values()][0];
  const pull = await api(`/pulls/${candidate.number}`);
  return matchesWorkflowRunPull(pull, run) ? pull : null;
}

/** Update only a comment owned by the workflow bot. Recheck the head immediately before writing. */
export async function upsertConformanceComment(api, pull, run, body) {
  let existing;
  for (let page = 1; ; page++) {
    const comments = await api(`/issues/${pull.number}/comments?per_page=100&page=${page}`);
    existing = comments.find(
      (c) => c.user?.login === "github-actions[bot]" && c.body?.startsWith(COMMENT_MARKER),
    );
    if (existing || comments.length < 100) break;
  }
  const latest = await api(`/pulls/${pull.number}`);
  if (!matchesWorkflowRunPull(latest, run)) return false;
  if (existing) await api(`/issues/comments/${existing.id}`, { method: "PATCH", body });
  else await api(`/issues/${pull.number}/comments`, { method: "POST", body });
  return true;
}

/** Extract only the named report, with bounded compressed and expanded sizes. */
export async function readArtifact(api, runId) {
  const { artifacts = [] } =
    (await api(`/actions/runs/${runId}/artifacts?name=conformance-report&per_page=100`)) ?? {};
  const artifact = artifacts.find(
    (a) => !a.expired && a.name === "conformance-report" && a.size_in_bytes <= MAX_ARTIFACT_BYTES,
  );
  if (!artifact) return null;
  const directory = mkdtempSync(join(tmpdir(), "conformance-report-"));
  try {
    const bytes = await api(`/actions/artifacts/${artifact.id}/zip`, { binary: true });
    const zip = join(directory, "report.zip");
    writeFileSync(zip, bytes);
    const raw = execFileSync("unzip", ["-p", zip, "conformance-smoke.json"], {
      encoding: "utf8",
      maxBuffer: MAX_ARTIFACT_BYTES,
      timeout: 10000,
    });
    const report = parseConformanceReport(raw);
    const replayed = (minimum) => (actual) => actual >= minimum;
    const pg = ["postgres-mapped", "sqlgen-inline"];
    const aot = ["postgres-aot-specialized", "postgres-aot-shared"];
    const expected = {
      reproducers: [(count) => count === 1 || count === 7, "ts-reproducers"],
      "level1-pg": [replayed(25), "postgres-1to1"],
      "level1-sqlite": [replayed(25), "sqlite-split"],
      "level2-pg": [replayed(20), ...pg],
      "level2-pg-aot": [replayed(20), ...aot],
      "level2-sqlite": [replayed(15), "sqlite-mapped"],
      "scenarios-pg": [(count) => count === 19, ...pg],
      "scenarios-pg-aot": [(count) => count === 19, ...aot],
      "scenarios-sqlite": [(count) => count === 19, "sqlite-mapped"],
      negative: [(count) => count === 150, "ts-negative"],
    };
    return report.mode === "smoke" &&
      report.suites.length === Object.keys(expected).length &&
      Object.entries(expected).every(([id, [count, ...names]]) =>
        report.suites.some(
          (suite) =>
            suite.id === id &&
            count(suite.requested) &&
            suite.targets.length === names.length &&
            suite.targets.every((target) => count(target.requested) && target.suiteId === id) &&
            names.every((name) => suite.targets.some((target) => target.target === name)),
        ),
      )
      ? report
      : null;
  } catch (error) {
    console.warn("Invalid conformance artifact:", error.message);
    return null;
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
}

/** Use the newest completed base run with an available smoke report, including failed CI runs. */
export async function findBaseline(api, ref, workflowId) {
  const { workflow_runs: runs = [] } =
    (await api(
      `/actions/workflows/${workflowId}/runs?event=push&status=completed&branch=${encodeURIComponent(ref)}&per_page=15&page=1`,
    )) ?? {};
  let checked = 0;
  for (const run of runs) {
    if (run.conclusion === "cancelled") continue;
    if (++checked > 10) break;
    const report = await readArtifact(api, run.id);
    if (report) return { ...report, headSha: run.head_sha };
  }
  return null;
}

async function main() {
  const event = JSON.parse(readFileSync(process.env.GITHUB_EVENT_PATH, "utf8"));
  const run = event.workflow_run;
  if (run.event !== "pull_request" || run.conclusion === "cancelled") return;
  const repo = event.repository.full_name;
  if (!/^[\w.-]+\/[\w.-]+$/.test(repo)) throw new Error("Invalid repository");
  const api = async (path, options = {}) => {
    const response = await fetch(`https://api.github.com/repos/${repo}${path}`, {
      method: options.method ?? "GET",
      headers: {
        Authorization: `Bearer ${process.env.GITHUB_TOKEN}`,
        Accept: "application/vnd.github+json",
        "Content-Type": "application/json",
        "X-GitHub-Api-Version": "2022-11-28",
      },
      body: options.body === undefined ? undefined : JSON.stringify({ body: options.body }),
    });
    if (response.status === 404 && !options.method) return null;
    if (!response.ok) throw new Error(`GitHub API: ${response.status} ${path}`);
    if (!options.binary) return response.json();
    const chunks = [];
    let length = 0;
    for await (const chunk of response.body) {
      length += chunk.length;
      if (length > MAX_ARTIFACT_BYTES) throw new Error("Artifact exceeds size limit");
      chunks.push(chunk);
    }
    return Buffer.concat(chunks);
  };
  const report = await readArtifact(api, run.id);
  if (!report) return;
  const pull = await resolvePullRequest(api, run, report);
  if (!pull) return;
  const baseline = await findBaseline(api, pull.base.ref, run.workflow_id);
  await upsertConformanceComment(
    api,
    pull,
    run,
    renderConformanceComment(report, baseline, {
      headSha: run.head_sha,
      baseRef: pull.base.ref,
      runUrl: `https://github.com/${repo}/actions/runs/${run.id}`,
    }),
  );
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main();
