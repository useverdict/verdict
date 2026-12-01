import { describe, it, expect } from "vitest";
import { buildDependencyGraph, detectSCCs, getPredicateId } from "./dependency-graph.js";
import type { Rule, Predicate, Constant, Variable, Condition } from "../types.js";

// --- Test Helpers ---

function constant(value: string | number | boolean): Constant {
  return { kind: "constant", value };
}

function variable(name: string, qualifier?: string): Variable {
  return { kind: "variable", name, qualifier };
}

function predicate(name: string, ...terms: Predicate["terms"]): Predicate {
  return { name, terms };
}

function rule(head: Predicate, body?: Rule["body"]): Rule {
  return body ? { head, body } : { head };
}

function cond(name: string, ...terms: Predicate["terms"]): Condition {
  return { kind: "predicate", predicate: { name, terms } };
}

// ---------------------------------------------------------------------------
// Simple acyclic dependency graph
// ---------------------------------------------------------------------------

describe("buildDependencyGraph - acyclic", () => {
  it("builds a simple linear dependency chain", () => {
    // allow(A, R) :- can_view(A, R)
    // can_view(A, R) :- has_role(A, "viewer", R)
    // has_role is a fact (no rule)
    const rules: Rule[] = [
      rule(
        predicate("allow", variable("actor"), variable("resource")),
        cond("can_view", variable("actor"), variable("resource")),
      ),
      rule(
        predicate("can_view", variable("actor"), variable("resource")),
        cond("has_role", variable("actor"), constant("viewer"), variable("resource")),
      ),
    ];

    const graph = buildDependencyGraph(rules);

    // allow depends on can_view
    expect(graph.edges.get("allow/2")).toEqual(new Set(["can_view/2"]));
    // can_view depends on has_role
    expect(graph.edges.get("can_view/2")).toEqual(new Set(["has_role/3"]));
    // has_role has no outgoing edges (it's a fact, no rule for it)
    expect(graph.edges.get("has_role/3")).toBeUndefined();

    // All predicates in the program
    expect(graph.predicates).toEqual(new Set(["allow/2", "can_view/2", "has_role/3"]));
  });

  it("handles multiple dependencies from one rule", () => {
    // allow(A, R) :- has_role(A, "member", Org) AND org_owns(Org, R)
    const rules: Rule[] = [
      rule(predicate("allow", variable("actor"), variable("resource")), {
        kind: "and",
        conditions: [
          cond("has_role", variable("actor"), constant("member"), variable("org")),
          cond("org_owns", variable("org"), variable("resource")),
        ],
      }),
    ];

    const graph = buildDependencyGraph(rules);

    // allow depends on both has_role and org_owns
    expect(graph.edges.get("allow/2")).toEqual(new Set(["has_role/3", "org_owns/2"]));
  });

  it("handles OR conditions", () => {
    // allow(A, R) :- is_admin(A) OR is_owner(A, R)
    const rules: Rule[] = [
      rule(predicate("allow", variable("actor"), variable("resource")), {
        kind: "or",
        conditions: [
          cond("is_admin", variable("actor")),
          cond("is_owner", variable("actor"), variable("resource")),
        ],
      }),
    ];

    const graph = buildDependencyGraph(rules);

    expect(graph.edges.get("allow/2")).toEqual(new Set(["is_admin/1", "is_owner/2"]));
  });

  it("handles NOT conditions", () => {
    // allow(A, R) :- has_role(A, "member", R) AND NOT is_banned(A)
    const rules: Rule[] = [
      rule(predicate("allow", variable("actor"), variable("resource")), {
        kind: "and",
        conditions: [
          cond("has_role", variable("actor"), constant("member"), variable("resource")),
          {
            kind: "not",
            condition: cond("is_banned", variable("actor")),
          },
        ],
      }),
    ];

    const graph = buildDependencyGraph(rules);

    expect(graph.edges.get("allow/2")).toEqual(new Set(["has_role/3", "is_banned/1"]));
  });
});

// ---------------------------------------------------------------------------
// getPredicateId utility
// ---------------------------------------------------------------------------

describe("getPredicateId", () => {
  it("returns name/arity format", () => {
    expect(getPredicateId(predicate("allow", variable("x"), variable("y")))).toBe("allow/2");
    expect(getPredicateId(predicate("is_admin", variable("x")))).toBe("is_admin/1");
    expect(
      getPredicateId(predicate("has_role", variable("x"), constant("admin"), variable("y"))),
    ).toBe("has_role/3");
  });
});

// ---------------------------------------------------------------------------
// SCC detection - acyclic graph
// ---------------------------------------------------------------------------

