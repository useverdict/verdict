import type { ParameterReference, SemanticPlan } from "@useverdict/engine/internal";
import { stringifyValues } from "@useverdict/values";
import { uuidFromText } from "./columns.js";
import { epochBigintExpr, isTimestampStorage, timestampBound } from "./timestamptz.js";
import { sourceRelation, identifier, literal, typeTag } from "./config.js";
import type { PostgresFactSource, PostgresTerm } from "./config.js";
import { groundTag, mappedSources, matchesContextFact } from "./fact-sources.js";
import type { ContextFact, FactDefinition } from "./fact-sources.js";
import { tagLiteral } from "./mapped-forwarding.js";
import { encodeTermValue } from "./sql.js";
import { isCanonicalUuid } from "./uuid.js";

type Value = {
  readonly tag: string;
  readonly sql: string;
  readonly physical?: PostgresTerm["physicalType"];
  readonly parameter?: string;
  readonly constantText?: string;
};
type Goal = SemanticPlan["goals"][number];
type Call = Extract<Goal, { kind: "relation" }>;
type Probe = { readonly call: Call; readonly negated: boolean };
type Input = {
  readonly sql: string;
  readonly values: readonly Value[];
  readonly tests: readonly string[];
};
type Term = Call["arguments"][number];

/**
 * Lower a conjunctive rule over mapped or context relations
 * to native PostgreSQL joins. Keep set semantics at each fact source before a
 * Bindings projection counts derivations.
 */
export function renderMappedJoins(
  plan: SemanticPlan,
  catalog: readonly PostgresFactSource[],
  facts: readonly ContextFact[] = [],
  defensiveCollation = false,
) {
  const { result, specialization } = plan;
  if (result.kind === "proof" || specialization.variables.some(({ type }) => type.kind !== "any"))
    return undefined;
  const goals = new Map(plan.goals.map((goal) => [goal.id, goal]));
  const definitions = new Map(plan.definitions.map((definition) => [definition.id, definition]));
  const root = goals.get(plan.root);
  if (root?.kind !== "relation") return undefined;
  const definition = definitions.get(root.reference.definition);
  if (
    !definition ||
    definition.region !== null ||
    definition.clauses.length !== 1 ||
    mappedSources(definition, catalog).length ||
    facts.some((fact) => matchesContextFact(definition, fact))
  )
    return undefined;
  const [clause] = definition.clauses;
  const probes = conjunctiveProbes(goals, clause.goal);
  if (!probes || probes.length < 2) return undefined;

  const parameters: ParameterReference<"text" | "uuid">[] = [];
  const parameterIndexes = new Map<string, number>();
  const parameter = (reference: ParameterReference<"text" | "uuid">, tag: string): Value => {
    const key =
      reference.kind === "query-slot" ? `query:${reference.querySlot}` : JSON.stringify(reference);
    let index = parameterIndexes.get(key);
    if (index === undefined) {
      parameters.push(reference);
      index = parameters.length;
      parameterIndexes.set(key, index);
    }
    return { sql: `$${index}::text`, tag, parameter: `$${index}` };
  };
  const literals = new Map(plan.literals.map((entry) => [entry.id, entry]));
  const programValue = (term: Term): Value | undefined => {
    const entry = term.kind === "policy-literal" ? literals.get(term.literal) : undefined;
    if (!entry) return undefined;
    const encoded = encodeTermValue(entry.value);
    return {
      sql: encoded.includes("\\") ? tagLiteral(encoded) : `${literal(encoded)}::text`,
      tag: groundTag(entry.value),
      constantText: encoded,
    };
  };
  const assumptions = new Set(specialization.assumptions);
  const bindings = new Map<string, Value>();
  const queryVariables = new Map<string, string>();
  const headVariables = new Set<string>();
  for (const [index, arg] of root.arguments.entries()) {
    const term = clause.head[index];
    if (term.kind === "policy-literal" && arg.kind === "query-slot") {
      const value = literals.get(term.literal)?.value;
      const assumption = [...assumptions].find(
        (assumption) =>
          assumption.kind === "slot-value" &&
          assumption.slot === arg.slot &&
          value !== undefined &&
          stringifyValues(assumption.value) === stringifyValues(value),
      );
      if (!assumption) return undefined;
      assumptions.delete(assumption);
      continue;
    }
    if (term.kind !== "variable" || headVariables.has(term.variable)) return undefined;
    headVariables.add(term.variable);
    if (arg.kind === "query-slot") {
      const slot = plan.parameters.find(({ id }) => id === arg.slot);
      if (!slot) return undefined;
      bindings.set(
        term.variable,
        parameter(
          {
            kind: "query-slot",
            querySlot: slot.id,
            type: slot.type,
            encodedComponent: "text",
          },
          typeTag(slot.type),
        ),
      );
    } else if (arg.kind === "variable" && !queryVariables.has(arg.variable)) {
      queryVariables.set(arg.variable, term.variable);
    } else return undefined;
  }

  if (assumptions.size) return undefined;

  const inputs: string[] = [];
  const tests: string[] = [];
  const membership = result.kind === "check";
  let usesMapping = false;
  for (const [index, { call, negated }] of probes.entries()) {
    const def = definitions.get(call.reference.definition);
    if (!def || def.edb !== "include" || def.region !== null) return undefined;
    const sources = mappedSources(def, catalog);
    const rows = facts.flatMap((fact, index) =>
      matchesContextFact(def, fact) ? [{ fact, index }] : [],
    );
    const alias = `g${index}`;
    let input: Input | undefined;
    if (def.clauses.length) {
      if (negated || sources.length || rows.length) return undefined;
      input = scanAlternatives(
        def,
        catalog,
        definitions,
        goals,
        facts,
        alias,
        membership,
        programValue,
        defensiveCollation,
      );
      usesMapping = true;
    } else if (sources.length === 1 && !rows.length) {
      input = scanMapping(sources[0], alias, membership || negated, defensiveCollation);
      usesMapping = usesMapping || !negated;
    } else if (!sources.length && rows.length) {
      input = scanContext(rows, alias, parameter);
    }
    if (!input) return undefined;
    const conditions = matchArguments(
      call.arguments,
      input,
      bindings,
      programValue,
      !negated,
      defensiveCollation,
    );
    if (!conditions) return undefined;
    if (negated) {
      tests.push(`NOT EXISTS (SELECT 1 FROM ${input.sql}${where(conditions)})`);
    } else {
      inputs.push(input.sql);
      tests.push(...conditions);
    }
  }
  if (!usesMapping) return undefined;

  const from = ` FROM ${inputs.join(" CROSS JOIN ")}${where(tests)}`;
  if (membership) return { sql: `SELECT EXISTS (SELECT 1${from}) AS result`, parameters };
  const outputs = result.outputs.map(({ value }) =>
    value.kind === "variable" ? bindings.get(queryVariables.get(value.variable) ?? "") : undefined,
  );
  if (outputs.length !== queryVariables.size || !outputs.every((value) => value !== undefined))
    return undefined;
  const projection = outputs.map(
    (value, index) =>
      `${tagLiteral(value.tag)} AS t${index}_tag, ${joinText(value, defensiveCollation)} AS t${index}_value`,
  );
  return { sql: `SELECT ${projection.join(", ") || "1 AS unit"}${from}`, parameters };
}

