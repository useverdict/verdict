import {
  formatSqlIndented,
  quoteIdentifier,
  scanTemplateSqlTokens,
  validatePlaceholder,
} from "@useverdict/postgres/compile";
import type { SqlToken } from "@useverdict/postgres/compile";

export type TemplateOperation = "is_authorized" | "authorized_ids" | "filter_ids";

export interface TemplateEntity {
  typ: string;
  expr: string;
  physical: string;
  qualifier: string;
  column: boolean;
  columnName?: string;
  schema?: string;
}

export interface TemplateNamed {
  name: string;
  explicitGlobal: boolean;
  value: TemplateEntity;
}

export interface TemplateCall {
  operation: TemplateOperation;
  actor: TemplateEntity;
  resource: TemplateEntity;
  action: string;
  named: TemplateNamed[];
}

export interface TemplateToken extends SqlToken {
  readonly text: string;
}

/**
 * Rewrites `verdict.is_authorized(...)`, `verdict.authorized_ids(...)`, and
 * `verdict.filter_ids(...)` calls inside a PostgreSQL template, preserving all
 * surrounding SQL text verbatim.
 */
export function rewriteTemplate(
  filename: string,
  sqlText: string,
  expand: (call: TemplateCall, offset: number) => string,
): string {
  const tokens = tokenizeTemplate(sqlText);
  const out: string[] = [];
  let last = 0;

  for (let i = 0; i + 3 < tokens.length; i++) {
    if (
      (i > 0 && isToken(tokens[i - 1], ".")) ||
      tokenIdentifier(tokens[i]) !== "verdict" ||
      !isToken(tokens[i + 1], ".") ||
      !isToken(tokens[i + 3], "(")
    ) {
      continue;
    }
    const operation = tokenIdentifier(tokens[i + 2]);
    if (!operation) continue;
    const start = tokens[i].start;
    let parsed: { call: TemplateCall; close: number };
    try {
      parsed = parseTemplateCall(operation, tokens.slice(i + 4));
    } catch (error) {
      throw templateError(filename, sqlText, start, error);
    }
    let fragment: string;
    try {
      fragment = expand(parsed.call, start);
    } catch (error) {
      throw templateError(filename, sqlText, start, error);
    }
    i += 4 + parsed.close;
    out.push(sqlText.slice(last, start), "(");
    const indent = templateIndent(sqlText, start);
    const formatted = formatSqlIndented(fragment, `${indent}  `);
    const body = formatted.endsWith("\n") ? formatted.slice(0, -1) : formatted;
    if (body.includes("\n") || body.trimStart().startsWith("--")) {
      out.push("\n", body, "\n", indent);
    } else {
      const prefix = `${indent}  `;
      out.push(body.startsWith(prefix) ? body.slice(prefix.length) : body);
    }
    out.push(")");
    last = tokens[i].end;
  }

  out.push(sqlText.slice(last));
  return out.join("");
}

/** Computes 1-based line and column (Unicode code points) for a byte/char offset in SQL text. */
export function templatePosition(
  filename: string,
  sqlText: string,
  offset: number,
): { readonly file: string; readonly line: number; readonly column: number } {
  const file = filename || "<sql>";
  const before = sqlText.slice(0, offset);
  let line = 1;
  for (let i = 0; i < before.length; i++) {
    if (before.charCodeAt(i) === 10) line++;
  }
  const lastNewline = before.lastIndexOf("\n");
  const column = Array.from(before.slice(lastNewline + 1)).length + 1;
  return { file, line, column };
}

/** Formats an error with its source `file:line:col:` prefix. */
export function templateError(
  filename: string,
  sqlText: string,
  offset: number,
  error: unknown,
): Error {
  const pos = templatePosition(filename, sqlText, offset);
  const message = error instanceof Error ? error.message : String(error);
  return new Error(`${pos.file}:${pos.line}:${pos.column}: ${message}`, {
    cause: error instanceof Error ? error : undefined,
  });
}

