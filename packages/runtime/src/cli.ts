import { readFileSync } from "node:fs";
import { stringifyValues } from "@useverdict/values";
import { LexError, ParseError, ProgramValidationError } from "@useverdict/language";
import { ProgramExecutionError } from "./index.js";
import { runSource, testSource } from "./node.js";

/** Execute one local file, buffering all JSON until the runtime succeeds. */
function main(args: string[]): void {
  const testMode = args.length === 2 && args[0] === "test";
  const file = testMode ? args[1] : args[0];
  if ((!testMode && args.length !== 1) || !file || file.startsWith("-")) {
    process.stderr.write("Usage: vdrt [test] <file.vd>\n");
    process.exitCode = 1;
    return;
  }
  let source = "";
  try {
    source = readFileSync(file, "utf8");
    const report = testMode ? testSource(source) : runSource(source);
    process.stdout.write(`${stringifyValues(report)}\n`);
    if ("passed" in report && !report.passed) process.exitCode = 1;
  } catch (error) {
    const position =
      error instanceof ProgramValidationError
        ? error.errors[0]?.span.start
        : error instanceof LexError ||
            error instanceof ParseError ||
            error instanceof ProgramExecutionError
          ? error.position
          : undefined;
    const prefix = position === undefined ? file : location(file, source, position);
    process.stderr.write(`${prefix}: ${error instanceof Error ? error.message : String(error)}\n`);
    process.exitCode = 1;
  }
}

/** Format a UTF-16 source offset as a one-based line and column for CLI diagnostics. */
function location(file: string, source: string, offset: number): string {
  const lines = source.slice(0, offset).split(/\r\n|\r|\n/);
  return `${file}:${lines.length}:${lines.at(-1)!.length + 1}`;
}

main(process.argv.slice(2));