/** Gather conjunctive calls and simple negated probes in policy order. */
function conjunctiveProbes(goals: ReadonlyMap<string, Goal>, id: string): Probe[] | undefined {
  const goal = goals.get(id);
  if (goal?.kind === "relation") return [{ call: goal, negated: false }];
  if (goal?.kind === "not") {
    const child = goals.get(goal.goal);
    return child?.kind === "relation" ? [{ call: child, negated: true }] : undefined;
  }
  if (goal?.kind !== "and") return undefined;
  const probes = goal.goals.map((child) => conjunctiveProbes(goals, child));
  return probes.every((part) => part !== undefined) ? probes.flat() : undefined;
}

/** Restrict one typed input, optionally making new positive bindings available to later inputs. */
function matchArguments(
  terms: readonly Term[],
  input: Input,
  bindings: Map<string, Value>,
  programValue: (term: Term) => Value | undefined,
  mayBind: boolean,
  defensiveCollation = false,
  literals?: LiteralMatch[],
): string[] | undefined {
  if (input.values.length !== terms.length) return undefined;
  const tests = [...input.tests];
  for (const [index, arg] of terms.entries()) {
    const value = input.values[index];
    if (mayBind && arg.kind === "variable" && !bindings.has(arg.variable)) {
      bindings.set(arg.variable, value);
      continue;
    }
    const other = arg.kind === "variable" ? bindings.get(arg.variable) : programValue(arg);
    if (!other || value.tag !== other.tag) return undefined;
    const [left, right] = nativeOperands(value, other, defensiveCollation);
    if (arg.kind === "policy-literal" && literals) {
      literals.push({ position: index, test: tests.length, tag: other.tag, left, right });
    }
    tests.push(`${left} = ${right}`);
  }
  return tests;
}

