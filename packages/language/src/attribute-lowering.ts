import type { BodyNode, ProgramNode, ClauseNode, TermNode, VariableNode } from "./ast.js";

/**
 * Expand body attribute expressions without moving lookups across logical scopes.
 * @param clause Source clause; every access occurrence receives an independent binding.
 * @returns Predicate-only clause and the generated names used for source diagnostics.
 */
export function lowerAttributeAccess(clause: ClauseNode): {
  clause: ClauseNode;
  generatedVariables: ReadonlySet<string>;
} {
  const used = new Set<string>();
  const generatedVariables = new Set<string>();
  const collect = (term: TermNode): void => {
    if (term.kind === "variable") used.add(term.name);
    else if (term.kind === "qualified-variable") used.add(term.variable.name);
    else if (term.kind === "property-access") used.add(term.receiver.name);
  };
  const visit = (body: BodyNode): void => {
    if (body.kind === "predicate") body.args.forEach(collect);
    else if (body.kind === "comparison") {
      collect(body.left);
      collect(body.right);
    } else if (body.kind === "not") visit(body.operand);
    else body.operands.forEach(visit);
  };
  clause.head.args.forEach(collect);
  if (clause.body) visit(clause.body);
  let next = 0;
  const lower = (body: BodyNode): BodyNode => {
    if (body.kind === "not") return { ...body, operand: lower(body.operand) };
    if (body.kind === "and" || body.kind === "or")
      return { ...body, operands: body.operands.map(lower) };
    const lookups: BodyNode[] = [];
    const term = (value: TermNode): TermNode => {
      if (value.kind !== "property-access") return value;
      let name: string;
      do {
        name = `attribute_value_${next++}`;
      } while (used.has(name));
      used.add(name);
      generatedVariables.add(name);
      const variable: VariableNode = { kind: "variable", name, span: value.span };
      lookups.push({
        kind: "predicate",
        name: "has_attribute",
        span: value.span,
        args: [
          value.receiver,
          { kind: "string", value: value.property, span: value.span },
          variable,
        ],
      });
      return variable;
    };
    const expression: BodyNode =
      body.kind === "predicate"
        ? { ...body, args: body.args.map(term) }
        : { ...body, left: term(body.left), right: term(body.right) };
    return lookups.length
      ? { kind: "and", operands: [...lookups, expression], span: body.span }
      : expression;
  };
  return {
    clause: { ...clause, body: clause.body ? lower(clause.body) : undefined },
    generatedVariables,
  };
}

/** Lower clauses for validators that inspect admission structure rather than source spelling. */
export function lowerProgramAttributes(program: ProgramNode): ProgramNode {
  return {
    ...program,
    clauses: program.clauses.map((clause) => lowerAttributeAccess(clause).clause),
  };
}
