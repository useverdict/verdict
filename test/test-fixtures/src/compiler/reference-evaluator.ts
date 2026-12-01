import { isIntegerValue, stringifyValues } from "../../../../packages/values/src/index.js";
import type {
  Bindings,
  Condition,
  Fact,
  GroundTerm,
  Predicate,
  Term,
} from "../../../../packages/engine/src/types.js";
import type { Immutable } from "../../../../packages/engine/src/planning/goal-ir/types.js";
import type {
  EvaluateReference,
  ReferenceOutcome,
  TraceEvidence,
} from "../../../../packages/engine/src/planning/experiments/contracts.js";

type Row = {
  bindings: Bindings;
  supports: string[];
  aliases?: readonly (readonly [string, string])[];
  types?: ReadonlyMap<string, string>;
};
type Tuple = { fact: Immutable<Fact>; proof: string };
type EvidenceNode = TraceEvidence["nodes"][number];
type Edge = { from: string; to: string; negative: boolean };
const comparisons = new Set(["eq", "neq", "lt", "lte", "gt", "gte"]);

/**
 * Derive finite relations from original tagged AST values, then project the query.
 * Limits abort the entire result. No production resolver or planner participates.
 */
export const evaluateReference: EvaluateReference = (input) => runReference(input);

export type ReferenceMatches =
  | {
      readonly kind: "success";
      readonly matches: readonly { readonly fact: Immutable<Fact>; readonly bindings: Bindings }[];
    }
  | Exclude<ReferenceOutcome, { kind: "success" }>;

/** Completed tuple membership is independent of which finite witness was retained. */
export type ReferenceContext = {
  readonly match: (predicate: Immutable<Predicate>, initial: Bindings) => ReferenceMatches;
  readonly hasTuple: (fact: Immutable<Fact>) => boolean;
  readonly completedStratum: (predicate: Immutable<Predicate>) => number;
  readonly unify: typeof unify;
  readonly unifyRule: (
    ruleIndex: number,
    fact: Immutable<Fact>,
    initial: Bindings,
  ) => Bindings | null;
  readonly compare: typeof compare;
  readonly compareTerms: typeof compareTerms;
  readonly comparisonSupports: typeof comparisonSupports;
  readonly unifyEquality: typeof unifyEquality;
  readonly propagateAliases: typeof propagateAliases;
};

/** The context is published only after the complete reference evaluation succeeds. */
export function evaluateReferenceContext(input: Parameters<EvaluateReference>[0]): {
  readonly outcome: ReferenceOutcome;
  readonly context?: ReferenceContext;
} {
  let completed: ReferenceContext | undefined;
  const outcome = runReference(input, (context) => {
    completed = context;
  });
  return outcome.kind === "success" ? { outcome, context: completed } : { outcome };
}

