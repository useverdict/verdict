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
  const legacy = value.totalKnownCheckFailures === undefined;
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
      if (value.totalKnownCheckFailures !== undefined && t?.knownCheckCount === undefined)
        throw new Error("Invalid conformance report");
      if (
        typeof t?.target !== "string" ||
        !t.target.trim() ||
        number(t.requested) < 1 ||
        number(t.completed) > t.requested ||
        (t.requested === s.requested && t.completed !== s.completed) ||
        number(t.passed) +
          number(t.partial ?? 0) +
          number(t.knownFailed ?? 0) +
          number(t.newFailed ?? t.failed) +
          number(t.skipped) >
          t.requested ||
        (!legacy &&
          (t.partial === undefined || t.knownFailed === undefined || t.newFailed === undefined))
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
      partial: number(t.partial ?? 0),
      knownFailed: number(t.knownFailed ?? 0),
      newFailed: number(t.newFailed ?? t.failed),
      skipped: number(t?.skipped),
      knownCheckCount: number(t.knownCheckCount ?? t.baselineEntries ?? 0),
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
  const totalKnownCheckFailures = targets.reduce((n, t) => n + t.knownCheckCount, 0);
  const checks = legacy
    ? Object.fromEntries(
        (value.baselineChecks ?? []).map((c) => [
          c.category,
          { count: c.entries, targets: c.targets },
        ]),
      )
    : value.knownCheckFailures;
  if (
    !checks ||
    typeof checks !== "object" ||
    Array.isArray(checks) ||
    number(value.totalKnownCheckFailures ?? value.totalBaselineEntries ?? 0) !==
      totalKnownCheckFailures
  )
    throw new Error("Invalid conformance report");
  const knownCheckFailures = Object.fromEntries(
    Object.entries(checks).map(([category, check]) => {
      if (
        !category.trim() ||
        !number(check?.count) ||
        !Array.isArray(check.targets) ||
        !check.targets.length ||
        new Set(check.targets).size !== check.targets.length ||
        check.targets.some(
          (name) => !targets.some((t) => t.target === name && t.knownCheckCount > 0),
        )
      )
        throw new Error("Invalid conformance report");
      return [category, { count: check.count, targets: check.targets }];
    }),
  );
  const categories = Object.values(knownCheckFailures);
  if (
    categories.reduce((n, c) => n + c.count, 0) !== totalKnownCheckFailures ||
    targets.some((t) => t.knownCheckCount && !categories.some((c) => c.targets.includes(t.target)))
  )
    throw new Error("Invalid conformance report");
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
            (t) =>
              t.completed < t.requested ||
              t.passed + t.partial + t.knownFailed + t.newFailed + t.skipped !== t.completed,
          ),
      ),
    suites,
    targets,
    totalKnownCheckFailures,
    knownCheckFailures,
    legacyScores: legacy || value.legacyScores === true,
    legacyBaseline: legacy && value.totalBaselineEntries === undefined,

    totalPassed: targets.reduce((n, t) => n + t.passed, 0),
    totalPartial: targets.reduce((n, t) => n + t.partial, 0),
    totalKnownFailed: targets.reduce((n, t) => n + t.knownFailed, 0),
    totalNewFailed: targets.reduce((n, t) => n + t.newFailed, 0),
    totalSkipped: targets.reduce((n, t) => n + t.skipped, 0),
    signatures,
  };
}
/** Count each evaluated seed once, giving unwaived issues priority over matching checks. */
export function classifySeeds(score, target, evaluated, entries, issues) {
  const failed = new Set();
  for (const issue of issues) {
    const [name, seed] = issue.split(" ", 2);
    if (name === target && evaluated.has(seed)) failed.add(seed);
  }
  const waived = new Map();
  for (const { seed_or_scenario: seed, check_id: check } of entries) {
    if (check === "skip-budget" || !evaluated.has(seed) || failed.has(seed)) continue;
    const topLevel = check === "telemetry" || check.startsWith("error/");
    waived.set(seed, topLevel || waived.get(seed) === true);
  }
  let { passed, partial = 0, skipped = 0 } = score;
  for (const topLevel of waived.values()) {
    if (topLevel) skipped--;
    else if (passed > 0) passed--;
    else partial--;
  }
  // Budget issues can arrive after the CLI has scored the seed.
  const newFailed = Math.max(score.failed, failed.size);
  for (let i = score.failed; i < newFailed; i++) {
    if (skipped > 0) skipped--;
    else if (partial > 0) partial--;
    else passed--;
  }
  if (passed < 0 || partial < 0 || skipped < 0) throw new Error("Inconsistent score for " + target);
  return { passed, partial, knownFailed: waived.size, newFailed, skipped };
}

