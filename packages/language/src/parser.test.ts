import { describe, it, expect } from "vitest";
import { parse, parseProgram, ParseError } from "./parser.js";
import type {
  TermNode,
  ConstantNode,
  IdentityNode,
  VariableNode,
  QualifiedVariableNode,
  ComparisonNode,
} from "./ast.js";

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/**
 * Parse a predicate argument from source and return it.
 * Wraps source in a minimal predicate so the top-level parser has valid input.
 */
function parseArg(source: string): TermNode {
  const result = parse(`p(${source})`);
  if (!result.ok) throw new ParseError(result.error.message, result.error.position);
  const arg = result.clause.head.args[0];
  if (!arg) throw new Error("No arg parsed");
  return arg;
}

function asConstant(arg: TermNode): ConstantNode {
  if (arg.kind !== "string" && arg.kind !== "integer" && arg.kind !== "boolean") {
    throw new Error(`Expected constant, got ${arg.kind}`);
  }
  return arg;
}

function asIdentity(arg: TermNode): IdentityNode {
  if (arg.kind !== "identity") throw new Error(`Expected identity, got ${arg.kind}`);
  return arg;
}

function asVariable(arg: TermNode): VariableNode {
  if (arg.kind !== "variable") throw new Error(`Expected variable, got ${arg.kind}`);
  return arg;
}

function asQualifiedVariable(arg: TermNode): QualifiedVariableNode {
  if (arg.kind !== "qualified-variable")
    throw new Error(`Expected qualified-variable, got ${arg.kind}`);
  return arg;
}

// ---------------------------------------------------------------------------
// Cycle 2: Term parsing
// ---------------------------------------------------------------------------

