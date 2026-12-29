import { execFileSync } from "node:child_process";
import { readFileSync, realpathSync } from "node:fs";
import { dirname, isAbsolute, relative, resolve } from "node:path";
import type { ProgramNode } from "@useverdict/language";
import type { DiffReport as LibraryDiffReport } from "@useverdict/verify";
import {
  CommandFailure,
  defineCommandDefinition,
  type HumanRecord,
} from "../command-definition.js";
import { adaptCommand } from "../command-runner.js";
import { jsonArg } from "../config.js";
import { formatLocation } from "../runtime-schemas.js";

type DiffSource = "base" | "head";
type DiffDiagnostic = { position: number; message: string; source?: DiffSource };
type DiffReport = LibraryDiffReport & {
  baseFile: string;
  headFile: string;
  diagnostics: DiffDiagnostic[];
};

const implicatedRuleSchema = {
  type: "object",
  required: ["position", "summary"],
  additionalProperties: false,
  properties: {
    position: { type: "integer" },
    summary: { type: "string" },
  },
};
const diffCounterexampleSchema = {
  type: "object",
  required: ["facts", "runtime", "violatedCall", "regressionTestSource"],
  additionalProperties: false,
  properties: {
    facts: { type: "array", items: { type: "string" } },
    runtime: { type: "object", additionalProperties: { type: "string" } },
    violatedCall: { type: "string" },
    regressionTestSource: { type: "string" },
    implicatedBaseRules: { type: "array", items: implicatedRuleSchema },
    implicatedHeadRules: { type: "array", items: implicatedRuleSchema },
  },
};
const diffDirectionSchema = {
  type: "object",
  required: ["status", "durationMs"],
  additionalProperties: false,
  properties: {
    status: { enum: ["equivalent", "different", "unknown"] },
    durationMs: { type: "number" },
    error: { type: "string" },
    counterexample: diffCounterexampleSchema,
  },
};
export const diffReportSchema = {
  type: "object",
  required: ["baseFile", "headFile", "equivalent", "status", "predicates", "diagnostics"],
  additionalProperties: false,
  properties: {
    baseFile: { type: "string" },
    headFile: { type: "string" },
    equivalent: { type: "boolean" },
    status: { enum: ["equivalent", "different", "unknown"] },
    solverStartupMs: { type: "number" },
    diagnostics: {
      type: "array",
      items: {
        type: "object",
        required: ["position", "message"],
        additionalProperties: false,
        properties: {
          position: { type: "integer" },
          message: { type: "string" },
          source: { enum: ["base", "head"] },
        },
      },
    },
    predicates: {
      type: "array",
      items: {
        type: "object",
        required: ["predicate", "status", "durationMs", "widened", "narrowed"],
        additionalProperties: false,
        properties: {
          predicate: { type: "string" },
          status: { enum: ["equivalent", "different", "unknown"] },
          durationMs: { type: "number" },
          recursionBound: { type: "integer" },
          widened: diffDirectionSchema,
          narrowed: diffDirectionSchema,
        },
      },
    },
  },
};

const DIFF_STATUS_LABELS: Record<string, string> = {
  equivalent: "EQUIVALENT",
  different: "DIFF",
  unknown: "UNKNOWN",
};

/** Run one git command in the file's directory, failing as an `io-error` with the trimmed stderr. */
function gitIn(directory: string, args: string[]): string {
  try {
    return execFileSync("git", args, {
      encoding: "utf-8",
      cwd: directory,
      stdio: ["ignore", "pipe", "pipe"],
    });
  } catch (error) {
    const raw =
      error instanceof Error && "stderr" in error
        ? (error as { stderr?: unknown }).stderr
        : undefined;
    const stderr = (typeof raw === "string" ? raw : (raw?.toString() ?? "")).trim();
    throw new CommandFailure("io-error", stderr || String(error));
  }
}

