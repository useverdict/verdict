import { defineStreamDefinition } from "../command-definition.js";
import { readFileSync, writeFileSync } from "node:fs";
import { text } from "node:stream/consumers";
import type { HumanRecord } from "../command-definition.js";
export const fmtDefinition = defineStreamDefinition({
  path: ["fmt"],
  aliases: [],
  summary: "Format Verdict programs and scripts",
  description: "Format Verdict source, check formatting, or write formatted files.",
  examples: ["verdict fmt policy.vd --check", "verdict fmt policy.vd --write"],
  kind: "raw",
  exitStatuses: [
    "0: input was formatted, or all checked files already matched. With no file paths, stdin is formatted regardless of --check or --write.",
    "1: --check found a file whose formatting would change.",
  ],
  scope: "local",
  effects: ["format output or write files"],
  availability: {
    status: "available",
  },
  input: {
    file: true,
    stdin: true,
    description:
      "File paths, or stdin when no files are supplied. With stdin, --check and --write are ignored and formatted source is printed.",
  },
  stdout:
    "Default: policy source. --write: acknowledgements for changed files. --check: stderr diagnostics for changed files, no stdout.",
  lifecycle: "Completes after formatting the supplied input.",
  args: {
    write: {
      type: "boolean",
      alias: "w",
      description: "Format files in place",
      default: false,
    },
    check: {
      type: "boolean",
      description: "Exit non-zero if any file would change (for CI)",
      default: false,
    },
    files: {
      type: "positional",
      description: "Files to format (reads stdin if none given)",
      required: false,
    },
  },
  result: {
    kind: "source",
    description:
      "Default: policy source. --write: acknowledgements for changed files. --check: stderr diagnostics for changed files, no stdout.",
  },
  variadic: "files",
  normalize: (args) => args,
  async handler(args) {
    const records: HumanRecord[] = [];
    const { format } = await import("@useverdict/fmt");

    const files = args._ ?? [];

    if (files.length === 0) {
      // Read stdin asynchronously so pipes, subprocess socketpairs, and non-blocking fds all work.
      const source = await text(process.stdin);
      const formatted = await format(source);
      records.push({ stream: "stdout", text: formatted, newline: false });
      return { records, exitCode: 0 };
    }

    let allFormatted = true;

    for (const file of files) {
      const source = readFileSync(file, "utf-8");
      const formatted = await format(source);

      if (args.check) {
        if (formatted !== source) {
          records.push({ stream: "stderr", text: `${file}: not formatted` });
          allFormatted = false;
        }
        continue;
      }

      if (args.write) {
        if (formatted !== source) {
          writeFileSync(file, formatted);
          records.push({ stream: "stdout", text: `${file}: formatted` });
        }
        continue;
      }

      // Default: print to stdout
      records.push({ stream: "stdout", text: formatted, newline: false });
    }

    return { records, exitCode: args.check && !allFormatted ? 1 : 0 };
  },
});
