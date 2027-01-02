import type { Span } from "./span.js";
import { type Token, type TokenKind, KEYWORDS } from "./token.js";

export class LexError extends Error {
  constructor(
    message: string,
    public readonly position: number,
  ) {
    super(message);
    this.name = "LexError";
  }
}

/**
 * Tokenize a Verdict program source string into a flat token array.
 * The last token is always EOF. Whitespace and line comments are skipped.
 * Throws LexError on any character that cannot begin a valid token.
 * @param source Program text to tokenize.
 * @param comments Optional collector for actual line comments, excluding string contents.
 * @returns Tokens ending in EOF; collected comments retain source spans.
 */
export function lex(
  source: string,
  comments?: { text: string; span: Span }[],
  programSyntax = false,
): Token[] {
  const tokens: Token[] = [];
  let pos = 0;

  while (pos < source.length) {
    const ch = source[pos];

    // Whitespace
    if (ch === " " || ch === "\t" || ch === "\r" || ch === "\n") {
      pos++;
      continue;
    }

    // Line comment: // ... until end of line
    if (ch === "/" && source[pos + 1] === "/") {
      const start = pos;
      while (pos < source.length && source[pos] !== "\n") pos++;
      comments?.push({ text: source.slice(start + 2, pos), span: { start, end: pos } });
      continue;
    }

    if (programSyntax && ch === "@") {
      const directive = /^@[ \t\r\n]+([a-zA-Z_][a-zA-Z0-9_]*)/.exec(source.slice(pos));
      if (directive) {
        const end = pos + directive[0].length;
        tokens.push({ kind: "DIRECTIVE", text: "@" + directive[1], span: { start: pos, end } });
        pos = end;
        continue;
      }
    }
    const token = readToken(source, pos);
    tokens.push(token);
    pos = token.span.end;
  }

  tokens.push({ kind: "EOF", text: "", span: { start: pos, end: pos } });
  return tokens;
}

function readToken(source: string, start: number): Token {
  const ch = source[start];

  if (ch === "#") {
    const key = /^#[a-zA-Z_][a-zA-Z0-9_-]*/.exec(source.slice(start));
    if (!key) throw new LexError("Expected tag key", start);
    let end = start + key[0].length;
    if (source[end] === ":") {
      end++;
      if (source[end] === '"') end = readString(source, end).span.end;
      else {
        const value = /^[a-zA-Z0-9_.-]+/.exec(source.slice(end));
        if (!value) throw new LexError("Expected tag value", end);
        end += value[0].length;
      }
    }
    return tok("TAG", start, end, source);
  }

  // Single-character punctuation
  switch (ch) {
    case ".":
      return tok("DOT", start, start + 1, source);
    case "?":
      return tok("QUESTION", start, start + 1, source);
    case "*":
      return tok("STAR", start, start + 1, source);
    case "(":
      return tok("LPAREN", start, start + 1, source);
    case ")":
      return tok("RPAREN", start, start + 1, source);
    case "{":
      return tok("LBRACE", start, start + 1, source);
    case "}":
      return tok("RBRACE", start, start + 1, source);
    case ":":
      return tok("COLON", start, start + 1, source);
    case ",":
      return tok("COMMA", start, start + 1, source);
    case ";":
      return tok("SEMICOLON", start, start + 1, source);
  }

  // Comparison operators — check two-char forms before single-char
  if (ch === "<") {
    if (source[start + 1] === "=") return tok("LTE", start, start + 2, source);
    return tok("LT", start, start + 1, source);
  }
  if (ch === ">") {
    if (source[start + 1] === "=") return tok("GTE", start, start + 2, source);
    return tok("GT", start, start + 1, source);
  }
  if (ch === "=") {
    if (source[start + 1] === "=") return tok("EQEQ", start, start + 2, source);
    return tok("EQ", start, start + 1, source);
  }
  if (ch === "!") {
    if (source[start + 1] === "=") return tok("NEQ", start, start + 2, source);
    throw new LexError(`Unexpected character '!': expected '!='`, start);
  }

  if (ch === "@" || ch === "$") {
    const match = /^[@$]([a-zA-Z_][a-zA-Z0-9_]*)/.exec(source.slice(start));
    if (!match) throw new LexError("Expected identifier after directive or runtime prefix", start);
    return tok(ch === "$" ? "RUNTIME" : "DIRECTIVE", start, start + match[0].length, source);
  }

  // Negative integer: - followed immediately by a digit
  if (ch === "-") {
    if (start + 1 < source.length && isDigit(source[start + 1])) {
      return readInteger(source, start);
    }
    throw new LexError(
      `Unexpected '-': negative integers must be followed immediately by digits`,
      start,
    );
  }

  // Positive integer
  if (isDigit(ch)) {
    return readInteger(source, start);
  }

  // String literal
  if (ch === '"') {
    return readString(source, start);
  }

  // Identifier or keyword — uppercase start → TYPE_NAME, lowercase → IDENT/keyword
  if (isAlpha(ch) || ch === "_") {
    return readIdentOrKeyword(source, start);
  }

  throw new LexError(`Unexpected character: '${ch}'`, start);
}

