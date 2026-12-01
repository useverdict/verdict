import { stringifyValues } from "@useverdict/values";
import type {
  Clause,
  Goal,
  RecursionAnalysis,
  RecursionClause,
  ProgramPlan,
  SemanticPlan,
  SemanticTerm,
} from "./types.js";

const verificationAnalyses = new WeakMap<ProgramPlan, RecursionAnalysis>();

const same = (a: SemanticTerm, b: SemanticTerm) => stringifyValues(a) === stringifyValues(b);

/**
 * Recognize forward binary linear recursion in singleton dependency regions.
 * @param program Captured source program with clause presentation.
 * @returns Recognized source patterns; absence does not imply non-recursion.
 * This subset excludes filters, captures and qualified variables. It selects no
 * execution strategy and makes no claim about the benefit of any optimization.
 */
export function analyzeRecursion(policy: ProgramPlan): RecursionAnalysis {
  if (policy.diagnostics.length || !policy.presentation || !policy.regions.length)
    return { version: "recursion-analysis-v1", patterns: [] };
  const goals = new Map(policy.goals.map((goal) => [goal.id, goal]));
  const definitions = new Map(policy.definitions.map((definition) => [definition.id, definition]));
  const presentations = new Map(
    policy.presentation.definitions.map((definition) => [definition.definition, definition]),
  );
  const regions = indexFirst(policy.regions, (region) => region.id);
  const scopes = indexFirst(policy.scopes, (scope) => scope.id);
  const variables = indexFirst(policy.variables, (variable) => variable.id);
  const patterns: RecursionAnalysis["patterns"][number][] = [];
  const body = (id: string): Goal[] | null => {
    const goal = goals.get(id);
    if (!goal) return null;
    if (goal.kind === "relation") return [goal];
    if (goal.kind !== "and") return null;
    const parts = goal.goals.map(body);
    return parts.every((part) => part !== null) ? (parts.flat() as Goal[]) : null;
  };
  const fixed = (clause: Clause) =>
    goals.get(clause.goal)?.kind === "true" &&
    clause.head.every((term) => term.kind === "policy-literal");
  for (const definition of policy.definitions) {
    if (definition.predicate.arity !== 2 || definition.edb !== "include" || !definition.region)
      continue;
    const region = regions.get(definition.region);
    if (region?.members.length !== 1) continue;
    const presentation = presentations.get(definition.id);
    if (!presentation || presentation.clauses.length !== definition.clauses.length) continue;
    const sources = indexFirst(presentation.clauses, (source) => source.clause);
    const clauses: RecursionClause[] = [];
    let edgeId: string | undefined;
    let direct = 0,
      step = 0,
      valid = true;
    for (const clause of definition.clauses) {
      const source = sources.get(clause.id);
      if (!source || scopes.get(clause.scope)?.captures.length) {
        valid = false;
        break;
      }
      if (fixed(clause)) {
        clauses.push({ kind: "fixed-seed", clause: clause.id, head: clause.head, source });
        continue;
      }
      const [x, y] = clause.head;
      if (x?.kind !== "variable" || y?.kind !== "variable" || same(x, y)) {
        valid = false;
        break;
      }
      const parts = body(clause.goal);
      if (
        !parts ||
        parts.length < 1 ||
        parts.length > 2 ||
        clause.sourceVariables.some(
          (variable) => variables.get(variable.variable)?.type.kind !== "any",
        )
      ) {
        valid = false;
        break;
      }
      const edge = parts.find(
        (goal) => goal.kind === "relation" && goal.reference.definition !== definition.id,
      );
      if (edge?.kind !== "relation" || edge.arguments.length !== 2 || !same(edge.arguments[0], x)) {
        valid = false;
        break;
      }
      if (edgeId !== undefined && edgeId !== edge.reference.definition) {
        valid = false;
        break;
      }
      edgeId = edge.reference.definition;
      if (parts.length === 1 && same(edge.arguments[1], y)) {
        direct++;
        clauses.push({
          kind: "direct",
          clause: clause.id,
          head: clause.head,
          source,
          edgeCall: edge.id,
        });
      } else {
        const recurse = parts.find(
          (goal) => goal.kind === "relation" && goal.reference.definition === definition.id,
        );
        const z = edge.arguments[1];
        if (
          parts.length !== 2 ||
          recurse?.kind !== "relation" ||
          z.kind !== "variable" ||
          same(z, x) ||
          same(z, y) ||
          recurse.arguments.length !== 2 ||
          !same(recurse.arguments[0], z) ||
          !same(recurse.arguments[1], y)
        ) {
          valid = false;
          break;
        }
        step++;
        clauses.push({
          kind: "step",
          clause: clause.id,
          head: clause.head,
          source,
          edgeCall: edge.id,
          recursiveCall: recurse.id,
          intermediate: z.variable,
        });
      }
    }
    const edge = edgeId === undefined ? undefined : definitions.get(edgeId);
    if (
      !valid ||
      direct !== 1 ||
      step !== 1 ||
      !edge ||
      edge.predicate.arity !== 2 ||
      edge.edb !== "include" ||
      edge.region !== null ||
      !edge.clauses.every(fixed)
    )
      continue;
    patterns.push({
      definition: definition.id,
      predicate: definition.predicate,
      edgeDefinition: edge.id,
      clauses,
      dependencies: [edge.predicate, definition.predicate],
    });
  }
  return { version: "recursion-analysis-v1", patterns };
}