describe("parse — terms", () => {
  describe("string constants", () => {
    it("parses a simple string constant", () => {
      const term = asConstant(parseArg('"hello"'));
      expect(term.kind).toBe("string");
      expect(term.value).toBe("hello");
    });

    it("parses an empty string", () => {
      const term = asConstant(parseArg('""'));
      expect(term.kind).toBe("string");
      expect(term.value).toBe("");
    });

    it('unescapes \\" in string values', () => {
      const term = asConstant(parseArg('"say \\"hi\\""'));
      expect(term.kind).toBe("string");
      expect(term.value).toBe('say "hi"');
    });

    it("unescapes \\\\ in string values", () => {
      const term = asConstant(parseArg('"back\\\\slash"'));
      expect(term.kind).toBe("string");
      expect(term.value).toBe("back\\slash");
    });
  });

  describe("integer constants", () => {
    it("parses a positive integer", () => {
      const term = asConstant(parseArg("42"));
      expect(term.kind).toBe("integer");
      expect(term.value).toBe(42);
    });

    it("parses zero", () => {
      const term = asConstant(parseArg("0"));
      expect(term.kind).toBe("integer");
      expect(term.value).toBe(0);
    });

    it("parses a negative integer", () => {
      const term = asConstant(parseArg("-7"));
      expect(term.kind).toBe("integer");
      expect(term.value).toBe(-7);
    });
  });

  describe("boolean constants", () => {
    it("parses true", () => {
      const term = asConstant(parseArg("true"));
      expect(term.kind).toBe("boolean");
      expect(term.value).toBe(true);
    });

    it("parses false", () => {
      const term = asConstant(parseArg("false"));
      expect(term.kind).toBe("boolean");
      expect(term.value).toBe(false);
    });
  });

  describe("identities", () => {
    it("parses an unquoted identity", () => {
      const term = asIdentity(parseArg("User:alice"));
      expect(term.typeName).toBe("User");
      expect(term.id).toBe("alice");
    });

    it("identity id is always a string, even when it looks like an integer", () => {
      const term = asIdentity(parseArg("Document:123"));
      expect(term.typeName).toBe("Document");
      expect(term.id).toBe("123");
    });

    it("identity id is always a string, even when it looks like a boolean", () => {
      const term = asIdentity(parseArg("Flag:true"));
      expect(term.typeName).toBe("Flag");
      expect(term.id).toBe("true");
    });

    it("parses a quoted identity id", () => {
      const term = asIdentity(parseArg('User:"alice@example.com"'));
      expect(term.typeName).toBe("User");
      expect(term.id).toBe("alice@example.com");
    });

    it("parses a quoted identity id with special characters", () => {
      const term = asIdentity(parseArg('Org:"acme corp"'));
      expect(term.typeName).toBe("Org");
      expect(term.id).toBe("acme corp");
    });
  });

  describe("variables", () => {
    it("parses an unqualified variable", () => {
      const term = asVariable(parseArg("actor"));
      expect(term.name).toBe("actor");
    });

    it("parses a qualified variable", () => {
      const term = asQualifiedVariable(parseArg("actor:User"));
      expect(term.variable.name).toBe("actor");
      expect(term.qualifier).toBe("User");
    });

    it.each(["int", "string", "boolean"])("parses primitive qualifier %s", (qualifier) => {
      expect(asQualifiedVariable(parseArg(`value:${qualifier}`)).qualifier).toBe(qualifier);
    });

    it.each([
      ["Integer", "int"],
      ["Int", "int"],
      ["Number", "int"],
      ["number", "int"],
      ["integer", "int"],
      ["String", "string"],
      ["Boolean", "boolean"],
      ["Bool", "boolean"],
      ["bool", "boolean"],
      ["INT", "int"],
    ])("rejects misleading qualifier %s with correction %s", (name, canonical) => {
      expect(() => parseArg(`value:${name}`)).toThrow(`"${canonical}"`);
    });

    it.each(["Integer", "Number", "String", "Boolean", "Bool"])(
      "rejects reserved identity name %s",
      (name) => {
        expect(() => parseArg(`${name}:value`)).toThrow(/reserved/);
        const parsed = parseProgram(`declare p(${name});`);
        expect(parsed.ok).toBe(false);
        if (!parsed.ok) expect(parsed.error.message).toMatch(/reserved/);
      },
    );

    it("qualified variable rejects unknown lowercase type symbols", () => {
      expect(() => parseArg("actor:notAType")).toThrow(ParseError);
    });
  });

  describe("term disambiguation: identity vs qualified variable", () => {
    it("TYPE_NAME:value is an identity (uppercase before colon)", () => {
      const term = parseArg("User:alice");
      expect(term.kind).toBe("identity");
    });

    it("varname:TYPE_NAME is a qualified variable (lowercase before colon)", () => {
      const term = parseArg("actor:User");
      expect(term.kind).toBe("qualified-variable");
    });
  });
});

describe("inline policy tests", () => {
  it("parses named scopes with ordinary facts and positive and negative assertions", () => {
    const source = `
      allow(actor, action, resource) if has_role(actor, "editor", resource);
      test "editor permissions" {
        has_role(User:alice, "editor", Document:readme);
        assert allow(User:alice, "view", Document:readme);
        assert not allow(User:alice, "delete", Document:readme);
      }
    `;
    const result = parseProgram(source);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.program.clauses).toHaveLength(1);
    expect(result.program.tests).toMatchObject([
      {
        name: "editor permissions",
        scope: {
          clauses: [{ kind: "clause", head: { name: "has_role" } }],
          assertions: [
            { kind: "assertion", negated: false, predicate: { name: "allow" } },
            { kind: "assertion", negated: true, predicate: { name: "allow" } },
          ],
        },
      },
    ]);
  });

  it("admits conditional rules and open queries within test scopes", () => {
    const result = parseProgram(
      'test "local" { allow(actor) if role(actor); allow(actor)?; assert allow(actor) equals {}; }',
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.program.tests[0].scope.clauses[0].body?.kind).toBe("predicate");
    expect(result.program.tests[0].scope.queries).toHaveLength(1);
    expect(result.program.tests[0].scope.assertions[0].comparison).toBe("equals");
  });
});

// ---------------------------------------------------------------------------
// Cycle 3: Predicate parsing
// ---------------------------------------------------------------------------

