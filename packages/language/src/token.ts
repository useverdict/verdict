import type { Span } from "./span.js";

export type TokenKind =
  // Keywords
  | "IF"
  | "AND"
  | "OR"
  | "NOT"
  | "TRUE"
  | "FALSE"
  // Identifiers
  | "IDENT" // lowercase-start: predicate names, variable names
  | "TYPE_NAME" // uppercase-start: type names
  // Literals
  | "STRING"
  | "INTEGER"
  | "RUNTIME"
  | "DIRECTIVE"
  | "TAG"
  // Punctuation
  | "LPAREN"
  | "RPAREN"
  | "LBRACE"
  | "RBRACE"
  | "DOT"
  | "COLON"
  | "COMMA"
  | "SEMICOLON"
  | "STAR"
  | "QUESTION"
  | "UNDERSCORE"
  // Comparison operators
  | "EQ" // =
  | "EQEQ" // ==
  | "NEQ" // !=
  | "LT" // <
  | "LTE" // <=
  | "GT" // >
  | "GTE" // >=
  // Sentinel
  | "EOF";

export type Token = {
  kind: TokenKind;
  /** The exact source text of this token. */
  text: string;
  span: Span;
};

export const KEYWORDS: Record<string, TokenKind> = {
  if: "IF",
  and: "AND",
  or: "OR",
  not: "NOT",
  true: "TRUE",
  false: "FALSE",
};
