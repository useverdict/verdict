import { EngineError } from "../errors.js";
import type { QueryResult, BindingsResult } from "../public-contract.js";
import type { Query } from "../types.js";
import type { ExecutionOutcome, Failure } from "./experiments/contracts.js";
import type { Immutable } from "./goal-ir/types.js";

/** Formats completed SQL output for public callers without normalizing raw binding rows. */
export function formatPublicResult(
  outcome: ExecutionOutcome,
  query: Immutable<Query>,
): QueryResult {
  if (outcome.kind !== "success") throw EngineError.fromFailure(outcome);
  const names = query.terms.flatMap((term) => (term.kind === "variable" ? [term.name] : []));
  if (outcome.answer.kind === "boolean" && names.length === 0)
    return { kind: "boolean", result: outcome.answer.value };
  const result = formatBindingsResult(outcome, query);
  return names.length
    ? { kind: "bindings", bindings: result }
    : { kind: "boolean", result: result.length > 0 };
}

/** Retains failure classification when the public synchronous API requires a thrown error. */
function resultFailure(kind: Failure["kind"], code: string, reason: string): Error & Failure {
  return EngineError.fromFailure({ kind, code, reason, diagnostics: [] });
}

/** Formats binding rows without switching fully bound queries to a Boolean result. */
export function formatBindingsResult(
  outcome: ExecutionOutcome,
  query: Immutable<Query>,
): BindingsResult {
  if (outcome.kind !== "success") throw EngineError.fromFailure(outcome);
  if (outcome.answer.kind !== "bindings")
    throw resultFailure(
      "invalid",
      "public-result-mode",
      "The SQL result mode does not match the public query.",
    );
  if (outcome.rawMultiplicity.kind !== "observed")
    throw resultFailure("unsupported", "public-multiplicity", outcome.rawMultiplicity.reason);
  const names = query.terms.flatMap((term) => (term.kind === "variable" ? [term.name] : []));
  return outcome.rawMultiplicity.bindings.map((row) =>
    Object.fromEntries(
      names.map((name) => {
        if (!Object.hasOwn(row, name))
          throw resultFailure(
            "execution-error",
            "public-binding",
            `The SQL result has no binding for ${name}.`,
          );
        return [name, row[name]];
      }),
    ),
  );
}