/** Attribute each check to its campaign and target, including separate AOT campaigns. */
export function summarizeBaseline(suites, entries) {
  const rows = new Map();
  for (const suite of suites) {
    for (const row of suite.targets) {
      row.knownCheckCount = 0;
      const id = suite.id.replace(/-(?:aot|inline)$/, "");
      for (const name of new Set([id, id.split("-")[0]])) {
        rows.set(JSON.stringify([name, row.target]), row);
      }
    }
  }
  const checks = new Map();
  for (const entry of entries) {
    if (entry.check_id === "skip-budget") continue;
    const row = rows.get(JSON.stringify([entry.suite, entry.target]));
    if (!row) throw new Error("Unknown baseline target: " + entry.suite + "/" + entry.target);
    row.knownCheckCount++;
    const parts = entry.check_id.split("/");
    const last = parts.at(-1);
    const category = parts.at(-2) === "error" ? "error/" + last : last;
    if (!checks.has(category)) checks.set(category, { category, targets: new Set(), entries: 0 });
    const check = checks.get(category);
    check.targets.add(row.target);
    check.entries++;
  }
  return {
    totalKnownCheckFailures: [...checks.values()].reduce((n, c) => n + c.entries, 0),
    knownCheckFailures: Object.fromEntries(
      [...checks.values()]
        .sort((a, b) => b.entries - a.entries || a.category.localeCompare(b.category))
        .map((c) => [c.category, { count: c.entries, targets: [...c.targets].sort() }]),
    ),
  };
}