describe("parse — predicates", () => {
  function parsePredicate(source: string) {
    const result = parse(source);
    if (!result.ok) throw new ParseError(result.error.message, result.error.position);
    return result.clause.head;
  }

  it("parses a zero-arity predicate", () => {
    const pred = parsePredicate("is_admin()");
    expect(pred.name).toBe("is_admin");
    expect(pred.args).toHaveLength(0);
  });

  it("parses a single-argument predicate", () => {
    const pred = parsePredicate('allow("view")');
    expect(pred.name).toBe("allow");
    expect(pred.args).toHaveLength(1);
  });

  it("parses a multi-argument predicate", () => {
    const pred = parsePredicate('has_role(actor, "viewer", resource)');
    expect(pred.name).toBe("has_role");
    expect(pred.args).toHaveLength(3);
    expect(pred.args[0]).toMatchObject({ kind: "variable", name: "actor" });
    expect(pred.args[1]).toMatchObject({ kind: "string", value: "viewer" });
    expect(pred.args[2]).toMatchObject({ kind: "variable", name: "resource" });
  });

  it("parses mixed term types in args", () => {
    const pred = parsePredicate('f(User:alice, "admin", 42, true)');
    expect(pred.args[0]).toMatchObject({ kind: "identity", typeName: "User", id: "alice" });
    expect(pred.args[1]).toMatchObject({ kind: "string", value: "admin" });
    expect(pred.args[2]).toMatchObject({ kind: "integer", value: 42 });
    expect(pred.args[3]).toMatchObject({ kind: "boolean", value: true });
  });

  it("predicate span covers name through closing paren", () => {
    const pred = parsePredicate("foo(x)");
    expect(pred.span.start).toBe(0);
    expect(pred.span.end).toBe(6);
  });

  it("rejects a predicate with a missing closing paren", () => {
    expect(() => parsePredicate("foo(x")).toThrow(ParseError);
  });
});

// ---------------------------------------------------------------------------
// Cycle 4: Clause: head only, no body
// ---------------------------------------------------------------------------

describe("parse: fact clauses", () => {
  function parseClause(source: string) {
    const result = parse(source);
    if (!result.ok) throw new ParseError(result.error.message, result.error.position);
    return result.clause;
  }

  it("parses a fact clause", () => {
    const clause = parseClause('admin_override("break-glass")');
    expect(clause.head.name).toBe("admin_override");
    expect(clause.body).toBeUndefined();
    expect(clause.label).toBeUndefined();
  });

  it("parses a fact clause with semicolon", () => {
    const clause = parseClause('role(User:alice, "admin");');
    expect(clause.head.name).toBe("role");
    expect(clause.body).toBeUndefined();
  });

  it("parses a fact clause with a label", () => {
    const clause = parseClause('admin_label: role(User:alice, "admin")');
    expect(clause.label).toBe("admin_label");
    expect(clause.head.name).toBe("role");
  });
});

// ---------------------------------------------------------------------------
// Cycle 5: Rule — with single-predicate body
// ---------------------------------------------------------------------------

describe("parse — rule with body", () => {
  function parseClause(source: string) {
    const result = parse(source);
    if (!result.ok) throw new ParseError(result.error.message, result.error.position);
    return result.clause;
  }

  it("parses a rule with a single-predicate body", () => {
    const rule = parseClause(
      'allow(actor, "view", resource) if has_role(actor, "viewer", resource);',
    );
    expect(rule.head.name).toBe("allow");
    expect(rule.body?.kind).toBe("predicate");
    if (rule.body?.kind === "predicate") expect(rule.body.name).toBe("has_role");
  });

  it("body args are parsed correctly", () => {
    const rule = parseClause('allow(actor) if has_role(actor:User, "admin")');
    const body = rule.body!;
    if (body.kind !== "predicate") throw new Error("expected predicate body");
    expect(body.args[0]).toMatchObject({
      kind: "qualified-variable",
      variable: { name: "actor" },
      qualifier: "User",
    });
    expect(body.args[1]).toMatchObject({ kind: "string", value: "admin" });
  });

  it("rejects body missing its predicate after 'if'", () => {
    expect(() => parseClause("allow(x) if")).toThrow(ParseError);
  });
});