describe("detectSCCs - acyclic", () => {
  it("returns one SCC per predicate for acyclic graph", () => {
    // allow → can_view → has_role (linear chain, no cycles)
    const rules: Rule[] = [
      rule(
        predicate("allow", variable("actor"), variable("resource")),
        cond("can_view", variable("actor"), variable("resource")),
      ),
      rule(
        predicate("can_view", variable("actor"), variable("resource")),
        cond("has_role", variable("actor"), constant("viewer"), variable("resource")),
      ),
    ];

    const graph = buildDependencyGraph(rules);
    const sccs = detectSCCs(graph);

    // Each predicate is its own SCC
    expect(sccs).toHaveLength(3);

    // All SCCs should be non-recursive (size 1, no self-loop)
    for (const scc of sccs) {
      expect(scc.isRecursive).toBe(false);
      expect(scc.predicates.size).toBe(1);
    }
  });
});

// ---------------------------------------------------------------------------
// SCC detection - self-recursive (single node cycle)
// ---------------------------------------------------------------------------

describe("detectSCCs - self-recursive", () => {
  it("detects direct recursion as recursive SCC", () => {
    // ancestor(X, Y) :- parent(X, Y).
    // ancestor(X, Z) :- parent(X, Y) AND ancestor(Y, Z).  ← self-recursive
    const rules: Rule[] = [
      rule(
        predicate("ancestor", variable("x"), variable("y")),
        cond("parent", variable("x"), variable("y")),
      ),
      rule(predicate("ancestor", variable("x"), variable("z")), {
        kind: "and",
        conditions: [
          cond("parent", variable("x"), variable("y")),
          cond("ancestor", variable("y"), variable("z")),
        ],
      }),
    ];

    const graph = buildDependencyGraph(rules);
    const sccs = detectSCCs(graph);

    // Find the ancestor SCC
    const ancestorSCC = sccs.find((scc) => scc.predicates.has("ancestor/2"));
    expect(ancestorSCC).toBeDefined();
    expect(ancestorSCC!.isRecursive).toBe(true);
    expect(ancestorSCC!.predicates).toEqual(new Set(["ancestor/2"]));

    // parent should be in its own non-recursive SCC
    const parentSCC = sccs.find((scc) => scc.predicates.has("parent/2"));
    expect(parentSCC).toBeDefined();
    expect(parentSCC!.isRecursive).toBe(false);
  });

  it("detects transitive closure as recursive", () => {
    // contains(D, F) :- in(D, F).
    // contains(D, F) :- contains(D, M) AND in(M, F).  ← self-recursive
    const rules: Rule[] = [
      rule(
        predicate("contains", variable("d"), variable("f")),
        cond("in", variable("d"), variable("f")),
      ),
      rule(predicate("contains", variable("d"), variable("f")), {
        kind: "and",
        conditions: [
          cond("contains", variable("d"), variable("m")),
          cond("in", variable("m"), variable("f")),
        ],
      }),
    ];

    const graph = buildDependencyGraph(rules);
    const sccs = detectSCCs(graph);

    const containsSCC = sccs.find((scc) => scc.predicates.has("contains/2"));
    expect(containsSCC).toBeDefined();
    expect(containsSCC!.isRecursive).toBe(true);
    expect(containsSCC!.predicates.size).toBe(1);
  });
});

// ---------------------------------------------------------------------------
// SCC detection - mutual recursion (multi-node cycle)
// ---------------------------------------------------------------------------

describe("detectSCCs - mutual recursion", () => {
  it("detects 2-node mutual recursion", () => {
    // can_view(U, D) :- can_read(U, D).
    // can_read(U, D) :- owner(U, D).
    // can_read(U, D) :- can_view(U, P) AND parent_of(D, P).  ← mutual recursion
    const rules: Rule[] = [
      rule(
        predicate("can_view", variable("u"), variable("d")),
        cond("can_read", variable("u"), variable("d")),
      ),
      rule(
        predicate("can_read", variable("u"), variable("d")),
        cond("owner", variable("u"), variable("d")),
      ),
      rule(predicate("can_read", variable("u"), variable("d")), {
        kind: "and",
        conditions: [
          cond("can_view", variable("u"), variable("p")),
          cond("parent_of", variable("d"), variable("p")),
        ],
      }),
    ];

    const graph = buildDependencyGraph(rules);
    const sccs = detectSCCs(graph);

    // Find the recursive SCC containing both can_view and can_read
    const recursiveSCC = sccs.find((scc) => scc.isRecursive);
    expect(recursiveSCC).toBeDefined();
    expect(recursiveSCC!.predicates).toEqual(new Set(["can_view/2", "can_read/2"]));
    expect(recursiveSCC!.predicates.size).toBe(2);
  });

  it("detects 3-node mutual recursion", () => {
    // a(X) :- b(X).
    // b(X) :- c(X).
    // c(X) :- a(X).  ← creates 3-node cycle: a → b → c → a
    const rules: Rule[] = [
      rule(predicate("a", variable("x")), cond("b", variable("x"))),
      rule(predicate("b", variable("x")), cond("c", variable("x"))),
      rule(predicate("c", variable("x")), cond("a", variable("x"))),
    ];

    const graph = buildDependencyGraph(rules);
    const sccs = detectSCCs(graph);

    // Should have one SCC containing all three predicates
    expect(sccs).toHaveLength(1);
    expect(sccs[0].isRecursive).toBe(true);
    expect(sccs[0].predicates).toEqual(new Set(["a/1", "b/1", "c/1"]));
  });
});

