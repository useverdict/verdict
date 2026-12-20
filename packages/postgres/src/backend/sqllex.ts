/** Token classification produced by the PostgreSQL SQL lexer. */
export type SqlTokenKind = "other" | "word" | "identifier" | "literal" | "parameter" | "comment";

/** Byte/character span and kind of one PostgreSQL SQL token. */
export interface SqlToken {
  readonly start: number;
  readonly end: number;
  readonly kind: SqlTokenKind;
}

/**
 * Scans PostgreSQL SQL leaving whitespace between tokens and keeping quoted
 * identifiers, qualified quoted chains, literals, and comments whole.
 */
export function scanSqlTokens(sql: string): SqlToken[] {
  return scanTokens(sql, true);
}

/**
 * Scans PostgreSQL SQL keeping each component of a qualified quoted identifier
 * separate for template and lint analysis.
 */
export function scanTemplateSqlTokens(sql: string): SqlToken[] {
  return scanTokens(sql, false);
}

function scanTokens(sql: string, groupIdentifiers: boolean): SqlToken[] {
  const tokens: SqlToken[] = [];
  for (let i = 0; i < sql.length; ) {
    const ch = sql.charCodeAt(i);
    if (ch === 32 || ch === 9 || ch === 13 || ch === 10 || ch === 12 || ch === 11) {
      i++;
      continue;
    }
    const [end, kind] = scanToken(sql, i, groupIdentifiers);
    tokens.push({ start: i, end, kind });
    i = end;
  }
  return tokens;
}

function scanToken(sql: string, i: number, groupIdentifiers: boolean): [number, SqlTokenKind] {
  const ch = sql.charCodeAt(i);
  if (ch === 45 && sql.charCodeAt(i + 1) === 45) {
    // --
    let end = i + 2;
    while (end < sql.length && sql.charCodeAt(end) !== 10 && sql.charCodeAt(end) !== 13) end++;
    return [end, "comment"];
  }
  if (ch === 47 && sql.charCodeAt(i + 1) === 42) {
    // /*
    return [blockCommentEnd(sql, i + 2), "comment"];
  }
  if ((ch === 69 || ch === 101) && i + 1 < sql.length && sql.charCodeAt(i + 1) === 39) {
    // E'...' or e'...'
    return [quoteEnd(sql, i + 2, 39, true), "literal"];
  }
  if (ch === 39) {
    // '...'
    return [quoteEnd(sql, i + 1, 39, false), "literal"];
  }
  if (ch === 34) {
    // "..."
    let end = quoteEnd(sql, i + 1, 34, false);
    while (groupIdentifiers && sql.startsWith('."', end)) {
      end = quoteEnd(sql, end + 2, 34, false);
    }
    return [end, "identifier"];
  }
  if (isWordStart(ch)) {
    let end = i + 1;
    while (
      end < sql.length &&
      (isWordStart(sql.charCodeAt(end)) ||
        isDigit(sql.charCodeAt(end)) ||
        sql.charCodeAt(end) === 36)
    ) {
      end++;
    }
    return [end, "word"];
  }
  if (ch === 36 && i + 1 < sql.length && isDigit(sql.charCodeAt(i + 1))) {
    // $1, $2, ...
    let end = i + 2;
    while (end < sql.length && isDigit(sql.charCodeAt(end))) end++;
    return [end, "parameter"];
  }
  if (ch === 36) {
    const end = dollarQuoteEnd(sql, i);
    if (end > i) return [end, "literal"];
  }
  return [i + 1, "other"];
}

function isWordStart(code: number): boolean {
  return code === 95 || (code >= 97 && code <= 122) || (code >= 65 && code <= 90) || code >= 128;
}

function isDigit(code: number): boolean {
  return code >= 48 && code <= 57;
}

function quoteEnd(sql: string, i: number, quote: number, escapes: boolean): number {
  while (i < sql.length) {
    const code = sql.charCodeAt(i);
    if (escapes && code === 92 && i + 1 < sql.length) {
      i += 2;
    } else if (code === quote) {
      i++;
      if (i === sql.length || sql.charCodeAt(i) !== quote) return i;
      i++;
    } else {
      i++;
    }
  }
  return i;
}

function dollarQuoteEnd(sql: string, start: number): number {
  let end = start + 1;
  if (end < sql.length && isWordStart(sql.charCodeAt(end))) {
    end++;
    while (end < sql.length && (isWordStart(sql.charCodeAt(end)) || isDigit(sql.charCodeAt(end)))) {
      end++;
    }
  }
  if (end === sql.length || sql.charCodeAt(end) !== 36) return start;
  const delimiter = sql.slice(start, end + 1);
  const closing = sql.indexOf(delimiter, end + 1);
  if (closing >= 0) return closing + delimiter.length;
  return sql.length;
}

function blockCommentEnd(sql: string, i: number): number {
  let depth = 1;
  while (i < sql.length) {
    if (sql.charCodeAt(i) === 47 && sql.charCodeAt(i + 1) === 42) {
      depth++;
      i += 2;
    } else if (sql.charCodeAt(i) === 42 && sql.charCodeAt(i + 1) === 47) {
      depth--;
      i += 2;
      if (depth === 0) return i;
    } else {
      i++;
    }
  }
  return i;
}

/**
 * Formats PostgreSQL SQL at token boundaries without altering text inside literals,
 * quoted identifiers, or comments.
 */
export function formatSql(sql: string): string {
  return formatSqlIndented(sql, "");
}

/**
 * Formats PostgreSQL SQL with a fixed line prefix at every generated line.
 */
export function formatSqlIndented(sql: string, indent: string): string {
  const parts: string[] = [];
  let end = 0;
  let depth = 0;
  let prev = "";
  let afterLineComment = false;
  const subquery = new Set<number>();

  for (const token of scanSqlTokens(sql)) {
    const text = sql.slice(token.start, token.end);
    const gap = sql.slice(end, token.start);
    let line = afterLineComment || gap.includes("\n") || gap.includes("\r");
    afterLineComment = token.kind === "comment" && text.startsWith("--");
    if (token.kind === "comment") {
      line = true;
      if (prev === "(") subquery.add(depth);
    }
    if (token.kind === "word") {
      switch (text) {
        case "SELECT":
        case "WITH":
          line = line || (token.start !== 0 && (gap !== "" || prev === "("));
          if (prev === "(") subquery.add(depth);
          break;
        case "JOIN":
          line = line || (gap !== "" && prev !== "CROSS" && prev !== "LEFT" && prev !== "INNER");
          break;
        case "CROSS":
        case "LEFT":
        case "INNER":
        case "FROM":
        case "WHERE":
        case "AND":
        case "OR":
        case "UNION":
        case "HAVING":
        case "LIMIT":
        case "OFFSET":
          line = line || gap !== "";
          break;
      }
    }
    if (text === ")") {
      line = line || subquery.has(depth);
      subquery.delete(depth);
      depth--;
    }
    if (end === 0) {
      parts.push(indent);
    } else if (line) {
      parts.push("\n", indent, "  ".repeat(Math.max(0, depth)));
    } else if (gap !== "") {
      parts.push(" ");
    }
    parts.push(text);
    if (text === "(") depth++;
    end = token.end;
    if (token.kind !== "comment") prev = text;
  }
  parts.push("\n");
  return parts.join("");
}
