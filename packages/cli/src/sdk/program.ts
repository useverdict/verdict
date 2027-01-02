import type {
  Condition,
  ContextDeclaration,
  GroundTerm,
  Predicate,
  Rule,
  Term,
} from "@useverdict/engine";
import type { LogicalSourceTerm } from "@useverdict/language";

export type LogicalType =
  | Omit<Extract<LogicalSourceTerm, { kind: "identity" }>, "literal">
  | Omit<Extract<LogicalSourceTerm, { kind: "constant" }>, "literal">;

export type ColumnType = LogicalType & { readonly key: string };

export function logicalType(qualifier: string): ColumnType {
  if (qualifier === "int") return { kind: "constant", valueType: "number", key: qualifier };
  if (qualifier === "string" || qualifier === "boolean")
    return { kind: "constant", valueType: qualifier, key: qualifier };
  return { kind: "identity", type: qualifier, key: `identity:${qualifier}` };
}

export function termType(term: Term): ColumnType | undefined {
  if (term.kind === "identity") return logicalType(term.type);
  if (term.kind === "constant")
    return logicalType(
      typeof term.value === "string"
        ? "string"
        : typeof term.value === "boolean"
          ? "boolean"
          : "int",
    );
  if (term.kind === "variable" && term.qualifier) return logicalType(term.qualifier);
  return undefined;
}

export function sample(type: ColumnType): GroundTerm {
  if (type.kind === "identity")
    return { kind: "identity", type: type.type, id: "00000000-0000-0000-0000-000000000001" };
  return {
    kind: "constant",
    value: type.valueType === "boolean" ? false : type.valueType === "number" ? 0n : "",
  };
}

export function positionalTypes(
  declarations: readonly { name: string; types: readonly (ColumnType | undefined)[] }[],
  rules: readonly Rule[],
) {
  const types = new Map<string, Map<string, ColumnType>[]>();
  const positions = (name: string, arity: number) => {
    const key = JSON.stringify([name, arity]);
    let pos = types.get(key);
    if (!pos) types.set(key, (pos = Array.from({ length: arity }, () => new Map())));
    return pos;
  };
  for (const { name, types: declTypes } of declarations) {
    declTypes.forEach((type, index) => {
      if (type) positions(name, declTypes.length)[index].set(type.key, type);
    });
  }
  function infer(rule: Rule, head: Term) {
    const direct = termType(head);
    if (direct) return [direct];
    if (head.kind !== "variable") return [];
    const scoped = new Map<string, ColumnType>();
    visit(rule.body, (predicate) =>
      predicate.terms.forEach((term, index) => {
        if (term.kind !== "variable" || term.name !== head.name) return;
        const type = termType(term);
        const options = type
          ? [type]
          : positions(predicate.name, predicate.terms.length)[index].values();
        for (const option of options) scoped.set(option.key, option);
      }),
    );
    return [...scoped.values()];
  }
  let changed: boolean;
  do {
    changed = false;
    for (const rule of rules) {
      const head = positions(rule.head.name, rule.head.terms.length);
      rule.head.terms.forEach((term, index) => {
        for (const type of infer(rule, term)) {
          if (head[index].has(type.key)) continue;
          head[index].set(type.key, type);
          changed = true;
        }
      });
    }
  } while (changed);
  return { positions, infer };
}

function visit(condition: Condition | undefined, read: (predicate: Predicate) => void) {
  if (condition?.kind === "predicate") read(condition.predicate);
  else if (condition?.kind === "and" || condition?.kind === "or") {
    for (const child of condition.conditions) visit(child, read);
  }
}

type ActionDomain = { literals: Set<string>; open: boolean };

/** Follow the selected action through positive predicate arguments and equalities. */
export function actionDomain(
  rule: Rule,
  rules: readonly Rule[],
  mappings: readonly { predicate: string; terms: readonly { type: LogicalSourceTerm }[] }[],
  context: readonly ContextDeclaration[],
): ActionDomain {
  const seen = new Set<string>();
  const unbounded = (): ActionDomain => ({ literals: new Set(), open: true });
  const union = (domains: readonly ActionDomain[]): ActionDomain => ({
    literals: new Set(domains.flatMap(({ literals }) => [...literals])),
    open: domains.some(({ open }) => open),
  });
  const literal = (value: string): ActionDomain => ({ literals: new Set([value]), open: false });
  function derive(currentRule: Rule, index: number): ActionDomain {
    const term = currentRule.head.terms[index];
    if (term.kind === "constant" && typeof term.value === "string") return literal(term.value);
    if (term.kind !== "variable") return unbounded();
    return body(currentRule.body, term.name);
  }
  function body(condition: Condition | undefined, name: string): ActionDomain {
    if (!condition || condition.kind === "not") return unbounded();
    if (condition.kind === "or")
      return union(condition.conditions.map((child) => body(child, name)));
    if (condition.kind === "and") {
      const domains = condition.conditions.map((child) => body(child, name));
      const bounded = domains.filter(({ open }) => !open);
      if (!bounded.length) return union(domains);
      return {
        open: false,
        literals: new Set(
          [...bounded[0].literals].filter((value) =>
            bounded.every(({ literals }) => literals.has(value)),
          ),
        ),
      };
    }
    const { predicate } = condition;
    const index = predicate.terms.findIndex(
      (term) => term.kind === "variable" && term.name === name,
    );
    if (index < 0) return unbounded();
    const peer = predicate.terms[1 - index];
    if (predicate.name === "eq" && peer?.kind === "constant" && typeof peer.value === "string")
      return literal(peer.value);
    const key = JSON.stringify([predicate.name, predicate.terms.length, index]);
    if (seen.has(key)) return unbounded();
    seen.add(key);
    const domains = rules
      .filter(
        ({ head }) => head.name === predicate.name && head.terms.length === predicate.terms.length,
      )
      .map((r) => derive(r, index));
    for (const { terms } of mappings.filter(
      (mapping) =>
        mapping.predicate === predicate.name && mapping.terms.length === predicate.terms.length,
    )) {
      const type = terms[index].type;
      domains.push(
        type.kind === "constant" && typeof type.literal === "string"
          ? literal(type.literal)
          : unbounded(),
      );
    }
    if (
      context.some(
        ({ predicate: predName, terms }) =>
          predName === predicate.name && terms.length === predicate.terms.length,
      )
    )
      domains.push(unbounded());
    seen.delete(key);
    return domains.length ? union(domains) : unbounded();
  }
  return derive(rule, 1);
}
