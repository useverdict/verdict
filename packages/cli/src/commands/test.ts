import {
  diagnosticSchema,
  queryResultSchema,
  assertionResultSchema,
  formatLocation,
} from "../runtime-schemas.js";
import { defineCommandDefinition } from "../command-definition.js";
import { adaptCommand } from "../command-runner.js";
import { jsonArg } from "../config.js";
import { readFileSync } from "node:fs";
import { stringifyValues, toJsonValues } from "@useverdict/values";
import type { TestReport as RuntimeTestReport } from "@useverdict/runtime";
import type { HumanRecord } from "../command-definition.js";

type TestReport = RuntimeTestReport & {
  file: string;
  diagnostics: { position: number; message: string }[];
};
const testReportSchema = {
  type: "object",
  required: ["file", "passed", "tests", "diagnostics"],
  additionalProperties: false,
  properties: {
    file: { type: "string" },
    passed: { type: "boolean" },
    diagnostics: { type: "array", items: diagnosticSchema },
    tests: {
      type: "array",
      items: {
        type: "object",
        required: ["name", "position", "passed", "results", "assertions", "diagnostics"],
        additionalProperties: false,
        properties: {
          name: { type: "string" },
          position: { type: "integer" },
          passed: { type: "boolean" },
          results: { type: "array", items: queryResultSchema },
          diagnostics: { type: "array", items: diagnosticSchema },
          assertions: {
            type: "array",
            items: assertionResultSchema,
          },
        },
      },
    },
  },
};

export const testDefinition = defineCommandDefinition({
  kind: "finite",
  path: ["test"],
  aliases: [],
  summary: "Run isolated inline tests",
  description:
    "Run each inline test in an isolated scope, including fact changes and read-only query blocks with temporary facts and rules. Report predicate-set assertions and diagnostics.",
  examples: ["verdict test policy.vd --json"],
  exitStatuses: [
    "0: no diagnostics and every assertion passed, including files without inline tests.",
    "1: a source diagnostic, evaluation error, or failed assertion was reported.",
  ],
  scope: "local",
  effects: [],
  availability: {
    status: "available",
  },
  input: {
    file: true,
    stdin: false,
    description: "Required Verdict file path; stdin is unsupported.",
  },
  args: {
    file: {
      type: "positional",
      required: true,
      description: "Path to a .vd file containing inline tests",
    },
    json: jsonArg,
  },
  result: { kind: "json-schema", schema: testReportSchema },
  normalize: (args) => ({ file: args.file, source: readFileSync(args.file, "utf-8") }),
  handler: async ({ file, source }) => {
    const { testSource } = await import("@useverdict/runtime/node");
    const { ProgramValidationError, ParseError, LexError } = await import("@useverdict/language");
    const diagnostics: TestReport["diagnostics"] = [];
    let runtimeReport: RuntimeTestReport = { passed: false, tests: [] };
    try {
      runtimeReport = testSource(source);
    } catch (error) {
      if (error instanceof ProgramValidationError)
        diagnostics.push(
          ...error.errors.map((issue) => ({ position: issue.span.start, message: issue.message })),
        );
      else if (error instanceof ParseError || error instanceof LexError)
        diagnostics.push({ position: error.position, message: error.message });
      else throw error;
    }
    const passed = diagnostics.length === 0 && runtimeReport.passed;
    return {
      result: { source, report: { file, passed, tests: runtimeReport.tests, diagnostics } },
      exitCode: passed ? 0 : 1,
    };
  },
  project: (result) => toJsonValues(result.report),
  human: ({ source, report }) => {
    const records: HumanRecord[] = report.diagnostics.map((issue) => ({
      stream: "stderr",
      text: `${formatLocation(report.file, source, issue.position)}: ${issue.message}`,
    }));
    if (!report.tests.length && !report.diagnostics.length)
      records.push({ stream: "stdout", text: "No inline tests found." });
    for (const test of report.tests) {
      const failed = test.assertions.filter((assertion) => !assertion.passed);
      records.push({
        stream: test.passed ? "stdout" : "stderr",
        text: `${test.passed ? "PASS" : "FAIL"} ${formatLocation(report.file, source, test.position)} ${test.name} (${test.assertions.length} ${test.assertions.length === 1 ? "assertion" : "assertions"})`,
      });
      for (const diagnostic of test.diagnostics)
        records.push({
          stream: "stderr",
          text: `  ${formatLocation(report.file, source, diagnostic.position)}: ${diagnostic.message}`,
        });
      for (const assertion of failed)
        records.push({
          stream: "stderr",
          text: `  ${formatLocation(report.file, source, assertion.position)}: ${assertion.text} failed (${assertion.negated ? "not " : ""}${assertion.comparison}); actual ${stringifyValues(assertion.actual)}; expected ${stringifyValues(assertion.expected)}`,
        });
    }
    return records;
  },
});
export default adaptCommand(testDefinition);
