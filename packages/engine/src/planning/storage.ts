import { getPredicateId } from "../evaluation/dependency-graph.js";
import type { LogicalSourceTerm } from "../fact-source.js";
import type { GroundTerm, Term } from "../types.js";
import type { Definition } from "./clause-ir/definitions.js";
import type { Clause } from "./clause-ir/normalize.js";

export type Storage = { tag: string | null; physical: string | null };
type Layout = (Storage | undefined)[];

/** Propagate producer layouts to a fixed point. An unseen recursive input
 * contributes no evidence. Conflicting tags and physical types widen independently. */
export function planStorage(definitions: ReadonlyMap<string, Definition>): Map<string, Storage[]> {
  const layouts = new Map<string, Layout>();
  for (const [id, definition] of definitions) {
    const layout: Layout = Array.from({ length: definition.arity });
    layouts.set(id, layout);
    for (const source of definition.sources) {
      merge(
        layout,
        source.terms.map((t) => ({ tag: logicalTag(t.type), physical: t.physicalType ?? null })),
      );
    }
    for (const fact of definition.facts) merge(layout, fact.terms.map(literalStorage));
    for (const context of definition.context) {
      merge(
        layout,
        context.terms.map((t) => ({
          tag: t.kind === "identity" || t.kind === "constant" ? logicalTag(t) : null,
          physical: null,
        })),
      );
    }
  }
  let changed = true;
  while (changed) {
    changed = false;
    for (const [id, definition] of definitions) {
      for (const clause of definition.clauses) {
        if (merge(layouts.get(id)!, project(clause, layouts))) changed = true;
      }
    }
  }
  return new Map(
    [...layouts].map(([id, layout]) => [id, layout.map((s) => s ?? { tag: null, physical: null })]),
  );
}

export function logicalTag(type: LogicalSourceTerm): string {
  if (type.kind === "identity") return `identity:${type.type}`;
  return type.valueType === "number" ? "integer" : type.valueType;
}

export function literalStorage(term: GroundTerm): Storage {
  if (term.kind === "identity") return { tag: `identity:${term.type}`, physical: "text" };
  if (typeof term.value === "boolean") return { tag: "boolean", physical: "boolean" };
  if (typeof term.value === "string") return { tag: "string", physical: "text" };
  return { tag: "integer", physical: "bigint" };
}

/** Match the first positive binding used for the projected column. */
function project(clause: Clause, layouts: Map<string, Layout>): Layout {
  const bound = new Map<string, Storage | undefined>();
  for (const { predicate, relation } of clause.joins) {
    const input = layouts.get(relation ?? getPredicateId(predicate))!;
    for (const [i, term] of predicate.terms.entries()) {
      if (term.kind === "variable" && !bound.has(term.name)) bound.set(term.name, input[i]);
    }
  }
  const storage = (term: Term): Storage | undefined => {
    if (term.kind === "variable") return bound.get(term.name);
    if (term.kind === "runtime") return { tag: null, physical: null };
    return literalStorage(term);
  };
  for (const equality of clause.equalities) bound.set(equality.name, storage(equality.term));
  return clause.head.terms.map(storage);
}

/** Each position can gain its first layout and lose each field at most once. */
function merge(layout: Layout, incoming: Layout): boolean {
  let changed = false;
  for (const [i, next] of incoming.entries()) {
    if (!next) continue;
    const prior = layout[i];
    const tag = !prior || prior.tag === next.tag ? next.tag : null;
    const physical = !prior || prior.physical === next.physical ? next.physical : null;
    if (!prior || prior.tag !== tag || prior.physical !== physical) {
      layout[i] = { tag, physical };
      changed = true;
    }
  }
  return changed;
}

/** Open and primitive qualifiers do not select a single logical layout. */
export function qualifierTag(q?: string): string | undefined {
  if (!q || q === "any" || q === "primitive") return;
  if (q === "int") return "integer";
  return q === "string" || q === "boolean" ? q : `identity:${q}`;
}
