import { lowerProgramAttributes } from "./attribute-lowering.js";
import type { BodyNode, ProgramNode } from "./ast.js";
import type { ValidationError } from "./validate.js";

export const comparisonPredicates: ReadonlySet<string> = new Set([
  "eq",
  "neq",
  "lt",
  "lte",
  "gt",
  "gte",
]);

/**
 * Stored-only negation restricts program publishing to direct stored-fact predicates
 * with no derivation rules, improving granular cache coverage. The engine supports
 * broader negation independently.
 * Passing this validation does not guarantee admission within runtime budgets.
 */
export function validateCacheableNegation(program: ProgramNode): ValidationError[] {
  program = lowerProgramAttributes(program);
  const heads = new Set(
    program.clauses
      .filter(
        (clause) =>
          clause.body ||
          clause.head.args.some(
            (term) =>
              term.kind === "variable" ||
              term.kind === "qualified-variable" ||
              term.kind === "runtime",
          ),
      )
      .map((clause) => `${clause.head.name}/${clause.head.args.length}`),
  );
  const errors: ValidationError[] = [];
  const visit = (body: BodyNode): void => {
    if (body.kind === "and" || body.kind === "or") {
      body.operands.forEach(visit);
    } else if (body.kind === "not") {
      // Match compileBody's elimination of adjacent double negation.
      if (body.operand.kind === "not") {
        visit(body.operand.operand);
        return;
      }
      const operand = body.operand;
      if (operand.kind !== "predicate" || comparisonPredicates.has(operand.name)) {
        errors.push({
          code: "negated-compound-expression",
          message:
            "Negation must apply directly to one stored-fact predicate for granular authorization caching",
          span: body.span,
        });
      } else if (heads.has(`${operand.name}/${operand.args.length}`)) {
        errors.push({
          code: "negated-derived-predicate",
          message: `Negated predicates must have no rule definitions for granular authorization caching: '${operand.name}'`,
          span: body.span,
        });
      }
    }
  };
  for (const clause of program.clauses) if (clause.body) visit(clause.body);
  return errors;
}
