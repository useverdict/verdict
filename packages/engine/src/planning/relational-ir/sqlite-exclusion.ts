import { stringifyValues } from "@useverdict/values";
import type { Expression, Operator } from "./types.js";

type Exclusion = {
  readonly positive: Extract<Operator, { kind: "project" }>;
  readonly inner: Operator;
  readonly correlation: ReadonlyMap<string, number>;
  readonly signature: string;
};

/** Identify a simple exclusion whose outer arguments are forwarded in the arm's projected tuple. */
export function projectedExclusion(arm: Operator): Exclusion | undefined {
  if (arm.kind !== "project" || arm.input.kind !== "anti") return undefined;
  const { inner, input, correlation: captures } = arm.input;
  const correlation = new Map<string, number>();
  for (const capture of captures) {
    const position = arm.values.findIndex(
      ({ value }) => value.kind === "column" && value.column === capture,
    );
    if (position === -1) return undefined;
    correlation.set(capture, position);
  }

  const outer = new Map(
    [...correlation].map(([column, position]) => [column, ["outer", position]]),
  );
  const conditions: unknown[] = [];
  let source: readonly unknown[] | undefined;
  function terms(operator: Operator): Map<string, unknown> | undefined {
    switch (operator.kind) {
      case "unit":
        return new Map();
      case "scan":
      case "reference":
        if (source || operator.literalDemands?.length) return undefined;
        source = [operator.kind, operator.definition, operator.specialization];
        return new Map(operator.columns.map(({ id }, position) => [id, ["source", position]]));
      case "project": {
        const available = terms(operator.input);
        if (!available) return undefined;
        const result = new Map<string, unknown>();
        for (const { column, value } of operator.values) {
          const term = expression(value, available);
          if (!term) return undefined;
          result.set(column.id, term);
        }
        return result;
      }
      case "select": {
        if (operator.predicate.kind !== "equal") return undefined;
        const available = terms(operator.input);
        if (!available) return undefined;
        const left = expression(operator.predicate.left, available);
        const right = expression(operator.predicate.right, available);
        if (!left || !right) return undefined;
        conditions.push([left, right]);
        return available;
      }
      case "join": {
        const left = terms(operator.left);
        const right = terms(operator.right);
        return left && right ? new Map([...left, ...right]) : undefined;
      }
      default:
        return undefined;
    }
  }
  function expression(value: Expression, available: ReadonlyMap<string, unknown>): unknown {
    switch (value.kind) {
      case "column":
        return available.get(value.column) ?? outer.get(value.column);
      case "query-slot":
        return [value.kind, value.slot];
      case "policy-literal":
        return [value.kind, value.literal];
      default:
        return undefined;
    }
  }
  if (!terms(inner) || !source) return undefined;
  return {
    positive: { ...arm, input },
    inner,
    correlation,
    signature: stringifyValues([source, conditions]),
  };
}
