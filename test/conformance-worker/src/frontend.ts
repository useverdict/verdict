import { createInterface } from "node:readline";
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import type { ProgramValidationOptions } from "@useverdict/language";
import { describeProgram, parseProgram } from "@useverdict/language";

const syntaxOnly = process.argv.includes("--syntax-only-worker");
const require = createRequire(import.meta.url);
const fromFormatter = createRequire(require.resolve("@useverdict/fmt"));
const { Parser, Language } = fromFormatter("web-tree-sitter");
await Parser.init();
const parser = new Parser();
parser.setLanguage(
  await Language.load(readFileSync(fromFormatter.resolve("@useverdict/tree-sitter/wasm"))),
);
for await (const line of createInterface({ input: process.stdin })) {
  const { id, policyVd, ...options }: ProgramValidationOptions & { id: string; policyVd: string } =
    JSON.parse(line);
  let result;
  try {
    if (syntaxOnly) {
      const tree = parser.parse(policyVd);
      result = { accepted: !tree.rootNode.hasError };
      tree.delete();
    } else {
      const parsed = parseProgram(policyVd, { skipVerification: true, programSyntax: true });
      if (!parsed.ok) throw parsed.error;
      result = { accepted: true, describe: describeProgram(parsed.program, options) };
    }
  } catch (error) {
    result = { accepted: false, errorMessage: String(error) };
  }
  console.log(JSON.stringify({ id, ok: true, ...result }));
}