/** Lower a helper whose alternatives each project one independent mapped scan. */
function scanAlternatives(
  definition: FactDefinition,
  catalog: readonly PostgresFactSource[],
  definitions: ReadonlyMap<string, FactDefinition>,
  goals: ReadonlyMap<string, Goal>,
  facts: readonly ContextFact[],
  alias: string,
  membership: boolean,
  programValue: (term: Term) => Value | undefined,
  defensiveCollation = false,
): Input | undefined {
  const columns = definition.formals.map((_, index) => `c${index}`);
  const branches: MappedArm[] = [];
  let layout: readonly Value[] | undefined;
  for (const clause of definition.clauses) {
    const goal = goals.get(clause.goal);
    let calls: (Goal | undefined)[];
    if (goal?.kind === "or") {
      if (
        goal.branches.some(({ exports }) =>
          exports.some(
            ({ target, value }) => value.kind !== "variable" || target !== value.variable,
          ),
        )
      )
        return undefined;
      calls = goal.branches.map((branch) => goals.get(branch.goal));
    } else calls = [goal];
    for (const call of calls) {
      if (call?.kind !== "relation") return undefined;
      const target = definitions.get(call.reference.definition);
      if (
        !target ||
        target.region !== null ||
        target.clauses.length ||
        facts.some((fact) => matchesContextFact(target, fact))
      )
        return undefined;
      const mappings = mappedSources(target, catalog);
      if (mappings.length !== 1) return undefined;
      const scan = scanMapping(mappings[0], "arm", membership, defensiveCollation);
      if (!scan) return undefined;
      const bindings = new Map<string, Value>();
      const literals: LiteralMatch[] = [];
      const conditions = matchArguments(
        call.arguments,
        scan,
        bindings,
        programValue,
        true,
        defensiveCollation,
        literals,
      );
      if (!conditions) return undefined;
      const output = clause.head.map((arg) =>
        arg.kind === "variable" ? bindings.get(arg.variable) : undefined,
      );
      if (
        output.length !== columns.length ||
        !output.every((value) => value !== undefined) ||
        (layout &&
          output.some(
            (value, i) => value.tag !== layout![i].tag || value.physical !== layout![i].physical,
          ))
      )
        return undefined;
      layout ??= output;
      const projections = output.map(({ sql }, i) => `${sql} AS ${columns[i]}`);
      branches.push({
        definition: call.reference.definition,
        sql: `SELECT ${projections.join(", ")} FROM ${scan.sql}`,
        conditions,
        literals,
      });
    }
  }
  if (!layout?.length) return undefined;
  return {
    sql: `(${renderAlternatives(branches, membership).join(" UNION ALL ")}) AS ${alias}`,
    tests: [],
    values: layout.map(({ tag, physical }, i) => ({
      tag,
      sql: `${alias}.${columns[i]}`,
      physical,
    })),
  };
}

type LiteralMatch = {
  position: number;
  test: number;
  tag: string;
  left: string;
  right: string;
};
type MappedArm = {
  definition: string;
  sql: string;
  conditions: string[];
  literals: LiteralMatch[];
};

// Match the full scan and projection, leaving exactly one argument open.
function renderAlternatives(arms: readonly MappedArm[], membership: boolean) {
  const groups = new Map<string, { arm: MappedArm; match: LiteralMatch }[]>();
  for (const arm of arms) {
    for (const match of arm.literals) {
      const key = JSON.stringify([
        arm.definition,
        arm.sql,
        match.position,
        match.tag,
        match.left,
        arm.conditions.map((condition, index) => (index === match.test ? null : condition)),
      ]);
      const group = groups.get(key) ?? [];
      group.push({ arm, match });
      groups.set(key, group);
    }
  }
  const removed = new Set<MappedArm>();
  const folded = new Set<MappedArm>();
  for (const group of groups.values()) {
    if (group.length < 2 || group.some(({ arm }) => folded.has(arm))) continue;
    const values = new Set(group.map(({ match }) => match.right));
    if (!membership && values.size !== group.length) continue;
    const { arm, match } = group[0];
    if (values.size > 1)
      arm.conditions[match.test] = `${match.left} IN (${[...values].join(", ")})`;
    for (const member of group) folded.add(member.arm);
    for (const member of group.slice(1)) removed.add(member.arm);
  }
  return arms.filter((arm) => !removed.has(arm)).map((arm) => arm.sql + where(arm.conditions));
}

function where(conditions: readonly string[]): string {
  return conditions.length ? ` WHERE ${conditions.join(" AND ")}` : "";
}