// ---------------------------------------------------------------------------
// SCC detection - complex mixed graphs
// ---------------------------------------------------------------------------

describe("detectSCCs - complex graphs", () => {
  it("handles graph with multiple independent SCCs", () => {
    // Two independent recursive groups:
    // Group 1: ancestor(X, Y) :- parent(X, Y). ancestor(X, Z) :- ancestor(X, Y), parent(Y, Z).
    // Group 2: reachable(X, Y) :- edge(X, Y). reachable(X, Z) :- reachable(X, Y), edge(Y, Z).
    const rules: Rule[] = [
      // ancestor rules (self-recursive)
      rule(
        predicate("ancestor", variable("x"), variable("y")),
        cond("parent", variable("x"), variable("y")),
      ),
      rule(predicate("ancestor", variable("x"), variable("z")), {
        kind: "and",
        conditions: [
          cond("ancestor", variable("x"), variable("y")),
          cond("parent", variable("y"), variable("z")),
        ],
      }),
      // reachable rules (self-recursive)
      rule(
        predicate("reachable", variable("x"), variable("y")),
        cond("edge", variable("x"), variable("y")),
      ),
      rule(predicate("reachable", variable("x"), variable("z")), {
        kind: "and",
        conditions: [
          cond("reachable", variable("x"), variable("y")),
          cond("edge", variable("y"), variable("z")),
        ],
      }),
    ];

    const graph = buildDependencyGraph(rules);
    const sccs = detectSCCs(graph);

    // Find recursive SCCs
    const recursiveSCCs = sccs.filter((scc) => scc.isRecursive);
    expect(recursiveSCCs).toHaveLength(2);

    // Verify both ancestor and reachable are in separate recursive SCCs
    const ancestorSCC = sccs.find((scc) => scc.predicates.has("ancestor/2"));
    const reachableSCC = sccs.find((scc) => scc.predicates.has("reachable/2"));

    expect(ancestorSCC!.isRecursive).toBe(true);
    expect(reachableSCC!.isRecursive).toBe(true);

    // They should not be in the same SCC
    expect(ancestorSCC).not.toBe(reachableSCC);
  });

  it("handles mixed recursive and non-recursive predicates", () => {
    // allow(U, R) :- is_admin(U).  ← non-recursive
    // allow(U, R) :- can_access(U, R).  ← depends on recursive predicate
    // can_access(U, R) :- owner(U, R).
    // can_access(U, R) :- can_access(U, P) AND parent(R, P).  ← recursive
    const rules: Rule[] = [
      rule(predicate("allow", variable("u"), variable("r")), cond("is_admin", variable("u"))),
      rule(
        predicate("allow", variable("u"), variable("r")),
        cond("can_access", variable("u"), variable("r")),
      ),
      rule(
        predicate("can_access", variable("u"), variable("r")),
        cond("owner", variable("u"), variable("r")),
      ),
      rule(predicate("can_access", variable("u"), variable("r")), {
        kind: "and",
        conditions: [
          cond("can_access", variable("u"), variable("p")),
          cond("parent", variable("r"), variable("p")),
        ],
      }),
    ];

    const graph = buildDependencyGraph(rules);
    const sccs = detectSCCs(graph);

    // can_access should be in a recursive SCC
    const canAccessSCC = sccs.find((scc) => scc.predicates.has("can_access/2"));
    expect(canAccessSCC!.isRecursive).toBe(true);

    // allow should be non-recursive (even though it depends on a recursive predicate)
    const allowSCC = sccs.find((scc) => scc.predicates.has("allow/2"));
    expect(allowSCC!.isRecursive).toBe(false);
  });
});
