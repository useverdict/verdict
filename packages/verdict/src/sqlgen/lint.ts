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

/** All 8 host-SQL composition safety diagnostic codes. */
export type SqlLintCode =
  | "unparenthesized-or-guard"
  | "outer-join-on-primary-entity"
  | "self-authorizing-actor-column"
  | "partial-upsert-guard"
  | "outer-join-missing-correlated"
  | "negated-authorization-filter"
  | "unguarded-projection-only"
  | "self-table-in-locking-query";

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
  "self-table-in-locking-query": {
    severity: "warn",
    message:
      'Verdict reads the locked table again and may see stale data after a lock wait. Add @primary_key("<col>") to the @table declaration if the resource column is its primary key. Otherwise, lock the row first and check authorization in a second READ COMMITTED statement, or use REPEATABLE READ',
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
  analysis: TemplateAnalysis,
  options: {
    readonly lint?: Readonly<Record<string, SqlLintSeverity>>;
    readonly allowWarnings?: boolean;
    readonly onWarning?: (warning: SqlLintDiagnostic) => void;
  },
): void {
  const failures: SqlLintDiagnostic[] = [];
  for (const [callOffset, { scanner, call: c, previousEnd, fragment, binding }] of analysis) {
    const report = (code: SqlLintCode): void => {
      const rule = LINT_RULES[code];
      const severity: SqlLintSeverity = options.lint?.[code] ?? rule.severity;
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

    if (fragment && scanner.readsLockedTable(fragment)) report("self-table-in-locking-query");

    const resourceAlias = c.call.resource.qualifier || binding.relation?.alias;
    if (c.call.actor.column && c.call.resource.column && c.call.actor.qualifier === resourceAlias) {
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
      const joined = resourceAlias === c.clause.alias;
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
  readonly guardSources: LintScope[];
  isCte?: boolean;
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

const FROM_END = new Set([
  "where",
  "group",
  "order",
  "limit",
  "having",
  "returning",
  "union",
  "offset",
  "fetch",
  "for",
  "set",
  "window",
  "intersect",
  "except",
  "values",
]);
const RELATION_STOP_WORDS = new Set([
  ...FROM_END,
  "",
  "on",
  "join",
  "left",
  "right",
  "full",
  "inner",
  "cross",
  "using",
  "tablesample",
]);

type Relation = {
  schema: string;
  table: string;
  alias: string;
  derived?: LintScope;
  cte?: LintScope;
  members?: Relation[];
  renamed?: boolean;
};

// An alias hides the names inside a join, but the lock still reaches its members.
function visible(relation: Relation): Relation[] {
  return relation.members && !relation.alias ? relation.members.flatMap(visible) : [relation];
}
type HostBinding = { relation?: Relation; ambiguous: boolean };

type TemplateAnalysis = Map<
  number,
  {
    scanner: LintScanner;
    call: LintCall;
    previousEnd: number;
    binding: HostBinding;
    fragment?: string;
  }
>;

/** Resolve host references once, retaining the original call spans for post-expansion lint. */
export function analyzeTemplate(sql: string): TemplateAnalysis {
  const tokens = tokenizeTemplate(sql);
  const analysis: TemplateAnalysis = new Map();
  let previousEnd = 0;
  for (let start = 0; start < tokens.length; ) {
    let end = start;
    while (end < tokens.length && !isToken(tokens[end], ";")) end++;
    const scanner = new LintScanner(tokens.slice(start, end));
    for (const call of scanner.calls()) {
      analysis.set(tokens[start + call.start].start, {
        scanner,
        call,
        previousEnd,
        binding: scanner.binding(call),
      });
    }
    if (end < tokens.length) previousEnd = tokens[end].end;
    start = end + 1;
  }
  return analysis;
}

class LintScanner {
  private readonly relations = new Map<LintScope, Relation[]>();
  private readonly locked: Relation[] = [];
  private readonly unsafe = new Set<LintScope>();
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
      guardSources: [],
      guarded: false,
      insert: false,
    };
    this.scopes.push(root);

    for (let i = 0; i < tokens.length; i++) {
      if (!isToken(tokens[i], "(")) continue;
      const nextWord = this.word(i + 1);
      // A CTE name precedes AS, optionally with a column list or MATERIALIZED
      // modifier. Its name shadows a table regardless of the body syntax.
      let j = i - 1;
      if (this.word(j) === "materialized") {
        j--;
        if (this.word(j) === "not") j--;
      }
      const isCte = this.word(j) === "as";
      if (
        isCte ||
        nextWord === "table" ||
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
          guardSources: [],
          guarded: false,
          insert: false,
        };
        this.scopes.push(scope);

        if (isCte) {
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
            scope.isCte = true;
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
    const relations: Relation[] = [];
    this.relations.set(scope, relations);
    let inFrom = false;
    let mutation = "";
    let selected = false;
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
      if (inFrom && isToken(this.tokens[i], ",")) {
        relations.push(...visible(this.relation(scope, i + 1)));
      }
      if (FROM_END.has(w)) inFrom = false;
      switch (w) {
        case "update":
        case "delete":
          if (this.word(i - 1) === "for" || this.word(i - 1) === "key" || this.word(i - 1) === "do")
            break;
          mutation = w;
          if (w === "update") {
            const target = this.relation(scope, i + 1, true);
            relations.push(target);
            this.locked.push(target);
          }
          break;
        case "using":
          if (mutation === "delete" && !isToken(this.tokens[i + 1], "(")) {
            inFrom = true;
            relations.push(...visible(this.relation(scope, i + 1)));
          }
          break;
        case "for": {
          let j = i + 1;
          if (this.word(j) === "no") j++;
          if (this.word(j) === "key") j++;
          if (!["update", "share"].includes(this.word(j))) break;
          if (this.word(j + 1) !== "of") this.locked.push(...relations);
          else {
            j += 2;
            while (j < scope.end) {
              const name = tokenIdentifier(this.tokens[j]);
              this.locked.push(...relations.filter((r) => r.alias === name));
              if (!isToken(this.tokens[j + 1], ",")) break;
              j += 2;
            }
          }
          break;
        }
        case "insert":
          scope.insert = true;
          break;
        case "select":
          if (selected || scope.insert) this.unsafe.add(scope);
          selected = true;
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
          const target = w === "from" && mutation === "delete" && !relations.length;
          const relation = this.relation(scope, i + 1, target);
          relations.push(...visible(relation));
          if (target) this.locked.push(relation);
          inFrom = true;
          alias = relation.alias;
          if (!conflict && (join === "" || join === "inner")) {
            const child = relation.derived ?? relation.cte;
            if (child) scope.guardSources.push(child);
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
        case "table":
          if (i === scope.start) relations.push(this.relation(scope, i + 1));
          break;
        case "union":
        case "intersect":
        case "except":
          // Even a single SELECT can share this scope with VALUES or TABLE.
          this.unsafe.add(scope);
          setClause(i, w);
          break;
        case "group":
        case "having":
        case "order":
        case "limit":
        case "offset":
        case "returning":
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

  private relation(scope: LintScope, start: number, target = false): Relation {
    let i = start;
    const only = this.word(i) === "only";
    if (only || this.word(i) === "lateral") i++;
    const wrapped = only && isToken(this.tokens[i], "(");
    if (wrapped) i++;
    const first = tokenIdentifier(this.tokens[i]);
    const qualified = isToken(this.tokens[i + 1], ".");
    const schema = qualified ? first : "";
    let table = qualified ? tokenIdentifier(this.tokens[i + 2]) : first;
    if (qualified) i += 2;
    let derived: LintScope | undefined;
    let cte: LintScope | undefined;
    let members: Relation[] | undefined;
    if (isToken(this.tokens[i], "(")) {
      derived = this.scopes.find((child) => child.parent === scope && child.start === i + 1);
      if (!derived) {
        members = [this.relation(scope, i + 1)];
        for (let j = i + 1; j < this.close[i]; j++) {
          if (isToken(this.tokens[j], "(")) j = this.close[j];
          else if (this.word(j) === "join") members.push(this.relation(scope, j + 1));
        }
      }
      i = this.close[i];
    } else if (isToken(this.tokens[i + 1], "(")) {
      // A table function can have the same name as a mapped table.
      i = this.close[i + 1];
      table = "";
    } else if (isToken(this.tokens[i + 1], ".") || isToken(this.tokens[i + 1], "*")) {
      table = "";
    }
    let alias = table;
    let renamed = false;
    i += wrapped ? 2 : 1;
    if (this.word(i) === "as") i++;
    if (this.tokens[i]?.kind === "identifier" || !RELATION_STOP_WORDS.has(this.word(i))) {
      alias = tokenIdentifier(this.tokens[i]);
      renamed = isToken(this.tokens[i + 1], "(");
    }
    if (!target && !schema && table) {
      for (let owner: LintScope | null = scope; owner; owner = owner.parent) {
        cte = this.ctes.get(owner)?.get(table);
        if (cte) {
          table = "";
          break;
        }
      }
    }
    return { schema, table, alias, derived, cte, members, renamed };
  }

  binding(call: LintCall): HostBinding {
    const { qualifier, columnName, schema } = call.call.resource;
    if (!columnName) return { ambiguous: false };
    let resolved: Relation | undefined;
    for (let scope: LintScope | null = call.scope; scope; scope = scope.parent) {
      const sources = this.relations.get(scope) ?? [];
      if (this.unsafe.has(scope)) return { ambiguous: !qualifier };
      if (!qualifier) {
        // A missing local column can resolve to an enclosing query. Without
        // column catalogs even one local source cannot prove ownership.
        if (scope !== call.scope && sources.length) return { ambiguous: true };
        if (scope === call.scope) {
          if (sources.length !== 1 || !sources[0].table || sources[0].renamed)
            return { ambiguous: true };
          resolved = sources[0];
        }
      } else {
        const matches = sources.filter((r) => r.alias === qualifier);
        if (matches.length) {
          if (matches.length === 1) resolved = matches[0];
          break;
        }
      }
      if (scope.isCte) break;
    }
    if (
      !resolved?.table ||
      resolved.renamed ||
      (schema && (resolved.schema !== schema || resolved.table !== qualifier))
    )
      return { ambiguous: false };
    return { relation: resolved, ambiguous: false };
  }

  readsLockedTable(fragment: string): boolean {
    if (!this.locked.length) return false;
    const targets = new Set<Relation>();
    const visit = (target: Relation) => {
      if (targets.has(target)) return;
      targets.add(target);
      for (const member of target.members ?? []) visit(member);
      // A WITH query's own locking clauses are collected during classification.
      // Only derived queries inherit a lock from their enclosing SELECT.
      if (target.derived) {
        for (const source of this.relations.get(target.derived) ?? []) visit(source);
      }
    };
    for (const target of this.locked) visit(target);
    const locked = [...targets];
    const expanded = new LintScanner(tokenizeTemplate(fragment));
    for (const sources of expanded.relations.values()) {
      for (const source of sources) {
        if (
          source.table &&
          locked.some(
            (target) =>
              target.table === source.table &&
              (!target.schema || !source.schema || target.schema === source.schema),
          )
        )
          return true;
      }
    }
    return false;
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
    for (const child of scope.guardSources) {
      if (this.isGuarded(child, seen)) return true;
    }
    return false;
  }
}
