import { scanTemplateSqlTokens } from "@useverdict/postgres/compile";
import {
  isToken,
  parseTemplateCall,
  templatePosition,
  tokenIdentifier,
  tokenizeTemplate,
} from "./template.js";
import type { TemplateCall, TemplateToken } from "./template.js";

/** Severity override for one host-SQL composition lint diagnostic. */
export type SqlLintSeverity = "error" | "warn" | "off";

/** All 7 host-SQL composition safety diagnostic codes. */
export type SqlLintCode =
  | "unparenthesized-or-guard"
  | "outer-join-on-primary-entity"
  | "self-authorizing-actor-column"
  | "partial-upsert-guard"
  | "outer-join-missing-correlated"
  | "negated-authorization-filter"
  | "unguarded-projection-only";

/** Source-located host-SQL composition lint diagnostic. */
export interface SqlLintDiagnostic extends Error {
  readonly code: SqlLintCode;
  readonly severity: "error" | "warn";
  readonly file: string;
  readonly line: number;
  readonly column: number;
}

class SqlLintDiagnosticError extends Error implements SqlLintDiagnostic {
  readonly code: SqlLintCode;
  readonly severity: "error" | "warn";
  readonly file: string;
  readonly line: number;
  readonly column: number;

  constructor(
    code: SqlLintCode,
    severity: "error" | "warn",
    file: string,
    line: number,
    column: number,
    ruleMessage: string,
  ) {
    super(
      `${file}:${line}:${column}: ${severity} [${code}]: ${ruleMessage} (suppress with -- verdict-sql: allow(${code}))`,
    );
    this.name = "SqlLintDiagnostic";
    this.code = code;
    this.severity = severity;
    this.file = file;
    this.line = line;
    this.column = column;
  }
}

type LintRule = {
  readonly severity: "error" | "warn";
  readonly message: string;
};

const LINT_RULES: Readonly<Record<SqlLintCode, LintRule>> = {
  "unparenthesized-or-guard": {
    severity: "error",
    message:
      "OR can bypass the authorization filter; parenthesize business conditions so authorization applies to every row",
  },
  "outer-join-on-primary-entity": {
    severity: "error",
    message:
      "authorization in this outer JOIN ON cannot filter rows on the preserved side; move the guard to WHERE",
  },
  "self-authorizing-actor-column": {
    severity: "error",
    message:
      "actor and resource refer to columns of the same row; bind the requesting actor or use distinct relations",
  },
  "partial-upsert-guard": {
    severity: "error",
    message:
      "ON CONFLICT DO UPDATE WHERE guards only the update path; authorize the inserted source too",
  },
  "outer-join-missing-correlated": {
    severity: "warn",
    message: "authorization of the nullable joined row should specify correlated => true",
  },
  "negated-authorization-filter": {
    severity: "warn",
    message: "negated authorization selects rows the actor cannot access",
  },
  "unguarded-projection-only": {
    severity: "warn",
    message: "projecting authorization does not filter rows; add an authorization row filter",
  },
};

const SUPPRESSION_RE = /^--\s*verdict-sql:\s*allow\(([a-z-]+)\)/;

/** Validates user-supplied `lint` severity overrides. */
export function validateLintOverrides(
  overrides: Readonly<Record<string, SqlLintSeverity>> | undefined,
): void {
  if (!overrides) return;
  for (const code of Object.keys(overrides).sort()) {
    if (!(code in LINT_RULES)) {
      throw new Error(`sql.lint: unknown diagnostic ${JSON.stringify(code)}`);
    }
    const severity = overrides[code];
    if (severity !== "error" && severity !== "warn" && severity !== "off") {
      throw new Error(`sql.lint.${code}: expected error, warn, or off`);
    }
  }
}

/**
 * Lints host SQL statements for authorization composition hazards, honoring
 * `-- verdict-sql: allow(<code>)` suppressions and severity overrides.
 */
