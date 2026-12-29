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
import type { VerifyResult } from "@useverdict/verify";
import type { HumanRecord } from "../command-definition.js";

type TestReport = RuntimeTestReport & {
  file: string;
  verifications: VerifyResult[];
  solverStartupMs?: number;
  diagnostics: { position: number; message: string }[];
};
const testReportSchema = {
  type: "object",
  required: ["file", "passed", "tests", "verifications", "diagnostics"],
  additionalProperties: false,
  properties: {
    file: { type: "string" },
    passed: { type: "boolean" },
    solverStartupMs: { type: "number" },
    diagnostics: { type: "array", items: diagnosticSchema },
    verifications: {
      type: "array",
      items: {
        type: "object",
        required: ["name", "position", "status", "durationMs", "assertions"],
        additionalProperties: false,
        properties: {
          name: { type: "string" },
          position: { type: "integer" },
          status: { enum: ["pass", "fail", "unknown"] },
          durationMs: { type: "number" },
          recursionBound: { type: "integer" },
          assertions: {
            type: "array",
            items: {
              type: "object",
              required: ["position", "status", "durationMs"],
              additionalProperties: false,
              properties: {
                position: { type: "integer" },
                status: { enum: ["pass", "fail", "unknown"] },
                durationMs: { type: "number" },
                error: { type: "string" },
                counterexample: {
                  type: "object",
                  required: ["facts", "runtime", "violatedCall", "regressionTestSource"],
                  additionalProperties: false,
                  properties: {
                    facts: { type: "array", items: { type: "string" } },
                    runtime: { type: "object", additionalProperties: { type: "string" } },
                    violatedCall: { type: "string" },
                    regressionTestSource: { type: "string" },
                    implicatedRules: {
                      type: "array",
                      items: {
                        type: "object",
                        required: ["position", "summary"],
                        additionalProperties: false,
                        properties: {
                          position: { type: "integer" },
                          summary: { type: "string" },
                        },
                      },
                    },
                  },
                },
              },
            },
          },
        },
      },
    },
    tests: {
      type: "array",
      items: {
        type: "object",
        required: [
          "name",
          "position",
          "passed",
          "results",
          "assertions",
          "diagnostics",
          "warnings",
        ],
        additionalProperties: false,
        properties: {
          name: { type: "string" },
          position: { type: "integer" },
          passed: { type: "boolean" },
          warnings: { type: "array", items: diagnosticSchema },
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
  summary: "Run inline tests and check verify blocks",
  description:
    "Run each inline test in an isolated scope and check verify blocks across all valid fact states. Report assertions, counterexamples, and diagnostics.",
  examples: ["verdict test policy.vd --json"],
  exitStatuses: [
    "0: no diagnostics and every inline test and verify block passed, including files without tests or verify blocks.",
    "1: a source diagnostic, evaluation error, failed assertion, or failed or unknown verification was reported.",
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
      description: "Path to a .vd file containing inline tests or verify blocks",
    },
    json: jsonArg,
  },
  result: { kind: "json-schema", schema: testReportSchema },
  normalize: (args) => ({ file: args.file, source: readFileSync(args.file, "utf-8") }),
  handler: async ({ file, source }) => {
    const { testSource } = await import("@useverdict/runtime/node");
    const { ProgramValidationError, ParseError, LexError, parseProgram } =
      await import("@useverdict/language");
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
    let verifications: VerifyResult[] = [];
    let solverStartupMs: number | undefined;
    if (!diagnostics.length) {
      const parsed = parseProgram(source);
      if (parsed.ok && parsed.program.verifications?.length) {
        try {
          const { verifyProgram } = await import("@useverdict/verify");
          const verification = await verifyProgram(parsed.program);
          verifications = verification.verifications;
          solverStartupMs = verification.solverStartupMs;
        } catch (error) {
          diagnostics.push({ position: 0, message: String(error) });
        }
      }
    }
    const passed =
      diagnostics.length === 0 &&
      runtimeReport.passed &&
      verifications.every((i) => i.status === "pass");
    return {
      result: {
        source,
        report: {
          file,
          passed,
          tests: runtimeReport.tests,
          verifications,
          solverStartupMs,
          diagnostics,
        },
      },
      exitCode: passed ? 0 : 1,
    };
  },
  project: (result) => toJsonValues(result.report),
  human: ({ source, report }) => {
    const records: HumanRecord[] = report.diagnostics.map((issue) => ({
      stream: "stderr",
      text: `${formatLocation(report.file, source, issue.position)}: ${issue.message}`,
    }));
    if (!report.tests.length && !report.verifications.length && !report.diagnostics.length)
      records.push({ stream: "stdout", text: "No inline tests or verify blocks found." });
    for (const test of report.tests) {
      const failed = test.assertions.filter((assertion) => !assertion.passed);
      records.push({
        stream: test.passed ? "stdout" : "stderr",
        text: `${test.passed ? "PASS" : "FAIL"} ${formatLocation(report.file, source, test.position)} ${test.name} (${test.assertions.length} ${test.assertions.length === 1 ? "assertion" : "assertions"})`,
      });
      for (const warning of test.warnings)
        records.push({
          stream: "stderr",
          text: `  ${formatLocation(report.file, source, warning.position)}: warning: ${warning.message}`,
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
    for (const verification of report.verifications) {
      const boundNote =
        verification.recursionBound === undefined
          ? ""
          : ` (verified up to recursion depth ${verification.recursionBound})`;
      records.push({
        stream: verification.status === "pass" ? "stdout" : "stderr",
        text: `${verification.status.toUpperCase()} ${formatLocation(report.file, source, verification.position)} verify "${verification.name}"${boundNote}`,
      });
      for (const assertion of verification.assertions) {
        if (assertion.error) {
          records.push({
            stream: "stderr",
            text: `  ${formatLocation(report.file, source, assertion.position)}: ${assertion.error}`,
          });
        }
        if (assertion.counterexample) {
          records.push({
            stream: "stderr",
            text: `  Violation: ${assertion.counterexample.violatedCall}`,
          });
          for (const rule of assertion.counterexample.implicatedRules ?? [])
            records.push({
              stream: "stderr",
              text: `  Implicated rule: ${formatLocation(report.file, source, rule.position)} ${rule.summary}`,
            });
          records.push({
            stream: "stderr",
            text: `  Regression test:\n${assertion.counterexample.regressionTestSource
              .split("\n")
              .map((line) => `    ${line}`)
              .join("\n")}`,
          });
        }
      }
    }
    return records;
  },
});
export default adaptCommand(testDefinition);
