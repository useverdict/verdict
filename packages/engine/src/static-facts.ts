import { EngineError } from "./errors.js";
import type { Fact, Rule } from "./types.js";
import type { ProgramDefinition } from "./public-contract.js";
import { buildFactKey } from "./evaluation/cache-key.js";
import { compileProgram } from "./planning/goal-ir/compile-program.js";

/**
 * Validates a complete program without removing or persisting unconditional facts.
 * @param input Rules and optional identity captured by a program evaluator.
 * @throws EngineError for invalid rules, ground facts, or duplicate unconditional facts.
 */
export function validateProgramDefinition(input: ProgramDefinition): void {
  const plan = compileProgram({ rules: input.rules, programId: input.key ?? "public" });
  if (plan.diagnostics.length) {
    const diagnostic = plan.diagnostics[0];
    throw EngineError.fromFailure({
      kind: "invalid",
      code: diagnostic.code,
      reason: diagnostic.reason,
      diagnostics: plan.diagnostics,
    });
  }
  const seen = new Set<string>();
  for (const rule of input.rules) {
    if (!isStaticFactRule(rule)) continue;
    const fact = rule.head as Fact;
    validateGroundFact(fact);
    const key = buildFactKey(fact);
    if (seen.has(key))
      throw EngineError.fromFailure({
        kind: "invalid",
        code: "duplicate-policy-fact",
        reason: `Duplicate policy fact '${fact.name}'`,
        diagnostics: [],
      });
    seen.add(key);
  }
}

/**
 * Extracts ground bodyless rules for optional host-managed static storage.
 * @param input Complete program; conditional and non-ground rules remain in the program.
 * @returns Independent program and fact copies. The host coordinates fact replacement and activation.
 * @throws EngineError when the complete program is invalid or contains duplicate facts.
 */
export function partitionStaticFacts(input: ProgramDefinition): {
  program: ProgramDefinition;
  facts: Fact[];
} {
  validateProgramDefinition(input);
  const facts: Fact[] = [],
    rules: Rule[] = [];
  for (const rule of structuredClone(input.rules)) {
    if (isStaticFactRule(rule)) facts.push(rule.head as Fact);
    else rules.push(rule);
  }
  return { program: { ...input, rules }, facts };
}

/** Selects only ground bodyless rules; runtime terms and variables remain executable rules. */
function isStaticFactRule(rule: Rule): boolean {
  return (
    !rule.body &&
    rule.head.terms.every((term) => term.kind === "constant" || term.kind === "identity")
  );
}

/** Validates the arity and ground terms accepted by stored facts. */
export function validateGroundFact(fact: Fact): void {
  const reason =
    fact.terms.length < 1 || fact.terms.length > 3
      ? "Facts must have one to three terms."
      : fact.terms.some((term) => term.kind !== "constant" && term.kind !== "identity")
        ? "Facts must contain only ground terms."
        : null;
  if (reason)
    throw EngineError.fromFailure({
      kind: "invalid",
      code: "invalid-fact",
      reason,
      diagnostics: [],
    });
}
