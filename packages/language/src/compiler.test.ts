import { describe, it, expect } from "vitest";
import { compile } from "./compiler.js";
import { parse } from "./parser.js";
import type { Rule } from "@useverdict/engine";

function compileSource(source: string): Rule {
  const result = parse(source);
  if (!result.ok) throw new Error(`Parse failed: ${result.error.message}`);
  return compile(result.clause);
}

describe("compile — terms", () => {
  it("compiles a string constant", () => {
    const rule = compileSource('p("hello")');
    expect(rule.head.terms[0]).toEqual({ kind: "constant", value: "hello" });
  });

  it("compiles an integer constant", () => {
    const rule = compileSource("p(42)");
    expect(rule.head.terms[0]).toEqual({ kind: "constant", value: 42 });
  });

  it("compiles a boolean constant", () => {
    const rule = compileSource("p(true)");
    expect(rule.head.terms[0]).toEqual({ kind: "constant", value: true });
  });

  it("compiles an identity", () => {
    const rule = compileSource("p(User:alice)");
    expect(rule.head.terms[0]).toEqual({ kind: "identity", type: "User", id: "alice" });
  });

  it("identity value is always a string", () => {
    const rule = compileSource("p(Document:123)");
    expect(rule.head.terms[0]).toEqual({ kind: "identity", type: "Document", id: "123" });
  });

  it("compiles an unqualified variable", () => {
    const rule = compileSource("p(actor)");
    expect(rule.head.terms[0]).toEqual({ kind: "variable", name: "actor" });
  });

  it("compiles a qualified variable", () => {
    const rule = compileSource("p(actor:User)");
    expect(rule.head.terms[0]).toEqual({
      kind: "variable",
      name: "actor",
      qualifier: "User",
    });
  });
});

describe("compile — rules", () => {
  it("compiles a no-body rule", () => {
    const rule = compileSource('role(User:alice, "admin")');
    expect(rule.head.name).toBe("role");
    expect(rule.head.terms).toHaveLength(2);
    expect(rule.body).toBeUndefined();
  });

  it("compiles a rule with a single-predicate body", () => {
    const rule = compileSource(
      'allow(actor, "view", resource) if has_role(actor, "viewer", resource)',
    );
    expect(rule.head.name).toBe("allow");
    expect(rule.body).toBeDefined();
    expect(rule.body?.kind).toBe("predicate");
    if (rule.body?.kind === "predicate") {
      expect(rule.body.predicate.name).toBe("has_role");
    }
  });

  it("body predicate terms are compiled correctly", () => {
    const rule = compileSource('p(x) if q(x:User, "val", 7)');
    expect(rule.body?.kind).toBe("predicate");
    if (rule.body?.kind === "predicate") {
      expect(rule.body.predicate.terms[0]).toEqual({
        kind: "variable",
        name: "x",
        qualifier: "User",
      });
      expect(rule.body.predicate.terms[1]).toEqual({ kind: "constant", value: "val" });
      expect(rule.body.predicate.terms[2]).toEqual({ kind: "constant", value: 7 });
    }
  });

  it("compiles a zero-arity head predicate", () => {
    const rule = compileSource("is_admin()");
    expect(rule.head.name).toBe("is_admin");
    expect(rule.head.terms).toHaveLength(0);
  });
});

describe("compile — body with not", () => {
  it("not body compiles to a not condition", () => {
    const rule = compileSource("allow(x) if not banned(x)");
    expect(rule.body?.kind).toBe("not");
  });

  it("not condition wraps the negated predicate condition", () => {
    const rule = compileSource("allow(x) if not banned(x)");
    if (rule.body?.kind !== "not") throw new Error("expected not");
    expect(rule.body.condition.kind).toBe("predicate");
    if (rule.body.condition.kind === "predicate")
      expect(rule.body.condition.predicate.name).toBe("banned");
  });

  it("double negation is simplified to the positive form", () => {
    const rule = compileSource("allow(x) if not not banned(x)");
    expect(rule.body?.kind).toBe("predicate");
    if (rule.body?.kind === "predicate") expect(rule.body.predicate.name).toBe("banned");
  });
});