/** Tokenizes SQL for template/lint scanning, stripping comments. */
export function tokenizeTemplate(sql: string): TemplateToken[] {
  const tokens: TemplateToken[] = [];
  for (const token of scanTemplateSqlTokens(sql)) {
    if (token.kind !== "comment") {
      tokens.push({ ...token, text: sql.slice(token.start, token.end) });
    }
  }
  return tokens;
}

/** Parses one `verdict.<operation>(...)` call starting after the opening `(`. */
export function parseTemplateCall(
  operation: string,
  tokens: readonly TemplateToken[],
): { call: TemplateCall; close: number } {
  if (
    operation !== "is_authorized" &&
    operation !== "authorized_ids" &&
    operation !== "filter_ids"
  ) {
    throw new Error(`unknown Verdict SQL function verdict.${operation}`);
  }
  const { args, close } = templateArguments(tokens);
  if (args.length < 3) {
    throw new Error(`verdict.${operation} requires actor, action, and resource arguments`);
  }
  const allowUnbound = operation === "authorized_ids";
  let actor: TemplateEntity;
  try {
    actor = parseTemplateEntity(args[0], allowUnbound, false);
  } catch (error) {
    throw new Error(`actor argument: ${errorMessage(error)}`);
  }
  let action = "";
  let validAction = false;
  if (args[1].length === 1 && args[1][0].kind === "literal") {
    const unquoted = unquoteTemplateToken(args[1][0].text, "'");
    if (unquoted !== undefined) {
      action = unquoted;
      validAction = true;
    }
  }
  if (!validAction) {
    throw new Error("action must be a single-quoted string literal");
  }
  let resource: TemplateEntity;
  try {
    resource = parseTemplateEntity(
      args[2],
      allowUnbound,
      operation === "filter_ids",
      operation === "is_authorized",
    );
  } catch (error) {
    throw new Error(`resource argument: ${errorMessage(error)}`);
  }
  if (allowUnbound && (actor.expr === "") === (resource.expr === "")) {
    throw new Error("verdict.authorized_ids requires exactly one unbound entity type");
  }
  const named: TemplateNamed[] = [];
  for (const arg of args.slice(3)) {
    named.push(parseTemplateNamed(arg));
  }
  return {
    call: { operation, actor, resource, action, named },
    close,
  };
}

/** Parses a `Type(expr)` or bare `Type` entity argument from raw source text. */
export function parseTemplateEntityText(
  text: string,
  allowUnbound: boolean,
  allowArray: boolean,
): TemplateEntity {
  return parseTemplateEntity(tokenizeTemplate(text), allowUnbound, allowArray);
}

/** Parses a SQL placeholder, qualified column, or `Type(expr)` global expression from raw text. */
export function parseTemplateGlobalText(text: string): TemplateEntity {
  const tokens = tokenizeTemplate(text);
  if (hasEntityWrapper(tokens) && isToken(tokens[tokens.length - 1], ")")) {
    return parseTemplateEntity(tokens, false, false);
  }
  const entity = parseTemplateExpression(tokens);
  if (entity.physical.endsWith("[]")) {
    throw new Error("a global argument requires a scalar PostgreSQL type");
  }
  return entity;
}

export function isToken(token: TemplateToken | undefined, text: string): boolean {
  return token !== undefined && token.kind === "other" && token.text === text;
}

export function tokenIdentifier(token: TemplateToken | undefined): string {
  if (!token) return "";
  if (token.kind === "word") return token.text.toLowerCase();
  if (token.kind === "identifier") return unquoteTemplateToken(token.text, '"') ?? "";
  return "";
}

function templateIndent(sql: string, start: number): string {
  const line = sql.slice(sql.lastIndexOf("\n", start - 1) + 1, start);
  let i = 0;
  while (i < line.length && (line[i] === " " || line[i] === "\t")) i++;
  return line.slice(0, i);
}

