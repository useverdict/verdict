import type { Definition } from "./clause-ir/definitions.js";
import type { Clause } from "./clause-ir/normalize.js";
import type { ClausePlan } from "./clause-ir/specialize.js";
import { literalStorage, logicalTag, planStorage, project, type Storage } from "./storage.js";

/** Specialize positive consumers by physical layout. Recursive references and
 * antijoins still read the complete relation, including all its variants. */
export function splitStorage(
  plan: ClausePlan,
  limit: number,
  context: readonly { name: string; tags: readonly string[] }[] = [],
): ClausePlan {
  const layouts = planStorage(plan.definitions);
  const variants = new Map<string, string[]>();
  const definitions = new Map<string, Definition>();
  const demands = new Map(plan.demands);
  for (const original of plan.order) {
    const id = original.id!;
    if (plan.recursive.has(id) || original.clauses.some((c) => c.unbound.length || c.synthetic)) {
      definitions.set(id, original);
      continue;
    }
    const groups = new Map<string, { view: Definition; layout: Storage[] }>();
    const tooMany = () => new Error(`Predicate ${id} exceeds storage variant limit (${limit})`);
    function group(layout: readonly (Storage | undefined)[]): Definition {
      const key = JSON.stringify(layout);
      let view = groups.get(key)?.view;
      if (!view) {
        if (groups.size >= limit) throw tooMany();
        view = { ...original, clauses: [], facts: [], sources: [], context: [] };
        groups.set(key, { view, layout: layout.map((s) => s ?? { tag: null, physical: null }) });
      }
      return view;
    }
    for (const source of original.sources) {
      group(
        source.terms.map((t) => ({ tag: logicalTag(t.type), physical: t.physicalType ?? null })),
      ).sources.push(source);
    }
    for (const fact of original.facts) group(fact.terms.map(literalStorage)).facts.push(fact);
    const supplied = context.filter(
      (f) => f.name === original.name && f.tags.length === original.arity,
    );
    if (
      supplied.length &&
      !original.context.length &&
      (original.sources.length || original.clauses.length || original.facts.length)
    ) {
      const columns = supplied[0].tags.map((tag, i) => ({
        tag: supplied.every((f) => f.tags[i] === tag) ? tag : null,
        physical: null,
      }));
      group(columns).context = [
        { predicate: original.name, terms: columns.map(() => ({ kind: "any" })) },
      ];
    }
    if (original.context.length) {
      const contextLayout = planStorage(
        new Map([[id, { ...original, sources: [], facts: [], clauses: [] }]]),
      );
      group(contextLayout.get(id)!).context = original.context;
    }
    const clauses: Clause[] = [];
    for (const clause of original.clauses) {
      let combinations: Clause["joins"][] = [[]];
      for (const join of clause.joins) {
        const options = variants.get(join.relation!) ?? [join.relation!];
        if (combinations.length * options.length > limit) throw tooMany();
        combinations = combinations.flatMap((prefix) =>
          options.map((relation) => [...prefix, { ...join, relation }]),
        );
      }
      for (const joins of combinations) {
        if (!compatible(joins, layouts)) continue;
        const arm = { ...clause, joins };
        clauses.push(arm);
        group(project(arm, layouts)).clauses.push(arm);
      }
    }
    if (groups.size > 1 && id !== plan.root) {
      const names: string[] = [];
      for (const { view, layout } of groups.values()) {
        const variant = `${id}:storage:${names.length}`;
        names.push(variant);
        definitions.set(variant, { ...view, id: variant });
        demands.set(variant, demands.get(id)!);
        layouts.set(variant, layout);
      }
      variants.set(id, names);
    }
    definitions.set(id, { ...original, clauses });
  }
  if (!variants.size) return { ...plan, definitions, order: [...definitions.values()] };
  const used = new Set([plan.root]);
  for (const def of [...definitions.values()].reverse()) {
    if (!used.has(def.id!)) continue;
    for (const clause of def.clauses) {
      for (const input of [...clause.joins, ...clause.tests])
        if (input.relation) used.add(input.relation);
    }
    for (const member of plan.components.get(def.id!) ?? []) used.add(member);
  }
  for (const id of definitions.keys()) if (!used.has(id)) definitions.delete(id);
  return { ...plan, definitions, demands, order: [...definitions.values()] };
}

function compatible(joins: Clause["joins"], layouts: Map<string, Storage[]>): boolean {
  const variables = new Map<string, string>();
  for (const join of joins) {
    for (const [i, term] of join.predicate.terms.entries()) {
      const tag = layouts.get(join.relation!)?.[i]?.tag;
      if (!tag || term.kind === "runtime") continue;
      if (term.kind !== "variable") {
        if (literalStorage(term).tag !== tag) return false;
        continue;
      }
      const previous = variables.get(term.name);
      if (previous && previous !== tag) return false;
      variables.set(term.name, tag);
    }
  }
  return true;
}
