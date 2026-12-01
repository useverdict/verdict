import { stringifyValues } from "@useverdict/values";
import { isRuntimePredicate } from "../../runtime-context.js";
import type { TermColumns } from "../experiments/contracts.js";
import { groundType } from "../goal-ir/compile-program.js";
import type { GroundType, SemanticPlan, SemanticTerm } from "../goal-ir/types.js";
import { sqlitePredicateKey } from "./sqlite-mapped-context.js";
import {
  createWalkInputExpander,
  renderWalkInputRoute,
  type WalkRoute,
  type WalkTable,
} from "./sqlite-walk-input.js";

type FixedTerm = Exclude<SemanticTerm, { kind: "variable" }>;
type BoundScan = { table: WalkTable; constraints: [number, FixedTerm][] };
type Probe = BoundScan & { node: number };
type Terminal = (Probe | DerivedProbe) & { exclusions: readonly BoundScan[] };
type DerivedProbe = Omit<Probe, "table"> & { route: WalkRoute };

/**
 * Emit a typed walk for a grounded Check with ordinary stored edges and terminals.
 * A fixed seed carries only its node. A seed read from a stored conjunct also
 * carries its origin to partition recursive state by invocation.
 */
export function renderDirectWalkCheck(
  semantic: SemanticPlan,
  tables: ReadonlyMap<string, WalkTable>,
  value: (value: FixedTerm) => TermColumns,
  quote: (name: string) => string,
  maxCompoundTerms: number,
):
  | {
      sql: string;
      name: string;
      owner: { kind: "reachability"; id: string };
      walk: string;
    }
  | undefined {
  const analysis = semantic.authorizationReachability;
  if (semantic.result.kind !== "check" || !analysis) return;
  const source = analysis.source;
  const goals = new Map(source.goals.map((goal) => [goal.id, goal]));
  const definitions = new Map(source.definitions.map((definition) => [definition.id, definition]));
  const expandInput = createWalkInputExpander(source, tables, maxCompoundTerms);
  const query = goals.get(source.root);
  if (query?.kind !== "relation" || !query.arguments.every((term) => term.kind === "query-slot"))
    return;
  let call = query;
  let arguments_: readonly SemanticTerm[] = query.arguments;
  let alternatives: readonly FixedTerm[][] = [];
  const guards: [FixedTerm, FixedTerm][] = [];
  let storedSeed: Probe | undefined;
  const visited = new Set<string>();
  const candidateByDefinition = new Map(
    analysis.candidates.map((candidate) => [candidate.definition, candidate]),
  );
  const tableFor = (name: string, arity: number) => tables.get(sqlitePredicateKey(name, arity));
  const matchesType = (term: FixedTerm, type: GroundType): boolean => {
    const actual =
      term.kind === "query-slot"
        ? source.parameters.find((slot) => slot.id === term.slot)?.type
        : source.literals.find((literal) => literal.id === term.literal);
    return (
      actual !== undefined &&
      stringifyValues("value" in actual ? groundType(actual.value) : actual) ===
        stringifyValues(type)
    );
  };
  const unrestricted = (term: SemanticTerm): boolean =>
    term.kind === "variable" &&
    source.variables.find((variable) => variable.id === term.variable)?.type.kind === "any";
  const refersTo = (a: SemanticTerm, b: SemanticTerm) =>
    a.kind === "variable" && b.kind === "variable" && a.variable === b.variable;
  while (!candidateByDefinition.has(call.reference.definition)) {
    const definition = definitions.get(call.reference.definition);
    if (!definition || visited.has(definition.id) || definition.region !== null) return;
    const { name, arity } = definition.predicate;
    if (isRuntimePredicate(name) || tableFor(name, arity) || definition.clauses.length !== 1)
      return;
    const [clause] = definition.clauses;
    if (clause.head.length !== arguments_.length || !arguments_.every(isFixedTerm)) return;
    const bindings = new Map<string, FixedTerm>();
    for (const [index, term] of clause.head.entries()) {
      if (term.kind !== "variable") {
        guards.push([term, arguments_[index]]);
        continue;
      }
      const type = source.variables.find((variable) => variable.id === term.variable)?.type;
      if (!type || (type.kind !== "any" && !matchesType(arguments_[index], type))) return;
      const existing = bindings.get(term.variable);
      if (existing) guards.push([existing, arguments_[index]]);
      else bindings.set(term.variable, arguments_[index]);
    }
    const bound = (term: SemanticTerm) =>
      term.kind === "variable" ? bindings.get(term.variable) : term;
    const body = goals.get(clause.goal);
    if (body?.kind === "or" && body.branches.length > 1) {
      const branches = [];
      for (const branch of body.branches) {
        const relation = goals.get(branch.goal);
        if (relation?.kind !== "relation") return;
        const branchBindings = new Map(bindings);
        for (const binding of branch.exports) {
          const value = bindings.get(binding.target);
          if (binding.value.kind !== "variable" || !value) return;
          const prior = branchBindings.get(binding.value.variable);
          if (prior && stringifyValues(prior) !== stringifyValues(value)) return;
          branchBindings.set(binding.value.variable, value);
        }
        const tuple = [];
        for (const term of relation.arguments) {
          if (term.kind !== "variable") {
            tuple.push(term);
            continue;
          }
          const value = branchBindings.get(term.variable);
          const type = source.variables.find((variable) => variable.id === term.variable)?.type;
          if (!value || !type || (type.kind !== "any" && !matchesType(value, type))) return;
          tuple.push(value);
        }
        branches.push({ relation, tuple });
      }
      const [first, ...rest] = branches;
      const candidate = candidateByDefinition.get(first.relation.reference.definition);
      if (
        candidate?.kind !== "recognized" ||
        !rest.every(
          ({ relation, tuple }) =>
            relation.reference.definition === candidate.definition &&
            stringifyValues(tuple[candidate.nodePosition]) ===
              stringifyValues(first.tuple[candidate.nodePosition]),
        )
      )
        return;
      call = first.relation;
      arguments_ = first.tuple;
      alternatives = rest.map(({ tuple }) => tuple);
      break;
    }
    const parts = body?.kind === "and" ? body.goals.map((id) => goals.get(id)) : [body];
    const calls = parts.filter((part) => part?.kind === "relation");
    if (
      (calls.length !== 1 && calls.length !== 2) ||
      parts.some((part) => {
        if (part?.kind === "relation" || part?.kind === "true") return false;
        const term = part?.kind === "type" ? bound(part.term) : undefined;
        return !term || part?.kind !== "type" || !matchesType(term, part.type);
      })
    )
      return;
    const forward =
      calls.length === 1
        ? calls[0]
        : calls.find((call) => candidateByDefinition.has(call.reference.definition));
    if (!forward) return;
    const forwarded = forward.arguments.map(bound);
    if (calls.length === 2) {
      const candidate = candidateByDefinition.get(forward.reference.definition);
      if (candidate?.kind !== "recognized") return;
      const node = forward.arguments[candidate.nodePosition];
      const producer = calls.find((call) => call !== forward)!;
      const input = storedCall([producer.id]);
      if (
        !input?.table ||
        !unrestricted(node) ||
        forwarded[candidate.nodePosition] !== undefined ||
        candidate.contextPositions.some((position) => forwarded[position] === undefined) ||
        !ordinary(input.table, input.arguments.length)
      )
        return;
      const inputNode = input.arguments.findIndex((term) => refersTo(term, node));
      if (inputNode < 0) return;
      const constraints: [number, FixedTerm][] = [];
      for (const [index, term] of input.arguments.entries()) {
        if (index === inputNode) continue;
        const fixed = bound(term);
        if (!fixed) return;
        constraints.push([index, fixed]);
      }
      storedSeed = { table: input.table, node: inputNode, constraints };
    }
    if (!storedSeed && !forwarded.every((term) => term !== undefined)) return;
    visited.add(definition.id);
    call = forward;
    arguments_ = forwarded.map((term, index) => term ?? forward.arguments[index]);
  }
  const candidate = candidateByDefinition.get(call.reference.definition);
  if (candidate?.kind !== "recognized" || candidate.edges.length !== 1) return;
  const [edge] = candidate.edges;

  /** Identify the one positive source call owned by an edge or terminal arm. */
  function relationCall(ids: readonly string[]) {
    if (ids.length !== 1) return;
    const goal = goals.get(ids[0]);
    if (goal?.kind !== "relation") return;
    const definition = definitions.get(goal.reference.definition);
    if (!definition || definition.region !== null || isRuntimePredicate(definition.predicate.name))
      return;
    const table =
      definition.edb === "include"
        ? tableFor(definition.predicate.name, definition.predicate.arity)
        : undefined;
    return { table, definition, arguments: goal.arguments };
  }

  /** A keyed seed still needs one ordinary stored scan. */
  function storedCall(ids: readonly string[]) {
    const input = relationCall(ids);
    if (
      !input ||
      input.definition.clauses.length ||
      input.definition.edb !== "include" ||
      isRuntimePredicate(input.definition.predicate.name)
    )
      return;
    return input;
  }

  const edgeCall = relationCall(edge.goals);
  if (!edgeCall || edgeCall.arguments.length !== 2) return;
  const edgeTable = !edgeCall.definition.clauses.length ? edgeCall.table : undefined;
  const edgeRoutes = edgeTable ? undefined : expandInput(edgeCall.definition.id, 2);
  if (!(edgeTable ? ordinary(edgeTable, 2) : edgeRoutes?.length)) return;
  const from = edgeCall.arguments.findIndex((term) => refersTo(term, edge.from));
  const to = edgeCall.arguments.findIndex((term) => refersTo(term, edge.to));
  if (from < 0 || to < 0 || from === to || !edgeCall.arguments.every(unrestricted)) return;
  const edgeContext = candidate.contextPositions.map((position) => edge.head[position]);
  if (
    !edgeContext.every(
      (term) => unrestricted(term) && !refersTo(term, edge.from) && !refersTo(term, edge.to),
    ) ||
    edgeContext.some((term, index) =>
      edgeContext.slice(0, index).some((other) => refersTo(term, other)),
    )
  )
    return;

  const terminals: Terminal[] = [];
  const invocations = [arguments_, ...alternatives];
  const owner = definitions.get(candidate.definition);
  if (!owner || owner.predicate.arity !== arguments_.length) return;
  for (const terminal of candidate.terminals.filter((terminal) => terminal.kind === "clause")) {
    const exclusions = terminal.goals
      .map((id) => goals.get(id))
      .filter((goal) => goal?.kind === "not");
    const input = relationCall(terminal.goals.filter((id) => goals.get(id)?.kind !== "not"));
    if (!input) return;
    const nodeTerm = terminal.head[candidate.nodePosition];
    const node = input.arguments.findIndex((term) => refersTo(term, nodeTerm));
    if (node < 0 || !input.arguments.every(unrestricted)) return;
    const context = candidate.contextPositions.map((position) => terminal.head[position]);
    if (
      context.some(
        (term, index) =>
          !unrestricted(term) ||
          refersTo(term, nodeTerm) ||
          context.slice(0, index).some((other) => refersTo(term, other)),
      )
    )
      return;
    const positions: [number, number][] = [];
    for (const [index, term] of input.arguments.entries()) {
      if (index === node) continue;
      const position = candidate.contextPositions.find((position) =>
        refersTo(terminal.head[position], term),
      );
      if (position === undefined) return;
      positions.push([index, position]);
    }
    if (
      candidate.contextPositions.some(
        (position) => !input.arguments.some((term) => refersTo(terminal.head[position], term)),
      )
    )
      return;
    const table = input.definition.clauses.length ? undefined : input.table;
    const routes = table ? undefined : expandInput(input.definition.id, input.arguments.length);
    if (table ? !ordinary(table, input.arguments.length) : !routes) return;
    for (const tuple of invocations) {
      const constraints = fixedConstraints(positions, tuple);
      const guards: BoundScan[] = [];
      for (const exclusion of exclusions) {
        const probe = storedCall([exclusion.goal]);
        if (!probe) return;
        if (!probe.table) continue;
        if (!ordinary(probe.table, probe.arguments.length)) return;
        const bound: BoundScan["constraints"] = [];
        for (const [index, term] of probe.arguments.entries()) {
          const contextPosition = candidate.contextPositions.find((position) =>
            refersTo(terminal.head[position], term),
          );
          const value = contextPosition === undefined ? term : tuple[contextPosition];
          if (!isFixedTerm(value)) return;
          bound.push([index, value]);
        }
        guards.push({ table: probe.table, constraints: bound });
      }
      if (!constraints) return;
      if (table) terminals.push({ table, node, constraints, exclusions: guards });
      else
        terminals.push(
          ...routes!.map((route) => ({ route, node, constraints, exclusions: guards })),
        );
    }
  }
  const stored = tableFor(owner.predicate.name, owner.predicate.arity);
  if (candidate.terminals.some((terminal) => terminal.kind === "stored") && stored) {
    if (!ordinary(stored, arguments_.length)) return;
    const positions = candidate.contextPositions.map((position) => [position, position] as const);
    for (const tuple of invocations) {
      const constraints = fixedConstraints(positions, tuple);
      if (!constraints) return;
      terminals.push({ table: stored, node: candidate.nodePosition, constraints, exclusions: [] });
    }
  }
  if (!terminals.length) return;

  const name = "direct_reachability_walk";
  const walkName = quote(name);
  const node = { typeCode: '"walk"."node_type"', val: '"walk"."node_value"' };
  const equal = (left: TermColumns, right: TermColumns) => [
    `${left.typeCode} IS ${right.typeCode}`,
    `${left.val} IS ${right.val}`,
  ];
  const qualified = (alias: string, term: TermColumns) => ({
    typeCode: `${quote(alias)}.${quote(term.typeCode)}`,
    val: `${quote(alias)}.${quote(term.val)}`,
  });
  const seedTerm = arguments_[candidate.nodePosition];
  const seed = storedSeed
    ? qualified("seed", storedSeed.table.terms[storedSeed.node])
    : isFixedTerm(seedTerm)
      ? value(seedTerm)
      : undefined;
  if (!seed) return;
  const predicates = (alias: string, input: BoundScan) =>
    input.constraints.flatMap(([index, term]) =>
      equal(qualified(alias, input.table.terms[index]), value(term)),
    );
  const guard = [
    ...guards.flatMap(([left, right]) => equal(value(left), value(right))),
    ...(storedSeed ? predicates("seed", storedSeed) : []),
  ].join(" AND ");
  const edgeFrom = edgeTable
    ? qualified("edge", edgeTable.terms[from])
    : qualified("edge", { typeCode: "from_type", val: "from_value" });
  const next = edgeTable
    ? qualified("edge", edgeTable.terms[to])
    : qualified("edge", { typeCode: "next_type", val: "next_value" });
  const inputSql = (parts: ReturnType<typeof renderWalkInputRoute>) => {
    const where = parts.predicates.join(" AND ");
    return `${parts.sources.join(" CROSS JOIN ")}${where ? ` WHERE ${where}` : ""}`;
  };
  const edgeSource = edgeTable
    ? quote(edgeTable.table)
    : `(${edgeRoutes!
        .map((route) => {
          const parts = renderWalkInputRoute(route, new Map(), quote);
          const left = parts.terms.get(from)!;
          const right = parts.terms.get(to)!;
          return `SELECT ${left.typeCode} AS "from_type", ${left.val} AS "from_value", ${right.typeCode} AS "next_type", ${right.val} AS "next_value" FROM ${inputSql(parts)}`;
        })
        .join(" UNION ALL ")})`;
  const seedKey = storedSeed
    ? `${seed.typeCode} AS "start_type", ${seed.val} AS "start_value", `
    : "";
  const stepKey = storedSeed ? '"walk"."start_type", "walk"."start_value", ' : "";
  const seedSource = storedSeed ? ` FROM ${quote(storedSeed.table.table)} AS "seed"` : "";
  const walk =
    `${walkName} AS (` +
    `SELECT ${seedKey}${seed.typeCode} AS "node_type", ${seed.val} AS "node_value"${seedSource}${guard ? ` WHERE ${guard}` : ""} UNION ` +
    `SELECT ${stepKey}${next.typeCode}, ${next.val} FROM ${walkName} AS "walk" CROSS JOIN ${edgeSource} AS "edge" ON ${equal(node, edgeFrom).join(" AND ")})`;
  const probes = terminals.map((terminal) => {
    const exclusions = terminal.exclusions.map((scan) => {
      const where = predicates("excluded", scan).join(" AND ");
      return `NOT EXISTS (SELECT 1 FROM ${quote(scan.table.table)} AS "excluded"${where ? ` WHERE ${where}` : ""})`;
    });
    if ("route" in terminal) {
      const bound = new Map(
        terminal.constraints.map(([position, term]) => [position, value(term)]),
      );
      bound.set(terminal.node, node);
      const parts = renderWalkInputRoute(terminal.route, bound, quote);
      parts.predicates.push(...exclusions);
      return `EXISTS (SELECT 1 FROM ${walkName} AS "walk" CROSS JOIN ${inputSql(parts)})`;
    }
    const { table, node: position } = terminal;
    const on = equal(node, qualified("terminal", table.terms[position])).join(" AND ");
    const where = [...predicates("terminal", terminal), ...exclusions].join(" AND ");
    return `EXISTS (SELECT 1 FROM ${walkName} AS "walk" JOIN ${quote(table.table)} AS "terminal" ON ${on}${where ? ` WHERE ${where}` : ""})`;
  });
  return {
    sql: `SELECT 1 AS "unit" WHERE ${probes.join(" OR ")}`,
    name,
    owner: { kind: "reachability", id: candidate.definition },
    walk,
  };
}

/** Require declared compact columns and no custom scan semantics. */
function ordinary(table: WalkTable, arity: number): boolean {
  return !table.sql && !table.mappedScanSql && table.terms.length === arity;
}

/** A fixed term can bind through the original query or an immutable policy literal. */
function isFixedTerm(term: SemanticTerm): term is FixedTerm {
  return term.kind !== "variable";
}

/** Turn positional context bindings into the fixed terms of one invocation. */
function fixedConstraints(
  positions: readonly (readonly [number, number])[],
  tuple: readonly SemanticTerm[],
): [number, FixedTerm][] | undefined {
  const constraints: [number, FixedTerm][] = [];
  for (const [column, position] of positions) {
    const value = tuple[position];
    if (!isFixedTerm(value)) return;
    constraints.push([column, value]);
  }
  return constraints;
}
