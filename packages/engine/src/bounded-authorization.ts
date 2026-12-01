import type { Rule, Term } from "./types.js";
/**
 * Build a finite-domain authorization root before semantic binding and relational planning.
 * @param rules Authored rules and the generated authorization root.
 * @param candidatePredicate Host-owned request relation supplying finite resources.
 * @param resultPredicate Name of the bounded query root.
 * @returns An independent rule array restricting both allow and deny to candidates.
 */
export function boundedAuthorizationRules(
  rules: readonly Rule[],
  candidatePredicate: string,
  resultPredicate: string,
): Rule[] {
  const terms: Term[] = ["actor", "action", "resource"].map((name) => ({ kind: "variable", name }));
  const restricted = rules.map((rule) => {
    if (!["allow", "deny", "authorize"].includes(rule.head.name) || rule.head.terms.length !== 3)
      return rule;
    const candidate = {
      kind: "predicate" as const,
      predicate: { name: candidatePredicate, terms: [rule.head.terms[2]] },
    };
    return {
      ...rule,
      body: { kind: "and" as const, conditions: [candidate, ...(rule.body ? [rule.body] : [])] },
    };
  });
  return [
    ...restricted,
    {
      head: { name: resultPredicate, terms },
      body: {
        kind: "and",
        conditions: [
          { kind: "predicate", predicate: { name: candidatePredicate, terms: [terms[2]] } },
          { kind: "predicate", predicate: { name: "authorize", terms } },
        ],
      },
    },
  ];
}
