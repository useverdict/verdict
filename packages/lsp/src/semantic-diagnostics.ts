/**
 * Semantic diagnostics for the Verdict LSP.
 *
 * Walks a tree-sitter CST to check for semantic issues that go beyond syntax:
 * arity consistency, variable safety, type conflicts, and code-smell warnings.
 *
 * Should only be run on trees with no syntax errors — tree-sitter's error
 * recovery can produce misleading shapes that cause false positives.
 */

import {
  LexError,
  parseProgram,
  resolveValidationOptions,
  validateForTooling,
  validateProgramWarnings,
  type ProgramValidationOptions,
} from "@useverdict/language";
import type { SyntaxNode } from "./parser.js";
import { Diagnostic, DiagnosticSeverity } from "vscode-languageserver";

/**
 * Extract validation diagnostics and inferred settings from a parsed CST.
 *
 * Walks the tree once to collect predicate metadata, then produces diagnostics
 * from that metadata. Returns errors for constraint violations and warnings
 * for code smells.
 */
export function extractSemanticDiagnostics(
  root: SyntaxNode,
  options: ProgramValidationOptions = {},
): Diagnostic[] {
  const diagnostics: Diagnostic[] = [];
  checkScopeDiagnostics(root, diagnostics);
  checkLanguageValidation(root, diagnostics, options);
  return diagnostics;
}

/**
 * Check rule and statement syntax trees within each lexical scope.
 * @param scope Root program or local test block to inspect.
 * @param diagnostics Accumulated source diagnostics.
 * @returns Nothing; appends scope diagnostics to the supplied collection.
 */
function checkScopeDiagnostics(scope: SyntaxNode, diagnostics: Diagnostic[]): void {
  const statementsInScope = (node: SyntaxNode): SyntaxNode[] =>
    node.namedChildren.flatMap((child) =>
      child.type === "tag_block" ? statementsInScope(child) : [child],
    );
  const children = statementsInScope(scope);
  const clauses = children.filter((node) => node.type === "clause");
  const statements = children.filter((node) =>
    [
      "clause",
      "fact_declaration",
      "query_statement",
      "assertion_statement",
      "data_invariant",
      "assume_statement",
      "commit_block",
      "delete_statement",
    ].includes(node.type),
  );
  checkPredicateTermCounts(statements, diagnostics);
  for (const clause of clauses) checkUnsafeHeadVariables(clause, diagnostics);
  checkSingletonVariables(clauses, diagnostics);
  checkDuplicateClauses(clauses, diagnostics);
  checkTautologicalComparisons(clauses, diagnostics);
  checkContradictoryComparisons(clauses, diagnostics);
  for (const block of scope.namedChildren.filter((node) =>
    ["test_block", "query_block", "verify_block"].includes(node.type),
  ))
    checkScopeDiagnostics(block, diagnostics);
}

