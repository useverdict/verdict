import { reachabilityChildren, operatorChildren } from "./reachability.js";
import { stringifyValues } from "@useverdict/values";
import type { Column, Expression, Operator, SuccessfulTrace } from "./types.js";

type Batch = SuccessfulTrace["batches"][number];

export function proofRouteExpressions(batch: Batch): Expression[] {
  const expressions = new Map<string, Expression>();
  const references = [...batch.claims, ...batch.edges.flatMap((edge) => [edge.parent, edge.child])];
  for (const reference of references)
    for (const term of reference.terms) expressions.set(stringifyValues(term), term);
  return [...expressions.values()];
}

export function inlineProofReference(
  input: Operator,
  definition: string,
  replacement: Operator,
  head: readonly Expression[],
  firstOccurrence = false,
): Operator | undefined {
  let replaced = false;
  const columns = (...lists: readonly (readonly Column[])[]): Column[] => [
    ...new Map(
      lists.flatMap((list) => list.map((column) => [column.id, column] as const)),
    ).values(),
  ];
  const visit = (operator: Operator): { input: Operator; count: number } | undefined => {
    if (operator.kind === "reference" && operator.definition === definition) {
      if (firstOccurrence && replaced) return { input: operator, count: 0 };
      if (operator.columns.length !== head.length) return undefined;
      replaced = true;
      const retained = replacement.columns.filter(
        (column) => !operator.columns.some((candidate) => candidate.id === column.id),
      );
      return {
        count: 1,
        input: {
          ...operator,
          kind: "project",
          input: replacement,
          columns: [...operator.columns, ...retained],
          values: [
            ...operator.columns.map((column, position) => ({ column, value: head[position] })),
            ...retained.map((column) => ({
              column,
              value: { kind: "column" as const, column: column.id },
            })),
          ],
        },
      };
    }
    switch (operator.kind) {
      case "reachability-check": {
        const references = (input: Operator): boolean =>
          (input.kind === "reference" && input.definition === definition) ||
          operatorChildren(input).some(references);
        // Inlining cannot extend the isolated invocation or graph schemas with proof columns.
        return reachabilityChildren(operator).some(references)
          ? undefined
          : { input: operator, count: 0 };
      }
      case "project": {
        const child = visit(operator.input);
        if (!child) return undefined;
        if (!child.count) return { input: operator, count: 0 };
        const retained = child.input.columns.filter(
          (column) =>
            !operator.input.columns.some((candidate) => candidate.id === column.id) &&
            !operator.columns.some((candidate) => candidate.id === column.id),
        );
        return {
          count: child.count,
          input: {
            ...operator,
            input: child.input,
            columns: [...operator.columns, ...retained],
            values: [
              ...operator.values,
              ...retained.map((column) => ({
                column,
                value: { kind: "column" as const, column: column.id },
              })),
            ],
          },
        };
      }
      case "select":
      case "anti": {
        const child = visit(operator.input);
        return child
          ? {
              count: child.count,
              input: {
                ...operator,
                input: child.input,
                columns: columns(operator.columns, child.input.columns),
              },
            }
          : undefined;
      }
      case "join": {
        const left = visit(operator.left),
          right = visit(operator.right);
        if (!left || !right || left.count + right.count > 1) return undefined;
        return {
          count: left.count + right.count,
          input: {
            ...operator,
            left: left.input,
            right: right.input,
            columns: columns(operator.columns, left.input.columns, right.input.columns),
          },
        };
      }
      case "union": {
        const inputs = operator.inputs.map(visit);
        return inputs.every((child) => child && child.count === 0)
          ? { input: operator, count: 0 }
          : undefined;
      }
      case "exists": {
        const child = visit(operator.input);
        return child && !child.count ? { input: operator, count: 0 } : undefined;
      }
      default:
        return { input: operator, count: 0 };
    }
  };
  const result = visit(input);
  return result?.count === 1 ? result.input : undefined;
}
