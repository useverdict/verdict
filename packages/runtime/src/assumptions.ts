import { EngineError } from "@useverdict/engine";
import type { Condition, GroundTerm, ProgramEvaluator, Query, Rule } from "@useverdict/engine";
import type { CompiledScript } from "@useverdict/language";
import type { TestResult } from "./index.js";

type Literal = Extract<Condition, { kind: "predicate" | "not" }>;
const opposite = new Map([
  ["eq", "neq"],
  ["neq", "eq"],
  ["lt", "gte"],
  ["gte", "lt"],
  ["gt", "lte"],
  ["lte", "gt"],
]);

/** Give each assumption a private existential query over the test's live store. */
export function fixtureChecks(
  assumptions: NonNullable<CompiledScript["assumptions"]>,
  record: Pick<TestResult, "warnings" | "diagnostics">,
) {
  const rules: Rule[] = [];
  const pending = new Map<Query, (typeof assumptions)[number]>();
  let index = 0;
  for (const assumption of assumptions) {
    const guards = assumption.body ? branches(assumption.body, "guard") : [[]];
    const violations = branches(assumption.constraint, "constraint", true);
    const outer = variables(assumption.constraint);
    if (assumption.body) for (const name of variables(assumption.body, false)) outer.add(name);
    // The lexer reserves # outside identifiers, including declared but empty relations.
    const head = { name: `#fixture_violation_${index++}`, terms: [] };
    for (const guard of guards) {
      for (const violation of violations) {
        const branch = [...guard, ...violation];
        if (!rangeRestricted(branch, outer)) continue;
        rules.push({ head, body: { kind: "and", conditions: branch } });
        pending.set(head, assumption);
      }
    }
  }
  return {
    rules,
    evaluate(
      evaluation: Pick<ProgramEvaluator, "query">,
      runtimeBindings: Readonly<Record<string, GroundTerm>>,
    ) {
      for (const [query, assumption] of pending) {
        try {
          if (!evaluation.query(query, { runtimeBindings }).length) continue;
        } catch (error) {
          // The engine discovers scalar dependencies through derived rules as well.
          if (error instanceof EngineError && error.code === "missing-runtime-bindings") continue;
          throw error;
        }
        if (assumption.dataInvariant) {
          const details = [assumption.label, assumption.dataInvariant.rationale]
            .filter(Boolean)
            .join(": ");
          record.diagnostics.push({
            position: assumption.span.start,
            message: `Test fixture violates a @data_invariant assumption${details ? `: ${details}` : "."}`,
          });
        } else {
          record.warnings.push({
            position: assumption.span.start,
            message: "Test fixture violates a top-level verification assume statement.",
          });
        }
        pending.delete(query);
      }
    },
  };
}

/** Distribute conjunction over alternatives so each branch has its own binding scope. */
function branches(
  condition: Condition,
  scope: "guard" | "constraint",
  negated = false,
): Literal[][] {
  if (condition.kind === "not") {
    // A guard negates the existence of one witness for the entire operand.
    if (scope === "guard") return [[condition]];
    return branches(condition.condition, scope, !negated);
  }
  if (condition.kind === "predicate") {
    if (!negated) return [[condition]];
    const name = opposite.get(condition.predicate.name);
    return [
      [
        name
          ? { kind: "predicate", predicate: { ...condition.predicate, name } }
          : { kind: "not", condition },
      ],
    ];
  }
  if ((condition.kind === "or") !== negated)
    return condition.conditions.flatMap((child) => branches(child, scope, negated));
  let result: Literal[][] = [[]];
  for (const child of condition.conditions) {
    const alternatives = branches(child, scope, negated);
    result = result.flatMap((prefix) => alternatives.map((suffix) => [...prefix, ...suffix]));
  }
  return result;
}

/** Collect named variables, optionally stopping at nested negation scopes. */
function variables(condition: Condition, includeNegated = true): Set<string> {
  if (condition.kind === "predicate")
    return new Set(
      condition.predicate.terms.flatMap((term) =>
        term.kind === "variable" && !term.name.startsWith("#") ? [term.name] : [],
      ),
    );
  if (condition.kind === "not") return includeNegated ? variables(condition.condition) : new Set();
  return new Set(condition.conditions.flatMap((child) => [...variables(child, includeNegated)]));
}

/** Only positive relation scans and equalities can supply finite bindings. */
function rangeRestricted(
  branch: Literal[],
  outer: Set<string>,
  inherited = new Set<string>(),
): boolean {
  const bound = new Set(inherited);
  for (const literal of branch) {
    if (literal.kind === "not" || opposite.has(literal.predicate.name)) continue;
    for (const term of literal.predicate.terms) if (term.kind === "variable") bound.add(term.name);
  }
  // Equality can propagate a ground value or a binding from another scan.
  let previousSize = -1;
  while (bound.size !== previousSize) {
    previousSize = bound.size;
    for (const literal of branch) {
      if (literal.kind !== "predicate" || literal.predicate.name !== "eq") continue;
      const terms = literal.predicate.terms;
      if (terms.some((term) => term.kind !== "variable" || bound.has(term.name))) {
        for (const term of terms) if (term.kind === "variable") bound.add(term.name);
      }
    }
  }
  return branch.every((literal) => {
    const names = variables(literal);
    if ([...names].some((name) => outer.has(name) && !bound.has(name))) return false;
    if (literal.kind === "predicate") return [...names].every((name) => bound.has(name));
    // Local variables must be bound inside the operand. Only outer bindings
    // are shared with the enclosing conjunction.
    const locals = variables(literal.condition, false);
    return branches(literal.condition, "guard").every((inner) =>
      rangeRestricted(inner, locals, bound),
    );
  });
}