function templateArguments(tokens: readonly TemplateToken[]): {
  args: TemplateToken[][];
  close: number;
} {
  const args: TemplateToken[][] = [];
  let depth = 0;
  let start = 0;
  for (let i = 0; i < tokens.length; i++) {
    const token = tokens[i];
    if (isToken(token, "(")) {
      depth++;
    } else if (isToken(token, ")")) {
      if (depth === 0) {
        args.push(tokens.slice(start, i));
        return { args, close: i };
      }
      depth--;
    } else if (isToken(token, ",") && depth === 0) {
      args.push(tokens.slice(start, i));
      start = i + 1;
    }
  }
  throw new Error("missing closing parenthesis");
}

function parseTemplateEntity(
  tokens: readonly TemplateToken[],
  allowUnbound: boolean,
  allowArray: boolean,
  allowUnqualified = false,
): TemplateEntity {
  if (allowUnbound && tokens.length === 1 && tokens[0].kind === "word") {
    return { typ: tokens[0].text, expr: "", physical: "", qualifier: "", column: false };
  }
  if (tokens.length < 4 || !hasEntityWrapper(tokens) || !isToken(tokens[tokens.length - 1], ")")) {
    throw new Error("expected a typed entity argument such as User($1)");
  }
  const entity = parseTemplateExpression(tokens.slice(2, -1), allowUnqualified);
  if (allowArray) {
    if (entity.physical !== "") {
      if (!entity.physical.endsWith("[]")) {
        throw new Error("candidate cast must be a PostgreSQL array type");
      }
      entity.physical = entity.physical.slice(0, -2);
    }
  } else if (entity.physical.endsWith("[]")) {
    throw new Error("an entity argument requires a scalar PostgreSQL type");
  }
  entity.typ = tokens[0].text;
  return entity;
}

function hasEntityWrapper(tokens: readonly TemplateToken[]): boolean {
  return tokens.length >= 2 && tokens[0].kind === "word" && isToken(tokens[1], "(");
}

function parseTemplateNamed(tokens: readonly TemplateToken[]): TemplateNamed {
  let explicitGlobal = false;
  let rest = tokens;
  if (rest.length > 0 && isToken(rest[0], "$")) {
    explicitGlobal = true;
    rest = rest.slice(1);
  }
  if (rest.length < 4 || rest[0].kind !== "word" || !templateOperator(rest, 1, "=", ">")) {
    throw new Error("expected a named argument such as org_id => sqlc.arg(org_id)");
  }
  const name = rest[0].text;
  const valueTokens = rest.slice(3);
  let value: TemplateEntity;
  try {
    if (
      name === "correlated" &&
      !explicitGlobal &&
      valueTokens.length === 1 &&
      valueTokens[0].kind === "word" &&
      (tokenIdentifier(valueTokens[0]) === "true" || tokenIdentifier(valueTokens[0]) === "false")
    ) {
      value = {
        typ: "",
        expr: tokenIdentifier(valueTokens[0]),
        physical: "",
        qualifier: "",
        column: false,
      };
    } else if (hasEntityWrapper(valueTokens) && isToken(valueTokens[valueTokens.length - 1], ")")) {
      value = parseTemplateEntity(valueTokens, false, false);
    } else {
      value = parseTemplateExpression(valueTokens);
      if (value.physical.endsWith("[]")) {
        throw new Error("a global argument requires a scalar PostgreSQL type");
      }
    }
  } catch (error) {
    throw new Error(`named argument ${name}: ${errorMessage(error)}`);
  }
  return { name, explicitGlobal, value };
}

