import { parseProgram } from "@useverdict/language";
import type {
  BodyNode,
  ConstantNode,
  IdentityNode,
  PredicateNode,
  ProgramNode,
  TermNode,
  VerifyStatement,
  WhereNode,
} from "@useverdict/language";

const key = (p: PredicateNode) => p.name + "_" + p.args.length;
const symbol = (s: string) => "|" + s.replaceAll("|", "_") + "|";
const predicateSymbol = (s: string) => symbol("predicate_" + s);
const sort = (s: string) =>
  ({ int: "Int", string: "String", boolean: "Bool" })[s] ?? symbol("type_" + s);
const and = (items: string[]) => (items.length ? "(and " + items.join(" ") + ")" : "true");
const or = (items: string[]) => (items.length ? "(or " + items.join(" ") + ")" : "false");
export const variable = (t: TermNode) =>
  t.kind === "variable" ? t.name : t.kind === "qualified-variable" ? t.variable.name : undefined;
export function predicates(body: BodyNode | undefined): PredicateNode[] {
  if (!body) return [];
  if (body.kind === "predicate") return [body];
  if (body.kind === "not") return predicates(body.operand);
  if (body.kind === "and" || body.kind === "or") return body.operands.flatMap(predicates);
  return [];
}
function terms(body: BodyNode | undefined): TermNode[] {
  if (!body) return [];
  if (body.kind === "comparison") return [body.left, body.right];
  if (body.kind === "predicate") return body.args;
  if (body.kind === "not") return terms(body.operand);
  return body.operands.flatMap(terms);
}
/** Eliminate adjacent negations before assigning variable scopes. */
function normalizeNegation(body: BodyNode): BodyNode {
  if (body.kind === "not") {
    const operand = normalizeNegation(body.operand);
    return operand.kind === "not" ? operand.operand : { ...body, operand };
  }
  if (body.kind === "and" || body.kind === "or")
    return { ...body, operands: body.operands.map(normalizeNegation) };
  return body;
}

function normalizeStatement(statement: VerifyStatement): VerifyStatement {
  return {
    ...statement,
    constraint: normalizeNegation(statement.constraint),
    body: statement.body && normalizeNegation(statement.body),
  };
}

// Bind variables introduced only inside a negation within that negation.
function scopeNegations(
  body: BodyNode | undefined,
  constraint: BodyNode,
  vars: Map<string, string>,
) {
  const localNegations = new Map<BodyNode, Map<string, string>>();
  const positiveVariables = (body: BodyNode | undefined): string[] => {
    if (!body || body.kind === "not") return [];
    if (body.kind === "and" || body.kind === "or") return body.operands.flatMap(positiveVariables);
    return terms(body)
      .map(variable)
      .filter((v): v is string => v !== undefined);
  };
  const scope = (body: BodyNode | undefined, bound: Set<string>) => {
    if (!body) return;
    if (body.kind === "not") {
      const locals = new Map<string, string>();
      for (const term of terms(body.operand)) {
        const v = variable(term);
        if (v && !bound.has(v) && vars.has(v)) locals.set(v, vars.get(v)!);
      }
      localNegations.set(body, locals);
      scope(body.operand, new Set([...bound, ...locals.keys()]));
    } else if (body.kind === "and" || body.kind === "or") {
      for (const operand of body.operands) scope(operand, bound);
    }
  };
  const bound = new Set([...terms(constraint).map(variable), ...positiveVariables(body)]);
  scope(body, new Set([...bound].filter((v): v is string => v !== undefined)));
  for (const locals of localNegations.values()) {
    for (const name of locals.keys()) vars.delete(name);
  }
  return localNegations;
}

export interface LoweringOptions {
  /** Map from a namespaced derived-predicate key to the shared declared base-relation key it includes, used when lowering two programs side by side in one session. */
  relations?: ReadonlyMap<string, string>;
}