// ---------------------------------------------------------------------------
// Cycle 6: Body — not
// ---------------------------------------------------------------------------

describe("parse — body with not", () => {
  function parseBody(source: string) {
    const result = parse(`allow() if ${source}`);
    if (!result.ok) throw new ParseError(result.error.message, result.error.position);
    return result.clause.body!;
  }

  it("not produces a not body node", () => {
    const body = parseBody("not banned(x)");
    expect(body.kind).toBe("not");
  });

  it("not body node contains the negated predicate as its operand", () => {
    const body = parseBody("not banned(x)");
    if (body.kind !== "not") throw new Error("expected not");
    expect(body.operand.kind).toBe("predicate");
    if (body.operand.kind === "predicate") expect(body.operand.name).toBe("banned");
  });

  it("double negation produces nested not nodes", () => {
    const body = parseBody("not not banned(x)");
    expect(body.kind).toBe("not");
    if (body.kind !== "not") throw new Error("expected not");
    expect(body.operand.kind).toBe("not");
  });

  it("rejects not with no following predicate", () => {
    expect(() => parseBody("not")).toThrow(ParseError);
  });
});

// ---------------------------------------------------------------------------
// Cycle 7: Body — and
// ---------------------------------------------------------------------------

describe("parse — body with and", () => {
  function parseBody(source: string) {
    const result = parse(`allow() if ${source}`);
    if (!result.ok) throw new ParseError(result.error.message, result.error.position);
    return result.clause.body!;
  }

  it("two predicates joined by and produces an and node", () => {
    const body = parseBody("has_role(x) and is_active(x)");
    expect(body.kind).toBe("and");
  });

  it("and node contains both predicates as operands", () => {
    const body = parseBody("has_role(x) and is_active(x)");
    if (body.kind !== "and") throw new Error("expected and");
    expect(body.operands).toHaveLength(2);
    expect(body.operands[0]).toMatchObject({ kind: "predicate", name: "has_role" });
    expect(body.operands[1]).toMatchObject({ kind: "predicate", name: "is_active" });
  });

  it("three predicates joined by and produces a flat and node", () => {
    const body = parseBody("a(x) and b(x) and c(x)");
    if (body.kind !== "and") throw new Error("expected and");
    expect(body.operands).toHaveLength(3);
  });

  it("and node span covers first operand start to last operand end", () => {
    const body = parseBody("a(x) and b(x)");
    if (body.kind !== "and") throw new Error("expected and");
    // span starts where 'a(x)' starts (offset 10 for 'allow() if ')
    expect(body.span.start).toBe(body.operands[0].span.start);
    expect(body.span.end).toBe(body.operands[body.operands.length - 1].span.end);
  });
});

// ---------------------------------------------------------------------------
// Cycle 8: Body — or
// ---------------------------------------------------------------------------

describe("parse — body with or", () => {
  function parseBody(source: string) {
    const result = parse(`allow() if ${source}`);
    if (!result.ok) throw new ParseError(result.error.message, result.error.position);
    return result.clause.body!;
  }

  it("two predicates joined by or produces an or node", () => {
    const body = parseBody("a(x) or b(x)");
    expect(body.kind).toBe("or");
  });

  it("or node contains both predicates as operands", () => {
    const body = parseBody("a(x) or b(x)");
    if (body.kind !== "or") throw new Error("expected or");
    expect(body.operands).toHaveLength(2);
    expect(body.operands[0]).toMatchObject({ kind: "predicate", name: "a" });
    expect(body.operands[1]).toMatchObject({ kind: "predicate", name: "b" });
  });

  it("three predicates joined by or produces a flat or node", () => {
    const body = parseBody("a(x) or b(x) or c(x)");
    if (body.kind !== "or") throw new Error("expected or");
    expect(body.operands).toHaveLength(3);
  });

  it("and binds tighter than or: a and b or c and d produces or([and([a,b]), and([c,d])])", () => {
    const body = parseBody("a(x) and b(x) or c(x) and d(x)");
    if (body.kind !== "or") throw new Error("expected or");
    expect(body.operands).toHaveLength(2);
    expect(body.operands[0].kind).toBe("and");
    expect(body.operands[1].kind).toBe("and");
  });

  it("a single predicate with no or is returned directly, not wrapped", () => {
    const body = parseBody("a(x)");
    expect(body.kind).toBe("predicate");
  });
});

