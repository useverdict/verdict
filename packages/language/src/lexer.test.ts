import { describe, it, expect } from "vitest";
import { lex, LexError } from "./lexer.js";

// Helper: extract just the kinds from a token array (excluding EOF).
function kinds(source: string): string[] {
  return lex(source)
    .slice(0, -1) // drop EOF
    .map((t) => t.kind);
}

describe("lex", () => {
  describe("empty input", () => {
    it("produces only EOF", () => {
      const tokens = lex("");
      expect(tokens).toHaveLength(1);
      expect(tokens[0].kind).toBe("EOF");
      expect(tokens[0].span).toEqual({ start: 0, end: 0 });
    });
  });

  describe("punctuation", () => {
    it.each([
      ["(", "LPAREN"],
      [")", "RPAREN"],
      [":", "COLON"],
      [",", "COMMA"],
      [";", "SEMICOLON"],
    ] as const)('"%s" → %s', (input, kind) => {
      const [token] = lex(input);
      expect(token.kind).toBe(kind);
      expect(token.text).toBe(input);
    });
  });

  describe("comparison operators", () => {
    it.each([
      ["=", "EQ"],
      ["!=", "NEQ"],
      ["<", "LT"],
      ["<=", "LTE"],
      [">", "GT"],
      [">=", "GTE"],
    ] as const)('"%s" → %s', (input, kind) => {
      const [token] = lex(input);
      expect(token.kind).toBe(kind);
      expect(token.text).toBe(input);
    });

    it("lexes < and = separately when not adjacent", () => {
      const tokens = lex("< =");
      expect(tokens[0].kind).toBe("LT");
      expect(tokens[1].kind).toBe("EQ");
    });

    it("lexes > and = separately when not adjacent", () => {
      const tokens = lex("> =");
      expect(tokens[0].kind).toBe("GT");
      expect(tokens[1].kind).toBe("EQ");
    });

    it("lexes ! alone as an error", () => {
      expect(() => lex("!")).toThrow(LexError);
    });

    it("lexes ! not followed by = as an error", () => {
      expect(() => lex("!a")).toThrow(LexError);
    });
  });

  describe("keywords", () => {
    it.each([
      ["if", "IF"],
      ["and", "AND"],
      ["or", "OR"],
      ["not", "NOT"],
      ["true", "TRUE"],
      ["false", "FALSE"],
    ] as const)('"%s" → %s', (input, kind) => {
      const [token] = lex(input);
      expect(token.kind).toBe(kind);
      expect(token.text).toBe(input);
    });

    it("keyword immediately followed by alphanumeric is an IDENT", () => {
      expect(kinds("iffy")).toEqual(["IDENT"]);
      expect(kinds("andor")).toEqual(["IDENT"]);
      expect(kinds("notit")).toEqual(["IDENT"]);
      expect(kinds("truly")).toEqual(["IDENT"]);
      expect(kinds("false1")).toEqual(["IDENT"]);
    });

    it("keyword immediately followed by underscore is an IDENT", () => {
      expect(kinds("if_cond")).toEqual(["IDENT"]);
    });
  });

  describe("identifiers", () => {
    it("lowercase start → IDENT", () => {
      const [token] = lex("allow");
      expect(token.kind).toBe("IDENT");
      expect(token.text).toBe("allow");
    });

    it("uppercase start → TYPE_NAME", () => {
      const [token] = lex("User");
      expect(token.kind).toBe("TYPE_NAME");
      expect(token.text).toBe("User");
    });

    it("CamelCase → TYPE_NAME", () => {
      const [token] = lex("TeamMember");
      expect(token.kind).toBe("TYPE_NAME");
      expect(token.text).toBe("TeamMember");
    });

    it("snake_case → IDENT", () => {
      const [token] = lex("has_role");
      expect(token.kind).toBe("IDENT");
      expect(token.text).toBe("has_role");
    });

    it("IDENT can contain digits after first char", () => {
      const [token] = lex("rule2");
      expect(token.kind).toBe("IDENT");
      expect(token.text).toBe("rule2");
    });

    it("single lowercase letter → IDENT", () => {
      expect(kinds("x")).toEqual(["IDENT"]);
    });

    it("single uppercase letter → TYPE_NAME", () => {
      expect(kinds("X")).toEqual(["TYPE_NAME"]);
    });
  });

  describe("integers", () => {
    it("lexes a positive integer", () => {
      const [token] = lex("42");
      expect(token.kind).toBe("INTEGER");
      expect(token.text).toBe("42");
    });

    it("lexes zero", () => {
      const [token] = lex("0");
      expect(token.kind).toBe("INTEGER");
      expect(token.text).toBe("0");
    });

    it("lexes a negative integer", () => {
      const [token] = lex("-7");
      expect(token.kind).toBe("INTEGER");
      expect(token.text).toBe("-7");
    });

    it("lexes a multi-digit negative integer", () => {
      const [token] = lex("-1000");
      expect(token.kind).toBe("INTEGER");
      expect(token.text).toBe("-1000");
    });

    it("- not followed by a digit is an error", () => {
      expect(() => lex("-")).toThrow(LexError);
      expect(() => lex("-x")).toThrow(LexError);
    });
  });

  describe("strings", () => {
    it("lexes a simple string", () => {
      const [token] = lex('"hello"');
      expect(token.kind).toBe("STRING");
      expect(token.text).toBe('"hello"');
    });

    it("lexes an empty string", () => {
      const [token] = lex('""');
      expect(token.kind).toBe("STRING");
      expect(token.text).toBe('""');
    });

    it("lexes a string with an escaped quote", () => {
      const [token] = lex('"say \\"hi\\""');
      expect(token.kind).toBe("STRING");
      expect(token.text).toBe('"say \\"hi\\""');
    });

    it("lexes a string with an escaped backslash", () => {
      const [token] = lex('"back\\\\slash"');
      expect(token.kind).toBe("STRING");
      expect(token.text).toBe('"back\\\\slash"');
    });

    it("throws LexError on unterminated string", () => {
      expect(() => lex('"unterminated')).toThrow(LexError);
    });

    it("throws LexError on string with newline inside", () => {
      expect(() => lex('"line\none"')).toThrow(LexError);
    });
  });

  describe("spans", () => {
    it("single-char token has span [0, 1)", () => {
      const [token] = lex("(");
      expect(token.span).toEqual({ start: 0, end: 1 });
    });

    it("span of second token accounts for first token and whitespace", () => {
      const tokens = lex("allow(");
      expect(tokens[0].span).toEqual({ start: 0, end: 5 });
      expect(tokens[1].span).toEqual({ start: 5, end: 6 });
    });

    it("span accounts for leading whitespace", () => {
      const [token] = lex("  allow");
      expect(token.span).toEqual({ start: 2, end: 7 });
    });

    it("string span includes the quotes", () => {
      const [token] = lex('"hi"');
      expect(token.span).toEqual({ start: 0, end: 4 });
    });

    it("EOF span is at end of source", () => {
      const tokens = lex("x");
      const eof = tokens[tokens.length - 1];
      expect(eof.kind).toBe("EOF");
      expect(eof.span).toEqual({ start: 1, end: 1 });
    });

    it("EOF span on empty input is [0, 0)", () => {
      const tokens = lex("");
      expect(tokens[0].span).toEqual({ start: 0, end: 0 });
    });
  });

  describe("whitespace skipping", () => {
    it("skips spaces between tokens", () => {
      expect(kinds("a b")).toEqual(["IDENT", "IDENT"]);
    });

    it("skips tabs between tokens", () => {
      expect(kinds("a\tb")).toEqual(["IDENT", "IDENT"]);
    });

    it("skips newlines between tokens", () => {
      expect(kinds("a\nb")).toEqual(["IDENT", "IDENT"]);
    });
  });

  describe("comments", () => {
    it("skips a full-line comment", () => {
      expect(kinds("// this is a comment\nallow")).toEqual(["IDENT"]);
    });

    it("skips an inline comment", () => {
      expect(kinds("allow // comment")).toEqual(["IDENT"]);
    });

    it("comment with no trailing newline", () => {
      expect(kinds("// eof comment")).toEqual([]);
    });

    it("comment does not consume the following line", () => {
      const tokens = lex("// comment\nallow");
      expect(tokens[0].kind).toBe("IDENT");
      expect(tokens[0].text).toBe("allow");
    });
  });

  describe("compound input", () => {
    it("tokenizes a full rule", () => {
      const source = 'allow(actor, "view") if has_role(actor, "viewer");';
      expect(kinds(source)).toEqual([
        "IDENT", // allow
        "LPAREN",
        "IDENT", // actor
        "COMMA",
        "STRING", // "view"
        "RPAREN",
        "IF",
        "IDENT", // has_role
        "LPAREN",
        "IDENT", // actor
        "COMMA",
        "STRING", // "viewer"
        "RPAREN",
        "SEMICOLON",
      ]);
    });

    it("tokenizes identity and qualified variable syntax", () => {
      expect(kinds("User:alice")).toEqual(["TYPE_NAME", "COLON", "IDENT"]);
      expect(kinds("actor:User")).toEqual(["IDENT", "COLON", "TYPE_NAME"]);
    });

    it("tokenizes a comparison expression", () => {
      expect(kinds("price <= 100")).toEqual(["IDENT", "LTE", "INTEGER"]);
    });
  });
});

it("lexes generic runtime identifiers", () => {
  expect(lex("$current_actor")[0]).toMatchObject({ kind: "RUNTIME", text: "$current_actor" });
});