function parseTemplateExpression(
  rawTokens: readonly TemplateToken[],
  allowUnqualified = false,
): TemplateEntity {
  const entity: TemplateEntity = {
    typ: "",
    expr: "",
    physical: "",
    qualifier: "",
    column: false,
  };
  let tokens = rawTokens;
  for (let i = 0; i < tokens.length; i++) {
    if (!templateOperator(tokens, i, ":", ":")) continue;
    const cast = tokens.slice(i + 2);
    if (
      cast.length === 3 &&
      tokenIdentifier(cast[0]) === "timestamptz" &&
      isToken(cast[1], ":") &&
      (tokenIdentifier(cast[2]) === "s" || tokenIdentifier(cast[2]) === "ms")
    ) {
      entity.physical = `timestamptz:${tokenIdentifier(cast[2])}`;
    } else if (cast.length === 1 && cast[0].kind === "word") {
      entity.physical = tokenIdentifier(cast[0]);
    } else if (
      cast.length === 3 &&
      cast[0].kind === "word" &&
      isToken(cast[1], "[") &&
      isToken(cast[2], "]")
    ) {
      entity.physical = `${tokenIdentifier(cast[0])}[]`;
    } else {
      throw new Error("expected a PostgreSQL type after ::");
    }
    tokens = tokens.slice(0, i);
    break;
  }

  const placeholder = templatePlaceholder(tokens);
  if (placeholder) {
    validatePlaceholder(placeholder);
    entity.expr = placeholder;
    return entity;
  }

  if ((allowUnqualified && tokens.length === 1) || tokens.length === 3 || tokens.length === 5) {
    const parts: string[] = [];
    for (let i = 0; i < tokens.length; i++) {
      const token = tokens[i];
      if (i % 2 === 1) {
        if (!isToken(token, ".")) throw templateExpressionError();
        continue;
      }
      const part = tokenIdentifier(token);
      if (!part || new TextEncoder().encode(part).length > 63 || part.includes("\0")) {
        throw templateExpressionError();
      }
      parts.push(part);
    }
    entity.qualifier = parts[parts.length - 2] ?? "";
    if (allowUnqualified) {
      entity.columnName = parts.at(-1);
      if (parts.length === 3) entity.schema = parts[0];
    }
    entity.expr = parts.map((part) => quoteIdentifier(part)).join(".");
    entity.column = true;
    return entity;
  }

  throw templateExpressionError();
}

function templateExpressionError(): Error {
  return new Error("expected a SQL placeholder or qualified column, optionally followed by ::type");
}

function templatePlaceholder(tokens: readonly TemplateToken[]): string {
  if (tokens.length === 1 && tokens[0].kind === "parameter") {
    return tokens[0].text;
  }
  if (
    tokens.length === 2 &&
    (isToken(tokens[0], "@") || isToken(tokens[0], ":")) &&
    tokens[1].kind === "word"
  ) {
    return tokens[0].text + tokens[1].text;
  }
  if (
    tokens.length === 3 &&
    isToken(tokens[0], ":") &&
    tokens[1].kind === "word" &&
    (isToken(tokens[2], "!") || isToken(tokens[2], "?")) &&
    tokens[0].end === tokens[1].start &&
    tokens[1].end === tokens[2].start
  ) {
    return `:${tokens[1].text}${tokens[2].text}`;
  }
  if (
    tokens.length === 6 &&
    tokenIdentifier(tokens[0]) === "sqlc" &&
    isToken(tokens[1], ".") &&
    isToken(tokens[3], "(") &&
    tokens[4].kind === "word" &&
    isToken(tokens[5], ")")
  ) {
    const fn = tokenIdentifier(tokens[2]);
    if (fn === "arg" || fn === "narg") {
      return `sqlc.${fn}(${tokens[4].text})`;
    }
  }
  return "";
}

function templateOperator(
  tokens: readonly TemplateToken[],
  i: number,
  first: string,
  second: string,
): boolean {
  return (
    i + 1 < tokens.length &&
    isToken(tokens[i], first) &&
    isToken(tokens[i + 1], second) &&
    tokens[i].end === tokens[i + 1].start
  );
}

function unquoteTemplateToken(text: string, quote: string): string | undefined {
  if (text.length < 2 || text[0] !== quote || text[text.length - 1] !== quote) return undefined;
  const inner = text.slice(1, -1);
  let out = "";
  for (let i = 0; i < inner.length; i++) {
    out += inner[i];
    if (inner[i] === quote) {
      i++;
      if (i === inner.length || inner[i] !== quote) return undefined;
    }
  }
  return out;
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
