import type { Rule, Predicate, Condition } from "../types.js";

/**
 * Unique identifier for a predicate: "name/arity"
 * e.g., "allow/2", "has_role/3"
 */
export type PredicateId = string;

/**
 * Directed graph representing dependencies between predicates.
 * An edge from A to B means "A depends on B" (A's rules reference B).
 */
export type DependencyGraph = {
  edges: Map<PredicateId, Set<PredicateId>>;
  predicates: Set<PredicateId>;
};

/**
 * A Strongly Connected Component: a maximal set of predicates where
 * every predicate can reach every other predicate through dependencies.
 */
export type SCC = {
  predicates: Set<PredicateId>;
  isRecursive: boolean; // true if SCC contains a cycle (size > 1 or self-loop)
};

/**
 * Get the unique identifier for a predicate: "name/arity"
 */
export function getPredicateId(predicate: Predicate): PredicateId {
  return `${predicate.name}/${predicate.terms.length}`;
}

/**
 * Build a dependency graph from a set of rules.
 * For each rule, the head predicate depends on all predicates in the body.
 */
export function buildDependencyGraph(rules: Rule[]): DependencyGraph {
  const edges = new Map<PredicateId, Set<PredicateId>>();
  const predicates = new Set<PredicateId>();

  for (const rule of rules) {
    const headId = getPredicateId(rule.head);
    predicates.add(headId);

    if (rule.body) {
      const deps = extractPredicatesFromCondition(rule.body);
      if (deps.size > 0) {
        edges.set(headId, deps);
      }
      // Add dependencies to predicates set
      for (const dep of deps) {
        predicates.add(dep);
      }
    }
  }

  return { edges, predicates };
}

/**
 * Extract all predicate IDs from a condition (recursively handles AND/OR/NOT).
 */
export function extractPredicatesFromCondition(condition: Condition): Set<PredicateId> {
  const predicates = new Set<PredicateId>();

  switch (condition.kind) {
    case "predicate":
      predicates.add(getPredicateId(condition.predicate));
      break;

    case "and":
    case "or":
      for (const sub of condition.conditions) {
        const subPredicates = extractPredicatesFromCondition(sub);
        for (const p of subPredicates) {
          predicates.add(p);
        }
      }
      break;

    case "not":
      const subPredicates = extractPredicatesFromCondition(condition.condition);
      for (const p of subPredicates) {
        predicates.add(p);
      }
      break;
  }

  return predicates;
}

/**
 * Detect Strongly Connected Components using Tarjan's algorithm.
 * Returns SCCs in reverse topological order (leaves first, roots last).
 */
export function detectSCCs(graph: DependencyGraph): SCC[] {
  const index = new Map<PredicateId, number>();
  const lowlink = new Map<PredicateId, number>();
  const onStack = new Set<PredicateId>();
  const stack: PredicateId[] = [];
  const sccs: SCC[] = [];
  let currentIndex = 0;

  function strongConnect(v: PredicateId): void {
    index.set(v, currentIndex);
    lowlink.set(v, currentIndex);
    currentIndex++;
    stack.push(v);
    onStack.add(v);

    // Consider successors of v (predicates that v depends on)
    const successors = graph.edges.get(v);
    if (successors) {
      for (const w of successors) {
        if (!index.has(w)) {
          // Successor w has not yet been visited; recurse on it
          strongConnect(w);
          lowlink.set(v, Math.min(lowlink.get(v)!, lowlink.get(w)!));
        } else if (onStack.has(w)) {
          // Successor w is on stack and hence in the current SCC
          lowlink.set(v, Math.min(lowlink.get(v)!, index.get(w)!));
        }
      }
    }

    // If v is a root node, pop the stack and generate an SCC
    if (lowlink.get(v) === index.get(v)) {
      const sccPredicates = new Set<PredicateId>();
      let w: PredicateId;
      do {
        w = stack.pop()!;
        onStack.delete(w);
        sccPredicates.add(w);
      } while (w !== v);

      // Determine if this SCC is recursive
      const isRecursive = checkIfRecursive(sccPredicates, graph);

      sccs.push({ predicates: sccPredicates, isRecursive });
    }
  }

  // Run Tarjan's algorithm from each unvisited node
  for (const v of graph.predicates) {
    if (!index.has(v)) {
      strongConnect(v);
    }
  }

  return sccs;
}

/**
 * Check if an SCC is recursive.
 * An SCC is recursive if:
 * 1. It has more than one predicate (mutual recursion), OR
 * 2. It has a self-loop (direct recursion)
 */
function checkIfRecursive(sccPredicates: Set<PredicateId>, graph: DependencyGraph): boolean {
  // Multiple predicates in SCC = mutual recursion
  if (sccPredicates.size > 1) {
    return true;
  }

  // Single predicate: check for self-loop
  const predicate = Array.from(sccPredicates)[0];
  const deps = graph.edges.get(predicate);
  return deps ? deps.has(predicate) : false;
}
