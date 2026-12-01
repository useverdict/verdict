import { isRuntimePredicate } from "../../runtime-context.js";
import type { StoreCapabilities, TermColumns } from "../experiments/contracts.js";
import type { SemanticPlan, SemanticTerm } from "../goal-ir/types.js";
import { sqlitePredicateKey } from "./sqlite-mapped-context.js";

type QuerySlotTerm = Extract<SemanticTerm, { kind: "query-slot" }>;
type SplitTable = Extract<StoreCapabilities["layout"], { kind: "split-table" }>["tables"][number];

/** Emit one indexed lookup when a bound Check forwards its tuple to a single managed table. */
export function renderStoredCheck(
  semantic: SemanticPlan,
  tables: ReadonlyMap<string, SplitTable>,
  slot: (term: QuerySlotTerm) => TermColumns,
  quote: (name: string) => string,
): string | undefined {
  if (semantic.result.kind !== "check") return;
  const plan = semantic.typeSpecialization?.source ?? semantic;
  const root = plan.goals.find(({ id }) => id === plan.root);
  if (root?.kind !== "relation" || !root.arguments.every((a) => a.kind === "query-slot")) return;
  const positions = root.arguments.map((_, i) => i);
  let definitionId = root.reference.definition;
  const visited = new Set<string>();
  for (;;) {
    const definition = plan.definitions.find(({ id }) => id === definitionId);
    if (!definition || visited.has(definitionId) || definition.region !== null) return;
    const { name, arity } = definition.predicate;
    if (arity !== positions.length || isRuntimePredicate(name)) return;
    const table = tables.get(sqlitePredicateKey(name, arity));
    if (table) {
      if (
        definition.clauses.length ||
        definition.edb !== "include" ||
        table.sql ||
        table.mappedScanSql ||
        table.terms.length !== arity
      )
        return;
      const predicates = root.arguments.flatMap((argument, index) => {
        const value = slot(argument);
        const columns = table.terms[positions[index]];
        return [
          `"fact".${quote(columns.typeCode)} IS ${value.typeCode}`,
          `"fact".${quote(columns.val)} IS ${value.val}`,
        ];
      });
      const where = predicates.length ? ` WHERE ${predicates.join(" AND ")}` : "";
      return `SELECT 1 AS "unit" WHERE EXISTS (SELECT 1 FROM ${quote(table.table)} AS "fact"${where})`;
    }
    if (definition.clauses.length !== 1) return;
    const [clause] = definition.clauses;
    const body = plan.goals.find(({ id }) => id === clause.goal);
    if (body?.kind !== "relation" || body.arguments.length !== arity) return;
    const argumentsByVariable = new Map(
      body.arguments.flatMap((argument, index) =>
        argument.kind === "variable" ? [[argument.variable, index] as const] : [],
      ),
    );
    if (argumentsByVariable.size !== arity) return;
    const permutation = clause.head.map((argument) =>
      argument.kind === "variable" &&
      plan.variables.find(({ id }) => id === argument.variable)?.type.kind === "any"
        ? argumentsByVariable.get(argument.variable)
        : undefined,
    );
    if (!permutation.every((index) => index !== undefined) || new Set(permutation).size !== arity)
      return;
    for (let i = 0; i < arity; i++) positions[i] = permutation[positions[i]];
    visited.add(definitionId);
    definitionId = body.reference.definition;
  }
}