/** Read the base revision of a file from git without invoking a shell. */
function readGitRevision(revision: string, file: string): { file: string; source: string } {
  const directory = dirname(resolve(file));
  // Canonicalize both paths: the root git reports and the resolved file path can
  // differ through symlinks, which would corrupt the relative path below.
  const top = realpathSync(gitIn(directory, ["rev-parse", "--show-toplevel"]).trim());
  const canonical = realpathSync(resolve(file));
  const relativePath = relative(top, canonical).replaceAll("\\", "/");
  if (relativePath.startsWith("..") || isAbsolute(relativePath))
    throw new CommandFailure(
      "io-error",
      `Cannot read '${revision}': '${file}' is outside the git repository at '${top}'`,
    );
  const source = gitIn(directory, ["show", `${revision}:${relativePath}`]);
  return { file: `${revision}:${relativePath}`, source };
}

/** Parse and validate one policy, returning diagnostics tagged with its diff side. */
async function parsePolicy(
  source: string,
  side: DiffSource,
): Promise<{ diagnostics: DiffDiagnostic[]; program?: ProgramNode }> {
  const { parseProgram, validateProgramDeclarations, ParseError, LexError } =
    await import("@useverdict/language");
  try {
    const parsed = parseProgram(source);
    if (!parsed.ok) throw parsed.error;
    const errors = validateProgramDeclarations(parsed.program);
    if (errors.length)
      // Preserve each validation error's own source position instead of
      // collapsing the whole program to a single `position: 0` diagnostic.
      return {
        diagnostics: errors.map((error) => ({
          position: error.span.start,
          message: error.message,
          source: side,
        })),
      };
    return { diagnostics: [], program: parsed.program };
  } catch (error) {
    if (error instanceof ParseError || error instanceof LexError)
      return { diagnostics: [{ position: error.position, message: error.message, source: side }] };
    if (error instanceof Error)
      return { diagnostics: [{ position: 0, message: error.message, source: side }] };
    throw error;
  }
}