function checkLanguageValidation(
  root: SyntaxNode,
  diagnostics: Diagnostic[],
  options: ProgramValidationOptions,
): void {
  const source = root.text;
  const position = (offset: number): { line: number; character: number } => {
    const prefix = source.slice(0, offset);
    const line = prefix.split("\n").length - 1;
    return {
      line: line + root.startPosition.row,
      character:
        offset - prefix.lastIndexOf("\n") - 1 + (line === 0 ? root.startPosition.column : 0),
    };
  };
  const syntaxError = (message: string, offset: number): void => {
    diagnostics.push({
      code: "policy-syntax",
      message,
      severity: DiagnosticSeverity.Error,
      source: "verdict",
      range: { start: position(offset), end: position(Math.min(offset + 1, source.length)) },
    });
  };
  let parsed: ReturnType<typeof parseProgram>;
  try {
    parsed = parseProgram(source);
  } catch (error) {
    if (!(error instanceof LexError)) throw error;
    syntaxError(error.message, error.position);
    return;
  }
  if (!parsed.ok) {
    syntaxError(parsed.error.message, parsed.error.position);
    return;
  }
  const { program } = parsed;
  const { mode, profile, modeSource, profileSource } = resolveValidationOptions(program, options);
  if (modeSource === "detected" || profileSource === "detected") {
    const start = { line: 0, character: 0 };
    const inferredOptions = [
      ...(modeSource === "detected" ? [`// @verdict:validate mode=${mode}`] : []),
      ...(profileSource === "detected" ? [`@profile("${profile}")`] : []),
    ];
    diagnostics.push({
      code: "inferred-validation-settings",
      message: `Validation uses ${mode} mode and the ${profile} profile. Set the inferred settings explicitly with ${inferredOptions.join(" and ")} to hide this message.`,
      severity: DiagnosticSeverity.Information,
      source: "verdict",
      range: { start, end: start },
    });
  }
  for (const error of validateForTooling(program, options)) {
    if (!error.code) continue;
    diagnostics.push({
      code: error.code,
      message: error.message,
      severity: DiagnosticSeverity.Error,
      source: "verdict",
      range: { start: position(error.span.start), end: position(error.span.end) },
    });
  }
  for (const warning of validateProgramWarnings(program, options)) {
    diagnostics.push({
      code: warning.code,
      message: warning.message,
      severity: DiagnosticSeverity.Warning,
      source: "verdict",
      range: { start: position(warning.span.start), end: position(warning.span.end) },
    });
  }
}

// --- Error checks ---

/**
 * Every predicate must have between 1 and 3 arguments.
 */
function checkPredicateTermCounts(statements: SyntaxNode[], diagnostics: Diagnostic[]): void {
  for (const statement of statements) {
    for (const pred of collectAllPredicates(statement)) {
      const arity = predicateArity(pred);
      if (arity < 1 || arity > 3) {
        diagnostics.push(
          makeDiagnostic(
            pred,
            `Predicates must have between 1 and 3 arguments, got ${arity}`,
            DiagnosticSeverity.Error,
          ),
        );
      }
    }
  }
}

/**
 * Every variable in the clause head must appear in a positive body position.
 */
function checkUnsafeHeadVariables(clause: SyntaxNode, diagnostics: Diagnostic[]): void {
  const head = clauseHead(clause);
  if (!head) return;
  const headVars = collectPredicateVariables(head);
  if (headVars.length === 0) return;

  const body = clauseBody(clause);

  if (!body) {
    // No body — all head variables are unsafe (must be a ground fact).
    for (const { name, node } of headVars) {
      diagnostics.push(
        makeDiagnostic(
          node,
          `Unsafe variable '${name}' in rule head: not bound by a positive body condition`,
          DiagnosticSeverity.Error,
        ),
      );
    }
    return;
  }

  const positiveVars = collectPositiveBodyVariables(body);

  for (const { name, node } of headVars) {
    if (!name.startsWith("_") && !positiveVars.has(name)) {
      diagnostics.push(
        makeDiagnostic(
          node,
          `Unsafe variable '${name}' in rule head: not bound by a positive body condition. Use an underscore-prefixed name if the caller supplies this argument`,
          DiagnosticSeverity.Warning,
          "unsafe-head-variable",
        ),
      );
    }
  }
}

// --- Warning checks ---

/**
 * Variables that appear only once in a clause are likely typos.
 */
