import type { ProgramValidationOptions } from "@useverdict/language";
import { DiagnosticSeverity } from "vscode-languageserver";
import type { Diagnostic } from "vscode-languageserver";
import { getParser, resolveDefaultParserPaths } from "./parser.js";
import { extractSemanticDiagnostics } from "./semantic-diagnostics.js";

/** Return editor warnings for source that has passed language validation. */
export async function lintProgramWarnings(
  source: string,
  options: ProgramValidationOptions = {},
): Promise<Diagnostic[]> {
  const parser = await getParser(resolveDefaultParserPaths());
  const tree = parser.parse(source);
  try {
    if (tree.rootNode.hasError) return [];
    return extractSemanticDiagnostics(tree.rootNode, options).filter(
      (diagnostic) => diagnostic.severity === DiagnosticSeverity.Warning,
    );
  } finally {
    tree.delete();
  }
}