// ---------------------------------------------------------------------------
// Cycle 9: Body — not with and/or precedence
// ---------------------------------------------------------------------------

describe("parse — not with and/or precedence", () => {
  function parseBody(source: string) {
    const result = parse(`allow() if ${source}`);
    if (!result.ok) throw new ParseError(result.error.message, result.error.position);
    return result.clause.body!;
  }

  it("not binds tighter than and: not a(x) and b(x) produces and([not(a), b])", () => {
    const body = parseBody("not a(x) and b(x)");
    if (body.kind !== "and") throw new Error("expected and");
    expect(body.operands[0].kind).toBe("not");
    expect(body.operands[1].kind).toBe("predicate");
  });

  it("not binds tighter than or: not a(x) or b(x) produces or([not(a), b])", () => {
    const body = parseBody("not a(x) or b(x)");
    if (body.kind !== "or") throw new Error("expected or");
    expect(body.operands[0].kind).toBe("not");
    expect(body.operands[1].kind).toBe("predicate");
  });

  it("a(x) and not b(x) or c(x) produces or([and([a, not(b)]), c])", () => {
    const body = parseBody("a(x) and not b(x) or c(x)");
    if (body.kind !== "or") throw new Error("expected or");
    expect(body.operands[0].kind).toBe("and");
    if (body.operands[0].kind === "and") {
      expect(body.operands[0].operands[1].kind).toBe("not");
    }
    expect(body.operands[1].kind).toBe("predicate");
  });
});

// ---------------------------------------------------------------------------
// Cycle 10: Body — comparison operators
// ---------------------------------------------------------------------------

