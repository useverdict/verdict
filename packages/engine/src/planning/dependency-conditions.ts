import { isIntegerValue, normalizeInteger, stringifyValues } from "@useverdict/values";
import type { GroundTerm, Query } from "../types.js";
import type { GroundType } from "./query-types.js";

export type FactClassTerm =
  | { readonly kind: "query-slot"; readonly position: number }
  | { readonly kind: "literal"; readonly value: GroundTerm }
  | { readonly kind: "any" };

export type DependencyTerm =
  | Exclude<FactClassTerm, { kind: "any" }>
  | {
      readonly kind: "variable";
      readonly id: string;
    };

export type DependencyCondition =
  | { readonly kind: "type"; readonly term: DependencyTerm; readonly type: GroundType }
  | {
      readonly kind: "compare";
      readonly operator: "eq" | "neq" | "lt" | "lte" | "gt" | "gte";
      readonly left: DependencyTerm;
      readonly right: DependencyTerm;
    };

type Comparison = Extract<DependencyCondition, { kind: "compare" }>;
export type DependencyGuard = {
  readonly possible: boolean;
  readonly groups: readonly {
    readonly slots: readonly number[];
    readonly value?: GroundTerm;
    readonly type?: GroundType;
  }[];
  readonly comparisons: readonly {
    readonly operator: Exclude<Comparison["operator"], "eq">;
    readonly left: number;
    readonly right: number;
  }[];
};

function equal(a: GroundTerm, b: GroundTerm): boolean {
  if (a.kind !== b.kind) return false;
  if (a.kind === "identity" && b.kind === "identity") return a.type === b.type && a.id === b.id;
  if (a.kind !== "constant" || b.kind !== "constant") return false;
  return isIntegerValue(a.value) && isIntegerValue(b.value)
    ? BigInt(a.value) === BigInt(b.value)
    : a.value === b.value;
}

/** Equality groups are prepared with the template; binding only checks slots and constraints. */
export function compileDependencyConditions(conditions: readonly DependencyCondition[]): {
  readonly guard: DependencyGuard;
  readonly project: (term: DependencyTerm) => FactClassTerm;
  readonly typeOf: (term: DependencyTerm) => GroundType | undefined;
} {
  const parents = new Map<string, string>(),
    terms = new Map<string, DependencyTerm>();
  const root = (key: string): string => {
    let current = key;
    while (parents.has(current)) current = parents.get(current)!;
    return current;
  };
  const register = (term: DependencyTerm): string => {
    const value =
      term.kind === "literal" && term.value.kind === "constant" && isIntegerValue(term.value.value)
        ? { ...term, value: { kind: "constant", value: normalizeInteger(term.value.value) } }
        : term;
    const key = stringifyValues(value);
    if (!terms.has(key)) terms.set(key, term);
    return root(key);
  };
  const rank = (term: DependencyTerm): number =>
    term.kind === "query-slot" ? 0 : term.kind === "literal" ? 1 : 2;
  for (const condition of conditions) {
    if (condition.kind === "type") register(condition.term);
    else {
      let a = register(condition.left),
        b = register(condition.right);
      if (condition.operator !== "eq" || a === b) continue;
      if (rank(terms.get(a)!) > rank(terms.get(b)!)) [a, b] = [b, a];
      parents.set(b, a);
    }
  }
  const indices = new Map<string, number>();
  const groups: { slots: number[]; value?: GroundTerm; type?: GroundType }[] = [];
  const index = (key: string): number => {
    const id = root(key);
    let i = indices.get(id);
    if (i === undefined) {
      i = groups.length;
      indices.set(id, i);
      groups.push({ slots: [] });
    }
    return i;
  };
  let possible = true;
  for (const [key, term] of terms) {
    const group = groups[index(key)];
    if (term.kind === "query-slot") group.slots.push(term.position);
    if (term.kind === "literal") {
      if (group.value && !equal(group.value, term.value)) possible = false;
      group.value = term.value;
    }
  }
  const comparisons: DependencyGuard["comparisons"][number][] = [];
  for (const condition of conditions) {
    if (condition.kind === "type") {
      const group = groups[index(register(condition.term))];
      if (group.type && stringifyValues(group.type) !== stringifyValues(condition.type))
        possible = false;
      group.type = condition.type;
    } else if (condition.operator !== "eq") {
      const left = index(register(condition.left)),
        right = index(register(condition.right));
      if (condition.operator === "neq" && left === right) possible = false;
      comparisons.push({ operator: condition.operator, left, right });
    }
  }
  const guard = { possible, groups, comparisons };
  return {
    guard,
    typeOf(term) {
      const i = indices.get(register(term));
      return i === undefined ? undefined : groups[i].type;
    },
    project(term) {
      const representative = terms.get(register(term))!;
      return representative.kind === "variable" ? { kind: "any" } : representative;
    },
  };
}

export function matchesDependencyGuard(guard: DependencyGuard, query?: Query): boolean {
  if (!guard.possible) return false;
  const values: (GroundTerm | undefined)[] = [];
  for (const group of guard.groups) {
    let ground = group.value;
    for (const position of group.slots) {
      const value = query?.terms[position];
      if (value?.kind !== "constant" && value?.kind !== "identity") continue;
      if (ground && !equal(ground, value)) return false;
      ground = value;
    }
    if (ground && group.type) {
      const type = group.type;
      if (type.kind === "identity") {
        if (ground.kind !== "identity" || ground.type !== type.type) return false;
      } else if (
        ground.kind !== "constant" ||
        (type.valueType === "number"
          ? !isIntegerValue(ground.value)
          : typeof ground.value !== type.valueType)
      )
        return false;
    }
    values.push(ground);
  }
  for (const comparison of guard.comparisons) {
    const a = values[comparison.left],
      b = values[comparison.right];
    if (!a || !b) continue;
    if (comparison.operator === "neq") {
      if (equal(a, b)) return false;
      continue;
    }
    if (a.kind !== "constant" || b.kind !== "constant") return false;
    // Preserve string alternatives until the execution comparison decides them.
    if (typeof a.value === "string" || typeof b.value === "string") continue;
    const l = isIntegerValue(a.value) ? BigInt(a.value) : a.value;
    const r = isIntegerValue(b.value) ? BigInt(b.value) : b.value;
    if (typeof l !== typeof r) return false;
    switch (comparison.operator) {
      case "lt":
        if (!(l < r)) return false;
        break;
      case "lte":
        if (!(l <= r)) return false;
        break;
      case "gt":
        if (!(l > r)) return false;
        break;
      case "gte":
        if (!(l >= r)) return false;
        break;
    }
  }
  return true;
}

export function resolveDependencyConditions(
  conditions: readonly DependencyCondition[],
  query?: Query,
): {
  readonly possible: boolean;
  readonly project: (term: DependencyTerm) => FactClassTerm;
  readonly typeOf: (term: DependencyTerm) => GroundType | undefined;
} {
  const prepared = compileDependencyConditions(conditions);
  return {
    possible: matchesDependencyGuard(prepared.guard, query),
    project: prepared.project,
    typeOf: prepared.typeOf,
  };
}