export class Lowering {
  signatures = new Map<string, (string | undefined)[]>();
  declarations = new Map<string, string>();
  base = new Set<string>();
  identities = new Map<string, Set<string>>();
  recursive = false;
  private usedBases = new Set<string>();
  private clauseChecks = new Map<number, string>();
  private runtimeNames = new Set<string>();
  private relations: Map<string, string>;
  constructor(
    private program: ProgramNode,
    private depth: number,
    options: LoweringOptions = {},
  ) {
    this.relations = new Map(options.relations ?? []);
    this.program = {
      ...program,
      clauses: program.clauses.map((c) => ({
        ...c,
        body: c.body && normalizeNegation(c.body),
      })),
    };
    program = this.program;
    for (const d of program.factDeclarations) {
      const k = d.name + "_" + d.types.length;
      this.signatures.set(
        k,
        d.types.map((t) =>
          t.kind === "identity" ? t.name : t.kind === "literal" ? this.type(t.term) : t.kind,
        ),
      );
      if (d.types.some((t) => t.kind === "literal"))
        throw Error("Literal-constrained declaration is unsupported: " + d.name);
      this.base.add(k);
    }
    for (const c of program.clauses) {
      if (!this.signatures.has(key(c.head)))
        this.signatures.set(
          key(c.head),
          c.head.args.map(() => undefined),
        );
    }
    for (const triple of this.authorizationTriples()) {
      const sig = this.signatures.get(triple[0]) ??
        this.signatures.get(triple[1]) ?? [undefined, "string", undefined];
      for (const k of triple) if (!this.signatures.has(k)) this.signatures.set(k, [...sig]);
    }
    for (let i = 0; i <= this.signatures.size; i++) {
      for (const c of program.clauses)
        this.variables([c.head, ...predicates(c.body)], terms(c.body), false);
      for (const triple of this.authorizationTriples())
        for (let j = 0; j < 3; j++) {
          const types = triple.map((k) => this.signatures.get(k)![j]);
          const t = types.find(Boolean);
          if (types.some((x) => x && x !== t)) throw Error("Mixed authorization argument types");
          for (const k of triple) this.signatures.get(k)![j] = t;
        }
    }
    // One-sided namespaced predicates: when two programs share one session, a
    // predicate derived on one side only still needs a signature on the other
    // side. If that side declares it, its namespaced key maps to the shared
    // declared relation (via `relations`) with the declared signature; otherwise
    // it lowers to the empty derived predicate `false` with the resolved
    // signature mirrored from the deriving side.
    for (const k of this.signatures.keys()) {
      const at = k.indexOf("@");
      const ns = k.slice(0, at);
      if (at < 0 || (ns !== "base" && ns !== "head")) continue;
      const mirror = (ns === "base" ? "head" : "base") + "@" + k.slice(at + 1);
      if (this.signatures.has(mirror)) continue;
      const shared = this.relations.get(mirror);
      const source =
        shared !== undefined && this.base.has(shared)
          ? this.signatures.get(shared)
          : this.signatures.get(k);
      if (source) this.signatures.set(mirror, [...source]);
    }
  }
  /**
   * The `allow`/`deny`/`authorize` signature triples that complete each other under
   * the authorization profile — one for the plain names and one per namespace
   * prefix (for example `base@allow_3`) when two programs share a single session.
   */
  private authorizationTriples(): string[][] {
    if (this.program.profile === "general") return [];
    const namespaces = new Set<string>([""]);
    for (const k of this.signatures.keys()) {
      const at = k.indexOf("@");
      if (at < 0) continue;
      const suffix = k.slice(at + 1);
      if (suffix === "allow_3" || suffix === "deny_3" || suffix === "authorize_3")
        namespaces.add(k.slice(0, at));
    }
    return [...namespaces].map((ns) =>
      ["allow_3", "deny_3", "authorize_3"].map((name) => (ns ? ns + "@" : "") + name),
    );
  }
  type(t: TermNode): string | undefined {
    switch (t.kind) {
      case "identity":
        return t.typeName;
      case "integer":
        return "int";
      case "string":
      case "boolean":
        return t.kind;
      case "qualified-variable":
        return t.qualifier;
      case "runtime": {
        const d = this.program.scalarDefinitions.find((d) => d.name === t.name);
        if (!d) throw Error("Undefined scalar " + t.name);
        return d.kind === "declare" ? d.type : this.type(d.value);
      }
      default:
        return undefined;
    }
  }
  variables(preds: PredicateNode[], extra: TermNode[], strict = true) {
    const vars = new Map<string, string>();
    const bind = (n: string, t: string) => {
      if (vars.has(n) && vars.get(n) !== t) throw Error("Conflicting types for " + n);
      vars.set(n, t);
    };
    for (const p of preds) {
      const sig = this.signatures.get(key(p));
      if (!sig) throw Error("Unknown predicate " + p.name);
      p.args.forEach((t, i) => {
        const type = this.type(t) ?? sig[i];
        const v = variable(t);
        if (type && v) bind(v, type);
        if (type && sig[i] && type !== sig[i]) throw Error("Mixed predicate types for " + p.name);
      });
    }
    for (const p of preds)
      p.args.forEach((t, i) => {
        const v = variable(t);
        const type = this.type(t) ?? (v ? vars.get(v) : undefined);
        const sig = this.signatures.get(key(p))!;
        if (type && sig[i] && type !== sig[i]) throw Error("Mixed predicate types for " + p.name);
        if (type) sig[i] = type;
        if (v && !vars.has(v) && strict) throw Error("Unresolved variable " + v);
      });
    for (const t of extra) {
      const v = variable(t);
      if (v && !vars.has(v) && strict) throw Error("Unresolved variable " + v);
    }
    return vars;
  }
  literals = new Map<string, string>();
  literal(value: string, type: string) {
    const name = symbol("literal_" + this.literals.size);
    this.declarations.set(name, type);
    this.literals.set(name, value);
    return value;
  }
  term(t: TermNode): string {
    const v = variable(t);
    if (v) return symbol("v_" + v);
    switch (t.kind) {
      case "identity": {
        const ids = this.identities.get(t.typeName) ?? new Set<string>();
        ids.add(t.id);
        this.identities.set(t.typeName, ids);
        const name = symbol("id_" + t.typeName + "_" + encodeURIComponent(t.id));
        this.declarations.set(name, sort(t.typeName));
        return name;
      }
      case "integer":
        return this.literal(
          t.value < 0 ? "(- " + String(t.value).slice(1) + ")" : String(t.value),
          "Int",
        );
      case "boolean":
        return String(t.value);
      case "string":
        return this.literal(
          '"' +
            Array.from(t.value, (character) => {
              const code = character.codePointAt(0)!;
              if (character === '"') return '""';
              if (character === "\\" || code < 32 || code > 126)
                return "\\u{" + code.toString(16) + "}";
              return character;
            }).join("") +
            '"',
          "String",
        );
      case "runtime": {
        const d = this.program.scalarDefinitions.find((d) => d.name === t.name)!;
        if (d.kind === "const") return this.term(d.value);
        this.runtimeNames.add(d.name);
        const name = symbol("runtime_" + d.name);
        this.declarations.set(name, sort(d.type));
        return name;
      }
      default:
        throw Error("Unsupported term " + t.kind);
    }
  }
  body(
    b: BodyNode,
    resolve: (k: string) => string,
    localNegations?: Map<BodyNode, Map<string, string>>,
    vars = new Map<string, string>(),
  ): string {
    switch (b.kind) {
      case "predicate":
        return "(" + resolve(key(b)) + " " + b.args.map((t) => this.term(t)).join(" ") + ")";
      case "not":
        return (
          "(not " +
          this.quantified(
            "exists",
            localNegations?.get(b) ?? new Map(),
            this.body(b.operand, resolve, localNegations, vars),
          ) +
          ")"
        );
      case "and":
        return and(b.operands.map((b) => this.body(b, resolve, localNegations, vars)));
      case "or":
        return or(b.operands.map((b) => this.body(b, resolve, localNegations, vars)));
      case "comparison": {
        const type =
          this.type(b.left) ??
          vars.get(variable(b.left) ?? "") ??
          this.type(b.right) ??
          vars.get(variable(b.right) ?? "");
        if (type === "string" && ["lt", "lte", "gt", "gte"].includes(b.operator)) {
          const reverse = b.operator === "gt" || b.operator === "gte";
          const op = b.operator === "lt" || b.operator === "gt" ? "str.<" : "str.<=";
          return (
            "(" +
            op +
            " " +
            this.term(reverse ? b.right : b.left) +
            " " +
            this.term(reverse ? b.left : b.right) +
            ")"
          );
        }
        const op = { eq: "=", neq: "distinct", lt: "<", lte: "<=", gt: ">", gte: ">=" }[b.operator];
        return "(" + op + " " + this.term(b.left) + " " + this.term(b.right) + ")";
      }
    }
  }
  bind(vars: Map<string, string>) {
    return [...vars].map(([v, t]) => "(" + symbol("v_" + v) + " " + sort(t) + ")").join(" ");
  }
  quantified(kind: string, vars: Map<string, string>, body: string) {
    const bounds = [...vars]
      .filter(([, type]) => type === "int")
      .map(([v]) => "(|verdict_int64| " + symbol("v_" + v) + ")");
    if (bounds.length)
      body = kind === "forall" ? "(=> " + and(bounds) + " " + body + ")" : and([...bounds, body]);
    return vars.size ? "(" + kind + " (" + this.bind(vars) + ") " + body + ")" : body;
  }
  build(
    statements: VerifyStatement[],
    assertion?: VerifyStatement,
    witness?: { facts: string[]; values: Record<string, string> },
    requireFixpoint = false,
  ) {
    statements = [...(this.program.assumptions ?? []), ...statements];
    statements = statements.map(normalizeStatement);
    if (assertion) assertion = normalizeStatement(assertion);
    for (const s of statements)
      this.variables(
        [...predicates(s.constraint), ...predicates(s.body)],
        [...terms(s.constraint), ...terms(s.body)],
      );
    if (this.program.profile !== "general") {
      for (const [allow, deny, authorize] of this.authorizationTriples())
        for (let j = 0; j < 3; j++) {
          const names = [allow, deny, authorize];
          const type = names.map((k) => this.signatures.get(k)![j]).find(Boolean);
          if (names.some((k) => this.signatures.get(k)![j] && this.signatures.get(k)![j] !== type))
            throw Error("Mixed authorization argument types");
          for (const k of names) this.signatures.get(k)![j] = type;
        }
    }
    const rules = new Map<string, typeof this.program.clauses>();
    for (const c of this.program.clauses)
      rules.set(key(c.head), [...(rules.get(key(c.head)) ?? []), c]);
    const definitions: string[] = [];
    const convergence: string[] = [];
    const done = new Set<string>();
    const active = new Set<string>();
    const deps = (k: string) => (rules.get(k) ?? []).flatMap((c) => predicates(c.body).map(key));
    const components = new Map<string, string[]>();
    const indices = new Map<string, number>();
    const lows = new Map<string, number>();
    const stack: string[] = [];
    const onStack = new Set<string>();
    const visit = (k: string) => {
      const index = indices.size;
      indices.set(k, index);
      lows.set(k, index);
      stack.push(k);
      onStack.add(k);
      for (const dep of deps(k)) {
        if (!indices.has(dep)) {
          visit(dep);
          lows.set(k, Math.min(lows.get(k)!, lows.get(dep)!));
        } else if (onStack.has(dep)) {
          lows.set(k, Math.min(lows.get(k)!, indices.get(dep)!));
        }
      }
      if (lows.get(k) !== index) return;
      const component: string[] = [];
      let member: string;
      do {
        member = stack.pop()!;
        onStack.delete(member);
        component.push(member);
      } while (member !== k);
      for (const member of component) components.set(member, component);
    };
    for (const k of this.signatures.keys()) if (!indices.has(k)) visit(k);
    const define = (k: string, name: string, resolve: (k: string) => string, empty = false) => {
      const sig = this.signatures.get(k)!;
      if (sig.some((t) => !t || t === "any" || t === "primitive"))
        throw Error("Unsupported or unresolved signature " + k);
      const params = sig.map((t, i) => "(a" + i + " " + sort(t!) + ")").join(" ");
      const alternatives = (empty ? [] : (rules.get(k) ?? [])).map((c) => {
        const vars = this.variables([c.head, ...predicates(c.body)], terms(c.body));
        const localNegations = scopeNegations(c.body, c.head, vars);
        const condition = this.quantified(
          "exists",
          vars,
          and([
            ...c.head.args.map((t, i) => "(= a" + i + " " + this.term(t) + ")"),
            ...(c.body ? [this.body(c.body, resolve, localNegations, vars)] : []),
          ]),
        );
        const clauseName = symbol("clause_" + c.span.start + "_" + name.replaceAll("|", ""));
        definitions.push("(define-fun " + clauseName + " (" + params + ") Bool " + condition + ")");
        this.clauseChecks.set(c.span.start, clauseName);
        return "(" + clauseName + " " + sig.map((_, i) => "a" + i).join(" ") + ")";
      });
      const shared = this.relations.get(k) ?? k;
      if (this.base.has(shared))
        alternatives.push(
          "(" + symbol("base_" + shared) + " " + sig.map((_, i) => "a" + i).join(" ") + ")",
        );
      definitions.push("(define-fun " + name + " (" + params + ") Bool " + or(alternatives) + ")");
    };
    const emit = (k: string) => {
      if (done.has(k)) return;
      if (active.has(k)) throw Error("Unexpected recursive dependency");
      active.add(k);
      if (k === "authorize_3" || k.endsWith("@authorize_3")) {
        if (this.program.profile !== "general") {
          const ns = k.slice(0, -"authorize_3".length);
          emit(ns + "allow_3");
          emit(ns + "deny_3");
          const sig = this.signatures.get(k)!;
          definitions.push(
            "(define-fun " +
              predicateSymbol(k) +
              " (" +
              sig.map((t, i) => "(a" + i + " " + sort(t!) + ")").join(" ") +
              ") Bool (and (" +
              predicateSymbol(ns + "allow_3") +
              " a0 a1 a2) (not (" +
              predicateSymbol(ns + "deny_3") +
              " a0 a1 a2))))",
          );
          done.add(k);
          active.delete(k);
          return;
        }
      }
      const component = components.get(k)!;
      const recursive = component.length > 1 || deps(k).includes(k);
      for (const d of component) for (const dep of deps(d)) if (!component.includes(dep)) emit(dep);
      if (recursive) {
        this.recursive = true;
        for (let i = 0; i <= this.depth + Number(requireFixpoint); i++)
          for (const d of component)
            define(
              d,
              symbol("depth_" + d + "_" + i),
              (p) =>
                component.includes(p) ? symbol("depth_" + p + "_" + (i - 1)) : predicateSymbol(p),
              i === 0,
            );
        for (const d of component) {
          const sig = this.signatures.get(d)!;
          // A single input fact may propagate through several recursive predicates.
          // Only report a closed witness when another round leaves every relation unchanged.
          if (requireFixpoint) {
            const params = sig.map((type, i) => "(a" + i + " " + sort(type!) + ")").join(" ");
            const args = sig.map((_, i) => "a" + i).join(" ");
            const at = (depth: number) =>
              "(" + symbol("depth_" + d + "_" + depth) + " " + args + ")";
            convergence.push(
              "(assert (forall (" +
                params +
                ") (= " +
                at(this.depth) +
                " " +
                at(this.depth + 1) +
                ")))",
            );
          }
          definitions.push(
            "(define-fun " +
              predicateSymbol(d) +
              " (" +
              sig.map((t, i) => "(a" + i + " " + sort(t!) + ")").join(" ") +
              ") Bool (" +
              symbol("depth_" + d + "_" + this.depth) +
              " " +
              sig.map((_, i) => "a" + i).join(" ") +
              "))",
          );
        }
      } else define(k, predicateSymbol(k), predicateSymbol);
      for (const d of component) done.add(d);
      active.delete(k);
    };
    for (const s of statements)
      for (const p of [...predicates(s.constraint), ...predicates(s.body)]) emit(key(p));
    const axioms = statements
      .filter((s) => s.kind === "assume")
      .map((s) => {
        const vars = this.variables(
          [...predicates(s.constraint), ...predicates(s.body)],
          [...terms(s.constraint), ...terms(s.body)],
        );
        const locals = scopeNegations(s.body, s.constraint, vars);
        return (
          "(assert " +
          this.quantified(
            "forall",
            vars,
            "(=> " +
              (s.body ? this.body(s.body, predicateSymbol, locals, vars) : "true") +
              " " +
              this.body(s.constraint, predicateSymbol, undefined, vars) +
              ")",
          ) +
          ")"
        );
      });
    let refute = "";
    if (assertion) {
      const vars = this.variables(
        [...predicates(assertion.constraint), ...predicates(assertion.body)],
        [...terms(assertion.constraint), ...terms(assertion.body)],
      );
      const locals = scopeNegations(assertion.body, assertion.constraint, vars);
      for (const [v, t] of vars) this.declarations.set(symbol("v_" + v), sort(t));
      refute =
        "(assert " +
        and([
          assertion.body ? this.body(assertion.body, predicateSymbol, locals, vars) : "true",
          "(not " + this.body(assertion.constraint, predicateSymbol, undefined, vars) + ")",
        ]) +
        ")";
    }
    this.usedBases = new Set(
      [...this.base].filter(
        (k) =>
          done.has(k) ||
          [...this.relations].some(([renamed, relation]) => relation === k && done.has(renamed)),
      ),
    );
    const closed = witness ? this.closeWitness(witness) : [];
    const tableAxioms = this.tableAxioms();
    const types = new Set(
      [...this.signatures.values()]
        .flat()
        .filter(
          (t): t is string => !!t && !["int", "string", "boolean", "any", "primitive"].includes(t),
        ),
    );
    for (const d of this.program.scalarDefinitions)
      if (d.kind === "declare" && !["int", "string", "boolean"].includes(d.type)) types.add(d.type);
    for (const type of this.identities.keys()) types.add(type);
    const sorts = [...types].map((t) => "(declare-sort " + sort(t) + " 0)");
    const constants = [...this.declarations].map(([n, t]) => "(declare-const " + n + " " + t + ")");
    const distinct = [...this.identities]
      .filter(([, ids]) => ids.size > 1)
      .map(
        ([t, ids]) =>
          "(assert (distinct " +
          [...ids].map((id) => symbol("id_" + t + "_" + encodeURIComponent(id))).join(" ") +
          "))",
      );
    return [
      "(define-fun |verdict_int64| ((x Int)) Bool (and (<= (- 9223372036854775808) x) (<= x 9223372036854775807)))",
      ...sorts,
      ...[...this.usedBases].map(
        (k) =>
          "(declare-fun " +
          symbol("base_" + k) +
          " (" +
          this.signatures
            .get(k)!
            .map((t) => sort(t!))
            .join(" ") +
          ") Bool)",
      ),
      ...constants,
      ...[...this.declarations]
        .filter(([, type]) => type === "Int")
        .map(([name]) => "(assert (|verdict_int64| " + name + "))"),
      ...[...this.literals].map(([n, v]) => "(assert (= " + n + " " + v + "))"),
      ...distinct,
      ...definitions,
      ...convergence,
      ...axioms,
      ...tableAxioms,
      ...closed,
      refute,
    ].join("\n");
  }
  /** Restrict every reachable base relation and pin the original free variables. */
  private closeWitness(witness: { facts: string[]; values: Record<string, string> }): string[] {
    const parsed = parseProgram(witness.facts.join("\n"));
    if (!parsed.ok) throw parsed.error;
    const constraints: string[] = [];
    for (const k of this.usedBases) {
      const sig = this.signatures.get(k)!;
      const params = sig.map((t, i) => "(a" + i + " " + sort(t!) + ")").join(" ");
      const args = sig.map((_, i) => "a" + i).join(" ");
      const tuples = parsed.program.clauses
        .filter((c) => key(c.head) === k)
        .map((c) => and(c.head.args.map((t, i) => "(= a" + i + " " + this.term(t) + ")")));
      constraints.push(
        "(assert (forall (" +
          params +
          ") (= (" +
          symbol("base_" + k) +
          " " +
          args +
          ") " +
          or(tuples) +
          ")))",
      );
    }
    for (const name of this.declarations.keys()) {
      const raw = name.slice(1, -1);
      if (!raw.startsWith("v_") && !raw.startsWith("runtime_")) continue;
      // Custom solvers may omit unconstrained keys; leave those constants free
      // instead of discarding an otherwise confirmed refutation.
      const value = witness.values[raw];
      if (value === undefined) continue;
      const parsed = parseProgram("witness(" + value + ");");
      if (!parsed.ok) throw parsed.error;
      constraints.push(
        "(assert (= " + name + " " + this.term(parsed.program.clauses[0].head.args[0]) + "))",
      );
    }
    return constraints;
  }