describe("parse — body with comparison operators", () => {
  function parseBody(source: string) {
    const result = parse(`allow() if ${source}`);
    if (!result.ok) throw new ParseError(result.error.message, result.error.position);
    return result.clause.body!;
  }

  function asComparison(body: ReturnType<typeof parseBody>): ComparisonNode {
    if (body.kind !== "comparison") throw new Error(`Expected comparison, got ${body.kind}`);
    return body;
  }

  describe("all six operators", () => {
    it("parses = as eq", () => {
      const cmp = asComparison(parseBody('name = "alice"'));
      expect(cmp.operator).toBe("eq");
    });

    it("parses != as neq", () => {
      const cmp = asComparison(parseBody('name != "alice"'));
      expect(cmp.operator).toBe("neq");
    });

    it("parses < as lt", () => {
      const cmp = asComparison(parseBody("amount < 1000"));
      expect(cmp.operator).toBe("lt");
    });

    it("parses <= as lte", () => {
      const cmp = asComparison(parseBody("amount <= 1000"));
      expect(cmp.operator).toBe("lte");
    });

    it("parses > as gt", () => {
      const cmp = asComparison(parseBody("amount > 1000"));
      expect(cmp.operator).toBe("gt");
    });

    it("parses >= as gte", () => {
      const cmp = asComparison(parseBody("amount >= 1000"));
      expect(cmp.operator).toBe("gte");
    });
  });

  describe("operand term types", () => {
    it("left side can be a variable", () => {
      const cmp = asComparison(parseBody("amount > 1000"));
      expect(cmp.left).toMatchObject({ kind: "variable", name: "amount" });
    });

    it("right side can be an integer constant", () => {
      const cmp = asComparison(parseBody("amount > 1000"));
      expect(cmp.right).toMatchObject({ kind: "integer", value: 1000 });
    });

    it("left side can be a string constant", () => {
      const cmp = asComparison(parseBody('"pending" = status'));
      expect(cmp.left).toMatchObject({ kind: "string", value: "pending" });
    });

    it("right side can be a variable", () => {
      const cmp = asComparison(parseBody('"pending" = status'));
      expect(cmp.right).toMatchObject({ kind: "variable", name: "status" });
    });

    it("left side can be a boolean constant", () => {
      const cmp = asComparison(parseBody("true = active"));
      expect(cmp.left).toMatchObject({ kind: "boolean", value: true });
    });

    it("both sides can be variables", () => {
      const cmp = asComparison(parseBody("x = y"));
      expect(cmp.left).toMatchObject({ kind: "variable", name: "x" });
      expect(cmp.right).toMatchObject({ kind: "variable", name: "y" });
    });

    it("left side can be an identity", () => {
      const cmp = asComparison(parseBody("User:alice = actor"));
      expect(cmp.left).toMatchObject({ kind: "identity", typeName: "User", id: "alice" });
    });

    it("right side can be an identity", () => {
      const cmp = asComparison(parseBody("actor = User:alice"));
      expect(cmp.right).toMatchObject({ kind: "identity", typeName: "User", id: "alice" });
    });
  });

  describe("comparisons in boolean expressions", () => {
    it("comparison inside and: p(x) and amount > 1000", () => {
      const body = parseBody("p(x) and amount > 1000");
      if (body.kind !== "and") throw new Error("expected and");
      expect(body.operands[0]).toMatchObject({ kind: "predicate" });
      expect(body.operands[1]).toMatchObject({ kind: "comparison", operator: "gt" });
    });

    it("comparison inside or: amount > 1000 or amount < 0", () => {
      const body = parseBody("amount > 1000 or amount < 0");
      if (body.kind !== "or") throw new Error("expected or");
      expect(body.operands[0]).toMatchObject({ kind: "comparison", operator: "gt" });
      expect(body.operands[1]).toMatchObject({ kind: "comparison", operator: "lt" });
    });

    it("not of a comparison: not amount > 1000", () => {
      const body = parseBody("not amount > 1000");
      if (body.kind !== "not") throw new Error("expected not");
      expect(body.operand).toMatchObject({ kind: "comparison", operator: "gt" });
    });
  });

  describe("span", () => {
    it("span covers left operand through right operand", () => {
      // "allow() if amount > 1000" — body starts at offset 10 ("amount")
      const cmp = asComparison(parseBody("amount > 1000"));
      expect(cmp.span.start).toBe(cmp.left.span.start);
      expect(cmp.span.end).toBe(cmp.right.span.end);
    });
  });

  describe("errors", () => {
    it("rejects a bare variable with no operator", () => {
      // 'amount' alone is not a valid body atom — must be predicate call or comparison
      expect(() => parseBody("amount")).toThrow(ParseError);
    });

    it("error message for bare variable hints at predicate call syntax", () => {
      expect(() => parseBody("amount")).toThrow(/amount\(\.\.\.\)/);
    });

    it("rejects a comparison with a missing right-hand side", () => {
      expect(() => parseBody("amount >")).toThrow(ParseError);
    });
  });
});

// ---------------------------------------------------------------------------
// Cycle 11: Body — parenthesised sub-expressions
// ---------------------------------------------------------------------------

