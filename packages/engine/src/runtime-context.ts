import { EngineError } from "./errors.js";
import type { Condition, Rule, Term } from "./types.js";
import type { Immutable } from "./planning/goal-ir/types.js";

export const RUNTIME_PREDICATE_PREFIX = "verdict_runtime_";

/** Returns the reserved request relation for a scalar runtime input. */
export function runtimePredicate(name: string): string {
  validateRuntimeName(name);
  return RUNTIME_PREDICATE_PREFIX + name;
}

/** Identifies relations that can only be populated by captured runtime bindings. */
export function isRuntimePredicate(name: string): boolean {
  return name.startsWith(RUNTIME_PREDICATE_PREFIX);
}

/** Rejects names that cannot be expressed by an @identifier term. */
export function validateRuntimeName(name: string): void {
  if (typeof name !== "string" || !/^[A-Za-z_][A-Za-z0-9_]*$/.test(name))
    throw new EngineError("invalid_input", "Runtime names must be identifiers without @.", {
      code: "invalid-runtime-name",
    });
}

/** Expand runtime syntax into one request-only relation lookup per name in each rule. */
export function expandRuntimeRules(rules: readonly Immutable<Rule>[]): readonly Immutable<Rule>[] {
  return rules.map((source) => {
    if (isRuntimePredicate(source.head.name))
      throw new EngineError(
        "invalid_input",
        "Runtime predicates are reserved for engine context.",
        {
          code: "reserved-runtime-predicate",
        },
      );
    if (!source.head.terms.some(isRuntimeTerm) && !hasRuntimeTerm(source.body)) return source;
    const rule = structuredClone(source) as Rule;
    const names = new Set<string>();
    const collect = (term: Term) => {
      if (term.kind === "variable") names.add(term.name);
    };
    const walk = (body: Condition | undefined, fn: (term: Term) => Term): void => {
      if (!body) return;
      if (body.kind === "predicate") body.predicate.terms = body.predicate.terms.map(fn);
      else if (body.kind === "not") walk(body.condition, fn);
      else body.conditions.forEach((child) => walk(child, fn));
    };
    rule.head.terms.forEach(collect);
    walk(rule.body, (term) => {
      collect(term);
      return term;
    });
    const bindings = new Map<string, { kind: "variable"; name: string; qualifier?: string }>();
    const expand = (term: Term): Term => {
      if (term.kind !== "runtime") return term;
      validateRuntimeName(term.name);
      let variable = bindings.get(term.name);
      if (!variable) {
        let name = "__verdict_runtime_" + term.name;
        while (names.has(name)) name += "_";
        names.add(name);
        variable = {
          kind: "variable",
          name,
          ...(term.qualifier ? { qualifier: term.qualifier } : {}),
        };
        bindings.set(term.name, variable);
      } else if (term.qualifier && !variable.qualifier) {
        variable.qualifier = term.qualifier;
      }
      return { ...variable };
    };
    rule.head.terms = rule.head.terms.map(expand);
    walk(rule.body, expand);
    const lookups: Condition[] = [...bindings].map(([name, variable]) => ({
      kind: "predicate",
      predicate: { name: runtimePredicate(name), terms: [variable] },
    }));
    rule.body = { kind: "and", conditions: [...lookups, ...(rule.body ? [rule.body] : [])] };
    return rule;
  });
}

function isRuntimeTerm(term: Immutable<Term>): boolean {
  return term.kind === "runtime";
}

function hasRuntimeTerm(body: Immutable<Condition> | undefined): boolean {
  if (!body) return false;
  if (body.kind === "predicate") return body.predicate.terms.some(isRuntimeTerm);
  if (body.kind === "not") return hasRuntimeTerm(body.condition);
  return body.conditions.some(hasRuntimeTerm);
}