/** Read a run of digits (with optional leading -). */
function readInteger(source: string, start: number): Token {
  let end = start;
  if (source[end] === "-") end++;
  while (end < source.length && isDigit(source[end])) end++;
  return tok("INTEGER", start, end, source);
}

/**
 * Read a double-quoted string. Recognises \\ and \" escape sequences.
 * Throws LexError if the string is unterminated or contains a raw newline.
 */
function readString(source: string, start: number): Token {
  let pos = start + 1; // skip opening "
  while (pos < source.length) {
    const ch = source[pos];
    if (ch === "\n") {
      throw new LexError(`Unterminated string: newline inside string literal`, pos);
    }
    if (ch === "\\") {
      if (!'"\\nrtu'.includes(source[pos + 1])) throw new LexError("Invalid string escape", pos);
      pos += 2; // skip escape sequence (\ + next char)
      continue;
    }
    if (ch === '"') {
      const token = tok("STRING", start, pos + 1, source);
      try {
        if (!JSON.parse(token.text).isWellFormed()) throw new Error();
      } catch {
        throw new LexError("Invalid string escape or Unicode scalar", start);
      }
      return token; // include closing "
    }
    pos++;
  }
  throw new LexError(`Unterminated string starting at position ${start}`, start);
}

/**
 * Read a contiguous run of alphanumeric/underscore characters starting at
 * start. Classifies the result as a keyword, TYPE_NAME, or IDENT based on
 * the first character's case and whether the text matches a reserved word.
 */
function readIdentOrKeyword(source: string, start: number): Token {
  let end = start;
  while (end < source.length && isIdentChar(source[end])) end++;

  const text = source.slice(start, end);
  const span: Span = { start, end };

  if (text === "_") return { kind: "UNDERSCORE", text, span };
  if (text.startsWith("_")) return { kind: "IDENT", text, span };

  // Reserved words are all lowercase — only check if first char is lowercase
  if (isLowercase(source[start])) {
    const keyword = KEYWORDS[text];
    if (keyword) return { kind: keyword, text, span };
    return { kind: "IDENT", text, span };
  }

  return { kind: "TYPE_NAME", text, span };
}

// --- Helpers ---

function tok(kind: TokenKind, start: number, end: number, source: string): Token {
  return { kind, text: source.slice(start, end), span: { start, end } };
}

function isDigit(ch: string): boolean {
  return ch >= "0" && ch <= "9";
}

function isAlpha(ch: string): boolean {
  return (ch >= "a" && ch <= "z") || (ch >= "A" && ch <= "Z");
}

function isLowercase(ch: string): boolean {
  return ch >= "a" && ch <= "z";
}

function isIdentChar(ch: string): boolean {
  return isAlpha(ch) || isDigit(ch) || ch === "_";
}
