import { detectSCCs } from "../evaluation/dependency-graph.js";
import type { Assumption, ProgramDefinition, DataInvariant } from "../public-contract.js";
import type { Predicate, Term, Fact } from "../types.js";
import type { Immutable } from "./query-types.js";
import type { ContextDeclaration } from "../fact-source.js";
import type { Clause } from "./clause-ir/normalize.js";
import type { Definition } from "./clause-ir/definitions.js";
import { isComparisonPredicate } from "./clause-ir/normalize.js";
import { literalStorage, logicalTag, qualifierTag, planStorage } from "./storage.js";
import { stringifyValues } from "@useverdict/values";

type Context = readonly { name: string; tags: readonly string[] }[];
type EventKind =
  | "egd_unify"
  | "self_join_elide"
  | "branch_cull"
  | "deny_prune"
  | "tgd_elide"
  | "union_subsume"
  | "context_elide"
  | "distinct_elide";
export type Optimization = {
  kind: EventKind;
  predicate: string;
  assumption: Assumption;
  invariantIndex: number;
  rationale: string;
};
type Atom = Predicate & { relation?: string; negated?: boolean };
type Dependency = { index: number; source: Assumption; body: Atom[]; head: Atom; denial: boolean };
type Rule = { head: Atom; body: Atom[] };
type Evidence = NonNullable<Clause["evidence"]>[number];
const key = (a: Predicate) => a.name + "/" + a.terms.length;
const tags = (d: ContextDeclaration) =>
  d.terms.map((t) => (t.kind === "identity" || t.kind === "constant" ? logicalTag(t) : null));
const matches = (d: ContextDeclaration, f: Context[number]) =>
  d.predicate === f.name &&
  d.terms.length === f.tags.length &&
  tags(d).every((t, i) => !t || t === f.tags[i]);

/** Validate mode aliases and typed cardinality before cache lookup. */
export function contextShape(policy: ProgramDefinition, facts: readonly Immutable<Fact>[]): string {
  const context = facts.map((f) => ({
    name: f.name,
    tags: f.terms.map((t) => literalStorage(t).tag!),
  }));
  const declarations = policy.contextDeclarations ?? [];
  const modes = new Map<string, string>();
  for (const fact of context) {
    const candidates = declarations.filter(
      (d) => d.predicate === fact.name && d.terms.length === fact.tags.length,
    );
    if (
      (candidates.length > 1 || (policy.dataInvariants?.length && candidates.length)) &&
      !candidates.some((d) => matches(d, fact))
    )
      throw new Error("Invalid context type for " + fact.name);
  }
  for (const [name, mode] of Object.entries(policy.contextModes ?? {})) {
    if (!["dynamic", "present", "absent"].includes(mode))
      throw new Error("Invalid context mode for " + name);
    const found = declarations.filter(
      (d) => name === d.predicate || name === d.predicate + "/" + d.terms.length,
    );
    if (!found.length) throw new Error("Unknown context predicate " + name);
    for (const d of found) {
      const k = d.predicate + "/" + d.terms.length;
      if (modes.has(k) && modes.get(k) !== mode)
        throw new Error("Conflicting context modes for " + k);
      modes.set(k, mode);
    }
  }
  const buckets = declarations.map((d) => {
    const k = d.predicate + "/" + d.terms.length;
    const count = context.filter((f) => matches(d, f)).length;
    const mode = modes.get(k);
    if (mode === "present" && !count && (!policy.templateOnly || facts.length))
      throw new Error("Missing required context predicate " + k);
    if (mode === "absent" && count)
      throw new Error("Unexpected facts for absent context predicate " + k);
    return [
      k,
      tags(d),
      mode && mode !== "dynamic" ? mode : count === 0 ? "0" : count === 1 ? "1" : "many",
    ];
  });
  return JSON.stringify(buckets);
}

/** Select only context overloads referenced by the specialized invariant. */
export function invariantContexts(
  policy: ProgramDefinition,
  items: readonly DataInvariant[],
): ContextDeclaration[] {
  return (policy.contextDeclarations ?? []).filter((d) =>
    items.some((a) =>
      [...a.premise.map((p) => p.predicate), ...a.conclusion].some(
        (p) =>
          p.name === d.predicate &&
          p.terms.length === d.terms.length &&
          tags(d).every((expected, i) => {
            const term = p.terms[i];
            const actual =
              term.kind === "variable"
                ? qualifierTag(term.qualifier)
                : term.kind === "runtime"
                  ? undefined
                  : literalStorage(term).tag;
            return !expected || !actual || expected === actual;
          }),
      ),
    ),
  );
}