describe("compile — body with and", () => {
  it("and body compiles to an and condition", () => {
    const rule = compileSource("allow(x) if a(x) and b(x)");
    expect(rule.body?.kind).toBe("and");
  });

  it("and condition contains both predicate conditions", () => {
    const rule = compileSource("allow(x) if a(x) and b(x)");
    if (rule.body?.kind !== "and") throw new Error("expected and");
    expect(rule.body.conditions).toHaveLength(2);
    expect(rule.body.conditions[0]).toMatchObject({ kind: "predicate" });
    expect(rule.body.conditions[1]).toMatchObject({ kind: "predicate" });
  });

  it("three-way and compiles to a single and condition with three entries", () => {
    const rule = compileSource("allow(x) if a(x) and b(x) and c(x)");
    if (rule.body?.kind !== "and") throw new Error("expected and");
    expect(rule.body.conditions).toHaveLength(3);
  });
});

describe("compile — body with or", () => {
  it("or body compiles to an or condition", () => {
    const rule = compileSource("allow(x) if a(x) or b(x)");
    expect(rule.body?.kind).toBe("or");
  });

  it("or condition contains both predicate conditions", () => {
    const rule = compileSource("allow(x) if a(x) or b(x)");
    if (rule.body?.kind !== "or") throw new Error("expected or");
    expect(rule.body.conditions).toHaveLength(2);
  });

  it("a and b or c compiles to or([and([a, b]), c])", () => {
    const rule = compileSource("allow(x) if a(x) and b(x) or c(x)");
    if (rule.body?.kind !== "or") throw new Error("expected or");
    expect(rule.body.conditions[0].kind).toBe("and");
    expect(rule.body.conditions[1].kind).toBe("predicate");
  });

  it("not a and b compiles to and([not(a), b])", () => {
    const rule = compileSource("allow(x) if not a(x) and b(x)");
    if (rule.body?.kind !== "and") throw new Error("expected and");
    expect(rule.body.conditions[0].kind).toBe("not");
    expect(rule.body.conditions[1].kind).toBe("predicate");
  });
});

// ---------------------------------------------------------------------------
// Cycle 11: Compile comparison nodes
// ---------------------------------------------------------------------------

describe("compile — body with comparison operators", () => {
  it.each([
    [">", "gt", "allow(x) if amount > 1000"],
    [">=", "gte", "allow(x) if amount >= 100"],
    ["<", "lt", "allow(x) if amount < 100"],
    ["<=", "lte", "allow(x) if amount <= 100"],
    ["=", "eq", 'allow(x) if status = "active"'],
    ["!=", "neq", 'allow(x) if status != "banned"'],
  ] as const)("'%s' desugars to predicate named '%s'", (_op, expected, src) => {
    const rule = compileSource(src);
    if (rule.body?.kind !== "predicate") throw new Error("expected predicate");
    expect(rule.body.predicate.name).toBe(expected);
  });

  it("comparison terms are compiled correctly: variable and integer constant", () => {
    const rule = compileSource("allow(x) if amount > 1000");
    if (rule.body?.kind !== "predicate") throw new Error("expected predicate");
    expect(rule.body.predicate.terms[0]).toEqual({ kind: "variable", name: "amount" });
    expect(rule.body.predicate.terms[1]).toEqual({ kind: "constant", value: 1000 });
  });

  it("comparison inside and compiles each branch correctly", () => {
    const rule = compileSource("allow(x) if p(x) and amount > 1000");
    if (rule.body?.kind !== "and") throw new Error("expected and");
    expect(rule.body.conditions[0]).toMatchObject({ kind: "predicate" });
    // The comparison branch desugars to a predicate condition too
    expect(rule.body.conditions[1]).toMatchObject({ kind: "predicate" });
    if (rule.body.conditions[1].kind === "predicate") {
      expect(rule.body.conditions[1].predicate.name).toBe("gt");
    }
  });
});

describe("compile — integration: parse + compile + engine types", () => {
  it("produces a Rule usable as verdict-engine IR", () => {
    // The compiled Rule must satisfy the engine's type constraints.
    // We verify this by checking it can be used where Rule is expected.
    const rule: Rule = compileSource('allow(actor, "view") if has_role(actor, "viewer")');
    expect(rule).toBeDefined();
  });

  it("compiled facts (no-body, all-constant rules) match Fact structure", () => {
    // A no-body rule with all-constant terms is semantically a static fact.
    const rule: Rule = compileSource('role(User:alice, "admin")');
    // Verify terms are all ground (no variables)
    for (const term of rule.head.terms) {
      expect(term.kind).not.toBe("variable");
    }
  });
});
