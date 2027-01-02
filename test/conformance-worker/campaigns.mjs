/** Match only well-formed worker failures. Oracle and transport errors cannot be waived. */
export function campaignIssue(suite, issue) {
  if (suite.startsWith("invariants-")) {
    const { worker: target, seed: seed_or_scenario, failure } = issue;
    if (typeof failure?.reason !== "string" || !failure.reason) return;
    const check_id = ["invariant", failure.request, failure.holds, failure.reason]
      .filter((value) => value !== undefined)
      .join("/");
    return { target, suite, seed_or_scenario, check_id };
  }
  if (suite.startsWith("frontend-")) {
    const match = /^(ts-lang|ts-treesitter) (\S+): (.*)$/.exec(issue);
    if (!match) return;
    const [, target, seed_or_scenario, json] = match;
    const { actual, expected } = JSON.parse(json);
    if (typeof actual?.accepted !== "boolean" || typeof expected?.accepted !== "boolean") return;
    const check_id =
      actual.accepted === expected.accepted ? "frontend-describe" : "frontend-acceptance";
    return { target, suite, seed_or_scenario, check_id };
  }
  const match = /^(vdrt) (.+) (?:.*\/)?script-(\d+)-vdrt\.json$/.exec(issue);
  if (!match) return;
  const [, target, message, index] = match;
  let check_id = "script-result";
  if (message.startsWith("Error:")) {
    check_id =
      message.startsWith("Error: LexError: Unexpected character: '#' ") ||
      message === "Error: LexError: Unexpected character: '#'"
        ? "script-unsupported-tag"
        : "script-execution";
  } else if (message.includes("witness for ")) {
    check_id = "script-proof";
  }
  return { target, suite, seed_or_scenario: "scripts" + index, check_id };
}

/** Reconcile raw CLI failures against the exact cases each worker evaluated. */
export function reconcileCampaign(suite, requested, summary, baseline, cases = [], workerName) {
  const frontend = suite.startsWith("frontend-");
  const invariants = suite.startsWith("invariants-");
  const names = invariants ? [workerName] : frontend ? ["ts-lang", "ts-treesitter"] : ["vdrt"];
  const diagnostics = [];
  let fatal =
    summary.completed !== requested ||
    !!summary.skipped?.length ||
    summary.fatal !== Boolean(summary.issues.length);
  const evaluatedSeeds = new Map(
    names.map((target) => [
      target,
      new Set(
        invariants
          ? cases.map((item) => item.seed)
          : frontend
            ? cases
                .filter((item) => target === "ts-lang" || item.syntaxOnlyCheck)
                .map((item) => item.name)
            : Array.from({ length: requested }, (_, i) => "scripts" + i),
      ),
    ]),
  );
  const failures = new Map(names.map((target) => [target, new Map()]));
  for (const issue of summary.issues) {
    const entry = campaignIssue(suite, issue);
    if (!entry || !evaluatedSeeds.get(entry.target)?.has(entry.seed_or_scenario)) {
      diagnostics.push(invariants ? JSON.stringify(issue) : issue);
      fatal = true;
      continue;
    }
    const failed = failures.get(entry.target);
    if (failed.has(entry.seed_or_scenario)) {
      diagnostics.push(invariants ? JSON.stringify(issue) : issue);
      fatal = true;
    }
    failed.set(entry.seed_or_scenario, entry.check_id);
  }
  const targets = names.map((target) => {
    const evaluated = evaluatedSeeds.get(target);
    const failed = failures.get(target);
    const waived = new Map();
    for (const entry of baseline) {
      if (
        entry.suite !== suite ||
        entry.target !== target ||
        !evaluated.has(entry.seed_or_scenario)
      )
        continue;
      const seed = entry.seed_or_scenario;
      if (failed.get(seed) !== entry.check_id || waived.has(seed)) {
        diagnostics.push(target + " " + seed + " " + entry.check_id + " stale baseline");
        fatal = true;
      } else waived.set(seed, entry.check_id);
    }
    const signatures = {};
    for (const [seed, check] of failed) {
      if (waived.has(seed)) continue;
      signatures[check] = (signatures[check] ?? 0) + 1;
      diagnostics.push(target + " " + seed + " " + check + " failed");
      fatal = true;
    }
    return {
      target,
      requested,
      completed: summary.completed,
      passed: evaluated.size - failed.size,
      skipped: requested - evaluated.size,
      partial: 0,
      knownFailed: waived.size,
      newFailed: failed.size - waived.size,
      signatures,
    };
  });
  return { fatal, targets, diagnostics };
}
