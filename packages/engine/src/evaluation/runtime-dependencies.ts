import { specializeSource } from "../planning/query.js";
import type { ClauseProgram } from "../planning/query-types.js";
import type { Query } from "../types.js";
import { EngineError } from "../errors.js";
import { isRuntimePredicate, RUNTIME_PREDICATE_PREFIX } from "../runtime-context.js";

/** Find direct and reachable request inputs without reading facts. */
export function runtimeDependencies(policy: ClauseProgram, query: Query): readonly string[] {
  const direct = query.terms.filter((term) => term.kind === "runtime").map((term) => term.name);
  if (!policy.definitions.some((definition) => isRuntimePredicate(definition.name)))
    return [...new Set(direct)].sort();
  const outcome = specializeSource(policy, { query: runtimeQueryShape(query), result: "bindings" });
  if (outcome.kind !== "ok")
    throw EngineError.fromFailure({ ...outcome, diagnostics: outcome.diagnostics ?? [] });
  const names = (outcome.plan.clauses?.order ?? []).map(({ name }) => name);
  return [
    ...new Set([
      ...direct,
      ...names
        .filter(isRuntimePredicate)
        .map((name) => name.slice(RUNTIME_PREDICATE_PREFIX.length)),
    ]),
  ].sort();
}

/** Replaces unresolved request values with query variables for structural selection. */
function runtimeQueryShape(query: Query): Query {
  const names = new Set(
    query.terms.filter((term) => term.kind === "variable").map((term) => term.name),
  );
  const variables = new Map<string, string>();
  return {
    ...query,
    terms: query.terms.map((term, index) => {
      if (term.kind !== "runtime") return term;
      let name = variables.get(term.name);
      if (!name) {
        name = `__runtime_query_${index}`;
        while (names.has(name)) name += "_";
        names.add(name);
        variables.set(term.name, name);
      }
      return { kind: "variable" as const, name };
    }),
  };
}
