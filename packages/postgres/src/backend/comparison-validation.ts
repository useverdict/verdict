import { reachabilityChildren } from "@useverdict/engine/internal";
import type { Expression, Operator, RelationalPlan } from "@useverdict/engine/internal";
import { mappedSources, matchesContextFact } from "./fact-sources.js";
import type { PostgresRenderer, TermSql } from "./sql.js";

type Ambient = { from: string[]; terms: Map<string, TermSql> };
/** Finds reached identity operands at comparison input rows before subsequent filters discard them. */
export function renderComparisonValidation(
  renderer: PostgresRenderer,
  source: RelationalPlan,
): string | null {
  let index = 0;
  const input = (operator: Operator, ambient: Ambient): Ambient => {
    const name = `operand_${index++}`;
    const sql = renderer.render(operator, ambient.terms);
    return {
      from: [...ambient.from, `(${sql}) AS ${name}`],
      terms: new Map([...ambient.terms, ...renderer.bind(operator, name)]),
    };
  };
  const visit = (
    operator: Operator,
    ambient: () => Ambient,
    captured: readonly Operator[] = [],
  ): string[] => {
    switch (operator.kind) {
      case "reachability-check":
        return reachabilityChildren(operator).flatMap((child) => visit(child, ambient, captured));
      case "select": {
        const children = visit(operator.input, ambient, captured);
        const predicate = operator.predicate;
        if (
          predicate.kind !== "compare" ||
          predicate.operator === "eq" ||
          predicate.operator === "neq"
        )
          return children;
        if (
          renderer.composition &&
          !mayBeIdentity(renderer, source, predicate.left, [operator.input, ...captured]) &&
          !mayBeIdentity(renderer, source, predicate.right, [operator.input, ...captured])
        )
          return children;
        const scope = input(operator.input, ambient());
        const left = renderer.expression(predicate.left, scope.terms),
          right = renderer.expression(predicate.right, scope.terms);
        return [
          ...children,
          `SELECT 1 FROM ${scope.from.join(" CROSS JOIN LATERAL ")} WHERE (${left.tag} LIKE 'identity:%' OR ${right.tag} LIKE 'identity:%')`,
        ];
      }
      case "project":
      case "exists":
        return visit(operator.input, ambient, captured);
      case "union":
        return operator.inputs.flatMap((child) => visit(child, ambient, captured));
      case "join":
        return [
          ...visit(operator.left, ambient, captured),
          ...visit(operator.right, ambient, captured),
        ];
      case "anti": {
        let outer: Ambient | undefined;
        return [
          ...visit(operator.input, ambient, captured),
          ...visit(operator.inner, () => (outer ??= input(operator.input, ambient())), [
            operator.input,
            ...captured,
          ]),
        ];
      }
      default:
        return [];
    }
  };
  const blank = (): Ambient => ({ from: [], terms: new Map() });
  const witnesses = [
    ...source.definitions.flatMap((definition) => visit(definition.input, blank)),
    ...visit(source.root, blank),
  ];
  if (!witnesses.length) return null;
  const name = "pg_invalid_comparison";
  renderer.ctes.push(
    `${name} AS (SELECT 1 WHERE ${witnesses.map((sql) => `EXISTS (${sql})`).join(" OR ")})`,
  );
  return name;
}

/**
 * Trace a comparison operand through its producers to determine whether it can carry an identity.
 * Unresolved sources, recursive references, and traces beyond the work budget retain runtime validation.
 */
function mayBeIdentity(
  renderer: PostgresRenderer,
  plan: RelationalPlan,
  operand: Expression,
  scope: readonly Operator[],
): boolean {
  const semantic = plan.semantic;
  let remaining = 64;

  function expression(value: Expression, inputs: readonly Operator[]): boolean {
    switch (value.kind) {
      case "column": {
        const position = inputs.findIndex((input) =>
          input.columns.some(({ id }) => id === value.column),
        );
        return position < 0 || column(inputs[position], value.column, inputs.slice(position + 1));
      }
      case "query-slot":
        return semantic.parameters.find(({ id }) => id === value.slot)?.type.kind !== "constant";
      case "policy-literal":
        return semantic.literals.find(({ id }) => id === value.literal)?.value.kind !== "constant";
      case "proof-route":
      case "ground-type":
      case "term-type":
        return false;
    }
  }

  function column(op: Operator, id: string, captured: readonly Operator[]): boolean {
    if (--remaining < 0) return true;
    const position = op.columns.findIndex((candidate) => candidate.id === id);
    if (position < 0) return true;
    switch (op.kind) {
      case "empty":
        return false;
      case "project":
        return expression(op.values[position].value, [op.input, ...captured]);
      case "select":
        if (
          op.predicate.kind === "type" &&
          op.predicate.value.kind === "column" &&
          op.predicate.value.column === id
        )
          return op.predicate.type.kind === "identity";
        return column(op.input, id, captured);
      case "anti":
        return column(op.input, id, captured);
      case "join":
        return op.right.columns.some((candidate) => candidate.id === id)
          ? column(op.right, id, [op.left, ...captured])
          : column(op.left, id, captured);
      case "union":
        return op.inputs.some((branch) => column(branch, branch.columns[position].id, captured));
      case "reference": {
        const definition =
          plan.reachabilitySource?.definitions.find(
            (candidate) => candidate.id === op.definition,
          ) ??
          plan.proofSource?.definitions.find((candidate) => candidate.id === op.definition) ??
          plan.definitions.find((candidate) => candidate.id === op.definition);
        return (
          !definition ||
          definition.region !== null ||
          column(definition.input, definition.input.columns[position].id, [])
        );
      }
      case "scan": {
        const definition =
          plan.reachabilitySource?.semantic.definitions.find(
            (candidate) => candidate.id === op.definition,
          ) ??
          plan.proofSource?.semantic.definitions.find(
            (candidate) => candidate.id === op.definition,
          ) ??
          semantic.definitions.find((candidate) => candidate.id === op.definition);
        return (
          !definition ||
          definition.edb === "unresolved" ||
          mappedSources(definition, renderer.sources).some(
            (mapping) => mapping.terms[position].type.kind === "identity",
          ) ||
          renderer.contextFacts.some(
            (fact) =>
              matchesContextFact(definition, fact) && fact.terms[position].kind === "identity",
          )
        );
      }
      default:
        return true;
    }
  }

  return expression(operand, scope);
}