/**
 * Index the first occurrence of each key, as required by source recognition.
 * @param entries Ordered values in the supplied source plan.
 * @param key Lookup identity for a value.
 * @returns The first value for each identity.
 */
function indexFirst<T>(entries: readonly T[], key: (entry: T) => string): Map<string, T> {
  const index = new Map<string, T>();
  for (const entry of entries) {
    const id = key(entry);
    if (!index.has(id)) index.set(id, entry);
  }
  return index;
}

/**
 * Rebuild relation-call identities after normalization and demand cloning.
 * @param plan Specialized plan retaining captured recursion source metadata.
 * @returns The unchanged plan or replacement metadata with current mappings.
 */
export function attachRecursionMappings(plan: SemanticPlan): SemanticPlan {
  const metadata = plan.recursionAnalysis;
  if (!metadata) return plan;
  const sourceGoals = new Map(metadata.source.goals.map((goal) => [goal.id, goal]));
  const provenance = new Map(
    plan.provenance.map((entry) => [entry.node, entry.sourceNode ?? entry.node]),
  );
  const normalized = new Map(
    plan.normalization?.goals.map((entry) => [entry.goal, entry.sourceGoal]) ?? [],
  );
  const sourceFor = (id: string) => {
    const original = provenance.get(id) ?? id;
    return normalized.get(original) ?? original;
  };
  const mappings = plan.goals.flatMap((goal) => {
    if (goal.kind !== "relation") return [];
    const source = sourceFor(goal.id);
    return sourceGoals.get(source)?.kind === "relation" || source === "goal:query"
      ? [{ source, execution: goal.id }]
      : [];
  });
  if (stringifyValues(mappings) === stringifyValues(metadata.mappings)) return plan;
  return { ...plan, recursionAnalysis: { ...metadata, mappings } };
}

/**
 * Verify source patterns and their specialized call identities.
 * @param plan Specialized plan with optional recursion analysis.
 * @returns Whether retained analysis and mappings match their captured source.
 */
/**
 * Verify source patterns and their specialized call identities.
 * @param plan Specialized plan with optional recursion analysis.
 * @returns Whether retained analysis and mappings match their captured source.
 */
