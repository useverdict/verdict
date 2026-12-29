import type { BodyNode, PredicateNode, ProgramNode, ScalarDefinition, TermNode } from "./ast.js";

/** Index local Phase 1 definitions over the enclosing scope. */
export function scalarScope(
  program: ProgramNode,
  inherited?: ReadonlyMap<string, ScalarDefinition>,
): ReadonlyMap<string, ScalarDefinition> {
  const definitions = new Map(inherited);
  for (const definition of program.scalarDefinitions) definitions.set(definition.name, definition);
  return definitions;
}

/** Substitute constants at their use sites before validation and rule compilation. */
export function inlineScalarConstants(
  program: ProgramNode,
  definitions: ReadonlyMap<string, ScalarDefinition>,
): ProgramNode {
  if (![...definitions.values()].some((definition) => definition.kind === "const")) return program;
  const term = (node: TermNode): TermNode => {
    if (node.kind !== "runtime") return node;
    const definition = definitions.get(node.name);
    return definition?.kind === "const" ? { ...definition.value, span: node.span } : node;
  };
  const predicate = (node: PredicateNode): PredicateNode => ({
    ...node,
    args: node.args.map(term),
  });
  const body = (node: BodyNode): BodyNode => {
    switch (node.kind) {
      case "predicate":
        return predicate(node);
      case "not":
        return { ...node, operand: body(node.operand) };
      case "and":
      case "or":
        return { ...node, operands: node.operands.map(body) };
      case "comparison":
        return { ...node, left: term(node.left), right: term(node.right) };
    }
  };
  return {
    ...program,
    assumptions: program.assumptions?.map((statement) => ({
      ...statement,
      constraint: body(statement.constraint),
      body: statement.body && body(statement.body),
    })),
    clauses: program.clauses.map((clause) => ({
      ...clause,
      head: predicate(clause.head),
      body: clause.body && body(clause.body),
    })),
    queries: program.queries.map((query) => ({ ...query, predicate: predicate(query.predicate) })),
    assertions: program.assertions.map((assertion) => ({
      ...assertion,
      predicate: predicate(assertion.predicate),
      expected: assertion.expected.map(predicate),
    })),
    mutations: program.mutations.map((mutation) => ({
      ...mutation,
      inserts: mutation.inserts.map(predicate),
      deletes: mutation.deletes.map(predicate),
    })),
  };
}