  /** Return the reachable runtime assignments represented in the solver model. */
  runtime(values: Record<string, string>): Record<string, string> {
    return Object.fromEntries(
      [...this.runtimeNames]
        .filter((name) => values["runtime_" + name] !== undefined)
        .map((name) => [name, values["runtime_" + name]]),
    );
  }

  /**
   * Satisfiability probe for a single derived clause, pinned to the assertion's free
   * argument terms. Returns `undefined` when the clause was not lowered (for example
   * a clause belonging to a depth-unrolled layer below the emitted fixpoint).
   */
  clauseProbe(position: number, args: readonly TermNode[]): string | undefined {
    const name = this.clauseChecks.get(position);
    if (!name) return undefined;
    return "(assert (" + name + " " + args.map((t) => this.term(t)).join(" ") + "))";
  }

  /**
   * Query individual rule alternatives against the fixed counterexample. Failed
   * `assert not authorize(...)` implicates `allow` rules that fired; failed positive
   * `assert authorize(...)` implicates `deny` rules that fired instead.
   */
  implicatedChecks(
    predicate: PredicateNode,
    negated: boolean,
  ): { position: number; summary: string; query: string }[] {
    const target =
      key(predicate) === "authorize_3" && this.program.profile !== "general"
        ? negated
          ? "allow_3"
          : "deny_3"
        : key(predicate);
    return this.program.clauses
      .filter((c) => c.body && key(c.head) === target && this.clauseChecks.has(c.span.start))
      .map((c) => ({
        position: c.span.start,
        summary: c.head.name + "/" + c.head.args.length,
        query:
          "(assert (" +
          this.clauseChecks.get(c.span.start) +
          " " +
          predicate.args.map((t) => this.term(t)).join(" ") +
          "))",
      }));
  }