export function verifyRecursionAnalysis(plan: SemanticPlan): boolean {
  const metadata = plan.recursionAnalysis;
  if (!metadata) return true;
  if (
    metadata.source.programId !== plan.programId ||
    metadata.source.producerVersion !== plan.producerVersion
  )
    return false;
  let expected = verificationAnalyses.get(metadata.source);
  if (!expected) {
    expected = analyzeRecursion(metadata.source);
    verificationAnalyses.set(metadata.source, expected);
  }
  if (stringifyValues(expected) !== stringifyValues(metadata.analysis)) return false;
  if (
    stringifyValues(attachRecursionMappings(plan).recursionAnalysis?.mappings) !==
    stringifyValues(metadata.mappings)
  )
    return false;
  const sourceGoals = new Map(metadata.source.goals.map((goal) => [goal.id, goal]));
  const executionGoals = new Map(plan.goals.map((goal) => [goal.id, goal]));
  const sourceDefinitions = new Map(
    metadata.source.definitions.map((definition) => [definition.id, definition]),
  );
  const executionDefinitions = new Map(
    plan.definitions.map((definition) => [definition.id, definition]),
  );
  const sourceClauses = new Map(
    metadata.source.definitions.flatMap((definition) =>
      definition.clauses.map((clause) => [clause.id, clause] as const),
    ),
  );
  const sourceProvenance = new Map(metadata.source.provenance.map((entry) => [entry.node, entry]));
  const adornments = new Map(
    plan.demandProgram?.adornments.map((adornment) => [
      adornment.definition,
      adornment.sourceDefinition,
    ]) ?? [],
  );
  const normalizedDefinitions = new Map(
    plan.normalization?.definitions.map((definition) => [
      definition.sourceDefinition,
      definition.definition,
    ]) ?? [],
  );
  const normalizedClauses = new Map(
    plan.normalization?.clauses.map((clause) => [clause.scope, clause]) ?? [],
  );
  return metadata.mappings.every((mapping) => {
    const execution = executionGoals.get(mapping.execution);
    if (execution?.kind !== "relation") return false;
    const source =
      mapping.source === "goal:query"
        ? {
            kind: "relation" as const,
            scope: "scope:query",
            arguments: plan.specialization.arguments,
            reference: {
              definition: stringifyValues([
                plan.specialization.query.name,
                plan.specialization.query.arity,
              ]),
            },
          }
        : sourceGoals.get(mapping.source);
    if (source?.kind !== "relation") return false;
    const sourceDefinition = sourceDefinitions.get(source.reference.definition);
    const executionDefinition = executionDefinitions.get(execution.reference.definition);
    const expectedPredicate =
      sourceDefinition?.predicate ??
      (mapping.source === "goal:query" ? plan.specialization.query : null);
    if (
      !executionDefinition ||
      !expectedPredicate ||
      stringifyValues(executionDefinition.predicate) !== stringifyValues(expectedPredicate)
    )
      return false;
    const selectedDefinition =
      normalizedDefinitions.get(source.reference.definition) ?? source.reference.definition;
    const executionSource =
      adornments.get(execution.reference.definition) ?? execution.reference.definition;
    const definitionMatches =
      executionSource === source.reference.definition ||
      executionSource === selectedDefinition ||
      (execution.reference.definition === `edb:${selectedDefinition}` &&
        executionDefinition.edb === "include" &&
        executionDefinition.clauses.length === 0) ||
      execution.reference.definition === `seed:${selectedDefinition}`;
    if (!definitionMatches) return false;
    if (execution.scope === source.scope)
      return stringifyValues(execution.arguments) === stringifyValues(source.arguments);
    const clauseId = sourceProvenance.get(mapping.source)?.clause;
    const sourceClause = clauseId ? sourceClauses.get(clauseId) : undefined;
    const normalized = normalizedClauses.get(execution.scope);
    if (!normalized || normalized.sourceClause !== sourceClause?.id) return false;
    const bindings = new Map(normalized.bindings.map((binding) => [binding.source, binding.value]));
    const argumentsAfterNormalization = source.arguments.map((term) =>
      term.kind === "variable" ? bindings.get(term.variable) : term,
    );
    return (
      argumentsAfterNormalization.every((term) => term !== undefined) &&
      stringifyValues(execution.arguments) === stringifyValues(argumentsAfterNormalization)
    );
  });
}
