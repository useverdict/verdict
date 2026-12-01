import type { Rule, Predicate, Term, Condition } from "@useverdict/engine";
import type { ClauseNode, PredicateNode, BodyNode, ComparisonNode, TermNode } from "./ast.js";

import { lowerAttributeAccess } from "./attribute-lowering.js";

export class CompileError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "CompileError";
  }
}

/**
 * Compile a parsed source clause into the engine's public Rule DTO.
 * Expand attribute lookups before structurally translating the AST.
 * Semantic checks belong to program validation.
 */
export function compile(source: ClauseNode): Rule {
  const node = lowerAttributeAccess(source).clause;
  return {
    head: compilePredicate(node.head),
    body: node.body ? compileBody(node.body) : undefined,
  };
}

function compileBody(body: BodyNode): Condition {
  switch (body.kind) {
    case "predicate":
      return { kind: "predicate", predicate: compilePredicate(body) };
    case "not":
      // not not p(x) ≡ p(x). Collapse double negation at compile time so the
      // engine never receives redundant negation strata.
      if (body.operand.kind === "not") return compileBody(body.operand.operand);
      return { kind: "not", condition: compileBody(body.operand) };
    case "and":
      return { kind: "and", conditions: body.operands.map(compileBody) };
    case "or":
      return { kind: "or", conditions: body.operands.map(compileBody) };
    case "comparison":
      return compileComparison(body);
  }
}

/**
 * Compile a comparison node to a predicate condition. The semantic planner
 * recognizes the built-in names eq/neq/lt/lte/gt/gte. Infix `amount > 1000`
 * therefore compiles identically to the functional form `gt(amount, 1000)`.
 */
function compileComparison(node: ComparisonNode): Condition {
  return {
    kind: "predicate",
    predicate: {
      name: node.operator,
      terms: [compileTerm(node.left), compileTerm(node.right)],
    },
  };
}

function compilePredicate(node: PredicateNode): Predicate {
  return {
    name: node.name,
    terms: node.args.map(compileTerm),
  };
}

function compileTerm(node: TermNode): Term {
  switch (node.kind) {
    case "property-access":
      throw new CompileError("Attribute access is only supported in rule bodies");
    case "runtime":
      return { kind: "runtime", name: node.name };
    case "string":
    case "integer":
    case "boolean":
      return { kind: "constant", value: node.value };

    case "identity":
      // Identity IDs are strings in both the Verdict language and the engine DTO.
      return { kind: "identity", type: node.typeName, id: node.id };

    case "variable":
      return { kind: "variable", name: node.name };

    case "qualified-variable":
      return { kind: "variable", name: node.variable.name, qualifier: node.qualifier };
  }
}