function checkSingletonVariables(clauses: SyntaxNode[], diagnostics: Diagnostic[]): void {
  for (const clause of clauses) {
    const body = clauseBody(clause);
    if (!body) continue;
    const counts = new Map<
      string,
      { count: number; firstNode: SyntaxNode; usedInExpression: boolean }
    >();
    for (const variable of collectAllVariables(clause)) {
      const name = variableVarName(variable);
      if (!name) continue;
      const usedInExpression =
        variable.parent?.type === "comparison" || variable.parent?.type === "property_access";
      const entry = counts.get(name);
      if (entry) {
        entry.count++;
        entry.usedInExpression ||= usedInExpression;
      } else {
        counts.set(name, { count: 1, firstNode: variable, usedInExpression });
      }
    }

    for (const [name, { count, firstNode, usedInExpression }] of counts) {
      if (name.startsWith("_")) {
        if (count > 1 || usedInExpression) {
          diagnostics.push(
            makeDiagnostic(
              firstNode,
              `Variable '${name}' is used in this rule. Remove the leading underscore to show that it is used`,
              DiagnosticSeverity.Warning,
              "used-underscore-variable",
            ),
          );
        }
      } else if (count === 1) {
        const qualifier = firstNode.namedChildren.find((child) => child.type === "type_name");
        const wildcard = qualifier ? `_: ${qualifier.text}` : "_";
        const hint =
          firstNode.parent?.type === "arg_list"
            ? `. Use '${wildcard}' if this argument is intentionally unused`
            : "";
        diagnostics.push(
          makeDiagnostic(
            firstNode,
            `Variable '${name}' appears only once in this rule${hint}`,
            DiagnosticSeverity.Warning,
            "singleton-variable",
          ),
        );
      }
    }
  }
}

/**
 * Exact duplicate clauses (ignoring labels) are redundant.
 */
function checkDuplicateClauses(clauses: SyntaxNode[], diagnostics: Diagnostic[]): void {
  const seen = new Map<string, true>();

  for (const clause of clauses) {
    const head = clauseHead(clause);
    if (!clauseBody(clause) && head && collectPredicateVariables(head).length === 0) continue;
    const key = clauseStructuralKey(clause);
    if (seen.has(key)) {
      diagnostics.push(
        makeDiagnostic(clause, "Duplicate rule", DiagnosticSeverity.Warning, "duplicate-rule"),
      );
    } else {
      seen.set(key, true);
    }
  }
}

/**
 * Comparisons where both sides are syntactically identical with `=` are tautological.
 */
function checkTautologicalComparisons(clauses: SyntaxNode[], diagnostics: Diagnostic[]): void {
  for (const clause of clauses) {
    const body = clauseBody(clause);
    if (!body) continue;
    for (const comp of collectBodyComparisons(body)) {
      const op = comparisonOp(comp);
      if (op !== "=") continue;
      const [left, right] = comparisonOperands(comp);
      if (left && right && termsEqual(left, right)) {
        diagnostics.push(
          makeDiagnostic(
            comp,
            "Tautological comparison: both sides are identical",
            DiagnosticSeverity.Warning,
            "tautological-comparison",
          ),
        );
      }
    }
  }
}

/**
 * Comparisons that are always false: different constants with `=`,
 * or same variable with `!=`.
 */
function checkContradictoryComparisons(clauses: SyntaxNode[], diagnostics: Diagnostic[]): void {
  for (const clause of clauses) {
    const body = clauseBody(clause);
    if (!body) continue;
    for (const comp of collectBodyComparisons(body)) {
      const op = comparisonOp(comp);
      const [left, right] = comparisonOperands(comp);
      if (!left || !right) continue;

      if (op === "=" && areDifferentConstants(left, right)) {
        diagnostics.push(
          makeDiagnostic(
            comp,
            "Contradictory comparison: different constants compared with '='",
            DiagnosticSeverity.Warning,
            "contradictory-comparison",
          ),
        );
      } else if (op === "!=" && termsEqual(left, right)) {
        diagnostics.push(
          makeDiagnostic(
            comp,
            "Contradictory comparison: same variable compared with '!='",
            DiagnosticSeverity.Warning,
            "contradictory-comparison",
          ),
        );
      }
    }
  }
}

// --- CST navigation helpers ---

function clauseHead(clause: SyntaxNode): SyntaxNode | undefined {
  return clause.namedChildren.find((n) => n.type === "predicate");
}

function clauseBody(clause: SyntaxNode): SyntaxNode | undefined {
  return clause.namedChildren.find((n) => n.type === "body");
}