/** Remove only the request producer of an absent hybrid relation. */
export function contextDeclarations(
  policy: ProgramDefinition,
  facts: readonly Immutable<Fact>[],
): ContextDeclaration[] {
  contextShape(policy, facts);
  return (policy.contextDeclarations ?? []).filter(
    (d) =>
      (policy.contextModes?.[d.predicate + "/" + d.terms.length] ??
        policy.contextModes?.[d.predicate]) !== "absent",
  );
}

/** Specialize invariant atoms against the same logical variants used by the rule planner. */
function dependencies(
  program: ReadonlyMap<string, Definition>,
  policy: ProgramDefinition,
  context: Context,
): Dependency[] {
  const layouts = planStorage(program);
  const result: Dependency[] = [];
  const relations = [...program].filter(
    ([, d]) => d.sources.length || d.context.length || (!d.clauses.length && !d.facts.length),
  );
  for (const [index, item] of (policy.dataInvariants ?? []).entries()) {
    const body = item.premise.map((a) => ({ ...a.predicate, negated: a.negated }));
    if (item.negative) body.push(...item.conclusion.map((a) => ({ ...a, negated: false })));
    const head = item.conclusion[0];
    if (
      body.some(
        (a) => a.negated || (isComparisonPredicate(a.name) && !["eq", "neq"].includes(a.name)),
      ) ||
      (!item.negative && isComparisonPredicate(head.name) && head.name !== "eq")
    )
      continue;
    if (!item.negative && head.terms.some((t) => t.kind === "variable" && /^#\d+$/.test(t.name)))
      continue;
    const atoms: Atom[] = [...body, head];
    let choices: { atoms: Atom[]; types: Map<string, string> }[] = [
      { atoms: [], types: new Map() },
    ];
    for (const atom of atoms) {
      if (isComparisonPredicate(atom.name)) {
        for (const choice of choices) choice.atoms.push(atom);
        continue;
      }
      const next: typeof choices = [];
      for (const [id, d] of relations) {
        if (d.name !== atom.name || d.arity !== atom.terms.length) continue;
        if (
          policy.contextDeclarations?.some(
            (c) => c.predicate === d.name && c.terms.length === d.arity,
          ) &&
          d.context.length &&
          !d.context.some(
            (c) =>
              context.some((f) => matches(c, f)) ||
              (policy.contextModes?.[key(atom)] ?? policy.contextModes?.[atom.name]) === "present",
          )
        )
          continue;
        if (
          !d.context.length &&
          !d.sources.length &&
          policy.contextDeclarations?.some(
            (c) => c.predicate === d.name && c.terms.length === d.arity,
          )
        )
          continue;
        for (const choice of choices) {
          const types = new Map(choice.types);
          if (
            !atom.terms.every((t, i) => {
              const expected = layouts.get(id)?.[i]?.tag;
              const actual =
                t.kind === "variable"
                  ? (qualifierTag(t.qualifier) ?? types.get(t.name))
                  : t.kind === "runtime"
                    ? undefined
                    : literalStorage(t).tag;
              if (expected && actual && expected !== actual) return false;
              if (expected && t.kind === "variable") types.set(t.name, expected);
              return true;
            })
          )
            continue;
          next.push({ atoms: [...choice.atoms, { ...atom, relation: id }], types });
          if (next.length > 4096) throw new Error("Too many invariant variants");
        }
      }
      choices = next;
    }
    for (const choice of choices) {
      const head = { ...choice.atoms.pop()! };
      const bound = new Set(
        choice.atoms
          .filter((a) => !isComparisonPredicate(a.name))
          .flatMap((a) => a.terms.flatMap((t) => (t.kind === "variable" ? [t.name] : []))),
      );
      // Resolve equality aliases that never occur in a relational premise.
      for (let changed = true; changed; ) {
        changed = false;
        for (const atom of choice.atoms) {
          if (atom.name !== "eq") continue;
          for (const [x, y] of [atom.terms, atom.terms.slice().reverse()]) {
            if (
              x.kind !== "variable" ||
              bound.has(x.name) ||
              (y.kind === "variable" && !bound.has(y.name))
            )
              continue;
            const replace = (t: Term) => (same(t, x) ? y : t);
            choice.atoms = choice.atoms.map((a) => substitute(a, replace));
            head.terms = head.terms.map(replace);
            changed = true;
            break;
          }
        }
      }
      if (
        choice.atoms.some((a) =>
          a.terms.some((t) => t.kind === "variable" && !bound.has(t.name)),
        ) ||
        (!item.negative && head.terms.some((t) => t.kind === "variable" && !bound.has(t.name)))
      )
        continue;
      result.push({ index, source: item.source, head, body: choice.atoms, denial: item.negative });
    }
  }
  return result;
}

const same = (x: Term, y: Term) =>
  x.kind === "variable" && y.kind === "variable"
    ? x.name === y.name
    : stringifyValues(x) === stringifyValues(y);
const equal = (a: Atom, b: Atom) =>
  a.name === b.name &&
  a.relation === b.relation &&
  !!a.negated === !!b.negated &&
  a.terms.length === b.terms.length &&
  a.terms.every((t, i) => same(t, b.terms[i]));
const substitute = (a: Atom, fn: (t: Term) => Term) => ({ ...a, terms: a.terms.map(fn) });
const instantiate = (a: Atom, env: Map<string, Term>) =>
  substitute(a, (t) => (t.kind === "variable" ? (env.get(t.name) ?? t) : t));
const ground = (t: Term) => t.kind === "identity" || t.kind === "constant";
const inconsistent = (a: Atom) =>
  !a.negated &&
  ((["neq", "lt", "gt"].includes(a.name) && same(a.terms[0], a.terms[1])) ||
    (a.name === "eq" && a.terms.every(ground) && !same(a.terms[0], a.terms[1])));

/** Enumerate complete homomorphisms. An exhausted budget never licenses a rewrite. */
function match(
  pattern: Atom[],
  body: Atom[],
  fuel: { left: number },
  seed = new Map<string, Term>(),
) {
  let states = [seed];
  for (const a of pattern.filter((a) => !isComparisonPredicate(a.name))) {
    const next: typeof states = [];
    for (const state of states)
      for (const b of body) {
        if (--fuel.left < 0) return [];
        if (
          a.name !== b.name ||
          a.relation !== b.relation ||
          !!a.negated !== !!b.negated ||
          a.terms.length !== b.terms.length
        )
          continue;
        const env = new Map(state);
        if (
          a.terms.every((t, i) => {
            if (t.kind !== "variable") return same(t, b.terms[i]);
            if (/^#\d+$/.test(t.name) && !a.negated) return true;
            const target = b.terms[i];
            if (target.kind === "variable" && /^#\d+$/.test(target.name)) return false;
            if (!env.has(t.name)) env.set(t.name, target);
            return same(env.get(t.name)!, b.terms[i]);
          })
        )
          next.push(env);
      }
    states = next;
  }
  return states.filter((env) =>
    pattern.every((a) => {
      if (!isComparisonPredicate(a.name)) return true;
      if (a.negated) return body.some((b) => equal(instantiate(a, env), b));
      const value = instantiate(a, env);
      const [x, y] = value.terms;
      return (
        (value.name === "eq" && same(x, y)) ||
        (value.name === "neq" && ground(x) && ground(y) && !same(x, y)) ||
        body.some((b) => equal(value, b))
      );
    }),
  );
}

function chase(input: Rule, deps: Dependency[], full: boolean, fuel: { left: number }) {
  const rule = { head: input.head, body: input.body.slice() };
  const used: Dependency[] = [];
  const evidence: Evidence[] = [];
  function unify(x: Term, y: Term) {
    if (same(x, y)) return false;
    if (y.kind === "variable" && (ground(x) || y.name === "#context")) [x, y] = [y, x];
    if (x.kind !== "variable" || !(ground(y) || y.kind === "variable")) return false;
    const left = qualifierTag(x.qualifier);
    const right = y.kind === "variable" ? qualifierTag(y.qualifier) : literalStorage(y).tag;
    if (left && right && left !== right) return false;
    const replace = (t: Term) => (same(t, x) ? y : t);
    rule.head = substitute(rule.head, replace);
    rule.body = rule.body.map((a) => substitute(a, replace));
    for (const item of evidence)
      if (item.predicate) item.predicate = substitute(item.predicate, replace);
    return true;
  }
  while (--fuel.left > 0) {
    if (rule.body.some(inconsistent)) return { rule, used, evidence, conflict: true };
    if (rule.body.some((a) => a.name === "eq" && !a.negated && unify(a.terms[0], a.terms[1])))
      continue;
    let changed = false;
    for (const dep of deps) {
      if (!full && !dep.denial && dep.head.name !== "eq") continue;
      for (const env of match(dep.body, rule.body, fuel)) {
        const head = instantiate(dep.head, env);
        if (dep.denial || inconsistent(head))
          return { rule, used: [...used, dep], evidence, conflict: true };
        if (head.name === "eq") {
          if (!unify(head.terms[0], head.terms[1])) continue;
          evidence.push({ source: dep.source });
        } else {
          if (rule.body.some((a) => equal(a, head))) continue;
          rule.body.push(head);
          evidence.push({ source: dep.source, predicate: head });
        }
        used.push(dep);
        changed = true;
        break;
      }
      if (changed) break;
    }
    if (!changed) break;
  }
  return { rule, used, evidence, conflict: false };
}

function asRule(c: Clause): Rule {
  return {
    head: c.head,
    body: [...c.joins, ...c.tests].map((a) => ({
      ...a.predicate,
      relation:
        a.relation ?? (isComparisonPredicate(a.predicate.name) ? undefined : key(a.predicate)),
      negated: "negated" in a && a.negated === true,
    })),
  };
}
function safe(rule: Rule) {
  const bound = new Set(
    rule.body
      .filter((a) => !a.negated && !isComparisonPredicate(a.name))
      .flatMap((a) => a.terms.flatMap((t) => (t.kind === "variable" ? [t.name] : []))),
  );
  return [rule.head, ...rule.body].every((a) =>
    a.terms.every((t) => t.kind !== "variable" || bound.has(t.name)),
  );
}
function fresh(rule: Rule, prefix: string) {
  const rename = (a: Atom) =>
    substitute(a, (t) => (t.kind === "variable" ? { ...t, name: prefix + t.name } : t));
  return { head: rename(rule.head), body: rule.body.map(rename) };
}
function pair(left: Rule, right: Rule) {
  const r = fresh(right, "#right:");
  return {
    head: left.head,
    body: [
      ...left.body,
      ...r.body,
      ...left.head.terms.map((t, i) => ({ name: "eq", terms: [t, r.head.terms[i]] })),
    ],
  };
}

/** Apply guarded chase, containment and decision pruning before demand propagation. */
export function optimizeInvariants(
  program: ReadonlyMap<string, Definition>,
  policy: ProgramDefinition,
  context: Context,
  root: string,
): Optimization[] {
  const deps = dependencies(program, policy, context);
  const events: Optimization[] = [];
  const fuel = { left: 100000 };
  const emit = (kind: EventKind, predicate: string, d: Dependency) =>
    events.push({
      kind,
      predicate,
      assumption: d.source,
      invariantIndex: d.index,
      rationale: d.source.rationale ?? "",
    });
  if (!deps.length) return events;
  const culled: Evidence[] = [];
  const edges = new Map<string, Set<string>>();
  for (const [id, def] of program)
    edges.set(
      id,
      new Set(def.clauses.flatMap((c) => c.joins.map((j) => j.relation ?? key(j.predicate)))),
    );
  const recursive = new Set(
    detectSCCs({ edges, predicates: new Set(program.keys()) })
      .filter((c) => c.isRecursive)
      .flatMap((c) => [...c.predicates]),
  );
  for (const def of program.values()) {
    const kept: Clause[] = [];
    for (const clause of def.clauses) {
      if (
        clause.literalFilters.length ||
        clause.unbound.length ||
        clause.synthetic ||
        !clause.joins.length
      ) {
        kept.push(clause);
        continue;
      }
      const original = asRule(clause);
      const result = chase(original, deps, false, fuel);
      const closure = result.conflict ? result : chase(result.rule, deps, true, fuel);
      if (closure.conflict && (result.used.length || closure.used.length)) {
        for (const d of [...result.used, ...closure.used]) {
          emit("branch_cull", def.name, d);
          if (def.name === "deny") culled.push({ source: d.source });
        }
        continue;
      }
      let rule = result.used.length ? result.rule : original;
      if (!safe(rule)) {
        kept.push(clause);
        continue;
      }
      const evidence = result.evidence.slice();
      for (const d of result.used) emit("egd_unify", def.name, d);
      if (result.used.length) {
        rule.body = rule.body.filter((a, i, all) => {
          if (a.name === "eq" && same(a.terms[0], a.terms[1])) return false;
          if (
            !a.negated &&
            !isComparisonPredicate(a.name) &&
            all.slice(0, i).some((b) => equal(a, b))
          ) {
            emit("self_join_elide", def.name, result.used.at(-1)!);
            return false;
          }
          return true;
        });
      }
      for (const atom of rule.body.slice()) {
        if (atom.negated || isComparisonPredicate(atom.name)) continue;
        const target = program.get(atom.relation ?? key(atom));
        if (!target || target.clauses.length || target.facts.length) continue;
        const rest = { head: rule.head, body: rule.body.filter((a) => a !== atom) };
        if (!safe(rest)) continue;
        const contextual =
          target.context.length > 0 &&
          policy.contextDeclarations?.some(
            (c) => c.predicate === target.name && c.terms.length === target.arity,
          );
        if (contextual) {
          if (
            atom.terms.length !== 1 ||
            !target.context.some(
              (d) =>
                context.some((f) => matches(d, f)) ||
                (policy.contextModes?.[key(atom)] ?? policy.contextModes?.[atom.name]) ===
                  "present",
            )
          )
            continue;
          rest.body.push({ ...atom, terms: [{ kind: "variable", name: "#context" }] });
        }
        const trial = chase(rest, deps, true, fuel);
        if (trial.conflict || !trial.used.length || !trial.rule.body.some((a) => equal(a, atom)))
          continue;
        const inferred = trial.evidence.filter((e) => e.predicate && equal(e.predicate, atom));
        if (!contextual && !inferred.length) continue;
        const needed: Evidence[] = [];
        const collect = (a: Atom) => {
          const i = trial.evidence.findIndex((e) => e.predicate && equal(e.predicate, a));
          if (i < 0) return;
          const item = trial.evidence[i];
          if (needed.includes(item)) return;
          needed.push(item);
          const dep = trial.used[i];
          for (const env of match(dep.body, trial.rule.body, fuel))
            if (equal(instantiate(dep.head, env), a)) {
              for (const p of dep.body) collect(instantiate(p, env));
              break;
            }
        };
        collect(atom);
        if (contextual) {
          const forcing = trial.used.find(
            (d) => d.head.name === "eq" && d.body.some((p) => p.relation === atom.relation),
          );
          if (!forcing) continue;
          needed.push(...trial.evidence.filter((e) => !e.predicate && e.source !== forcing.source));
          needed.unshift({ source: forcing.source, predicate: atom });
        }
        if (!needed.length) continue;
        const names = new Set(
          rest.body.flatMap((a) =>
            a.terms.flatMap((t) =>
              t.kind === "variable" && t.name !== "#context" ? [t.name] : [],
            ),
          ),
        );
        if (
          needed.some((e) =>
            e.predicate?.terms.some((t) => t.kind === "variable" && !names.has(t.name)),
          )
        )
          continue;
        for (const item of needed.reverse()) {
          if (item.predicate?.terms.some((t) => t.kind === "variable" && t.name === "#context"))
            continue;
          evidence.push(item);
          emit(
            contextual ? "context_elide" : "tgd_elide",
            def.name,
            deps.find((d) => d.source === item.source)!,
          );
        }
        rule = { head: rule.head, body: rule.body.filter((a) => a !== atom) };
      }
      if (
        !evidence.length ||
        !safe({
          ...rule,
          body: [
            ...rule.body,
            ...evidence.flatMap((e) => (e.predicate ? [{ ...e.predicate, negated: true }] : [])),
          ],
        })
      ) {
        kept.push(clause);
        continue;
      }
      const joins: Clause["joins"] = [],
        tests: Clause["tests"] = [];
      for (const [index, a] of rule.body.entries()) {
        const entry = { index, predicate: { name: a.name, terms: a.terms }, relation: a.relation };
        if (a.negated || isComparisonPredicate(a.name))
          tests.push({ ...entry, negated: !!a.negated });
        else joins.push(entry);
      }
      kept.push({ ...clause, head: rule.head, joins, tests, equalities: [], evidence });
    }
    def.clauses = kept;
  }
  for (const [id, def] of program) {
    if (def.clauses.length < 2 || recursive.has(id)) continue;
    for (const c of def.clauses.slice()) {
      if (c.literalFilters.length || !c.joins.length) continue;
      const proof = chase(asRule(c), deps, true, fuel);
      const reason =
        proof.used.at(-1) ?? deps.find((d) => c.evidence?.some((e) => e.source === d.source));
      if (!reason || proof.conflict) continue;
      for (const other of def.clauses) {
        if (c === other || other.literalFilters.length || !other.joins.length) continue;
        if (
          ["allow", "deny"].includes(def.name) &&
          c.head.terms.some((t, i) => t.kind !== other.head.terms[i].kind)
        )
          continue;
        const env = new Map<string, Term>();
        if (
          !other.head.terms.every((t, i) => {
            const v = proof.rule.head.terms[i];
            if (t.kind !== "variable") return same(t, v);
            if (!env.has(t.name)) env.set(t.name, v);
            return same(env.get(t.name)!, v);
          })
        )
          continue;
        if (!match(asRule(other).body, proof.rule.body, fuel, env).length) continue;
        def.clauses.splice(def.clauses.indexOf(c), 1);
        emit("union_subsume", def.name, reason);
        break;
      }
    }
  }
  if (root === "authorize/3") {
    const allow = program.get("allow/3"),
      deny = program.get("deny/3");
    if (allow?.clauses.length && deny && !allow.sources.length && !allow.context.length) {
      for (const c of deny.clauses.slice()) {
        const proofs = allow.clauses.map((grant) =>
          chase(pair(asRule(grant), asRule(c)), deps, true, fuel),
        );
        if (!proofs.every((p) => p.conflict) || !proofs.some((p) => p.used.length)) continue;
        deny.clauses.splice(deny.clauses.indexOf(c), 1);
        for (const [i, p] of proofs.entries()) {
          (allow.clauses[i].evidence ??= []).push(
            ...(c.evidence ?? []).map((e) => ({ source: e.source })),
          );
          for (const d of p.used) {
            emit("deny_prune", "deny", d);
            (allow.clauses[i].evidence ??= []).push({ source: d.source });
          }
        }
      }
      if (!deny.clauses.length && !deny.sources.length && !deny.context.length) {
        for (const c of program.get(root)!.clauses) {
          c.tests = c.tests.filter((t) => t.predicate.name !== "deny");
          (c.evidence ??= []).push(...culled);
        }
      }
    }
  }
  return events;
}

/** Compare two copies of a projected arm. Every scan must have a key
 * determined by the output, even if a different scan supplies that output. */
export function uniqueProjection(
  program: ReadonlyMap<string, Definition>,
  policy: ProgramDefinition,
  context: Context,
  root: string,
  events: Optimization[],
): boolean {
  const def = program.get(root);
  if (
    !def ||
    def.clauses.length !== 1 ||
    def.sources.length ||
    def.context.length ||
    def.facts.length
  )
    return false;
  const clause = def.clauses[0];
  if (!clause.joins.length || clause.literalFilters.length || clause.unbound.length) return false;
  const rule = asRule(clause);
  const keys: Dependency[] = [];
  const slots: number[] = [];
  const seen = new Set<string>();
  for (const atom of rule.body.slice(0, clause.joins.length)) {
    const target = program.get(atom.relation!);
    if (
      !target ||
      target.clauses.length ||
      target.context.length ||
      target.sources.length !== 1 ||
      target.facts.length
    )
      return false;
    const mapping = target.sources[0];
    const slot = mapping.terms.findIndex((t) => t.column === mapping.primaryKey);
    if (slot < 0) return false;
    slots.push(slot);
    if (seen.has(atom.relation!)) continue;
    seen.add(atom.relation!);
    const left = {
      ...atom,
      terms: atom.terms.map((_, i): Term => ({ kind: "variable", name: "#pkL:" + i })),
    };
    const right = {
      ...atom,
      terms: left.terms.map(
        (t, i): Term => (i === slot ? t : { kind: "variable", name: "#pkR:" + i }),
      ),
    };
    for (const [i, t] of left.terms.entries())
      if (i !== slot)
        keys.push({
          index: -1,
          source: { id: "", rule: "" },
          body: [left, right],
          head: { name: "eq", terms: [t, right.terms[i]] },
          denial: false,
        });
  }
  const combined = pair(rule, rule);
  const fuel = { left: 100000 };
  const determined = (proof: ReturnType<typeof chase>) =>
    proof.conflict ||
    slots.every((slot, i) =>
      same(proof.rule.body[i].terms[slot], proof.rule.body[i + rule.body.length].terms[slot]),
    );
  if (determined(chase(combined, keys, false, fuel))) return true;
  const egds = dependencies(program, policy, context).filter(
    (d) => !d.denial && d.head.name === "eq",
  );
  if (!egds.length) return false;
  const proof = chase(combined, [...keys, ...egds], false, fuel);
  if (!determined(proof)) return false;
  for (const d of new Set(proof.used.filter((d) => d.index >= 0)))
    events.push({
      kind: "distinct_elide",
      predicate: def.name,
      assumption: d.source,
      invariantIndex: d.index,
      rationale: d.source.rationale ?? "",
    });
  return true;
}