/** Construct a normalized report. */
export function buildConformanceReport({
  mode,
  headSha = null,
  prNumber = null,
  elapsedMs,
  suites,
  totalKnownCheckFailures = 0,
  knownCheckFailures = {},
}) {
  return parseConformanceReport({
    schemaVersion: 1,
    mode,
    headSha,
    prNumber,
    elapsedMs,
    totalKnownCheckFailures,
    knownCheckFailures,
    fatal: false,
    suites: suites.map((s) => ({
      ...s,
      targets: s.targets.map((t) => ({ knownCheckCount: 0, partial: 0, knownFailed: 0, ...t })),
    })),
  });
}
/** Determine whether a report must fail CI. */
export function shouldFailConformance(report) {
  return (
    report.fatal ||
    report.totalNewFailed > 0 ||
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
    delta.newFailedDelta > 0 ||
    delta.knownCheckFailuresDelta === null ||
    delta.knownCheckFailuresDelta > 0 ||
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
      .reduce((sum, t) => sum + t.knownCheckCount, 0);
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
      knownCheckFailuresDelta: hasCounts
        ? (c?.knownCheckCount ?? 0) - (b?.knownCheckCount ?? 0)
        : null,
      suiteLabel: c?.suiteLabel ?? b?.suiteLabel,
      current: c,
      baseline: b,
      knownFailedDelta: baseline ? (c?.knownFailed ?? 0) - (b?.knownFailed ?? 0) : null,
      partialDelta: baseline ? (c?.partial ?? 0) - (b?.partial ?? 0) : null,
      passedDelta: baseline ? (c?.passed ?? 0) - (b?.passed ?? 0) : null,
      newFailedDelta: baseline ? (c?.newFailed ?? 0) - (b?.newFailed ?? 0) : null,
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
        targetDeltas.reduce((n, t) => n + Math.max(0, t.newFailedDelta ?? 0), 0),
      )
    : 0;
  const resolvedFailureCount = baseline
    ? Math.max(
        targetSignatureDeltas.reduce((n, delta) => n + Math.max(0, -delta), 0),
        targetDeltas.reduce((n, t) => n + Math.max(0, -(t.newFailedDelta ?? 0)), 0),
      )
    : 0;
  const knownCheckFailuresDelta = hasCounts
    ? current.totalKnownCheckFailures - baseline.totalKnownCheckFailures
    : null;
  const regressed =
    shouldFailConformance(current) ||
    knownCheckFailuresDelta > 0 ||
    (baseline &&
      targetDeltas.some(
        (t) =>
          !t.current ||
          (t.baseline && t.current.completed < t.baseline.completed && !t.repairedReplay),
      ));
  const status = regressed
    ? "regressed"
    : !current.totalKnownCheckFailures
      ? "all-passing"
      : knownCheckFailuresDelta < 0
        ? "improved"
        : "unchanged-failing";
  return {
    knownCheckFailuresDelta,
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
  const title = headline(current, baseline, d);
  const short = (sha) => (/^[a-f0-9]{7,40}$/i.test(sha ?? "") ? sha.slice(0, 7) : "unknown");
  const runLink = /^https:\/\/github\.com\/[\w.-]+\/[\w.-]+\/actions\/runs\/\d+$/.test(
    context.runUrl ?? "",
  )
    ? ` [CI run](${context.runUrl})`
    : "";
  let out = `${COMMENT_MARKER}\n### Conformance Report: ${title}\n\n`;
  out += baseline
    ? `Compared \`${short(context.headSha ?? current.headSha)}\` against \`${ref}\` (\`${short(baseline.headSha)}\`).${runLink}\n`
    : `No comparison available for \`${ref}\`.${runLink}\n`;
  const append = (line) => {
    if (out.length + line.length < 40000) out += line;
  };
  const signed = (n) => (n > 0 ? `+${n}` : String(n));
  renderTargets(append, d.targetDeltas, baseline);
  knownCheckBreakdown(append, current, baseline);
  if (d.signatureDeltas.length) {
    append(
      "\n| Failure signature | Target(s) | main | This PR | Change |\n| --- | --- | ---: | ---: | --- |\n",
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
  const title = `Conformance (${report.mode}): ${failed ? (report.totalNewFailed > 0 ? `${report.totalNewFailed} new failed` : "Incomplete or fatal suite") : report.totalKnownCheckFailures ? "Known failures" : "All passing"}`;
  const signatures = Object.entries(report.signatures)
    .sort(([a, x], [b, y]) => y.count - x.count || a.localeCompare(b))
    .slice(0, 6)
    .map(([name, entry]) => `${name} (${entry.count})`)
    .join(", ");
  const message = `${report.totalPassed} passed, ${report.totalNewFailed} new failed, ${report.totalKnownFailed} known failed, ${report.totalSkipped} skipped in ${elapsed}${failed && signatures ? `; signatures: ${signatures}` : ""}.`;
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
  const status = headline(report, null, compareConformanceReports(report, null));
  const sha = context.headSha ?? report.headSha;
  const shortSha = /^[a-f0-9]{7,40}$/i.test(sha ?? "") ? ` \`${escapeCell(sha.slice(0, 7))}\`` : "";
  let out = `### Conformance Report: ${status}\n\nEvaluated${shortSha} in \`${elapsed}s\` (${report.totalPassed} passed, ${report.totalPartial} partial, ${report.totalKnownFailed} known failed, ${report.totalNewFailed} new failed, ${report.totalSkipped} skipped).\n`;
  const append = (line) => {
    if (out.length + line.length < 40000) out += line;
  };
  renderTargets(
    append,
    report.targets.map((current) => ({ ...current, current })),
    null,
  );
  knownCheckBreakdown(append, report, null);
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
function knownCheckBreakdown(append, current, baseline) {
  const before = baseline?.knownCheckFailures ?? {};
  const after = current.knownCheckFailures;
  const categories = new Set([...Object.keys(after), ...Object.keys(before)]);
  if (!categories.size) return;
  append(
    "\n**Known check failures (full corpus)**\n\n| Check | Target(s) | main | This PR | Change |\n| --- | --- | ---: | ---: | --- |\n",
  );
  for (const category of categories) {
    const b = Object.hasOwn(before, category) ? before[category] : undefined;
    const c = Object.hasOwn(after, category) ? after[category] : undefined;
    const targets = [...new Set([...(c?.targets ?? []), ...(b?.targets ?? [])])];
    const delta = (c?.count ?? 0) - (b?.count ?? 0);
    const change = !baseline
      ? "n/a"
      : delta < 0
        ? `**${delta} fixed**`
        : delta > 0
          ? `**+${delta} added**`
          : "unchanged";
    append(
      `| ${escapeCell(category)} | ${targets.map(escapeCell).join(", ")} | ${baseline ? (b?.count ?? 0) : "n/a"} | ${c?.count ?? 0} | ${change} |\n`,
    );
  }
}

/** Describe seed movements separately from changes to the full check corpus. */
function headline(current, baseline, comparison) {
  const delta = comparison.knownCheckFailuresDelta;
  if (current.totalNewFailed) return `Regressed (+${current.totalNewFailed} new failed)`;
  if (delta > 0) return `Regressed (+${delta} known check failures added)`;
  if (comparison.status === "regressed") return "Regressed (incomplete or fatal suite)";
  const remaining = current.totalKnownCheckFailures;
  if (delta >= 0 || delta === null)
    return remaining ? `Unchanged (${remaining} known check failures remaining)` : "All passing";
  const movements = baseline.legacyScores
    ? []
    : seedChanges({
        passedDelta: current.totalPassed - baseline.totalPassed,
        knownFailedDelta: current.totalKnownFailed - baseline.totalKnownFailed,
      });
  const fixed = `${-delta} known check failures fixed`;
  const detail = movements.length ? movements.join(", ") + "; " + fixed : fixed;
  return remaining ? `Improved (${detail}, ${remaining} remaining)` : `All passing (${detail})`;
}

function seedChanges(t) {
  return [
    ["passed", t.passedDelta],
    ["partial", t.partialDelta],
    ["known failed", t.knownFailedDelta],
    ["new failed", t.newFailedDelta],
    ["skipped", t.skippedDelta],
  ]
    .filter(([, n]) => n)
    .map(([label, n]) => `${n > 0 ? "+" : ""}${n} ${label}`);
}

function renderTargets(append, rows, baseline) {
  append(
    "\n| Target | Suite | Evaluated | Passed | Partial | Known Failed | New Failed | Skipped | Delta |\n| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | --- |\n",
  );
  for (const row of rows) {
    const t = row.current;
    const changes = baseline?.legacyScores ? [] : seedChanges(row);
    if (!changes.length && row.knownCheckFailuresDelta) {
      const n = row.knownCheckFailuresDelta;
      changes.push(`${n > 0 ? "+" : ""}${n} known check failures`);
    }
    const delta = changes.length
      ? `**${changes.join(", ")}**`
      : baseline && !baseline.legacyScores
        ? "unchanged"
        : "n/a";
    append(
      `| ${escapeCell(row.target)} | ${escapeCell(row.suiteLabel)} | ${t ? t.completed + "/" + t.requested : "—"} | ${t?.passed ?? 0} | ${t?.partial ?? 0} | ${t?.knownFailed ?? 0} | ${t?.newFailed ?? 0} | ${t?.skipped ?? 0} | ${delta} |\n`,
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
    const fixed = (expected) => (actual) => actual === expected;
    const pg = ["postgres-mapped", "sqlgen-inline"];
    const aot = ["postgres-aot-specialized", "postgres-aot-shared"];
    const expected = {
      reproducers: [(count) => count === 1 || count === 7, "ts-reproducers"],
      "level1-pg": [fixed(25), "postgres-1to1"],
      "level1-sqlite": [fixed(25), "sqlite-split"],
      "level2-pg": [fixed(25), "postgres-mapped"],
      "level2-pg-inline": [fixed(25), "sqlgen-inline"],
      "level2-pg-aot": [fixed(2), ...aot],
      "level2-sqlite": [fixed(25), "sqlite-mapped"],
      "scenarios-pg": [(count) => count === 19, ...pg],
      "scenarios-pg-aot": [(count) => count === 19, ...aot],
      "scenarios-sqlite": [(count) => count === 19, "sqlite-mapped"],
      fanout: [fixed(8), "postgres-mapped"],
      "prove-fanout-postgres-mapped": [fixed(8), "postgres-mapped"],
      "prove-fanout-sqlite-mapped": [fixed(8), "sqlite-mapped"],
      "prove-fanout-postgres-1to1": [fixed(8), "postgres-1to1"],
      "prove-fanout-sqlite-split": [fixed(8), "sqlite-split"],
      negative: [(count) => count === 150, "ts-negative"],
    };
    // Pre-0.7.0 base runs lack the frontend and script campaigns. Require the
    // complete set whenever the artifact extends that historical suite list.
    if (report.suites.length > Object.keys(expected).length) {
      Object.assign(expected, {
        "frontend-pg": [fixed(289), "ts-lang", "ts-treesitter"],
        "frontend-sqlite": [fixed(289), "ts-lang", "ts-treesitter"],
        scripts: [fixed(25), "vdrt"],
        "scripts-mutable-rules": [fixed(25), "vdrt"],
      });
    }
    if (report.suites.length > Object.keys(expected).length) {
      Object.assign(expected, {
        "invariants-pg-1": [fixed(55), "postgres-1to1"],
        "invariants-pg-2": [fixed(55), "postgres-mapped"],
        "invariants-sqlite-1": [fixed(55), "sqlite-split"],
        "invariants-sqlite-2": [fixed(55), "sqlite-mapped"],
      });
    }
    return report.mode === "smoke" &&
      report.suites.length === Object.keys(expected).length &&
      Object.entries(expected).every(([id, [count, ...names]]) =>
        report.suites.some(
          (suite) =>
            suite.id === id &&
            count(suite.requested) &&
            !suite.replayedSeeds &&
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
