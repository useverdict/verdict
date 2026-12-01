import { readFileSync } from "node:fs";
import { stringifyValues, toJsonValues } from "@useverdict/values";
import type { RunResult } from "@useverdict/runtime";
import { defineCommandDefinition, type HumanRecord } from "../command-definition.js";
import { adaptCommand } from "../command-runner.js";
import { jsonArg } from "../config.js";
import {
  assertionResultSchema,
  diagnosticSchema,
  formatLocation,
  queryResultSchema,
} from "../runtime-schemas.js";

type RunReport = RunResult & {
  file: string;
  passed: boolean;
  diagnostics: { position: number; message: string }[];
};
const runReportSchema = {
  type: "object",
  required: ["file", "passed", "results", "diagnostics"],
  additionalProperties: false,
  properties: {
    file: { type: "string" },
    passed: { type: "boolean" },
    results: { type: "array", items: queryResultSchema },
    assertions: { type: "array", items: assertionResultSchema },
    diagnostics: { type: "array", items: diagnosticSchema },
  },
};
export const runDefinition = defineCommandDefinition({
  kind: "finite",
  path: ["run"],
  aliases: [],
  summary: "Run a Verdict script",
  description: "Execute a runnable Verdict file locally.",
  examples: ["verdict run script.vd --json"],
  exitStatuses: ["0: execution succeeded.", "1: a diagnostic or failed assertion was reported."],
  scope: "local",
  effects: [],
  availability: { status: "available" },
  args: {
    file: { type: "positional", required: true, description: "Path to a runnable .vd file" },
    json: jsonArg,
  },
  input: {
    file: true,
    stdin: false,
    description: "Required Verdict file path; stdin is unsupported.",
  },
  result: { kind: "json-schema", schema: runReportSchema },
  normalize: (args) => ({ file: args.file, source: readFileSync(args.file, "utf-8") }),
  handler: async ({ file, source }) => {
    const { runSource } = await import("@useverdict/runtime/node");
    const { AssertionFailure, ProgramExecutionError } = await import("@useverdict/runtime");
    const { ProgramValidationError, ParseError, LexError } = await import("@useverdict/language");
    let report: RunReport = { file, passed: false, results: [], diagnostics: [] };
    try {
      report = { file, passed: true, ...runSource(source), diagnostics: [] };
    } catch (error) {
      if (error instanceof AssertionFailure) report.assertions = [error.assertion];
      else if (error instanceof ProgramValidationError)
        report.diagnostics = error.errors.map((issue) => ({
          position: issue.span.start,
          message: issue.message,
        }));
      else if (
        error instanceof ParseError ||
        error instanceof LexError ||
        error instanceof ProgramExecutionError
      )
        report.diagnostics = [{ position: error.position, message: error.message }];
      else throw error;
    }
    return { result: { source, report }, exitCode: report.passed ? 0 : 1 };
  },
  project: (result) => toJsonValues(result.report),
  human: ({ source, report }) => {
    const records: HumanRecord[] = report.diagnostics.map((issue) => ({
      stream: "stderr",
      text: `${formatLocation(report.file, source, issue.position)}: ${issue.message}`,
    }));
    for (const assertion of report.assertions ?? [])
      if (!assertion.passed)
        records.push({
          stream: "stderr",
          text: `${formatLocation(report.file, source, assertion.position)}: ${assertion.text} failed (${assertion.negated ? "not " : ""}${assertion.comparison}); actual ${stringifyValues(assertion.actual)}; expected ${stringifyValues(assertion.expected)}`,
        });
    for (const result of report.results)
      records.push({ stream: "stdout", text: stringifyValues(result) });
    if (report.passed && !report.results.length)
      records.push({ stream: "stdout", text: "Run passed." });
    return records;
  },
});
export default adaptCommand(runDefinition);
