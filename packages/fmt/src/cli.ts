#!/usr/bin/env node

import { readFileSync, writeFileSync } from "node:fs";
import { text } from "node:stream/consumers";
import { parseArgs } from "node:util";
import { format } from "./index.js";

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    write: { type: "boolean", short: "w", default: false },
    check: { type: "boolean", default: false },
    help: { type: "boolean", short: "h", default: false },
  },
});

if (values.help) {
  console.log(`Usage: verdict-fmt [options] [files...]

Options:
  --write, -w    Format files in place
  --check        Exit non-zero if any file would change (for CI)
  --help, -h     Show this help

If no files are given, reads from stdin and writes to stdout.`);
  process.exit(0);
}

async function main() {
  if (positionals.length === 0) {
    // Read stdin asynchronously so pipes, subprocess socketpairs, and non-blocking fds all work.
    const source = await text(process.stdin);
    const formatted = await format(source);
    process.stdout.write(formatted);
    return;
  }

  let allFormatted = true;

  for (const file of positionals) {
    const source = readFileSync(file, "utf-8");
    const formatted = await format(source);

    if (values.check) {
      if (formatted !== source) {
        console.error(`${file}: not formatted`);
        allFormatted = false;
      }
      continue;
    }

    if (values.write) {
      if (formatted !== source) {
        writeFileSync(file, formatted);
        console.log(`${file}: formatted`);
      }
      continue;
    }

    // Default: print to stdout
    process.stdout.write(formatted);
  }

  if (values.check && !allFormatted) {
    process.exit(1);
  }
}

main().catch((err) => {
  console.error(err.message);
  process.exit(1);
});