describe("parse — body with parentheses", () => {
  function parseBody(source: string) {
    const result = parse(`allow() if ${source}`);
    if (!result.ok) throw new ParseError(result.error.message, result.error.position);
    return result.clause.body!;
  }

  describe("basic grouping", () => {
    it("a single predicate wrapped in parens parses as that predicate", () => {
      const body = parseBody("(a(x))");
      expect(body.kind).toBe("predicate");
      if (body.kind === "predicate") expect(body.name).toBe("a");
    });

    it("parens around an and expression returns an and node", () => {
      const body = parseBody("(a(x) and b(x))");
      expect(body.kind).toBe("and");
    });

    it("parens around an or expression returns an or node", () => {
      const body = parseBody("(a(x) or b(x))");
      expect(body.kind).toBe("or");
    });
  });

  describe("precedence override", () => {
    it("(a or b) and c produces and([or([a,b]), c])", () => {
      // Without parens, a or b and c = or([a, and([b,c])]) — parens flip it.
      const body = parseBody("(a(x) or b(x)) and c(x)");
      if (body.kind !== "and") throw new Error(`expected and, got ${body.kind}`);
      expect(body.operands).toHaveLength(2);
      expect(body.operands[0].kind).toBe("or");
      expect(body.operands[1]).toMatchObject({ kind: "predicate", name: "c" });
    });

    it("a and (b or c) produces and([a, or([b,c])])", () => {
      const body = parseBody("a(x) and (b(x) or c(x))");
      if (body.kind !== "and") throw new Error(`expected and, got ${body.kind}`);
      expect(body.operands).toHaveLength(2);
      expect(body.operands[0]).toMatchObject({ kind: "predicate", name: "a" });
      expect(body.operands[1].kind).toBe("or");
    });

    it("not (a or b) applies not to the whole or-expression", () => {
      const body = parseBody("not (a(x) or b(x))");
      if (body.kind !== "not") throw new Error(`expected not, got ${body.kind}`);
      expect(body.operand.kind).toBe("or");
    });
  });

  describe("nesting", () => {
    it("nested parens parse correctly", () => {
      const body = parseBody("((a(x)))");
      expect(body.kind).toBe("predicate");
    });

    it("(a or b) and (c or d) produces and([or([a,b]), or([c,d])])", () => {
      const body = parseBody("(a(x) or b(x)) and (c(x) or d(x))");
      if (body.kind !== "and") throw new Error(`expected and, got ${body.kind}`);
      expect(body.operands).toHaveLength(2);
      expect(body.operands[0].kind).toBe("or");
      expect(body.operands[1].kind).toBe("or");
    });
  });

  describe("errors", () => {
    it("rejects an unclosed paren", () => {
      expect(() => parseBody("(a(x) and b(x)")).toThrow(ParseError);
    });

    it("rejects an empty paren pair", () => {
      expect(() => parseBody("()")).toThrow(ParseError);
    });
  });
});

// ---------------------------------------------------------------------------
// Cycle 12: Policy — multiple rules with optional semicolons
// ---------------------------------------------------------------------------

