import type { ValidationProfile } from "./validation-directives.js";
import type { Fact, Rule, Term } from "@useverdict/engine";

/**
 * Build the host-owned authorization root after authored-policy validation.
 * Static and derived deny/3 heads both require precedence. Hosts with mutable
 * deny sources or request facts must explicitly select the authorize root.
 * The default allow-only optimization assumes those sources cannot supply deny.
 * Persist authored rules separately; the returned program is evaluation-only.
 * @param rules Validated authored rules, including static policy facts.
 * @param root Host decision boundary; defaults to selection from authored rule heads.
 * @returns Evaluation rules with a generated root when the host selects authorize.
 */
export function composeAuthorizationRules(
  rules: readonly Rule[],
  root: "allow" | "authorize" = authorizationPredicate(rules),
): Rule[] {
  if (root === "allow") return [...rules];
  const terms: Term[] = ["actor", "action", "resource"].map((name) => ({ kind: "variable", name }));
  const allow = { kind: "predicate" as const, predicate: { name: "allow", terms } };
  const authorization: Rule = {
    head: { name: "authorize", terms },
    body: {
      kind: "and",
      conditions: [
        allow,
        { kind: "not", condition: { kind: "predicate", predicate: { name: "deny", terms } } },
      ],
    },
  };
  return [...rules, authorization];
}

/**
 * Select the authorization root once per authored-policy publication.
 * @param rules Authored rules before static-fact partitioning.
 * @returns The combined root for deny/3 policies, otherwise the original allow root.
 */
export function authorizationPredicate(rules: readonly Rule[]): "allow" | "authorize" {
  return rules.some((rule) => rule.head.name === "deny" && rule.head.terms.length === 3)
    ? "authorize"
    : "allow";
}

/**
 * Keeps request facts from adding grants directly to the host-owned decision root.
 * @param facts Request-local fact names; allow and deny inputs retain their normal meaning.
 * @returns Nothing when no fact defines authorize at any arity.
 * @throws TypeError When a request attempts to populate the reserved system predicate.
 */
export function validateAuthorizationContextFacts(facts?: readonly Pick<Fact, "name">[]): void {
  if (facts?.some((fact) => fact.name === "authorize"))
    throw new TypeError("Context predicate 'authorize' is reserved for system authorization.");
}

/**
 * Requires the caller to select client semantics rather than deriving them from program directives.
 * @param profile Construction profile supplied by the consumer.
 * @returns Nothing for authorization or general.
 * @throws TypeError When construction omits the profile or supplies an unsupported value.
 */
export function validateClientProfile(profile: unknown): asserts profile is ValidationProfile {
  if (profile !== "authorization" && profile !== "general")
    throw new TypeError("Client profile must be authorization or general.");
}

/**
 * Protects the system decision root when an authorization host consumes mapped or stored fact sources.
 * @param sources Source declarations from the host's backend or project, independent of driver types.
 * @returns Nothing when no source populates the system-owned authorize predicate.
 * @throws TypeError When the catalog declares authorize at any arity.
 */
export function validateAuthorizationSources(
  sources: readonly { readonly predicate: string }[],
): void {
  if (sources.some((source) => source.predicate === "authorize"))
    throw new TypeError("Source predicate 'authorize' is reserved for system authorization.");
}
