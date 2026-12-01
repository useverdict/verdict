import { compile, parseProgram } from "@useverdict/language";

export function compileRules(source: string) {
  const parsed = parseProgram(source);
  if (!parsed.ok) throw parsed.error;
  return parsed.program.clauses.map(compile);
}
