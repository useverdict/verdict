import { stringifyValues } from "@useverdict/values";
import { groundType } from "../goal-ir/compile-program.js";
import { mapOperatorChildren, operatorChildren } from "./reachability.js";
import type { Expression, Operator, RelationalPlan, Predicate } from "./types.js";

type Literal = Extract<Expression, { kind: "policy-literal" }>;
type Candidate = {
  arm: Operator;
  column: Expression;
  predicate: Predicate;
  literal: Literal;
  name?: string;
};

export function foldLiteralDisjunctions(plan: RelationalPlan): RelationalPlan {
  if (plan.semantic.result.kind === "proof" || plan.proofSource || plan.checkWithProof) return plan;
  const filters = new Map<Predicate, { predicate: Predicate; origins: string[] }>();
  const removed = new Set<Operator>();
  const merged = new Map<Operator, string[]>();
  const recursive = new Set(plan.definitions.filter((d) => d.region !== null).map((d) => d.id));
  const literals = new Map(plan.semantic.literals.map((l) => [l.id, l.value]));
  const valueKey = (literal: Literal) => stringifyValues(literals.get(literal.literal)!);
  const tag = (literal: Literal) => stringifyValues(groundType(literals.get(literal.literal)!));
  const compatible = (values: readonly Literal[]) =>
    values.length > 1 &&
    new Set(values.map(valueKey)).size === values.length &&
    new Set(values.map(tag)).size === 1;

  const rules = new Map(plan.semantic.provenance.map((p) => [p.clause, p.ruleIndex]));
  const bindings = new Map(plan.semantic.normalization?.clauses.map((c) => [c.clause, c.bindings]));
  const probes = new Set(
    plan.semantic.goals
      .filter((g) => g.kind === "or")
      .flatMap((g) => g.branches.map((b) => b.goal)),
  );
  // Number columns in producer order. Each key omits exactly one literal, retaining
  // the column, its tag, all other predicates, and the projected output expressions.
  function fold(union: Extract<Operator, { kind: "union" }>) {
    const groups = new Map<string, Candidate[]>();
    for (const arm of union.inputs) {
      if (arm.kind !== "project") continue;
      const columns = new Map<string, number>();
      const shape: unknown[] = [];
      const candidates: (Candidate & { position: number; tag: string })[] = [];
      const clause = arm.origins.find((id) => rules.has(id));
      if (!clause || !bindings.has(clause)) continue;
      if (!bindings.get(clause)?.some((b) => b.value.kind === "policy-literal")) continue;
      const rule = rules.get(clause);
      const expression = (e: Expression) =>
        e.kind === "column" ? ["column", columns.get(e.column) ?? e.column] : e;
      function visit(op: Operator, positive = true): boolean {
        switch (op.kind) {
          case "unit":
            break;
          case "reference":
          case "scan":
            if (op.literalDemands || recursive.has(op.definition)) return false;
            shape.push(op.definition, op.specialization);
            break;
          case "join":
            if (!visit(op.left, positive) || !visit(op.right, positive)) return false;
            break;
          case "anti":
            if (!visit(op.input, positive) || !visit(op.inner, false)) return false;
            shape.push(op.correlation.map((id) => columns.get(id) ?? id));
            break;
          case "project":
            if (!visit(op.input, positive)) return false;
            shape.push(op.values.map((v) => expression(v.value)));
            break;
          case "select": {
            if (!visit(op.input, positive)) return false;
            const p = op.predicate;
            if (p.kind === "literal-set") return false;
            if (p.kind === "type") {
              shape.push(["type", expression(p.value), p.type]);
              break;
            }
            const [left, right] =
              p.right.kind === "column" && p.left.kind === "policy-literal"
                ? [p.right, p.left]
                : [p.left, p.right];
            if (
              positive &&
              (p.kind === "equal" || p.operator === "eq") &&
              left.kind === "column" &&
              columns.has(left.column) &&
              right.kind === "policy-literal"
            ) {
              const name =
                clause &&
                bindings
                  .get(clause)
                  ?.find(
                    (b) => b.value.kind === "policy-literal" && b.value.literal === right.literal,
                  )?.name;
              candidates.push({
                arm,
                predicate: p,
                literal: right,
                position: shape.length,
                column: left,
                tag: tag(right),
                name,
              });
              shape.push(["equal", expression(left), right]);
            } else
              shape.push([
                p.kind,
                p.kind === "compare" && p.operator,
                expression(p.left),
                expression(p.right),
              ]);
            break;
          }
          default:
            return false;
        }
        shape.push([
          op.kind,
          op.semantics,
          op.columns.map((c) => {
            if (!columns.has(c.id)) columns.set(c.id, columns.size);
            return [columns.get(c.id), c.type];
          }),
        ]);
        return true;
      }
      if (!visit(arm)) continue;
      for (const candidate of candidates) {
        const { position, tag } = candidate;
        const key = JSON.stringify([
          rule,
          position,
          tag,
          shape.map((part, i) => (i === position ? expression(candidate.column) : part)),
        ]);
        const group = groups.get(key) ?? [];
        group.push(candidate);
        groups.set(key, group);
      }
    }
    const claimed = new Set<Operator>();
    for (const group of groups.values()) {
      if (group.some((m) => claimed.has(m.arm)) || !compatible(group.map((m) => m.literal)))
        continue;
      const first = group[0];
      for (const member of group) claimed.add(member.arm);
      for (const member of group.slice(1)) removed.add(member.arm);
      const name = first.name && group.every((m) => m.name === first.name) ? first.name : undefined;
      const origins = new Set<string>();
      const collect = (op: Operator) => {
        op.origins.forEach((id) => origins.add(id));
        operatorChildren(op).forEach(collect);
      };
      for (const member of group) collect(member.arm);
      merged.set(first.arm, [...origins]);
      filters.set(first.predicate, {
        predicate: {
          kind: "literal-set",
          value: first.column,
          literals: group.map((m) => m.literal),
          ...(name ? { variable: name } : {}),
        },
        origins: [...origins],
      });
    }
  }

  // A factored probe carries its literal domain through the join until the
  // argument equality. Remove that private column only along its producer path.
  function removeDomain(
    op: Operator,
    id: string,
  ): { input: Operator; values: Literal[] } | undefined {
    if (!op.columns.some((c) => c.id === id)) return undefined;
    if (
      op.kind === "join" &&
      op.right.kind === "union" &&
      op.right.columns.length === 1 &&
      op.right.columns[0].id === id &&
      op.right.origins.every((origin) => probes.has(origin))
    ) {
      const values = op.right.inputs.flatMap((row) =>
        row.kind === "project" &&
        row.input.kind === "unit" &&
        row.values[0]?.value.kind === "policy-literal"
          ? [row.values[0].value]
          : [],
      );
      if (values.length !== op.right.inputs.length || !compatible(values)) return undefined;
      return { input: op.left, values };
    }
    const columns = op.columns.filter((c) => c.id !== id);
    if (op.kind === "project") {
      const values = op.values.filter((v) => v.column.id !== id);
      if (values.some((v) => v.value.kind === "column" && v.value.column === id)) return undefined;
      const child = removeDomain(op.input, id);
      if (child) return { ...child, input: { ...op, columns, values, input: child.input } };
    }
    if (op.kind === "join") {
      const child = removeDomain(op.left, id);
      if (child) return { ...child, input: { ...op, columns, left: child.input } };
    }
    if (op.kind === "select" && op.predicate.kind === "equal") {
      const { left, right } = op.predicate;
      if ([left, right].some((v) => v.kind === "column" && v.column === id)) return undefined;
      const child = removeDomain(op.input, id);
      if (child) return { ...child, input: { ...op, columns, input: child.input } };
    }
    return undefined;
  }

  let changed = false;
  const rewritten = new Map<Operator, Operator>();
  function rewrite(op: Operator): Operator {
    const cached = rewritten.get(op);
    if (cached) return cached;
    if (op.kind === "reachability-check") return op;
    if (op.kind === "union" && op.inputs.length > 1) fold(op);
    const children =
      op.kind === "union" ? { ...op, inputs: op.inputs.filter((arm) => !removed.has(arm)) } : op;
    let result = mapOperatorChildren(children, rewrite);
    if (
      result.kind === "project" &&
      op.kind === "project" &&
      result.input.columns.length !== op.input.columns.length
    ) {
      const available = result.input.columns;
      const values = result.values.filter(
        (v) =>
          v.value.kind !== "column" ||
          v.value.column !== v.column.id ||
          available.some((c) => c.id === v.column.id),
      );
      result = { ...result, values, columns: values.map((v) => v.column) };
    }
    if (result.kind === "select") {
      result = { ...result, columns: result.input.columns };
      const filter = filters.get(result.predicate);
      if (filter) result = { ...result, ...filter };
      else if (result.predicate.kind === "equal") {
        const { left, right } = result.predicate;
        if (left.kind === "column" && right.kind === "column") {
          const domain =
            removeDomain(result.input, left.column) ?? removeDomain(result.input, right.column);
          if (domain) {
            changed = true;
            const value = domain.input.columns.some((c) => c.id === left.column) ? left : right;
            result = {
              ...result,
              input: domain.input,
              columns: domain.input.columns,
              predicate: { kind: "literal-set", value, literals: domain.values },
            };
          }
        }
      }
    }
    if (result.kind === "join")
      result = { ...result, columns: [...result.left.columns, ...result.right.columns] };
    if (merged.has(op)) result = { ...result, origins: merged.get(op)! };
    rewritten.set(op, result);
    return result;
  }

  const root = rewrite(plan.root);
  const definitions = plan.definitions.map((def) => {
    if (def.region !== null) return def;
    const input = rewrite(def.input);
    const clauses = def.clauses.some((c) => removed.has(c.input))
      ? []
      : def.clauses.map((c) => ({ ...c, input: rewritten.get(c.input) ?? c.input }));
    return { ...def, input, clauses };
  });
  if (!changed && !removed.size) return plan;
  const semanticToOperators: Record<string, string[]> = {};
  const seen = new Set<string>();
  function index(op: Operator) {
    if (seen.has(op.id)) return;
    seen.add(op.id);
    for (const origin of op.origins) (semanticToOperators[origin] ??= []).push(op.id);
    operatorChildren(op).forEach(index);
  }
  index(root);
  for (const def of definitions) index(def.input);
  return { ...plan, root, definitions, semanticToOperators };
}