export const diffDefinition = defineCommandDefinition({
  kind: "finite",
  path: ["diff"],
  aliases: [],
  summary: "Compare two policy versions for equivalence",
  description:
    "Check whether two versions of a Verdict policy or program agree across all valid fact states, reporting any widened or narrowed outcomes with minimized counterexamples and regression tests. Top-level assume statements from either file constrain the comparison.",
  examples: [
    "verdict diff policy.vd policy.refactored.vd --json",
    "verdict diff --git HEAD policy.vd --predicate authorize/3",
  ],
  exitStatuses: [
    "0: no diagnostics and every checked target is equivalent.",
    "1: a source diagnostic, a widened or narrowed outcome, or an undecided check was reported.",
  ],
  scope: "local",
  effects: [],
  availability: { status: "available" },
  input: {
    file: true,
    stdin: false,
    description: "Two Verdict file paths, or a git revision and a file path when using --git.",
  },
  args: {
    base: {
      type: "positional",
      required: true,
      description: "Base .vd file path, or git revision to read from when using --git",
    },
    head: {
      type: "positional",
      required: true,
      description: "Updated .vd file path",
    },
    git: {
      type: "boolean",
      description: "Read the base file from the given git revision",
      default: false,
    },
    predicate: {
      type: "string",
      description:
        "Rule name or name/arity to compare (defaults to authorize/3 in authorization policies)",
    },
    "recursion-bound": {
      type: "string",
      description: "Maximum unrolling depth for recursive rules (default 8)",
    },
    json: jsonArg,
  },
  result: { kind: "json-schema", schema: diffReportSchema },
  normalize: (args) => {
    const bound = args["recursion-bound"];
    // Reject non-numeric and non-integer input before `Number` coercion:
    // `Number("")` and `Number("   ")` are both `0` and would slip through unchecked.
    if (bound !== undefined && !/^\d+$/.test(bound))
      throw new CommandFailure("invalid-arguments", "Invalid recursion bound");
    const recursionBound = bound === undefined ? undefined : Number(bound);
    if (recursionBound !== undefined && !Number.isSafeInteger(recursionBound))
      throw new CommandFailure("invalid-arguments", "Invalid recursion bound");
    const headFile = args.head;
    const headSource = readFileSync(headFile, "utf-8");
    if (args.git) {
      const revision = readGitRevision(args.base, headFile);
      return {
        baseFile: revision.file,
        baseSource: revision.source,
        headFile,
        headSource,
        predicate: args.predicate,
        recursionBound,
      };
    }
    return {
      baseFile: args.base,
      baseSource: readFileSync(args.base, "utf-8"),
      headFile,
      headSource,
      predicate: args.predicate,
      recursionBound,
    };
  },
  handler: async ({ baseFile, baseSource, headFile, headSource, predicate, recursionBound }) => {
    const base = await parsePolicy(baseSource, "base");
    const head = await parsePolicy(headSource, "head");
    const diagnostics: DiffDiagnostic[] = [...base.diagnostics, ...head.diagnostics];
    let report: DiffReport = {
      baseFile,
      headFile,
      equivalent: false,
      status: "unknown",
      predicates: [],
      diagnostics,
    };
    if (!diagnostics.length) {
      const { diffPrograms } = await import("@useverdict/verify");
      try {
        const diff = await diffPrograms(base.program!, head.program!, {
          predicate,
          ...(recursionBound !== undefined ? { recursionBound } : {}),
        });
        const { error, ...comparison } = diff;
        if (error) diagnostics.push({ position: 0, message: error });
        report = { ...comparison, baseFile, headFile, diagnostics };
      } catch (error) {
        diagnostics.push({ position: 0, message: String(error) });
      }
    }
    return {
      result: { baseSource, headSource, report },
      exitCode: diagnostics.length === 0 && report.equivalent ? 0 : 1,
    };
  },
  project: (result) => result.report,
  human: ({ baseSource, headSource, report }) => {
    const records: HumanRecord[] = [];
    for (const diagnostic of report.diagnostics) {
      // Cross-file errors from the equivalence check itself carry no diff side;
      // print them directly instead of a bogus `baseFile:1:1:` location prefix.
      const text =
        diagnostic.source === undefined
          ? diagnostic.message
          : `${formatLocation(
              diagnostic.source === "head" ? report.headFile : report.baseFile,
              diagnostic.source === "head" ? headSource : baseSource,
              diagnostic.position,
            )}: ${diagnostic.message}`;
      records.push({ stream: "stderr", text });
    }
    if (!report.diagnostics.length)
      records.push({
        stream: report.status === "equivalent" ? "stdout" : "stderr",
        text: `${DIFF_STATUS_LABELS[report.status]} ${report.baseFile} ${report.headFile}`,
      });
    const sources = {
      base: { file: report.baseFile, source: baseSource },
      head: { file: report.headFile, source: headSource },
    } as const;
    for (const predicate of report.predicates) {
      records.push({
        stream: predicate.status === "equivalent" ? "stdout" : "stderr",
        text: `  ${DIFF_STATUS_LABELS[predicate.status]} ${predicate.predicate}${
          predicate.recursionBound !== undefined
            ? ` (verified up to recursion depth ${predicate.recursionBound})`
            : ""
        }`,
      });
      for (const [label, direction] of [
        ["widened", predicate.widened],
        ["narrowed", predicate.narrowed],
      ] as const) {
        if (direction.error)
          records.push({ stream: "stderr", text: `    ${label}: ${direction.error}` });
        const example = direction.counterexample;
        if (!example) continue;
        records.push({
          stream: "stderr",
          text: `    ${label}: ${example.violatedCall} (${label === "widened" ? "head newly derives; base does not" : "base still derives; head does not"})`,
        });
        for (const fact of example.facts) records.push({ stream: "stderr", text: `      ${fact}` });
        for (const [side, rules] of [
          ["base", example.implicatedBaseRules],
          ["head", example.implicatedHeadRules],
        ] as const)
          for (const rule of rules ?? [])
            records.push({
              stream: "stderr",
              text: `    Implicated ${side} rule: ${formatLocation(sources[side].file, sources[side].source, rule.position)} ${rule.summary}`,
            });
        for (const [name, value] of Object.entries(example.runtime))
          records.push({ stream: "stderr", text: `      let $${name} = ${value};` });
        records.push({
          stream: "stderr",
          text: `    Regression test:\n${example.regressionTestSource
            .split("\n")
            .map((line) => `      ${line}`)
            .join("\n")}`,
        });
      }
    }
    return records;
  },
});
export default adaptCommand(diffDefinition);