  /**
   * Harvest exclusions only for matching physical projections and contradictory
   * filters. Only emit the exclusion when the contradictory filtered column is itself
   * among the projected `@table` columns of both declarations: a single projected tuple
   * then fixes that column's value, so no two rows sharing the tuple can satisfy both
   * filters. Never assume uniqueness of an unprojected column.
   */
  private tableAxioms(): string[] {
    const tables = this.program.factDeclarations.flatMap((d) =>
      (d.annotations ?? []).flatMap((a) =>
        a.kind === "table" && a.where && this.usedBases.has(d.name + "_" + d.types.length)
          ? [{ key: d.name + "_" + d.types.length, table: a, where: a.where }]
          : [],
      ),
    );
    const axioms: string[] = [];
    for (let i = 0; i < tables.length; i++) {
      const a = tables[i];
      for (const b of tables.slice(i + 1)) {
        if (
          a.key === b.key ||
          a.table.table !== b.table.table ||
          a.table.columns.length !== b.table.columns.length
        )
          continue;
        const mapping = b.table.columns.map((c) =>
          a.table.columns.findIndex(
            (other) => other.column === c.column && other.physicalType === c.physicalType,
          ),
        );
        if (mapping.some((index) => index < 0) || new Set(mapping).size !== mapping.length)
          continue;
        const sig = this.signatures.get(a.key)!;
        if (mapping.some((index, j) => sig[index] !== this.signatures.get(b.key)![j])) continue;
        const column = this.exclusive(a.where, b.where);
        // Soundness: without the filtered column in the projection, two distinct rows
        // may share the projected tuple while satisfying one filter each.
        if (
          !column ||
          !a.table.columns.some((c) => c.column === column) ||
          !b.table.columns.some((c) => c.column === column)
        )
          continue;
        const params = sig.map((t, j) => "(a" + j + " " + sort(t!) + ")").join(" ");
        const left =
          "(" + symbol("base_" + a.key) + " " + sig.map((_, j) => "a" + j).join(" ") + ")";
        const right =
          "(" + symbol("base_" + b.key) + " " + mapping.map((j) => "a" + j).join(" ") + ")";
        axioms.push("(assert (forall (" + params + ") (not (and " + left + " " + right + "))))");
      }
    }
    return axioms;
  }