describe("parseProgram — multiple rules", () => {
  function policy(source: string) {
    const result = parseProgram(source);
    if (!result.ok) throw new ParseError(result.error.message, result.error.position);
    return result.program;
  }

  describe("empty and whitespace-only input", () => {
    it("empty string produces zero rules", () => {
      expect(policy("").clauses).toHaveLength(0);
    });

    it("whitespace-only input produces zero rules", () => {
      expect(policy("   \n\t  ").clauses).toHaveLength(0);
    });

    it("comment-only input produces zero rules", () => {
      expect(policy("// just a comment\n").clauses).toHaveLength(0);
    });
  });

  describe("single rule", () => {
    it("single rule without semicolon", () => {
      const p = policy('allow(actor, "view", resource)');
      expect(p.clauses).toHaveLength(1);
      expect(p.clauses[0].head.name).toBe("allow");
    });

    it("single rule with trailing semicolon", () => {
      const p = policy('allow(actor, "view", resource);');
      expect(p.clauses).toHaveLength(1);
    });

    it("single rule with body", () => {
      const p = policy("allow(actor) if is_active(actor)");
      expect(p.clauses).toHaveLength(1);
      expect(p.clauses[0].body?.kind).toBe("predicate");
    });
  });

  describe("multiple rules — semicolons optional", () => {
    it("two rules both with semicolons", () => {
      const p = policy(`
        allow(actor, "view", resource);
        allow(actor, "edit", resource);
      `);
      expect(p.clauses).toHaveLength(2);
      expect(p.clauses[0].head.name).toBe("allow");
      expect(p.clauses[1].head.name).toBe("allow");
    });

    it("two rules with no semicolons", () => {
      const p = policy(`
        allow(actor, "view", resource)
        allow(actor, "edit", resource)
      `);
      expect(p.clauses).toHaveLength(2);
    });

    it("two rules with only the first having a semicolon", () => {
      const p = policy(`
        allow(actor, "view", resource);
        deny(actor, "delete", resource)
      `);
      expect(p.clauses).toHaveLength(2);
      expect(p.clauses[0].head.name).toBe("allow");
      expect(p.clauses[1].head.name).toBe("deny");
    });

    it("three rules mixed separators", () => {
      const p = policy(`
        a(x);
        b(x)
        c(x);
      `);
      expect(p.clauses).toHaveLength(3);
      expect(p.clauses[0].head.name).toBe("a");
      expect(p.clauses[1].head.name).toBe("b");
      expect(p.clauses[2].head.name).toBe("c");
    });
  });

  describe("rules with bodies", () => {
    it("rule with and-body followed by another rule", () => {
      // The body parser must stop at the next predicate name (not treat it as another 'and')
      const p = policy(`
        allow(actor) if has_role(actor) and is_active(actor)
        deny(actor) if is_suspended(actor)
      `);
      expect(p.clauses).toHaveLength(2);
      expect(p.clauses[0].body?.kind).toBe("and");
      expect(p.clauses[1].head.name).toBe("deny");
    });

    it("rule with body using trailing 'and' style (newline inside body)", () => {
      const p = policy(
        "allow(actor) if\n  has_role(actor) and\n  is_active(actor)\ndeny(actor) if is_suspended(actor)",
      );
      expect(p.clauses).toHaveLength(2);
      expect(p.clauses[0].body?.kind).toBe("and");
    });
  });

  describe("rules separated by comments and blank lines", () => {
    it("blank lines between rules are ignored", () => {
      const p = policy(`
        allow(actor, "view", resource)

        allow(actor, "edit", resource)
      `);
      expect(p.clauses).toHaveLength(2);
    });

    it("comment between rules is ignored", () => {
      const p = policy(`
        allow(actor, "view", resource)
        // this comment is between two rules
        deny(actor, "delete", resource)
      `);
      expect(p.clauses).toHaveLength(2);
    });

    it("inline comment after a rule is ignored", () => {
      const p = policy(`
        allow(actor, "view", resource) // viewer access
        deny(actor, "delete", resource)
      `);
      expect(p.clauses).toHaveLength(2);
    });
  });

  describe("parse errors", () => {
    it("a syntax error returns ok: false", () => {
      const result = parseProgram("allow(actor if");
      expect(result.ok).toBe(false);
    });

    it("a syntax error includes a position", () => {
      const result = parseProgram("allow(actor if");
      if (result.ok) throw new Error("expected error");
      expect(result.error.position).toBeGreaterThanOrEqual(0);
    });
  });
});

describe("signed int64 literals", () => {
  it("preserves endpoints and adjacent large values exactly", () => {
    for (const value of [
      -9223372036854775808n,
      9007199254740992n,
      9007199254740993n,
      9223372036854775807n,
    ]) {
      expect(asConstant(parseArg(String(value))).value).toBe(value);
    }
  });
  it("reports out-of-range literals at the token position", () => {
    for (const value of ["9223372036854775808", "-9223372036854775809"]) {
      const result = parse(`n(${value})`);
      expect(result.ok).toBe(false);
      if (!result.ok) expect(result.error.position).toBe(2);
    }
  });
});

it("keeps anonymous arguments independent of underscored variables", () => {
  const result = parseProgram("p(_: Document, _anonymous0: string) if q(_anonymous0, _: int);");
  expect(result).toMatchObject({
    ok: true,
    program: {
      clauses: [
        {
          head: {
            args: [
              { variable: { name: "#0" }, qualifier: "Document" },
              { variable: { name: "_anonymous0" }, qualifier: "string" },
            ],
          },
          body: { args: [{ name: "_anonymous0" }, { variable: { name: "#1" }, qualifier: "int" }] },
        },
      ],
    },
  });
});

it.each(["p(x) if q(x) and x = _;", "p(x) if q(_.field);", "_p(x) if q(x);", "p(x) if _q(x);"])(
  "rejects unsupported underscore syntax in %s",
  (source) => {
    expect(parse(source)).toMatchObject({ ok: false });
  },
);
