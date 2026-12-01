import { isRuntimePredicate } from "../../runtime-context.js";
import type { StoreCapabilities, TermColumns } from "../experiments/contracts.js";
import type { SemanticPlan } from "../goal-ir/types.js";
import { sqlitePredicateKey } from "./sqlite-mapped-context.js";

export type WalkTable = Extract<
  StoreCapabilities["layout"],
  { kind: "split-table" }
>["tables"][number];

export type WalkRoute = readonly { table: WalkTable; terms: readonly number[] }[];

/**
 * Expand a walk input into complete positive scan alternatives.
 * @param source Verified source for the selected reachability candidate.
 * @param tables Compact stored relations for the current capability snapshot.
 * @param limit Maximum number of compound terms the backend can render.
 * @returns A resolver that preserves additive stored rows and local equality.
 * Unsupported or oversized routes defer to the full relational input renderer.
 */
export function createWalkInputExpander(
  source: SemanticPlan,
  tables: ReadonlyMap<string, WalkTable>,
  limit: number,
): (definitionId: string, arity: number) => readonly WalkRoute[] | undefined {
  const definitions = new Map(source.definitions.map((definition) => [definition.id, definition]));
  const goals = new Map(source.goals.map((goal) => [goal.id, goal]));
  const variables = new Map(source.variables.map((variable) => [variable.id, variable.type]));
  let next = 0;

  /** Resolve one definition under caller argument identity and path-local variable bindings. */
  function expand(
    id: string,
    arguments_: readonly number[],
    active: ReadonlySet<string>,
  ): readonly WalkRoute[] | undefined {
    const definition = definitions.get(id);
    if (
      !definition ||
      definition.region !== null ||
      definition.edb === "unresolved" ||
      definition.predicate.arity !== arguments_.length ||
      active.has(id) ||
      isRuntimePredicate(definition.predicate.name)
    )
      return;
    const routes: WalkRoute[] = [];
    const table =
      definition.edb === "include"
        ? tables.get(sqlitePredicateKey(definition.predicate.name, definition.predicate.arity))
        : undefined;
    if (table) {
      if (table.terms.length !== arguments_.length || table.sql || table.mappedScanSql) return;
      routes.push([{ table, terms: arguments_ }]);
    }
    const path = new Set(active).add(id);
    for (const clause of definition.clauses) {
      const bindings = new Map<string, number>();
      for (const [position, term] of clause.head.entries()) {
        if (
          term.kind !== "variable" ||
          variables.get(term.variable)?.kind !== "any" ||
          bindings.has(term.variable)
        )
          return;
        bindings.set(term.variable, arguments_[position]);
      }
      const body = expandGoal(clause.goal, bindings, path);
      if (
        !body ||
        body.some(
          (route) =>
            !arguments_.every((argument) => route.some(({ terms }) => terms.includes(argument))),
        )
      )
        return;
      if (routes.length + body.length > limit) return;
      routes.push(...body);
    }
    return routes;
  }

  /** Distribute a positive source conjunction within the backend's compound-term limit. */
  function expandGoal(
    id: string,
    bindings: Map<string, number>,
    active: ReadonlySet<string>,
  ): readonly WalkRoute[] | undefined {
    const goal = goals.get(id);
    if (goal?.kind === "relation") {
      const arguments_: number[] = [];
      for (const term of goal.arguments) {
        if (term.kind !== "variable" || variables.get(term.variable)?.kind !== "any") return;
        if (!bindings.has(term.variable)) bindings.set(term.variable, next++);
        arguments_.push(bindings.get(term.variable)!);
      }
      return expand(goal.reference.definition, arguments_, active);
    }
    if (goal?.kind === "true") return [[]];
    if (goal?.kind !== "and") return;
    let rows: readonly WalkRoute[] = [[]];
    for (const child of goal.goals) {
      const suffixes = expandGoal(child, bindings, active);
      if (!suffixes || rows.length * suffixes.length > limit) return;
      rows = rows.flatMap((row) => suffixes.map((suffix) => [...row, ...suffix]));
    }
    return rows;
  }

  return (id, arity) => {
    next = arity;
    return expand(
      id,
      Array.from({ length: arity }, (_, position) => position),
      new Set(),
    );
  };
}

/**
 * Render one positive scan route with typed unification.
 * @param route Complete stored scans for one disjunct.
 * @param bound Terms fixed before these scans, including any correlated walk node.
 * @param quote Backend identifier quoting.
 * @returns Scan SQL, terms available to project, and equality predicates.
 */
export function renderWalkInputRoute(
  route: WalkRoute,
  bound: ReadonlyMap<number, TermColumns>,
  quote: (name: string) => string,
): { sources: string[]; terms: ReadonlyMap<number, TermColumns>; predicates: string[] } {
  const terms = new Map(bound);
  const predicates: string[] = [];
  const sources = route.map(({ table, terms: slots }, i) => {
    const alias = quote(`input_${i}`);
    slots.forEach((slot, position) => {
      const column = table.terms[position];
      const value = {
        typeCode: `${alias}.${quote(column.typeCode)}`,
        val: `${alias}.${quote(column.val)}`,
      };
      const previous = terms.get(slot);
      if (previous) {
        predicates.push(
          `${value.typeCode} IS ${previous.typeCode}`,
          `${value.val} IS ${previous.val}`,
        );
      } else {
        terms.set(slot, value);
      }
    });
    return `${quote(table.table)} AS ${alias}`;
  });
  return { sources, terms, predicates };
}