function predicateArity(pred: SyntaxNode): number {
  if (pred.type === "property_access") return 3;
  const declarationTypes = pred.namedChildren.find((n) => n.type === "declaration_types");
  if (declarationTypes)
    return declarationTypes.namedChildren.filter((n) => n.type === "declaration_type").length;
  const argList = pred.namedChildren.find((n) => n.type === "arg_list");
  if (!argList) return 0;
  // Terms in arg_list are named children that are term types.
  return argList.namedChildren.filter(isTermNode).length;
}

function variableVarName(variable: SyntaxNode): string | undefined {
  return variable.namedChildren.find((n) => n.type === "var_name")?.text;
}

function isTermNode(node: SyntaxNode): boolean {
  return (
    node.type === "property_access" ||
    node.type === "variable" ||
    node.type === "demand_variable" ||
    node.type === "anonymous_variable" ||
    node.type === "identity" ||
    node.type === "string" ||
    node.type === "integer" ||
    node.type === "runtime_constant" ||
    node.type === "boolean"
  );
}

/** Collect all predicate nodes in a statement. */
function collectAllPredicates(statement: SyntaxNode): SyntaxNode[] {
  if (statement.type === "fact_declaration") return [statement];
  const predicates: SyntaxNode[] = [];
  if (
    statement.type === "assertion_statement" ||
    statement.type === "data_invariant" ||
    statement.type === "assume_statement" ||
    statement.type === "commit_block"
  ) {
    walkCST(statement, (node) => {
      if (node.type === "predicate" || node.type === "property_access") predicates.push(node);
    });
    return predicates;
  }
  const head = clauseHead(statement);
  if (head) predicates.push(head);
  const body = clauseBody(statement);
  if (body) predicates.push(...collectBodyPredicates(body));
  return predicates;
}

/** Collect all variable nodes in a clause (head + body). */
function collectAllVariables(clause: SyntaxNode): SyntaxNode[] {
  const variables: SyntaxNode[] = [];
  walkCST(clause, (node) => {
    if (node.type === "variable") variables.push(node);
  });
  return variables;
}

/** Collect predicate variables as name+node pairs. */
function collectPredicateVariables(pred: SyntaxNode): { name: string; node: SyntaxNode }[] {
  const vars: { name: string; node: SyntaxNode }[] = [];
  const argList = pred.namedChildren.find((n) => n.type === "arg_list");
  if (!argList) return vars;
  for (const child of argList.namedChildren) {
    if (child.type === "variable") {
      const name = variableVarName(child);
      if (name) vars.push({ name, node: child });
    }
  }
  return vars;
}

/** Collect predicate nodes from a body expression. */
function collectBodyPredicates(body: SyntaxNode): SyntaxNode[] {
  const predicates: SyntaxNode[] = [];
  walkCST(body, (node) => {
    if (node.type === "predicate" || node.type === "property_access") predicates.push(node);
  });
  return predicates;
}

/** Collect comparison nodes from a body expression. */
function collectBodyComparisons(body: SyntaxNode): SyntaxNode[] {
  const comparisons: SyntaxNode[] = [];
  walkCST(body, (node) => {
    if (node.type === "comparison") comparisons.push(node);
  });
  return comparisons;
}

/**
 * Collect variable names that appear in positive (non-negated) body positions.
 */
function collectPositiveBodyVariables(body: SyntaxNode): Set<string> {
  const vars = new Set<string>();
  collectVarsWithPolarity(body, true, vars, new Set());
  return vars;
}

/**
 * Walk a body expression, collecting variable names into positive or negative
 * sets based on current polarity.
 */
function collectVarsWithPolarity(
  node: SyntaxNode,
  isPositive: boolean,
  positiveVars: Set<string>,
  negatedVars: Set<string>,
): void {
  if (node.type === "not_expr") {
    // Flip polarity for the operand (skip the "not" keyword child).
    for (const child of node.namedChildren) {
      collectVarsWithPolarity(child, !isPositive, positiveVars, negatedVars);
    }
    return;
  }

  if (node.type === "variable") {
    const name = variableVarName(node);
    if (name) {
      if (isPositive) positiveVars.add(name);
      else negatedVars.add(name);
    }
    return;
  }

  for (const child of node.namedChildren) {
    collectVarsWithPolarity(child, isPositive, positiveVars, negatedVars);
  }
}

