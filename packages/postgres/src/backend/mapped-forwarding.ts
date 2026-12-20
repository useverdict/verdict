import type { ParameterReference, SemanticPlan } from "@useverdict/engine/internal";
import { sourceRelation, identifier, typeTag } from "./config.js";
import type { PostgresFactSource } from "./config.js";
import { mappedSources } from "./fact-sources.js";

type Definition = SemanticPlan["definitions"][number];

type MappedStatement = {
  readonly sql: string;
  readonly parameters: readonly ParameterReference<"text">[];
};

/**
 * Renders a forwarded text relation directly against mapped tables. Full-tuple
 * permutations preserve the leaf's set semantics before a public bag projection.
 * The ordinary lowering handles richer rule shapes, context, and proof evidence.
 */
export function renderMappedForwarding(
  plan: SemanticPlan,
  catalog: readonly PostgresFactSource[],
  defensiveCollation = false,
): MappedStatement | undefined {
  const { result, specialization } = plan;
  if (result.kind === "proof" || specialization.assumptions.length) return undefined;
  const root = plan.goals.find((goal) => goal.id === plan.root);
  if (root?.kind !== "relation") return undefined;

  if (!root.arguments.length) return undefined;
  const target = followForwarding(plan, catalog, root.reference.definition, root.arguments.length);
  if (!target || target.definition.region !== null || target.definition.clauses.length)
    return undefined;
  const { sources, positions } = target;
  if (!sources.length || target.definition.edb !== "include") return undefined;

  if (
    sources.some((source) =>
      source.terms.some((term) => term.physicalType !== "text" || term.type.literal !== undefined),
    )
  )
    return undefined;
  const bound = root.arguments.flatMap((arg, position) => {
    if (arg.kind !== "query-slot") return [];
    const slot = plan.parameters.find(({ id }) => id === arg.slot);
    return slot ? [{ slot, position: positions[position] }] : [];
  });
  const variables = root.arguments.filter((arg) => arg.kind === "variable");
  const variablePositions = new Map(
    root.arguments.flatMap((arg, i) =>
      arg.kind === "variable" ? [[arg.variable, positions[i]] as const] : [],
    ),
  );
  if (
    bound.length + variables.length !== root.arguments.length ||
    variables.length !== variablePositions.size ||
    specialization.variables.some(({ type }) => type.kind !== "any")
  )
    return undefined;
  const outputs =
    result.kind === "bindings"
      ? result.outputs.map(({ value }) =>
          value.kind === "variable" ? variablePositions.get(value.variable) : undefined,
        )
      : [];
  if (
    outputs.length !== variables.length ||
    !outputs.every((position) => position !== undefined) ||
    new Set(outputs).size !== outputs.length
  )
    return undefined;

  const branches = sources.flatMap((source) => {
    if (
      bound.some(
        ({ slot, position }) => typeTag(slot.type) !== typeTag(source.terms[position].type),
      )
    )
      return [];
    const column = (position: number) => `s.${identifier(source.terms[position].column)}`;
    const predicates = source.terms.map((_, i) => `${column(i)} IS NOT NULL`);
    const collate = defensiveCollation ? ' COLLATE "C"' : "";
    bound.forEach(({ position }, i) =>
      predicates.push(`${column(position)}${collate} = $${i + 1}::text`),
    );
    const projection = outputs
      .flatMap((position, i) => [
        `${tagLiteral(typeTag(source.terms[position].type))}${collate} AS t${i}_tag`,
        `${column(position)}::text${collate} AS t${i}_value`,
      ])
      .join(", ");
    const select =
      result.kind === "check" ? "SELECT 1" : `SELECT DISTINCT ${projection || "1 AS unit"}`;
    return [
      `${select} FROM ${sourceRelation(source, defensiveCollation)} AS s WHERE ${predicates.join(" AND ")}`,
    ];
  });
  if (!branches.length) return undefined;
  return {
    sql:
      result.kind === "check"
        ? `SELECT EXISTS (${branches.join(" UNION ALL ")}) AS result`
        : branches.join(" UNION "),
    parameters: bound.map(({ slot }) => ({
      kind: "query-slot",
      querySlot: slot.id,
      type: slot.type,
      encodedComponent: "text",
    })),
  };
}

/** Follow unguarded full-tuple forwarding steps, retaining the target's positional mapping. */
export function followForwarding(
  plan: SemanticPlan,
  catalog: readonly PostgresFactSource[],
  initial: string,
  arity: number,
) {
  let definitionId = initial;
  let positions = Array.from({ length: arity }, (_, i) => i);
  const definitions = new Map(plan.definitions.map((definition) => [definition.id, definition]));
  const visited = new Set<string>();
  for (;;) {
    const definition = definitions.get(definitionId);
    if (!definition || visited.has(definitionId)) return undefined;
    visited.add(definitionId);
    const sources = mappedSources(definition, catalog);
    if (sources.length || definition.region !== null || definition.clauses.length !== 1)
      return { definition, sources, positions };
    const step = forwardingStep(plan, definition);
    if (!step) return { definition, sources, positions };
    positions = positions.map((position) => step.permutation[position]);
    definitionId = step.target;
  }
}

/** Map each head position to the variable's unique position in one positive call. */
function forwardingStep(plan: SemanticPlan, definition: Definition) {
  const [clause] = definition.clauses;
  const goal = plan.goals.find(({ id }) => id === clause.goal);
  if (goal?.kind !== "relation" || goal.arguments.length !== clause.head.length) return undefined;
  const variables = new Map(
    goal.arguments.flatMap((arg, i) =>
      arg.kind === "variable" ? [[arg.variable, i] as const] : [],
    ),
  );
  if (variables.size !== clause.head.length) return undefined;
  const permutation = clause.head.map((arg) =>
    arg.kind === "variable" ? variables.get(arg.variable) : undefined,
  );
  if (
    !permutation.every((position) => position !== undefined) ||
    new Set(permutation).size !== permutation.length
  )
    return undefined;
  return { target: goal.reference.definition, permutation };
}

/** Render a stable PostgreSQL string literal independent of session escape settings. */
export function tagLiteral(value: string): string {
  return "E'" + value.replaceAll("\\", "\\\\").replaceAll("'", "''") + "'::text";
}