function runReference(
  { rules, facts, query, result, limits }: Parameters<EvaluateReference>[0],
  onComplete?: (context: ReferenceContext) => void,
): ReferenceOutcome {
  try {
    if (
      !Number.isSafeInteger(limits.maxIterations) ||
      limits.maxIterations < 1 ||
      !Number.isSafeInteger(limits.maxTuples) ||
      limits.maxTuples < 1
    ) {
      fail("invalid", "invalid-limits", "Reference limits must be positive safe integers.");
    }
    const predicates = [
      query,
      ...facts,
      ...rules.flatMap((rule) => [rule.head, ...bodyPredicates(rule.body)]),
    ];
    for (const predicate of predicates) for (const term of predicate.terms) validateTerm(term);
    if (comparisons.has(query.name))
      fail("unsupported", "root-comparison", "Comparisons require a rule-body binding context.");
    const demandedRules = new Set<number>();
    for (const [ruleIndex, rule] of rules.entries()) {
      if (comparisons.has(rule.head.name))
        fail("invalid", "reserved-head", "Comparison names cannot be defined by rules.");
      const states = validateBody(rule.body, [{ bound: new Set(), aliases: [] }]);
      for (const term of rule.head.terms)
        if (term.kind === "variable" && states.some((state) => !state.bound.has(term.name))) {
          demandedRules.add(ruleIndex);
        }
    }
    const ruleQualifiers = rules.map((rule) => {
      const qualifiers = new Map<string, string>();
      for (const predicate of [rule.head, ...bodyPredicates(rule.body)])
        for (const term of predicate.terms) {
          if (term.kind !== "variable" || !term.qualifier) continue;
          const existing = qualifiers.get(term.name);
          if (existing && existing !== term.qualifier)
            fail(
              "invalid",
              "conflicting-variable-types",
              `Variable ${term.name} has incompatible qualifiers.`,
            );
          qualifiers.set(term.name, term.qualifier);
        }
      return qualifiers;
    });
    function qualified(ruleIndex: number, bindings: Bindings): boolean {
      for (const [name, type] of ruleQualifiers[ruleIndex]) {
        if (!Object.hasOwn(bindings, name)) continue;
        const value = bindings[name];
        if (!sourceQualifierMatches(value, type)) return false;
      }
      return true;
    }
    // Clause admission checks bound variables; closure also checks body-local values.
    function unifyRule(
      ruleIndex: number,
      fact: Immutable<Fact>,
      initial: Bindings,
    ): Bindings | null {
      const rule = rules[ruleIndex];
      if (!rule) return null;
      const bindings = unify(rule.head, fact, initial);
      return bindings && qualified(ruleIndex, bindings) ? bindings : null;
    }
    const edges = rules.flatMap((rule) =>
      dependencies(rule.body).map((edge) => ({ from: predicateKey(rule.head), ...edge })),
    );
    for (const index of demandedRules) {
      const target = predicateKey(rules[index].head);
      const pending = edges.filter((edge) => edge.from === target).map((edge) => edge.to);
      const seen = new Set<string>();
      while (pending.length) {
        const key = pending.pop()!;
        if (key === target)
          fail(
            "unsupported",
            "contextual-recursion",
            "Input-dependent recursive heads are outside the finite reference evaluator.",
          );
        if (seen.has(key)) continue;
        seen.add(key);
        pending.push(...edges.filter((edge) => edge.from === key).map((edge) => edge.to));
      }
    }
    const strata = stratify(predicates.map(predicateKey), edges);

    const relations = new Map<string, Map<string, Tuple>>();
    const nodes = new Map<string, EvidenceNode>();
    const nodeKeys = new Map<string, string>();
    let tupleCount = 0;
    let work = 0;
    const workLimit = limits.maxTuples * limits.maxIterations;
    /** Bound intermediate joins and evidence as well as retained relation tuples. */
    function tick() {
      if (++work > workLimit)
        fail(
          "incomplete",
          "work-limit",
          "Finite join/evidence work exceeded maxTuples times maxIterations.",
        );
    }
    /** Intern claims with their support to keep proofs finite across closure rounds. */
    function node(
      claim: EvidenceNode["claim"],
      supports: readonly string[],
      status: EvidenceNode["status"] = "matched",
    ): string {
      const key = stringifyValues([status, claim, supports]);
      const existing = nodeKeys.get(key);
      if (existing) return existing;
      tick();
      const id = `e${nodes.size}`;
      nodes.set(id, { id, claim, supports: [...supports], status });
      nodeKeys.set(key, id);
      return id;
    }
    /** Keep the first finite proof of each typed tuple; cycles cannot extend existing proofs. */
    function insert(fact: Immutable<Fact>, proof: () => string): boolean {
      const key = predicateKey(fact);
      let relation = relations.get(key);
      if (!relation) relations.set(key, (relation = new Map()));
      const tuple = tupleKey(fact);
      if (relation.has(tuple)) return false;
      if (++tupleCount > limits.maxTuples)
        fail("incomplete", "tuple-limit", "Finite closure exceeded maxTuples.");
      relation.set(tuple, { fact, proof: proof() });
      return true;
    }
    /** Evaluate the AST directly with fresh clause bindings and correlated negation. */
    function evaluate(body: Immutable<Condition> | undefined, input: Row): Row[] {
      tick();
      if (!body) return [input];
      if (body.kind === "and") {
        let rows = [input];
        for (const child of body.conditions) {
          const next: Row[] = [];
          for (const row of rows)
            for (const match of evaluate(child, row)) {
              if (next.length >= limits.maxTuples)
                fail("incomplete", "join-limit", "Intermediate conjunction exceeded maxTuples.");
              next.push(match);
            }
          rows = next;
        }
        return rows.map((row) => ({ ...row, supports: [node({ kind: "and" }, row.supports)] }));
      }
      if (body.kind === "or") {
        const rows: Row[] = [];
        for (const child of body.conditions)
          for (const row of evaluate(child, input)) {
            if (rows.length >= limits.maxTuples)
              fail("incomplete", "join-limit", "Intermediate disjunction exceeded maxTuples.");
            rows.push({ ...row, supports: [node({ kind: "or" }, row.supports)] });
          }
        return rows;
      }
      if (body.kind === "not") {
        const matches = evaluate(body.condition, {
          ...input,
          bindings: { ...input.bindings },
          supports: [],
        });
        if (matches.length) return [];
        const failure = absenceEvidence(body.condition, input.bindings, new Set(), input);
        return [
          {
            ...input,
            supports: [...input.supports, node({ kind: "not" }, [failure])],
          },
        ];
      }
      const predicate = body.predicate;
      if (comparisons.has(predicate.name)) {
        if (predicate.name === "eq") {
          const row = unifyEquality(predicate.terms[0], predicate.terms[1], input);
          if (!row) return [];
          const left =
            resolve(predicate.terms[0], row.bindings) ?? symbolicTerm(predicate.terms[0]);
          const right =
            resolve(predicate.terms[1], row.bindings) ?? symbolicTerm(predicate.terms[1]);
          return [
            {
              ...row,
              supports: [
                ...input.supports,
                node({ kind: "comparison", operator: "eq", left, right }, []),
              ],
            },
          ];
        }
        const left = resolve(predicate.terms[0], input.bindings);
        const right = resolve(predicate.terms[1], input.bindings);
        if (!left || !right)
          fail("invalid", "unbound-comparison", "Filter operands must be bound.");
        if (!compareTerms(predicate.name, left, right)) return [];
        return [
          {
            ...input,
            supports: [
              ...input.supports,
              node({ kind: "comparison", operator: predicate.name as "neq", left, right }, []),
            ],
          },
        ];
      }
      const rows: Row[] = [];
      for (const tuple of relations.get(predicateKey(predicate))?.values() ?? []) {
        tick();
        const bindings = unify(predicate, tuple.fact, input.bindings);
        if (bindings) {
          const propagated = propagateAliases(bindings, input.aliases ?? []);
          if (propagated)
            rows.push({
              ...input,
              bindings: propagated,
              supports: [...input.supports, tuple.proof],
            });
        }
      }
      for (const ruleIndex of demandedRules) {
        const rule = rules[ruleIndex];
        if (predicateKey(rule.head) !== predicateKey(predicate)) continue;
        let seed: Bindings | null = {};
        for (let index = 0; index < predicate.terms.length && seed; index++) {
          const supplied = resolve(predicate.terms[index], input.bindings);
          if (supplied)
            seed = unify(
              { name: "argument", terms: [rule.head.terms[index]] },
              { name: "argument", terms: [supplied] },
              seed,
            );
        }
        if (!seed) continue;
        const states = validateBody(rule.body, [
          { bound: new Set(Object.keys(seed)), aliases: [] },
        ]);
        if (
          rule.head.terms.some(
            (term) =>
              term.kind === "variable" && states.some((state) => !state.bound.has(term.name)),
          )
        )
          fail("invalid", "unsafe-head", "Helper outputs require a finite caller binding.");
        for (const output of evaluate(rule.body, {
          bindings: seed,
          supports: [],
          types: ruleQualifiers[ruleIndex],
        })) {
          if (!qualified(ruleIndex, output.bindings)) continue;
          const head = groundPredicate(rule.head, output.bindings);
          const matched = unify(predicate, head, input.bindings);
          const bindings = matched && propagateAliases(matched, input.aliases ?? []);
          if (bindings)
            rows.push({
              ...input,
              bindings,
              supports: [
                ...input.supports,
                node({ kind: "rule", ruleIndex, head, bindings: output.bindings }, output.supports),
              ],
            });
        }
      }
      return rows;
    }

    /** Build absence evidence after lower relations complete; stop recursive failure paths with finite references. */
    function absenceEvidence(
      body: Immutable<Condition>,
      bindings: Bindings,
      visited: Set<string>,
      state: Pick<Row, "aliases" | "types"> = {},
    ): string {
      state = { aliases: state.aliases, types: state.types };
      tick();
      if (body.kind === "not") {
        const support = absenceEvidence(body.condition, bindings, visited, state);
        return node(
          { kind: "not" },
          [support],
          nodes.get(support)!.status === "matched" ? "failed" : "matched",
        );
      }
      if (body.kind === "and") {
        let rows: Row[] = [{ bindings, supports: [], ...state }];
        const failures: string[] = [];
        for (const child of body.conditions) {
          const next: Row[] = [];
          for (const row of rows) {
            const matches = evaluate(child, row);
            if (!matches.length)
              failures.push(
                node(
                  { kind: "and" },
                  [...row.supports, absenceEvidence(child, row.bindings, visited, row)],
                  "failed",
                ),
              );
            for (const match of matches) {
              if (next.length >= limits.maxTuples)
                fail("incomplete", "join-limit", "Failure evidence join exceeded maxTuples.");
              next.push(match);
            }
          }
          rows = next;
          if (!rows.length) return node({ kind: "and" }, failures, "failed");
        }
        return node(
          { kind: "and" },
          rows.flatMap((row) => row.supports),
        );
      }
      if (body.kind === "or") {
        const supports = body.conditions.map((child) =>
          absenceEvidence(child, bindings, visited, state),
        );
        return node(
          { kind: "or" },
          supports,
          supports.some((id) => nodes.get(id)!.status === "matched") ? "matched" : "failed",
        );
      }
      const predicate = body.predicate;
      if (comparisons.has(predicate.name)) {
        const left = resolve(predicate.terms[0], bindings),
          right = resolve(predicate.terms[1], bindings);
        if (predicate.name !== "eq" && (!left || !right))
          fail("invalid", "unbound-comparison", "Comparison evidence requires bound operands.");
        const success =
          predicate.name === "eq"
            ? unifyEquality(predicate.terms[0], predicate.terms[1], {
                bindings,
                supports: [],
                ...state,
              }) !== null
            : compareTerms(predicate.name, left!, right!);
        return node(
          {
            kind: "comparison",
            operator: predicate.name as "eq",
            left: left ?? symbolicTerm(predicate.terms[0]),
            right: right ?? symbolicTerm(predicate.terms[1]),
          },
          [],
          success ? "matched" : "failed",
        );
      }
      const matches = evaluate(body, { bindings, supports: [], ...state });
      if (matches.length)
        return node(
          { kind: "or" },
          matches.flatMap((row) => row.supports),
        );
      const instantiated = {
        name: predicate.name,
        terms: predicate.terms.map((term) => resolve(term, bindings) ?? term),
      };
      const key = stringifyValues(instantiated);
      const ground = instantiated.terms.every((term) => term.kind !== "variable");
      if (visited.has(key) && ground)
        return node(
          { kind: "recursive-reference", tuple: instantiated as Immutable<Fact> },
          [],
          "failed",
        );
      const supports: string[] = [];
      if (ground) {
        const next = new Set([...visited, key]);
        for (const [ruleIndex, rule] of rules.entries()) {
          const headBindings = unifyRule(ruleIndex, instantiated as Immutable<Fact>, {});
          if (headBindings && rule.body)
            supports.push(
              absenceEvidence(rule.body, headBindings, next, { types: ruleQualifiers[ruleIndex] }),
            );
        }
      }
      return node(
        {
          kind: "absence",
          query: instantiated,
          completedStratum: strata.get(predicateKey(predicate)) ?? 0,
        },
        supports,
        "failed",
      );
    }

    // Stored tuples are unconditional proofs. Successful rules add tuples to the same
    // typed relation; a matching rule with a false body cannot remove a stored proof.
    for (const fact of facts) insert(fact, () => node({ kind: "fact", fact, factId: null }, []));
    let rounds = 0;
    for (const stratum of [...new Set(strata.values())].sort((a, b) => a - b)) {
      const selected = rules
        .map((rule, ruleIndex) => ({ rule, ruleIndex }))
        .filter(
          ({ rule, ruleIndex }) =>
            !demandedRules.has(ruleIndex) && strata.get(predicateKey(rule.head)) === stratum,
        );
      if (!selected.length) continue;
      let changed: boolean;
      do {
        if (++rounds > limits.maxIterations)
          fail(
            "incomplete",
            "iteration-limit",
            "Finite closure did not converge within maxIterations.",
          );
        changed = false;
        for (const { rule, ruleIndex } of selected) {
          for (const row of evaluate(rule.body, {
            bindings: {},
            supports: [],
            types: ruleQualifiers[ruleIndex],
          })) {
            if (!qualified(ruleIndex, row.bindings)) continue;
            const head = groundPredicate(rule.head, row.bindings);
            if (!unify(rule.head, head, row.bindings)) continue;
            changed =
              insert(head, () =>
                node({ kind: "rule", ruleIndex, head, bindings: row.bindings }, row.supports),
              ) || changed;
          }
        }
      } while (changed);
    }
    onComplete?.({
      match: (predicate, initial) => {
        try {
          tick();
          if (comparisons.has(predicate.name))
            fail(
              "unsupported",
              "pattern-comparison",
              "Completed pattern observations require a relation predicate.",
            );
          for (const term of predicate.terms) validateTerm(term);
          const rows = evaluate(
            { kind: "predicate", predicate },
            { bindings: initial, supports: [] },
          );
          const matches = rows.map((row) => ({
            fact: groundPredicate(predicate, row.bindings),
            bindings: row.bindings,
          }));
          if (matches.length > limits.maxTuples)
            fail(
              "incomplete",
              "pattern-limit",
              "Completed pattern observations exceeded maxTuples.",
            );
          return { kind: "success", matches };
        } catch (error) {
          if (error instanceof ReferenceFailure) return error.outcome;
          throw error;
        }
      },
      hasTuple: (fact) =>
        (relations.get(predicateKey(fact))?.has(tupleKey(fact)) ?? false) ||
        evaluate({ kind: "predicate", predicate: fact }, { bindings: {}, supports: [] }).length > 0,
      completedStratum: (predicate) => strata.get(predicateKey(predicate)) ?? 0,
      unify,
      unifyRule,
      compare,
      compareTerms,
      comparisonSupports,
      unifyEquality,
      propagateAliases,
    });
    const matches = evaluate(
      { kind: "predicate", predicate: query },
      { bindings: {}, supports: [] },
    );
    const bindings = normalizeBindings(matches.map((row) => row.bindings));
    const value = matches.length > 0;
    const roots = matches.flatMap((row) => row.supports);
    if (!value) roots.push(absenceEvidence({ kind: "predicate", predicate: query }, {}, new Set()));
    const reachable = new Set<string>();
    /** Retain only evidence supporting the queried result, not unrelated closure work. */
    function visit(id: string) {
      if (reachable.has(id)) return;
      reachable.add(id);
      for (const support of nodes.get(id)!.supports) visit(support);
    }
    roots.forEach(visit);
    return {
      kind: "success",
      normalization: "typed-set",
      rawMultiplicity: {
        kind: "unavailable",
        reason:
          "The finite oracle derives typed sets and finite witnesses; it does not define public bag multiplicity.",
      },
      answer:
        result === "check"
          ? { kind: "boolean", value }
          : result === "bindings"
            ? { kind: "bindings", bindings }
            : {
                kind: "proof",
                value,
                evidence: {
                  roots: [...new Set(roots)],
                  nodes: [...reachable].map((id) => nodes.get(id)!),
                },
              },
    };
  } catch (error) {
    if (error instanceof ReferenceFailure) return error.outcome;
    throw error;
  }
}