/** Walk all named descendants of a CST node. */
function walkCST(node: SyntaxNode, visit: (node: SyntaxNode) => void): void {
  visit(node);
  for (const child of node.namedChildren) {
    walkCST(child, visit);
  }
}

/** Get the operator text from a comparison node. */
function comparisonOp(comp: SyntaxNode): string | undefined {
  return comp.namedChildren.find((n) => n.type === "comp_op")?.text;
}

/** Get the two term operands of a comparison. */
function comparisonOperands(comp: SyntaxNode): [SyntaxNode | undefined, SyntaxNode | undefined] {
  const terms = comp.namedChildren.filter(isTermNode);
  return [terms[0], terms[1]];
}

/** Check if two term nodes are syntactically identical. */
function termsEqual(a: SyntaxNode, b: SyntaxNode): boolean {
  return (
    a.type !== "property_access" &&
    b.type !== "property_access" &&
    a.type === b.type &&
    a.text === b.text
  );
}

/** Check if two term nodes are different constant literals. */
function areDifferentConstants(a: SyntaxNode, b: SyntaxNode): boolean {
  const constantTypes = new Set(["string", "integer", "boolean"]);
  return constantTypes.has(a.type) && constantTypes.has(b.type) && a.text !== b.text;
}

/**
 * Build a structural key for a clause, ignoring labels.
 * Two clauses with the same key are duplicates.
 */
function clauseStructuralKey(clause: SyntaxNode): string {
  // Rebuild the text without the label.
  const parts: string[] = [];
  for (const child of clause.namedChildren) {
    if (child.type === "label") continue;
    parts.push(normalizeWhitespace(child.text));
  }
  return parts.join(" ");
}

function normalizeWhitespace(text: string): string {
  return text.replace(/\s+/g, " ").trim();
}

function makeDiagnostic(
  node: SyntaxNode,
  message: string,
  severity: DiagnosticSeverity,
  code?: string,
): Diagnostic {
  return {
    range: {
      start: { line: node.startPosition.row, character: node.startPosition.column },
      end: { line: node.endPosition.row, character: node.endPosition.column },
    },
    severity,
    code,
    source: "verdict",
    message,
  };
}

/** Check only assumption consistency, leaving assertion evaluation to verdict test. */
export async function extractAssumptionDiagnostics(
  source: string,
  recursionBound?: number,
): Promise<Diagnostic[]> {
  const parsed = parseProgram(source);
  if (!parsed.ok) return [];
  const { program } = parsed;
  const blocks = program.verifications?.filter(
    (block) =>
      program.assumptions?.some((s) => !s.dataInvariant) ||
      block.statements.some((s) => s.kind === "assume"),
  );
  if (!blocks?.length) return [];
  const { Z3Solver, checkAssumptions } = await import("@useverdict/verify");
  const solver = new Z3Solver();
  const diagnostics: Diagnostic[] = [];
  try {
    for (const block of blocks) {
      const issue = await checkAssumptions(
        program,
        solver,
        block.statements.filter((s) => s.kind === "assume"),
        recursionBound,
      );
      if (!issue) continue;
      const lines = source.slice(0, block.span.start).split("\n");
      const start = { line: lines.length - 1, character: lines.at(-1)!.length };
      diagnostics.push({
        source: "verdict",
        message: issue.error,
        code:
          issue.status === "fail" ? "contradictory-assumptions" : "unknown-assumption-consistency",
        severity: issue.status === "fail" ? DiagnosticSeverity.Error : DiagnosticSeverity.Warning,
        range: { start, end: { ...start, character: start.character + 6 } },
      });
    }
  } finally {
    await solver.close();
  }
  return diagnostics;
}