export function lintTemplate(
  filename: string,
  sql: string,
  options: {
    readonly lint?: Readonly<Record<string, SqlLintSeverity>>;
    readonly allowWarnings?: boolean;
    readonly onWarning?: (warning: SqlLintDiagnostic) => void;
  },
): void {
  const tokens = tokenizeTemplate(sql);
  const failures: SqlLintDiagnostic[] = [];
  let previousEnd = 0;

  for (let start = 0; start < tokens.length; ) {
    let end = start;
    while (end < tokens.length && !isToken(tokens[end], ";")) end++;
    if (end === start) {
      previousEnd = tokens[end].end;
      start++;
      continue;
    }

    const scanner = new LintScanner(tokens.slice(start, end));
    const calls = scanner.calls();
    for (const c of calls) {
      const report = (code: SqlLintCode): void => {
        const rule = LINT_RULES[code];
        const severity: SqlLintSeverity = options.lint?.[code] ?? rule.severity;
        const callOffset = tokens[start + c.start].start;
        if (severity === "off" || isLintSuppressed(sql.slice(previousEnd, callOffset), code)) {
          return;
        }
        const pos = templatePosition(filename, sql, callOffset);
        const diagnostic = new SqlLintDiagnosticError(
          code,
          severity,
          pos.file,
          pos.line,
          pos.column,
          rule.message,
        );
        if (severity === "warn" && options.allowWarnings) {
          options.onWarning?.(diagnostic);
          return;
        }
        failures.push(diagnostic);
      };

      if (
        c.call.actor.column &&
        c.call.resource.column &&
        c.call.actor.qualifier === c.call.resource.qualifier
      ) {
        report("self-authorizing-actor-column");
      }
      if (c.or) {
        report("unparenthesized-or-guard");
      }
      if (c.negated) {
        report("negated-authorization-filter");
      }
      if (c.call.operation !== "is_authorized") continue;

      if (
        c.clause.kind === "on" &&
        c.clause.join !== "" &&
        c.clause.join !== "inner" &&
        c.call.resource.column
      ) {
        const joined = c.call.resource.qualifier === c.clause.alias;
        if (
          c.clause.join === "full" ||
          (c.clause.join === "left" && !joined) ||
          (c.clause.join === "right" && joined)
        ) {
          report("outer-join-on-primary-entity");
        } else if (
          !c.call.named.some(
            (n) => n.name === "correlated" && !n.explicitGlobal && n.value.expr === "true",
          )
        ) {
          report("outer-join-missing-correlated");
        }
      }
      if (c.clause.kind === "conflict-where" && !scanner.isGuarded(c.scope, new Set())) {
        report("partial-upsert-guard");
      }
      if (c.clause.kind === "select" && !scanner.isGuarded(c.scope, new Set())) {
        report("unguarded-projection-only");
      }
    }

    if (end < tokens.length) previousEnd = tokens[end].end;
    start = end + 1;
  }

  if (failures.length === 1) throw failures[0];
  if (failures.length > 1) {
    throw new Error(failures.map((f) => f.message).join("\n"));
  }
}

function isLintSuppressed(sql: string, code: SqlLintCode): boolean {
  for (const token of scanTemplateSqlTokens(sql)) {
    if (token.kind !== "comment") continue;
    const match = SUPPRESSION_RE.exec(sql.slice(token.start, token.end));
    if (match && match[1] === code) return true;
  }
  return false;
}

interface LintClause {
  start: number;
  end: number;
  kind: string;
  join: string;
  alias: string;
}

interface LintScope {
  readonly start: number;
  readonly end: number;
  readonly parent: LintScope | null;
  readonly clauses: LintClause[];
  readonly sources: string[];
  readonly derived: LintScope[];
  guarded: boolean;
  insert: boolean;
}

interface LintCall {
  readonly start: number;
  readonly end: number;
  readonly call: TemplateCall;
  readonly scope: LintScope;
  clause: LintClause;
  or: boolean;
  negated: boolean;
}

const RELATION_STOP_WORDS = new Set([
  "",
  "where",
  "on",
  "join",
  "left",
  "right",
  "full",
  "inner",
  "cross",
  "group",
  "order",
  "limit",
  "having",
  "returning",
  "union",
  "using",
  "offset",
  "fetch",
]);

class LintScanner {
  private readonly close: number[];
  private readonly parent: number[];
  private readonly scopes: LintScope[] = [];
  private readonly ctes = new Map<LintScope, Map<string, LintScope>>();

