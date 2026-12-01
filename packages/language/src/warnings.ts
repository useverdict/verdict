import { lowerProgramAttributes } from "./attribute-lowering.js";
import type { BodyNode, ProgramNode } from "./ast.js";
import type { Span } from "./span.js";
import { resolveValidationOptions } from "./validation-directives.js";
import type { ProgramValidationOptions } from "./validation-directives.js";

/** Advisory source diagnostic; warnings do not prevent program compilation. */
export type ProgramWarning = {
  code: "mixed-arity";
  message: string;
  span: Span;
};

/**
 * Collect advisory warnings independently of program validation errors.
 * @param program Complete parsed program, including declarations and inline tests.
 * @param options Host overrides; source directives and profile defaults apply otherwise.
 * @returns One mixed-arity warning per additional signature when enabled. Invalid
 * directives remain the responsibility of validateProgramDeclarations, even when warnings are off.
 */
export function validateProgramWarnings(
  program: ProgramNode,
  options: ProgramValidationOptions = {},
): ProgramWarning[] {
  const { strictArity } = resolveValidationOptions(program, options);
  if (strictArity === "off") return [];

  program = lowerProgramAttributes(program);

  const predicates: { name: string; arity: number; span: Span }[] = [];
  const testWarnings: ProgramWarning[] = [];
  for (const fact of program.factDeclarations) {
    predicates.push({ name: fact.name, arity: fact.types.length, span: fact.span });
  }
  for (const clause of program.clauses) {
    predicates.push({
      name: clause.head.name,
      arity: clause.head.args.length,
      span: clause.head.span,
    });
    if (clause.body) collectBodyPredicates(clause.body, predicates);
  }
  for (const statement of [...program.queries, ...program.assertions]) {
    const predicate = statement.predicate;
    predicates.push({ name: predicate.name, arity: predicate.args.length, span: predicate.span });
  }
  for (const assertion of program.assertions)
    for (const predicate of assertion.expected)
      predicates.push({ name: predicate.name, arity: predicate.args.length, span: predicate.span });
  for (const mutation of program.mutations)
    for (const predicate of [...mutation.inserts, ...mutation.deletes])
      predicates.push({ name: predicate.name, arity: predicate.args.length, span: predicate.span });
  for (const block of [...program.tests, ...program.queryBlocks]) {
    const scope = block.scope;
    // Warnings use inherited declarations, but signatures from sibling tests never interact.
    const combined = {
      ...scope,
      comments: program.comments,
      tests: [],
      clauses: [...program.clauses, ...scope.clauses],
      factDeclarations: [...program.factDeclarations, ...scope.factDeclarations],
    };
    for (const warning of validateProgramWarnings(combined, { strictArity })) {
      if (warning.span.start >= scope.span.start) testWarnings.push(warning);
    }
  }
  predicates.sort((a, b) => a.span.start - b.span.start);

  const signatures = new Map<string, Set<number>>();
  const warnings: ProgramWarning[] = [];
  for (const { name, arity, span } of predicates) {
    // Unsupported counts are validation errors, not additional usable signatures.
    if (arity < 1 || arity > 3) continue;
    const seen = signatures.get(name);
    if (!seen) {
      signatures.set(name, new Set([arity]));
    } else if (!seen.has(arity)) {
      warnings.push({
        code: "mixed-arity",
        message: `Predicate '${name}' is used with both ${seen.values().next().value} and ${arity} arguments; these are separate predicates`,
        span,
      });
      seen.add(arity);
    }
  }
  return [...warnings, ...testWarnings].sort((a, b) => a.span.start - b.span.start);
}

/** Collect predicate calls through nested boolean expressions, excluding comparisons. */
function collectBodyPredicates(
  body: BodyNode,
  predicates: { name: string; arity: number; span: Span }[],
): void {
  switch (body.kind) {
    case "predicate":
      predicates.push({ name: body.name, arity: body.args.length, span: body.span });
      break;
    case "and":
    case "or":
      for (const operand of body.operands) collectBodyPredicates(operand, predicates);
      break;
    case "not":
      collectBodyPredicates(body.operand, predicates);
      break;
    case "comparison":
      break;
  }
}