  /**
   * Decide whether two `@where` filters over the same physical table are contradictory,
   * returning the filtered column they contradict on. `undefined` when exclusivity
   * cannot be proven: identity, mismatched, and unresolved value pairs are treated
   * conservatively as non-exclusive.
   */
  private exclusive(a: WhereNode, b: WhereNode): string | undefined {
    if (a.kind === "and") return this.exclusive(a.left, b) ?? this.exclusive(a.right, b);
    if (b.kind === "and") return this.exclusive(a, b.left) ?? this.exclusive(a, b.right);
    if (a.kind !== "cmp" || b.kind !== "cmp" || a.column !== b.column) return undefined;
    const resolve = (value: typeof a.value) =>
      value?.kind === "runtime"
        ? this.program.scalarDefinitions.find((d) => d.name === value.name && d.kind === "const")
        : value;
    const literal = (value: typeof a.value) => {
      if (value?.kind !== "runtime") return value;
      const definition = resolve(value);
      return definition?.kind === "const" ? definition.value : undefined;
    };
    const equal = equalWhereValues(literal(a.value), literal(b.value));
    if (equal === undefined) return undefined;
    if (a.op === b.op) return a.op === "==" && !equal ? a.column : undefined;
    return equal ? a.column : undefined;
  }
}

/**
 * Compare two resolved `@where` filter values for equality. Identity constants compare
 * by type name and id; primitives compare by value; mismatched kinds stay undecided so
 * callers treat such filter pairs conservatively as non-exclusive.
 */
function equalWhereValues(
  left: ConstantNode | IdentityNode | null | undefined,
  right: ConstantNode | IdentityNode | null | undefined,
): boolean | undefined {
  if (left === undefined || right === undefined) return undefined;
  if (left === null || right === null) return left === right;
  if (left.kind === "identity" && right.kind === "identity")
    return left.typeName === right.typeName && left.id === right.id;
  if (left.kind === "integer" && right.kind === "integer")
    return BigInt(left.value) === BigInt(right.value);
  if (left.kind === "string" && right.kind === "string") return left.value === right.value;
  if (left.kind === "boolean" && right.kind === "boolean") return left.value === right.value;
  return undefined;
}