  constructor(private readonly tokens: readonly TemplateToken[]) {
    this.close = Array.from({ length: tokens.length }, () => tokens.length);
    this.parent = Array.from({ length: tokens.length }, () => -1);
    let open = -1;
    for (let i = 0; i < tokens.length; i++) {
      this.parent[i] = open;
      if (isToken(tokens[i], "(")) {
        open = i;
      } else if (isToken(tokens[i], ")") && open >= 0) {
        this.close[open] = i;
        open = this.parent[open];
      }
    }

    const root: LintScope = {
      start: 0,
      end: tokens.length,
      parent: null,
      clauses: [],
      sources: [],
      derived: [],
      guarded: false,
      insert: false,
    };
    this.scopes.push(root);

    for (let i = 0; i < tokens.length; i++) {
      if (!isToken(tokens[i], "(")) continue;
      const nextWord = this.word(i + 1);
      if (
        nextWord === "select" ||
        nextWord === "with" ||
        nextWord === "insert" ||
        nextWord === "update" ||
        nextWord === "delete" ||
        nextWord === "values"
      ) {
        const parentScope = this.scopeAt(i);
        const scope: LintScope = {
          start: i + 1,
          end: this.close[i],
          parent: parentScope,
          clauses: [],
          sources: [],
          derived: [],
          guarded: false,
          insert: false,
        };
        this.scopes.push(scope);

        // A CTE name precedes AS, optionally with a column list or MATERIALIZED modifier.
        let j = i - 1;
        if (this.word(j) === "materialized") {
          j--;
          if (this.word(j) === "not") j--;
        }
        if (this.word(j) === "as") {
          j--;
          if (j >= 0 && isToken(tokens[j], ")")) {
            j = this.parent[j] - 1;
          }
          if (j >= 0) {
            let map = this.ctes.get(parentScope);
            if (!map) {
              map = new Map();
              this.ctes.set(parentScope, map);
            }
            map.set(tokenIdentifier(tokens[j]), scope);
          }
        }
      }
    }

    for (const scope of this.scopes) {
      this.classify(scope);
    }
  }

  private word(i: number): string {
    if (i < 0 || i >= this.tokens.length || this.tokens[i].kind !== "word") return "";
    return tokenIdentifier(this.tokens[i]);
  }

  private scopeAt(i: number): LintScope {
    for (let j = this.scopes.length - 1; j >= 0; j--) {
      const scope = this.scopes[j];
      if (i >= scope.start && i < scope.end) return scope;
    }
    return this.scopes[0];
  }

  private classify(scope: LintScope): void {
    let clause: LintClause = {
      start: scope.start,
      end: scope.end,
      kind: "",
      join: "",
      alias: "",
    };
    let join = "";
    let alias = "";
    let conflict = false;
    let conflictUpdate = false;

    const setClause = (i: number, kind: string): void => {
      clause.end = i;
      scope.clauses.push(clause);
      clause = { start: i, end: scope.end, kind, join, alias };
    };

    for (let i = scope.start; i < scope.end; i++) {
      if (isToken(this.tokens[i], "(")) {
        i = this.close[i];
        continue;
      }
      const w = this.word(i);
      switch (w) {
        case "insert":
          scope.insert = true;
          break;
        case "select":
          setClause(i, "select");
          break;
        case "do":
          if (conflict && this.word(i + 1) === "update") conflictUpdate = true;
          break;
        case "from":
        case "join": {
          if (w === "from" && this.word(i - 1) === "distinct") continue;
          if (w === "join") {
            let j = i - 1;
            if (this.word(j) === "outer") j--;
            const kind = this.word(j);
            join = kind === "left" || kind === "right" || kind === "full" ? kind : "inner";
          } else {
            join = "";
          }
          const [name, a] = this.relation(i + 1);
          alias = a;
          if (!conflict && (join === "" || join === "inner")) {
            if (name) scope.sources.push(name);
            let relationStart = i + 1;
            if (this.word(relationStart) === "lateral") relationStart++;
            for (const child of this.scopes) {
              if (
                child.parent === scope &&
                child.start === relationStart + 1 &&
                isToken(this.tokens[relationStart], "(")
              ) {
                scope.derived.push(child);
              }
            }
          }
          setClause(i, w);
          break;
        }
        case "on":
          if (scope.insert && this.word(i + 1) === "conflict") {
            conflict = true;
            setClause(i, "conflict");
          } else {
            setClause(i, "on");
          }
          break;
        case "where":
          if (conflictUpdate) setClause(i, "conflict-where");
          else if (conflict) setClause(i, "conflict");
          else setClause(i, "where");
          break;
        case "group":
        case "having":
        case "order":
        case "limit":
        case "offset":
        case "returning":
        case "union":
        case "intersect":
        case "except":
        case "window":
        case "fetch":
        case "set":
        case "values":
          setClause(i, w);
          break;
      }
    }
    scope.clauses.push(clause);
  }

