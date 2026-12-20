import type { RuleProvenance } from "@useverdict/engine";

/** One derivation step used for factored `-- Shared:` and rule-provenance SQL comments. */
export type ProvenanceStep = {
  readonly summary: string;
  readonly call: string;
  readonly doc?: string;
  readonly depth: number;
  readonly declaration?: boolean;
};

/** One rendered SQL arm paired with its rule derivation steps. */
export type SqlArm = {
  readonly sql: string;
  readonly provenance: readonly ProvenanceStep[];
};

/** Converts a rule provenance record into a depth-0 provenance step. */
export function ruleProvenanceStep(provenance?: RuleProvenance): readonly ProvenanceStep[] {
  if (!provenance) return [];
  return [{ summary: provenance.summary, call: provenance.call, doc: provenance.doc, depth: 0 }];
}

/** Sanitizes and prepends `-- ...` comment lines ahead of a SQL fragment. */
export function annotateSql(sql: string, ...notes: readonly (string | undefined)[]): string {
  const lines: string[] = [];
  for (const raw of notes) {
    if (!raw) continue;
    let note = raw.replace(/[\s\p{Cc}\p{Cf}]+/gu, " ").trim();
    if (!note) continue;
    if (note.startsWith("name:")) note = `Doc: ${note}`;
    lines.push(`-- ${note}`);
  }
  return lines.length ? `${lines.join("\n")}\n${sql}` : sql;
}

/** Annotates SQL with each provenance step using the given prefix label. */
export function annotateSteps(
  sql: string,
  label: string,
  steps: readonly ProvenanceStep[],
): string {
  if (!steps.length) return sql;
  const notes: (string | undefined)[] = [];
  for (const step of steps) {
    notes.push(`${label}${step.summary}`, step.doc);
  }
  return annotateSql(sql, ...notes);
}

/** Renders a single SQL arm with a derivation breadcrumb when multiple steps exist. */
export function renderArm(arm: SqlArm, label = ""): string {
  if (arm.provenance.length <= 1 || label) return annotateSteps(arm.sql, label, arm.provenance);
  const leafIndex = arm.provenance.findIndex((step) => !step.declaration);
  if (leafIndex === -1) return annotateSteps(arm.sql, label, arm.provenance);
  const note = breadcrumb(arm.provenance);
  const notes: (string | undefined)[] = [note, arm.provenance[leafIndex].doc];
  for (const step of arm.provenance) {
    if (step.declaration && step.summary.startsWith("@context ") && !notes.includes(step.summary)) {
      notes.push(step.summary, step.doc);
    }
  }
  return annotateSql(arm.sql, ...notes);
}

/**
 * Factors repeated provenance prefixes into `-- Shared:` headers above
 * consecutive groups of alternative SQL arms while preserving arm order.
 */
export function renderArms(
  arms: readonly SqlArm[],
  separator: string,
  format: (arm: SqlArm) => string,
): string {
  const shared = sharedSteps(arms);
  const branches: string[] = [];
  for (let i = 0; i < arms.length; ) {
    const tail = arms[i].provenance.slice(shared.length);
    if (tail.length) {
      let end = i + 1;
      while (
        end < arms.length &&
        arms[end].provenance.length > shared.length &&
        sameStep(arms[end].provenance[shared.length], tail[0])
      ) {
        end++;
      }
      if (end > i + 1 && end - i < arms.length) {
        const group = arms.slice(i, end).map((arm) => ({
          ...arm,
          provenance: arm.provenance.slice(shared.length),
        }));
        branches.push(renderArms(group, separator, format));
        i = end;
        continue;
      }
    }
    branches.push(format({ ...arms[i], provenance: tail }));
    i++;
  }
  return annotateSteps(branches.join(separator), "Shared: ", shared);
}

/** Groups conjunctive siblings at the same depth into `a -> (b and c)` breadcrumbs. */
function breadcrumb(steps: readonly ProvenanceStep[]): string {
  const calls: string[] = [];
  let i = 0;
  while (i < steps.length) {
    const step = steps[i];
    let end = i + 1;
    while (end < steps.length && steps[end].depth > step.depth) end++;
    let call = step.call;
    if (end > i + 1) {
      let inputs = breadcrumb(steps.slice(i + 1, end));
      if (inputs.includes(" and ")) inputs = `(${inputs})`;
      call = `${call} -> ${inputs}`;
    }
    calls.push(call);
    i = end;
  }
  return calls.join(" and ");
}

function sharedSteps(arms: readonly SqlArm[]): readonly ProvenanceStep[] {
  if (arms.length < 2) return [];
  let shared = arms[0].provenance;
  for (const arm of arms.slice(1)) {
    let n = 0;
    while (n < shared.length && n < arm.provenance.length && sameStep(shared[n], arm.provenance[n]))
      n++;
    shared = shared.slice(0, n);
  }
  return shared;
}

function sameStep(a: ProvenanceStep, b: ProvenanceStep): boolean {
  return (
    a.summary === b.summary &&
    a.call === b.call &&
    a.doc === b.doc &&
    a.depth === b.depth &&
    a.declaration === b.declaration
  );
}