/** Canonicalize complete rows without coercion or locale-dependent sorting. */
export function normalizeBindings(rows: readonly Immutable<Bindings>[]): Bindings[] {
  const unique = new Map<string, Bindings>();
  for (const row of rows) {
    const names = Object.keys(row).sort();
    const key = stringifyValues(names.map((name) => [name, termKey(row[name])]));
    unique.set(key, Object.fromEntries(names.map((name) => [name, row[name]])));
  }
  return [...unique.keys()].sort().map((key) => unique.get(key)!);
}

/** Preserve tags and identity types in relation and projected-row keys. */
function termKey(term: Immutable<GroundTerm>) {
  return term.kind === "identity"
    ? ["identity", term.type, term.id]
    : ["constant", typeof term.value === "bigint" ? "number" : typeof term.value, term.value];
}
/** Predicate names and arities jointly identify relations. */
function predicateKey(predicate: Immutable<Predicate>): string {
  return stringifyValues([predicate.name, predicate.terms.length]);
}
/** Tuple keys deliberately exclude evidence and derivation path. */
function tupleKey(fact: Immutable<Fact>): string {
  return stringifyValues(fact.terms.map(termKey));
}
/** Match qualifiers and repeated variables without mutating the caller's binding scope. */
function unify(
  pattern: Immutable<Predicate>,
  fact: Immutable<Fact>,
  initial: Bindings,
): Bindings | null {
  if (predicateKey(pattern) !== predicateKey(fact)) return null;
  const bindings = { ...initial };
  for (let i = 0; i < pattern.terms.length; i++) {
    const term = pattern.terms[i],
      value = fact.terms[i];
    if (term.kind === "runtime")
      throw Error("The static reference evaluator does not support runtime terms.");
    if (term.kind === "variable") {
      if (term.qualifier && !sourceQualifierMatches(value, term.qualifier)) return null;
      if (
        Object.hasOwn(bindings, term.name) &&
        stringifyValues(termKey(bindings[term.name])) !== stringifyValues(termKey(value))
      )
        return null;
      Object.defineProperty(bindings, term.name, {
        value,
        enumerable: true,
        configurable: true,
        writable: true,
      });
    } else if (stringifyValues(termKey(term)) !== stringifyValues(termKey(value))) return null;
  }
  return bindings;
}
/** Resolve a term only from its current clause or correlated input bindings. */
function resolve(term: Immutable<Term>, bindings: Bindings): Immutable<GroundTerm> | undefined {
  if (term.kind === "runtime")
    throw Error("The static reference evaluator does not support runtime terms.");
  return term.kind === "variable"
    ? Object.hasOwn(bindings, term.name)
      ? bindings[term.name]
      : undefined
    : term;
}
/** Ground a validated head or correlated predicate without generating domain values. */
function groundPredicate(predicate: Immutable<Predicate>, bindings: Bindings): Fact {
  return {
    name: predicate.name,
    terms: predicate.terms.map((term) => {
      const value = resolve(term, bindings);
      if (!value)
        fail("invalid", "unsafe-head", "A predicate could not be grounded from finite bindings.");
      return value;
    }),
  };
}
/** Collect original predicate leaves without consulting compiled representations. */
function bodyPredicates(body: Immutable<Condition> | undefined): Immutable<Predicate>[] {
  if (!body) return [];
  if (body.kind === "predicate") return [body.predicate];
  return body.kind === "not"
    ? bodyPredicates(body.condition)
    : body.conditions.flatMap(bodyPredicates);
}
type BindingState = { bound: Set<string>; aliases: readonly (readonly [string, string])[] };
function closeBindings(state: BindingState): BindingState {
  const bound = new Set(state.bound);
  let changed: boolean;
  do {
    changed = false;
    for (const [left, right] of state.aliases) {
      if (!bound.has(left) && !bound.has(right)) continue;
      for (const name of [left, right])
        if (!bound.has(name)) {
          bound.add(name);
          changed = true;
        }
    }
  } while (changed);
  return { ...state, bound };
}
function validateBody(
  body: Immutable<Condition> | undefined,
  input: BindingState[],
): BindingState[] {
  if (!body) return input;
  if (body.kind === "and")
    return body.conditions.reduce((states, child) => validateBody(child, states), input);
  if (body.kind === "or") return body.conditions.flatMap((child) => validateBody(child, input));
  if (body.kind === "not") {
    for (const state of input)
      for (const predicate of bodyPredicates(body.condition))
        for (const term of predicate.terms)
          if (term.kind === "variable" && !state.bound.has(term.name))
            fail(
              "invalid",
              "unsafe-negation",
              `Negated variable ${term.name} is not correlated to a positive binding.`,
            );
    validateBody(body.condition, input);
    return input;
  }
  const predicate = body.predicate;
  if (comparisons.has(predicate.name) && predicate.terms.length !== 2)
    fail("invalid", "comparison-arity", "Comparisons require two operands.");
  return input.map((state) => {
    const bound = new Set(state.bound);
    if (predicate.name === "eq") {
      const [left, right] = predicate.terms;
      const aliases = [...state.aliases];
      if (left.kind === "variable" && right.kind === "variable")
        aliases.push([left.name, right.name]);
      else for (const term of predicate.terms) if (term.kind === "variable") bound.add(term.name);
      return closeBindings({ bound, aliases });
    }
    if (comparisons.has(predicate.name)) {
      for (const term of predicate.terms) {
        if (term.kind === "variable" && !bound.has(term.name))
          fail("invalid", "unbound-comparison", `Comparison variable ${term.name} is unbound.`);
        if (predicate.name !== "neq" && term.kind === "identity")
          fail("invalid", "identity-comparison", "Ordering requires constants.");
      }
      return state;
    }
    for (const term of predicate.terms) if (term.kind === "variable") bound.add(term.name);
    return closeBindings({ ...state, bound });
  });
}
function propagateAliases(initial: Bindings, aliases: Row["aliases"]): Bindings | null {
  const bindings = { ...initial };
  let changed: boolean;
  do {
    changed = false;
    for (const [left, right] of aliases ?? []) {
      const a = Object.hasOwn(bindings, left) ? bindings[left] : undefined,
        b = Object.hasOwn(bindings, right) ? bindings[right] : undefined;
      if (a && b && !compareTerms("eq", a, b)) return null;
      if (a && !b) {
        Object.defineProperty(bindings, right, {
          value: a,
          enumerable: true,
          writable: true,
          configurable: true,
        });
        changed = true;
      }
      if (b && !a) {
        Object.defineProperty(bindings, left, {
          value: b,
          enumerable: true,
          writable: true,
          configurable: true,
        });
        changed = true;
      }
    }
  } while (changed);
  return bindings;
}
function unifyEquality(left: Immutable<Term>, right: Immutable<Term>, input: Row): Row | null {
  const a = resolve(left, input.bindings),
    b = resolve(right, input.bindings);
  if (!comparisonSupports("eq", a ?? left, b ?? right)) return null;
  if (a && b) return compareTerms("eq", a, b) ? input : null;
  const aliases = [...(input.aliases ?? [])];
  const bindings = { ...input.bindings };
  if (left.kind === "variable" && right.kind === "variable") aliases.push([left.name, right.name]);
  if (!a && b && left.kind === "variable")
    Object.defineProperty(bindings, left.name, {
      value: b,
      enumerable: true,
      writable: true,
      configurable: true,
    });
  if (!b && a && right.kind === "variable")
    Object.defineProperty(bindings, right.name, {
      value: a,
      enumerable: true,
      writable: true,
      configurable: true,
    });
  const propagated = propagateAliases(bindings, aliases);
  if (!propagated) return null;
  const types = new Map(input.types);
  for (const term of [left, right])
    if (term.kind === "variable" && term.qualifier) types.set(term.name, term.qualifier);
  for (const [name, qualifier] of types) {
    const connected = new Set([name]);
    let changed: boolean;
    do {
      changed = false;
      for (const [a, b] of aliases)
        if (connected.has(a) || connected.has(b))
          for (const member of [a, b])
            if (!connected.has(member)) {
              connected.add(member);
              changed = true;
            }
    } while (changed);
    for (const member of connected) {
      if (types.has(member) && types.get(member) !== qualifier) return null;
      if (
        Object.hasOwn(propagated, member) &&
        !sourceQualifierMatches(propagated[member], qualifier)
      )
        return null;
    }
  }
  return { ...input, bindings: propagated, aliases, types };
}
function symbolicTerm(term: Immutable<Term>): Immutable<Term> {
  return term.kind === "variable"
    ? {
        kind: "variable",
        name: term.name,
        ...(term.qualifier ? { qualifier: term.qualifier } : {}),
      }
    : term;
}
function comparisonSupports(
  operator: string,
  left: Immutable<Term>,
  right: Immutable<Term>,
): boolean {
  if (left.kind === "runtime" || right.kind === "runtime")
    throw Error("The static reference evaluator does not support runtime terms.");
  if (left.kind !== "variable" && right.kind !== "variable")
    return compareTerms(operator, left, right);
  if (operator !== "eq") return false;
  if (left.kind === "variable" && left.qualifier && right.kind !== "variable")
    return sourceQualifierMatches(right, left.qualifier);
  if (right.kind === "variable" && right.qualifier && left.kind !== "variable")
    return sourceQualifierMatches(left, right.qualifier);
  return !(
    left.kind === "variable" &&
    right.kind === "variable" &&
    left.qualifier &&
    right.qualifier &&
    left.qualifier !== right.qualifier
  );
}
function compareTerms(
  operator: string,
  left: Immutable<GroundTerm>,
  right: Immutable<GroundTerm>,
): boolean {
  if (operator === "eq" || operator === "neq") {
    const equal = stringifyValues(termKey(left)) === stringifyValues(termKey(right));
    return operator === "eq" ? equal : !equal;
  }
  if (left.kind !== "constant" || right.kind !== "constant")
    fail("invalid", "identity-comparison", "Ordering requires constants.");
  return compare(operator, left.value, right.value);
}
/** Record polarity structurally; negative cycles cannot receive finite strata. */
function dependencies(
  body: Immutable<Condition> | undefined,
  negative = false,
): Omit<Edge, "from">[] {
  if (!body) return [];
  if (body.kind === "predicate")
    return comparisons.has(body.predicate.name)
      ? []
      : [{ to: predicateKey(body.predicate), negative }];
  if (body.kind === "not") return dependencies(body.condition, !negative);
  return body.conditions.flatMap((child) => dependencies(child, negative));
}
/** Relax simple dependency inequalities instead of using the production SCC planner. */
function stratify(keys: string[], edges: Edge[]): Map<string, number> {
  const strata = new Map(keys.map((key) => [key, 0]));
  for (let round = 0; round <= strata.size; round++) {
    let changed = false;
    for (const edge of edges) {
      const required = strata.get(edge.to)! + Number(edge.negative);
      if (required > strata.get(edge.from)!) {
        strata.set(edge.from, required);
        changed = true;
      }
    }
    if (!changed) return strata;
  }
  fail(
    "invalid",
    "unstratified-negation",
    "A negative dependency cycle prevents completed lower strata.",
  );
}
/** Implement the frozen constant-comparison contract, including mixed-type false results. */
function compare(
  operator: string,
  left: string | number | bigint | boolean,
  right: string | number | bigint | boolean,
): boolean {
  if (
    (typeof left === "number" || typeof left === "bigint") &&
    (typeof right === "number" || typeof right === "bigint")
  ) {
    left = BigInt(left);
    right = BigInt(right);
  }
  if (operator === "eq") return left === right;
  if (operator === "neq") return left !== right;
  if (typeof left !== typeof right) return false;
  if (operator === "lt") return left < right;
  if (operator === "lte") return left <= right;
  if (operator === "gt") return left > right;
  return left >= right;
}
/** Validate tagged constants locally rather than importing runtime validation. */
function validateTerm(term: Immutable<Term>) {
  if (term.kind !== "constant") return;
  if (typeof term.value === "number" && !Number.isSafeInteger(term.value))
    fail("invalid", "invalid-constant", "Numeric constants must be safe integers.");
  if (
    typeof term.value === "bigint" &&
    (term.value < -9223372036854775808n || term.value > 9223372036854775807n)
  )
    fail("invalid", "invalid-constant", "Integer outside signed int64 range.");
  if (typeof term.value === "string" && new TextEncoder().encode(term.value).length > 65535)
    fail("invalid", "invalid-constant", "String constants exceed the 65535-byte limit.");
  if (!["number", "bigint", "string", "boolean"].includes(typeof term.value))
    fail("invalid", "invalid-constant", "Constants must be strings, integers or booleans.");
}
class ReferenceFailure extends Error {
  constructor(readonly outcome: Exclude<ReferenceOutcome, { kind: "success" }>) {
    super(outcome.reason);
  }
}
/** Carry explicit invalid, unsupported and incomplete outcomes through nested evaluation. */
function fail(kind: "invalid" | "unsupported" | "incomplete", code: string, reason: string): never {
  throw new ReferenceFailure({ kind, code, reason, diagnostics: [{ code, reason, nodeIds: [] }] });
}

export function sourceQualifierMatches(value: Immutable<GroundTerm>, qualifier: string): boolean {
  const primitive =
    qualifier === "int"
      ? "number"
      : qualifier === "string" || qualifier === "boolean"
        ? qualifier
        : undefined;
  return primitive === undefined
    ? value.kind === "identity" && value.type === qualifier
    : value.kind === "constant" &&
        (primitive === "number" ? isIntegerValue(value.value) : typeof value.value === primitive);
}

export function sourceQualifierTag(qualifier: string): readonly string[] {
  return qualifier === "int"
    ? ["constant", "int"]
    : qualifier === "string"
      ? ["constant", "str"]
      : qualifier === "boolean"
        ? ["constant", "bool"]
        : ["identity", qualifier];
}