  private relation(start: number): [string, string] {
    let i = start;
    if (this.word(i) === "lateral" || this.word(i) === "only") i++;
    if (i >= this.tokens.length) return ["", ""];
    let name = tokenIdentifier(this.tokens[i]);
    let alias = name;
    if (isToken(this.tokens[i], "(")) {
      i = this.close[i];
    } else {
      while (i + 2 < this.tokens.length && isToken(this.tokens[i + 1], ".")) {
        i += 2;
        alias = tokenIdentifier(this.tokens[i]);
        name = "";
      }
      if (i + 1 < this.tokens.length && isToken(this.tokens[i + 1], "(")) {
        i = this.close[i + 1];
        name = "";
      }
    }
    i++;
    if (this.word(i) === "as") {
      i++;
      if (i < this.tokens.length) return [name, tokenIdentifier(this.tokens[i])];
    }
    if (i < this.tokens.length) {
      const w = this.word(i);
      if (!RELATION_STOP_WORDS.has(w)) return [name, tokenIdentifier(this.tokens[i])];
      if (this.tokens[i].kind === "identifier") return [name, tokenIdentifier(this.tokens[i])];
    }
    return [name, alias];
  }

  calls(): LintCall[] {
    const calls: LintCall[] = [];
    for (let i = 0; i + 3 < this.tokens.length; i++) {
      if (
        (i > 0 && isToken(this.tokens[i - 1], ".")) ||
        tokenIdentifier(this.tokens[i]) !== "verdict" ||
        !isToken(this.tokens[i + 1], ".") ||
        !isToken(this.tokens[i + 3], "(")
      ) {
        continue;
      }
      let parsed: { call: TemplateCall; close: number };
      try {
        parsed = parseTemplateCall(tokenIdentifier(this.tokens[i + 2]), this.tokens.slice(i + 4));
      } catch {
        continue;
      }
      const scope = this.scopeAt(i);
      const entry: LintCall = {
        start: i,
        end: i + 4 + parsed.close,
        call: parsed.call,
        scope,
        clause: { start: scope.start, end: scope.end, kind: "", join: "", alias: "" },
        or: false,
        negated: false,
      };
      for (const clause of scope.clauses) {
        if (i >= clause.start && i < clause.end) {
          entry.clause = clause;
          break;
        }
      }
      const filter =
        entry.clause.kind === "where" ||
        entry.clause.kind === "on" ||
        entry.clause.kind === "conflict-where";
      if (filter) {
        const [or, negated] = this.booleanSpine(entry);
        entry.or = or;
        entry.negated = negated;
      }
      if (
        (entry.clause.kind === "where" ||
          (entry.clause.kind === "on" && entry.clause.join === "inner") ||
          (entry.clause.kind === "join" &&
            entry.clause.join === "inner" &&
            (parsed.call.operation === "authorized_ids" ||
              parsed.call.operation === "filter_ids"))) &&
        !entry.or &&
        !entry.negated
      ) {
        scope.guarded = true;
      }
      calls.push(entry);
      i = entry.end;
    }
    return calls;
  }

  private booleanSpine(c: LintCall): [boolean, boolean] {
    let foundOr = false;
    let negated = false;
    let first = c.start;
    let last = c.end;
    for (;;) {
      const open = this.parent[first];
      let lo = c.clause.start + 1;
      let hi = c.clause.end;
      if (open >= lo) {
        lo = open + 1;
        hi = this.close[open];
      }
      for (let i = lo; i < hi; i++) {
        if (i === first) {
          i = last;
          continue;
        }
        if (isToken(this.tokens[i], "(")) {
          i = this.close[i];
          continue;
        }
        if (this.word(i) === "or") foundOr = true;
      }
      if (
        ((c.call.operation === "authorized_ids" || c.call.operation === "filter_ids") &&
          this.word(first - 1) === "in" &&
          this.word(first - 2) === "not") ||
        this.word(first - 1) === "not" ||
        (last + 2 < hi && isToken(this.tokens[last + 1], "=") && this.word(last + 2) === "false") ||
        (this.word(last + 1) === "is" && this.word(last + 2) === "false")
      ) {
        negated = true;
      }
      if (open < c.clause.start + 1) break;
      first = open;
      last = this.close[open];
    }
    return [foundOr, negated];
  }

  isGuarded(scope: LintScope | null, seen: Set<LintScope>): boolean {
    if (!scope || seen.has(scope)) return false;
    seen.add(scope);
    if (scope.guarded) return true;
    for (const child of scope.derived) {
      if (this.isGuarded(child, seen)) return true;
    }
    for (const name of scope.sources) {
      for (let owner: LintScope | null = scope; owner !== null; owner = owner.parent) {
        const cte = this.ctes.get(owner)?.get(name);
        if (cte) {
          if (this.isGuarded(cte, seen)) return true;
          break;
        }
      }
    }
    return false;
  }
}