/** Push null rejection into a binding scan before eliminating physical duplicates. */
function scanMapping(
  source: PostgresFactSource,
  alias: string,
  membership: boolean,
  defensiveCollation = false,
) {
  if (!source.terms.length || source.terms.some((term) => term.type.literal !== undefined))
    return undefined;
  const table = sourceRelation(source, defensiveCollation);
  const columns = source.terms.map(({ column }) => identifier(column));
  const unique = new Map(columns.map((column, i) => [column, source.terms[i].physicalType]));
  const notNull = [...unique.keys()].map((column) => `${column} IS NOT NULL`);
  const projections = [...unique].map(([column, type]) =>
    type === "text" && defensiveCollation ? `${column} COLLATE "C" AS ${column}` : column,
  );
  const sql = membership
    ? `${table} AS ${alias}`
    : `(SELECT DISTINCT ${projections.join(", ")} FROM ${table}${where(notNull)}) AS ${alias}`;
  return {
    sql,
    tests: membership ? notNull.map((test) => `${alias}.${test}`) : [],
    values: source.terms.map((term, index) => ({
      tag: typeTag(term.type),
      sql: `${alias}.${columns[index]}`,
      physical: term.physicalType,
    })),
  };
}

/** All captured fact rows in the same SQL relation must share a tag layout. */
function scanContext(
  rows: readonly { fact: ContextFact; index: number }[],
  alias: string,
  parameter: (reference: ParameterReference<"text" | "uuid">, tag: string) => Value,
) {
  const tags = rows[0].fact.terms.map(groundTag);
  if (
    !tags.length ||
    rows.some(({ fact }) => fact.terms.some((term, i) => groundTag(term) !== tags[i]))
  )
    return undefined;
  const columns = tags.map((_, index) => `c${index}`);
  const arrays = tags.map(
    (tag, position) =>
      parameter(
        {
          kind: "context-array",
          predicate: rows[0].fact.name,
          tags,
          argumentPosition: position,
          arrayComponent: "value",
        },
        tag,
      ).sql + "::text[]",
  );
  return {
    sql: `(SELECT DISTINCT * FROM unnest(${arrays.join(", ")}) AS incoming(${columns.join(", ")})) AS ${alias}`,
    tests: [],
    values: tags.map((tag, index) => ({
      tag,
      sql: `${alias}.${columns[index]}`,
      physical: "text" as const,
    })),
  };
}

/** Compare native mapped values when a text parameter can be converted without changing identity. */
function nativeOperands(
  left: Value,
  right: Value,
  defensiveCollation: boolean,
): readonly [string, string] {
  if (isTimestampStorage(left.physical) && isTimestampStorage(right.physical)) {
    if (left.physical === right.physical) return [left.sql, right.sql];
    return [epochBigintExpr(left.sql, left.physical), epochBigintExpr(right.sql, right.physical)];
  }
  if (isTimestampStorage(left.physical) && !right.physical) {
    return [left.sql, timestampBound(right.sql, left.physical, false)];
  }
  if (isTimestampStorage(right.physical) && !left.physical) {
    return [timestampBound(left.sql, right.physical, false), right.sql];
  }
  if (
    isTimestampStorage(left.physical) &&
    (right.physical === "bigint" || right.physical === "integer")
  ) {
    return [left.sql, timestampBound(right.sql, left.physical, false)];
  }
  if (
    isTimestampStorage(right.physical) &&
    (left.physical === "bigint" || left.physical === "integer")
  ) {
    return [timestampBound(left.sql, right.physical, false), right.sql];
  }
  if (left.physical && !right.physical) {
    switch (left.physical) {
      case "uuid":
        if (right.constantText !== undefined) {
          return isCanonicalUuid(right.constantText)
            ? [left.sql, `'${right.constantText}'::uuid`]
            : [left.sql, "NULL::uuid"];
        }
        if (right.parameter) return [left.sql, `${right.parameter}::uuid`];
        return [left.sql, uuidFromText({ sql: right.sql, type: "text" })];
      case "bigint":
      case "integer":
        return [left.sql, `${right.sql}::bigint`];
      case "boolean":
        return [left.sql, `${right.sql}::boolean`];
    }
  }
  if (left.physical === right.physical && left.physical && left.physical !== "text")
    return [left.sql, right.sql];
  return [joinText(left, defensiveCollation), joinText(right, defensiveCollation)];
}

/** Verdict string and identity equality uses binary collation when defensiveCollation is enabled. */
function joinText(value: Value, defensiveCollation = false): string {
  const collate = defensiveCollation ? ' COLLATE "C"' : "";
  if (isTimestampStorage(value.physical))
    return `(${epochBigintExpr(value.sql, value.physical)})::text${collate}`;
  const cast = value.physical && value.physical !== "text" ? "::text" : "";
  return `${value.sql}${cast}${collate}`;
}
