import { stringifyValues } from "@useverdict/values";
import { walkBindingPaths, intersectBindings, type BindingPath } from "./binding-paths.js";
import { variablesIn } from "./compile-program.js";
import type { Demand, Goal, RelationDefinition } from "./types.js";

type Flow = Map<string, readonly string[]>;

/**
 * Propagate inputs independently through OR branches. A null flow has no successful
 * row; an empty map still represents a reachable row with no bound variables.
 * @param goals Scoped goal graph, including the query root.
 * @param definitions Complete definitions referenced by the graph.
 * @param root Query goal from which executable callers are discovered.
 * @param specialization Identity shared by the resulting demand references.
 * @returns Caller inputs with independently derived binding witnesses.
 */
export function buildDemands(
  goals: readonly Goal[],
  definitions: readonly RelationDefinition[],
  root: string,
  specialization: string,
): Demand[] {
  const byGoal = new Map(goals.map((g) => [g.id, g]));
  const calls = goals.filter(
    (g): g is Extract<Goal, { kind: "relation" }> => g.kind === "relation",
  );
  const consumers = new Map<string, string[]>();
  const byDefinition = new Map(definitions.map((d) => [d.id, d]));
  const reachedDefinitions = new Set<string>();
  const positions = new Map(definitions.map((d) => [d.id, new Set(d.formals.map((_, i) => i))]));
  let before = new Map<string, Flow>();
  const owner = new Map<string, string>();
  const walk = (id: string, input: Flow, definition: string | null): BindingPath[] =>
    walkBindingPaths(byGoal, id, { bound: input, pending: [] }, (g, bound) => {
      const old = before.get(g.id);
      before.set(g.id, old ? intersectBindings(old, bound) : new Map(bound));
      if (definition) owner.set(g.id, definition);
      if (g.kind === "relation") reachedDefinitions.add(g.reference.definition);
    });
  const run = () => {
    before = new Map();
    owner.clear();
    reachedDefinitions.clear();
    walk(root, new Map(), null);
    for (const id of reachedDefinitions) {
      const d = byDefinition.get(id)!;
      for (const clause of d.clauses) {
        const initial: Flow = new Map();
        for (const position of positions.get(d.id)!)
          for (const variable of variablesIn([clause.head[position]]))
            initial.set(variable, consumers.get(d.id) ?? []);
        walk(clause.goal, initial, d.id);
      }
    }
  };
  // Boolean reachability is independent of binding availability. Discover callers
  // from the root before using their identities as input witnesses.
  run();
  const reachableCalls = calls.filter((call) => before.has(call.id));
  for (const call of reachableCalls)
    consumers.set(call.reference.definition, [
      ...(consumers.get(call.reference.definition) ?? []),
      call.id,
    ]);
  // Intersecting executable callers reaches a finite greatest binding solution.
  let changed = true;
  while (changed) {
    changed = false;
    run();
    for (const call of reachableCalls) {
      const allowed = positions.get(call.reference.definition);
      if (!allowed) continue;
      for (const position of allowed) {
        const arg = call.arguments[position];
        if (arg?.kind === "variable" && !before.get(call.id)?.has(arg.variable)) {
          allowed.delete(position);
          changed = true;
        }
      }
    }
  }
  const demands: Demand[] = calls.map((call) => {
    const available = before.get(call.id) ?? new Map();
    const inputs = (before.has(call.id) ? call.arguments : []).flatMap((source, position) =>
      source.kind === "variable" && !available.has(source.variable)
        ? []
        : [
            {
              position,
              source,
              boundBy: source.kind === "variable" ? available.get(source.variable)! : [],
            },
          ],
    );
    const parent = owner.get(call.id);
    const propagationConsumers = parent ? (consumers.get(parent) ?? []) : [];
    const through = propagationConsumers.length
      ? [...new Set(inputs.flatMap((i) => i.boundBy))]
      : [];
    return {
      id: `demand:${call.id}`,
      definition: call.reference.definition,
      specialization,
      inputs,
      consumers: [call.id],
      propagation: propagationConsumers.map((from) => ({
        from: `demand:${from}`,
        through,
      })),
      unionWith: [],
    };
  });
  const compatible = new Map<string, string[]>();
  for (const demand of demands) {
    const key = stringifyValues([
      demand.definition,
      demand.specialization,
      demand.inputs.map((i) => [i.position, i.source]),
    ]);
    compatible.set(key, [...(compatible.get(key) ?? []), demand.id]);
  }
  return demands.map((d) => ({
    ...d,
    unionWith: compatible
      .get(
        stringifyValues([
          d.definition,
          d.specialization,
          d.inputs.map((i) => [i.position, i.source]),
        ]),
      )!
      .filter((id) => id !== d.id),
  }));
}
