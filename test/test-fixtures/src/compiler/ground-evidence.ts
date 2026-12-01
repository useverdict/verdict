import { stringifyValues } from "../../../../packages/values/src/index.js";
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
  TraceEvidence,
} from "../../../../packages/engine/src/planning/experiments/contracts.js";
import { finiteGrounding, readEvidenceGraph } from "./evidence.js";
import {
  evaluateReferenceContext,
  sourceQualifierMatches,
  sourceQualifierTag,
  type ReferenceContext,
} from "./reference-evaluator.js";
import type { SuccessfulEvidenceResult } from "./successful-evidence.js";

type Input = Omit<Parameters<EvaluateReference>[0], "result"> & {
  readonly evidence: TraceEvidence;
  readonly bindings?: Immutable<Bindings>;
  readonly recursiveCuts?: readonly string[];
};
type Node = TraceEvidence["nodes"][number];
const comparisons = new Set(["eq", "neq", "lt", "lte", "gt", "gte"]);

/** Validate finite grounded proofs with guaranteed local bindings against original source bodies. */
export function validateGroundEvidence(input: Input): SuccessfulEvidenceResult {
  const finish = (
    kind: SuccessfulEvidenceResult["kind"],
    issues: readonly string[],
  ): SuccessfulEvidenceResult => ({ kind, valid: kind === "valid", issues });
  try {
    let work = 0;
    const workLimit = input.limits.maxTuples * input.limits.maxIterations;
    function tick(depth = 0) {
      if (++work > workLimit || depth > 256)
        throw new ValidationFailure("incomplete", "Ground evidence work or depth limit exceeded");
    }
    const recursiveComponents = sourceRecursiveComponents(input.rules, tick);
    const { outcome, context } = evaluateReferenceContext({ ...input, result: "check" });
    if (outcome.kind !== "success") return finish(outcome.kind, [outcome.reason]);
    if (!context || outcome.answer.kind !== "boolean")
      return finish("invalid", ["Reference completion is unavailable"]);
    if (Array.isArray(input.evidence?.nodes)) {
      for (const node of input.evidence.nodes) {
        tick();
        if (Array.isArray(node?.supports))
          for (let index = 0; index < node.supports.length; index++) tick();
      }
    }
    const issues: string[] = [];
    const graph = readEvidenceGraph(input.evidence, "actual", issues);
    if (!graph) return finish("invalid", issues);
    if (!graph.roots.length) return finish("invalid", ["Ground evidence has no roots"]);
    const reachable = new Set<string>(),
      pending = [...graph.roots];
    while (pending.length) {
      tick();
      const id = pending.pop()!;
      if (reachable.has(id)) continue;
      reachable.add(id);
      pending.push(...graph.nodes.get(id)!.supports);
    }
    if (reachable.size !== graph.nodes.size)
      return finish("invalid", ["Actual evidence has disconnected nodes"]);
    const stored = new Set(input.facts.map(atom));
    const recursiveCuts = new Set(input.recursiveCuts ?? []);
    const get = (id: string) => graph.nodes.get(id)!;
    const status = (node: Node, value: boolean) =>
      (node.claim.kind === "absence" && !value && node.status === "matched") ||
      node.status === (value ? "matched" : "failed");
    const memo = new Map<string, boolean>();
    const { matches, unique, pattern, observe, clauseBody } = createSourceObserver(
      input,
      context,
      tick,
    );
    // Source phases stay ordered; contexts within a phase are sets and may reuse earlier proof edges.
    function covers(
      supports: readonly string[],
      count: number,
      matches: (id: string, index: number) => boolean,
      expandFrontier = false,
      phaseEnds: readonly number[] = Array.from({ length: count }, (_, index) => index + 1),
    ): boolean {
      const pending = [...supports];
      let next = 0,
        start = 0;
      for (const end of phaseEnds) {
        const remaining = new Set(Array.from({ length: end - start }, (_, index) => start + index));
        start = end;
        const cover = (id: string): boolean => {
          let covered = false;
          for (const index of remaining) {
            tick();
            if (matches(id, index)) {
              remaining.delete(index);
              covered = true;
            }
          }
          return covered;
        };
        while (remaining.size) {
          tick();
          if (next < pending.length && cover(pending[next])) {
            next++;
            continue;
          }
          let reused = false;
          for (let previous = 0; previous < next; previous++) {
            if (cover(pending[previous])) reused = true;
          }
          if (reused) continue;
          const group = next < pending.length ? get(pending[next]) : undefined;
          if (
            !expandFrontier ||
            group?.claim.kind !== "or" ||
            group.status !== "matched" ||
            !group.supports.length
          )
            return false;
          pending.splice(next, 1, ...group.supports);
          if (pending.length > input.limits.maxTuples)
            throw new ValidationFailure("incomplete", "Grouped binding frontier exceeds maxTuples");
        }
      }
      return next === pending.length;
    }
    function ground(
      predicate: Immutable<Predicate>,
      bindings: Immutable<Bindings>,
    ): Immutable<Fact> {
      return {
        name: predicate.name,
        terms: predicate.terms.map((term) => resolve(term, bindings)),
      };
    }
    function truth(
      body: Immutable<Condition> | undefined,
      bindings: Immutable<Bindings>,
      depth: number,
    ): boolean {
      tick(depth);
      return observe(body, bindings, depth + 1).length > 0;
    }
    function relationProof(
      id: string,
      fact: Immutable<Predicate>,
      value: boolean,
      depth: number,
      initial: Immutable<Bindings> = {},
    ): boolean {
      tick(depth);
      const key = stringifyValues([id, boundPatternKey(fact, initial), value]);
      const known = memo.get(key);
      if (known !== undefined) return known;
      const node = get(id),
        claim = node.claim;
      if (!status(node, value) || matches(fact, initial).length > 0 !== value) return false;
      // Local source correspondence is coinductive; finite grounding below supplies the seed.
      memo.set(key, true);
      let valid = false;
      if (
        (claim.kind === "and" && node.supports.length === 1) ||
        (claim.kind === "or" && node.supports.length > 0)
      ) {
        valid = node.supports.every((child) =>
          relationProof(child, fact, value, depth + 1, initial),
        );
      } else if (claim.kind === "fact") {
        if (claim.factId !== null)
          throw new ValidationFailure("unsupported", "Reference facts do not carry storage IDs");
        valid =
          value &&
          !node.supports.length &&
          context!.unify(fact, claim.fact, { ...initial }) !== null &&
          stored.has(atom(claim.fact));
      } else if (claim.kind === "rule" && value) {
        const source = input.rules[claim.ruleIndex];
        if (
          Number.isSafeInteger(claim.ruleIndex) &&
          source &&
          context!.unify(fact, claim.head, { ...initial }) !== null
        ) {
          const bindings = context!.unifyRule(claim.ruleIndex, claim.head, { ...claim.bindings });
          const direct =
              bindings !== null &&
              node.supports.length === 1 &&
              bodyProof(node.supports[0], source.body, bindings, true, depth + 1),
            wrapped =
              bindings !== null &&
              node.supports.length === 1 &&
              sourceQualifierChecks(source, bindings).length > 0 &&
              qualifierWrapperProof(node.supports[0], source, bindings, true, depth + 1),
            selected =
              bindings === null || node.supports.length !== 1
                ? []
                : direct
                  ? selectedBindingSets(node.supports[0], source.body, bindings, depth + 1)
                  : wrapped
                    ? get(node.supports[0]).supports.flatMap((support) =>
                        selectedBindingSets(support, source.body, bindings, depth + 1),
                      )
                    : [];
          const headNames = new Set(
            source.head.terms.flatMap((term) => (term.kind === "variable" ? [term.name] : [])),
          );
          const keys = Object.keys(claim.bindings);
          valid =
            bindings !== null &&
            bindingKey(bindings) === bindingKey(claim.bindings) &&
            node.supports.length === 1 &&
            selected.some((names) => {
              const required = new Set([...headNames, ...names]);
              return keys.length === required.size && keys.every((name) => required.has(name));
            }) &&
            (direct || wrapped);
        }
      } else if (claim.kind === "absence" && !value) {
        const completed = pattern(fact, initial);
        const clauses = input.rules.flatMap((_, ruleIndex) => {
          const clause = clauseBody(ruleIndex, completed);
          return clause ? [{ ...clause, ruleIndex }] : [];
        });
        type Clause = (typeof clauses)[number];
        const obligations: (
          | { kind: "body"; clause: Clause }
          | { kind: "completion"; clause: Clause; output: Bindings }
        )[] = [];
        for (const clause of clauses) {
          const outputs = observe(clause.body, {}, depth + 1);
          if (outputs.length)
            outputs.forEach((output) => obligations.push({ kind: "completion", clause, output }));
          else obligations.push({ kind: "body", clause });
        }
        valid =
          bindingsBelongTo(claim.query, claim.bindings ?? {}) &&
          boundPatternKey(claim.query, claim.bindings ?? {}) === boundPatternKey(fact, initial) &&
          claim.completedStratum === context!.completedStratum(completed) &&
          (recursiveCuts.has(id)
            ? recursiveComponents.has(relation(completed)) && node.supports.length === 0
            : covers(
                node.supports,
                obligations.length,
                (id, index) => {
                  const obligation = obligations[index];
                  return obligation.kind === "body"
                    ? bodyProof(id, obligation.clause.body, {}, false, depth + 1)
                    : rejectedRuleProof(
                        id,
                        obligation.clause,
                        obligation.output,
                        observe(obligation.clause.body, {}, depth + 1),
                        depth + 1,
                      );
                },
                false,
                clauses.reduce<number[]>((ends, clause) => {
                  const count = observe(clause.body, {}, depth + 1).length || 1;
                  ends.push((ends.at(-1) ?? 0) + count);
                  return ends;
                }, []),
              ));
      } else if (claim.kind === "recursive-reference") {
        const completed = pattern(fact, initial);
        valid =
          !value &&
          !node.supports.length &&
          completed.terms.every((term) => term.kind !== "variable") &&
          atom(claim.tuple) === atom(completed as Immutable<Fact>) &&
          recursiveComponents.has(relation(claim.tuple));
      }
      memo.set(key, valid);
      return valid;
    }
    function rejectedRuleProof(
      id: string,
      clause: NonNullable<ReturnType<typeof clauseBody>> & { ruleIndex: number },
      output: Bindings,
      outputs: readonly Bindings[],
      depth: number,
    ): boolean {
      tick(depth);
      const source = input.rules[clause.ruleIndex];
      const bindings = completedRuleBindings(clause, output);
      const node = get(id),
        claim = node.claim;
      return (
        claim.kind === "rule" &&
        status(node, false) &&
        node.supports.length === 1 &&
        claim.ruleIndex === clause.ruleIndex &&
        bindingKey(claim.bindings) === bindingKey(bindings) &&
        atom(claim.head) === atom(ground(source.head, bindings)) &&
        context!.unifyRule(clause.ruleIndex, claim.head, { ...claim.bindings }) === null &&
        (qualifierWrapperProof(node.supports[0], source, bindings, false, depth + 1) ||
          failedQualifierFrontierProof(
            node.supports[0],
            source,
            outputs.map((row) => completedRuleBindings(clause, row)),
            depth + 1,
          ))
      );
    }
    function completedRuleBindings(
      clause: NonNullable<ReturnType<typeof clauseBody>>,
      output: Bindings,
    ): Bindings {
      const bindings: Bindings = {};
      for (const [name, alias] of Object.entries(clause.bindings)) {
        const value = alias.kind === "variable" ? output[alias.name] : alias;
        if (value?.kind === "runtime")
          throw new ValidationFailure(
            "unsupported",
            "Static evidence cannot certify runtime terms",
          );
        if (value) bindings[name] = value;
      }
      return bindings;
    }
    /** A set-valued completion node may be shared by every rejected rule binding in one clause. */
    function failedQualifierFrontierProof(
      id: string,
      source: (typeof input.rules)[number],
      bindings: readonly Bindings[],
      depth: number,
    ): boolean {
      tick(depth);
      const node = get(id);
      if (node.claim.kind !== "and" || !status(node, false) || !bindings.length) return false;
      type Obligation =
        | { kind: "body"; bindings: Bindings }
        | { kind: "check"; check: ReturnType<typeof sourceQualifierChecks>[number] };
      const obligations: Obligation[] = bindings.map((row) => ({ kind: "body", bindings: row }));
      const phaseEnds = [obligations.length];
      let active = bindings.map((row) => ({
        bindings: row,
        checks: sourceQualifierChecks(source, row),
      }));
      const checkCount = Math.max(...active.map((row) => row.checks.length));
      for (let index = 0; index < checkCount && active.length; index++) {
        const next: typeof active = [];
        for (const row of active) {
          const check = row.checks[index];
          if (!check) return false;
          obligations.push({ kind: "check", check });
          if (check.matches) next.push(row);
        }
        phaseEnds.push(obligations.length);
        active = next;
      }
      if (active.length) return false;
      if (
        node.supports.some((child) => {
          const proof = get(child);
          return (
            proof.claim.kind === "comparison" &&
            (proof.claim.operator !== "eq" || proof.supports.length > 0)
          );
        })
      )
        return false;
      const seenChecks = new Set<string>();
      const supports = node.supports.filter((child) => {
        const proof = get(child),
          claim = proof.claim;
        if (claim.kind !== "comparison") return true;
        const key = stringifyValues([
          proof.status,
          claim.operator,
          termKey(claim.left),
          termKey(claim.right),
        ]);
        if (seenChecks.has(key)) return false;
        seenChecks.add(key);
        return true;
      });
      return covers(
        supports,
        obligations.length,
        (child, index) => {
          const obligation = obligations[index];
          if (obligation.kind === "body")
            return bodyProof(child, source.body, obligation.bindings, true, depth + 1);
          const proof = get(child),
            claim = proof.claim,
            check = obligation.check;
          return (
            claim.kind === "comparison" &&
            status(proof, check.matches) &&
            !proof.supports.length &&
            claim.operator === "eq" &&
            termKey(claim.left) === termKey(check.actual) &&
            termKey(claim.right) === termKey(check.expected)
          );
        },
        false,
        phaseEnds,
      );
    }
    function qualifierWrapperProof(
      id: string,
      source: (typeof input.rules)[number],
      bindings: Bindings,
      value: boolean,
      depth: number,
    ): boolean {
      tick(depth);
      const node = get(id),
        checks = sourceQualifierChecks(source, bindings);
      const firstFailure = checks.findIndex((check) => !check.matches),
        reached = firstFailure < 0 ? checks : checks.slice(0, firstFailure + 1);
      if (
        (value ? firstFailure >= 0 : firstFailure < 0) ||
        node.claim.kind !== "and" ||
        !status(node, value)
      )
        return false;
      return (
        node.supports.length === reached.length + 1 &&
        bodyProof(node.supports[0], source.body, bindings, true, depth + 1) &&
        reached.every((check, index) => {
          const proof = get(node.supports[index + 1]),
            claim = proof.claim;
          return (
            claim.kind === "comparison" &&
            status(proof, check.matches) &&
            proof.supports.length === 0 &&
            claim.operator === "eq" &&
            termKey(claim.left) === termKey(check.actual) &&
            termKey(claim.right) === termKey(check.expected)
          );
        })
      );
    }
    function bodyProof(
      id: string,
      body: Immutable<Condition> | undefined,
      bindings: Immutable<Bindings>,
      value: boolean,
      depth: number,
    ): boolean {
      tick(depth);
      const node = get(id),
        claim = node.claim;
      if (!status(node, value) || truth(body, bindings, depth + 1) !== value) return false;
      let valid = false;
      if (!body) valid = claim.kind === "and" && value && node.supports.length === 0;
      else if (body.kind === "predicate") {
        const predicate = pattern(body.predicate, bindings);
        if (comparisons.has(predicate.name)) {
          const fact = pattern(body.predicate, bindings);
          valid =
            claim.kind === "comparison" &&
            !node.supports.length &&
            claim.operator === fact.name &&
            termKey(
              claim.left.kind === "variable" && Object.hasOwn(bindings, claim.left.name)
                ? bindings[claim.left.name]
                : claim.left,
            ) === termKey(fact.terms[0]) &&
            termKey(
              claim.right.kind === "variable" && Object.hasOwn(bindings, claim.right.name)
                ? bindings[claim.right.name]
                : claim.right,
            ) === termKey(fact.terms[1]);
        } else valid = relationProof(id, body.predicate, value, depth + 1, bindings);
      } else if (body.kind === "not") {
        const support = node.supports.length === 1 ? get(node.supports[0]) : undefined;
        const certificate = support?.claim;
        valid =
          claim.kind === "not" &&
          node.supports.length === 1 &&
          (certificate?.kind === "no-match"
            ? value &&
              support!.status === "matched" &&
              support!.supports.length === 0 &&
              Object.entries(certificate.bindings).every(
                ([name, term]) =>
                  Object.hasOwn(bindings, name) && termKey(bindings[name]) === termKey(term),
              ) &&
              !truth(body.condition, certificate.bindings, depth + 1)
            : bodyProof(node.supports[0], body.condition, bindings, !value, depth + 1));
      } else if (body.kind === "and" && claim.kind === "and") {
        const obligations: { body: Immutable<Condition>; bindings: Bindings; value: boolean }[] =
          [];
        const phaseEnds: number[] = [];
        let rows: Bindings[] = [{ ...bindings }];
        for (const child of body.conditions) {
          const next: Bindings[] = [];
          for (const row of rows) {
            const outputs = observe(child, row, depth + 1);
            if (!outputs.length) obligations.push({ body: child, bindings: row, value: false });
            for (const output of outputs) {
              obligations.push({ body: child, bindings: output, value: true });
              next.push(output);
            }
            if (obligations.length > input.limits.maxTuples)
              throw new ValidationFailure(
                "incomplete",
                "Failed binding frontier exceeds maxTuples",
              );
          }
          phaseEnds.push(obligations.length);
          rows = unique(next);
          if (!rows.length) break;
        }
        valid = covers(
          node.supports,
          obligations.length,
          (child, index) => {
            const obligation = obligations[index];
            return bodyProof(
              child,
              obligation.body,
              obligation.bindings,
              obligation.value,
              depth + 1,
            );
          },
          !value,
          phaseEnds,
        );
      } else if (body.kind === "or" && claim.kind === "or") {
        valid = value
          ? node.supports.length > 0 &&
            node.supports.every((child) =>
              body.conditions.some((branch) => bodyProof(child, branch, bindings, true, depth + 1)),
            )
          : covers(node.supports, body.conditions.length, (child, index) =>
              bodyProof(child, body.conditions[index], bindings, false, depth + 1),
            );
      }
      // Unary Boolean groups may wrap a source proof without changing its construction.
      return (
        valid ||
        ((claim.kind === "and" || claim.kind === "or") &&
          node.supports.length === 1 &&
          bodyProof(node.supports[0], body, bindings, value, depth + 1))
      );
    }
    function sourceNames(body: Immutable<Condition> | undefined): Set<string> {
      if (!body) return new Set();
      if (body.kind === "predicate")
        return new Set(
          body.predicate.terms.flatMap((term) => (term.kind === "variable" ? [term.name] : [])),
        );
      if (body.kind === "not") return sourceNames(body.condition);
      return new Set(body.conditions.flatMap((child) => [...sourceNames(child)]));
    }
    function uniqueNameSets(rows: readonly ReadonlySet<string>[]): ReadonlySet<string>[] {
      const result = new Map<string, ReadonlySet<string>>();
      for (const row of rows) {
        tick();
        const names = [...row].sort();
        result.set(stringifyValues(names), new Set(names));
        if (result.size > input.limits.maxTuples)
          throw new ValidationFailure(
            "incomplete",
            "Selected binding alternatives exceed maxTuples",
          );
      }
      return [...result.values()];
    }
    function combineNameSets(
      left: readonly ReadonlySet<string>[],
      right: readonly ReadonlySet<string>[],
    ): ReadonlySet<string>[] {
      return uniqueNameSets(left.flatMap((a) => right.map((b) => new Set([...a, ...b]))));
    }
    function selectedBindingSets(
      id: string,
      body: Immutable<Condition> | undefined,
      bindings: Immutable<Bindings>,
      depth: number,
    ): ReadonlySet<string>[] {
      tick(depth);
      if (!bodyProof(id, body, bindings, true, depth + 1)) return [];
      if (!body) return [new Set()];
      if (body.kind === "predicate")
        return [
          body.predicate.name === "eq"
            ? new Set([...sourceNames(body)].filter((name) => Object.hasOwn(bindings, name)))
            : sourceNames(body),
        ];
      if (body.kind === "not") return [sourceNames(body.condition)];
      const proof = get(id);
      const transparent = () =>
        (proof.claim.kind === "and" || proof.claim.kind === "or") && proof.supports.length === 1
          ? selectedBindingSets(proof.supports[0], body, bindings, depth + 1)
          : [];
      if (
        (proof.claim.kind === "and" || proof.claim.kind === "or") &&
        proof.supports.length === 1 &&
        proof.claim.kind !== body.kind
      )
        return selectedBindingSets(proof.supports[0], body, bindings, depth + 1);
      if (proof.claim.kind !== body.kind) return [];
      let selected: ReadonlySet<string>[] = [new Set()];
      if (body.kind === "or") {
        for (const support of proof.supports) {
          const options = body.conditions.flatMap((branch) =>
            selectedBindingSets(support, branch, bindings, depth + 1),
          );
          if (!options.length) return transparent();
          selected = combineNameSets(selected, options);
        }
        return selected;
      }
      for (const child of body.conditions) {
        const options = proof.supports.flatMap((support) =>
          selectedBindingSets(support, child, bindings, depth + 1),
        );
        if (!options.length) return transparent();
        selected = combineNameSets(selected, options);
      }
      return selected;
    }
    const initial = { ...input.bindings };
    const rootMatches = matches(input.query, initial);
    function hasAbsenceAnchor(id: string, seen = new Set<string>()): boolean {
      if (seen.has(id)) return false;
      seen.add(id);
      const node = get(id);
      if (node.claim.kind === "absence") return true;
      return (
        (node.claim.kind === "and" || node.claim.kind === "or") &&
        node.supports.some((support) => hasAbsenceAnchor(support, seen))
      );
    }
    for (const root of graph.roots) {
      if (!relationProof(root, input.query, rootMatches.length > 0, 0, initial))
        return finish("invalid", [`Root ${root} does not prove the original ground query`]);
      if (!rootMatches.length && !hasAbsenceAnchor(root))
        return finish("invalid", [`Root ${root} has no completed absence anchor`]);
    }
    if (finiteGrounding(graph, () => tick()).size !== graph.nodes.size)
      return finish("invalid", ["Evidence contains a claim without finite grounding"]);
    return finish("valid", []);
  } catch (error) {
    if (error instanceof ValidationFailure) return finish(error.kind, [error.message]);
    throw error;
  }
}

/** Share bounded original-source observations and symbolic clause aliases between independent proof and occurrence checks. */
export function createSourceObserver(
  input: Pick<Input, "rules" | "limits">,
  context: ReferenceContext,
  tick: (depth?: number) => void,
) {
  const variables = new Map<number, Set<string>>(),
    qualifiers = new Map<number, Map<string, string>>();
  for (const [index, rule] of input.rules.entries()) {
    const names = new Set<string>(),
      types = new Map<string, string>();
    const pending: Immutable<Condition>[] = [
      { kind: "predicate", predicate: rule.head },
      ...(rule.body ? [rule.body] : []),
    ];
    while (pending.length) {
      tick();
      const body = pending.pop()!;
      if (body.kind === "predicate")
        for (const term of body.predicate.terms) {
          if (term.kind === "variable") {
            names.add(term.name);
            if (term.qualifier) types.set(term.name, term.qualifier);
          }
        }
      else if (body.kind === "not") pending.push(body.condition);
      else pending.push(...body.conditions);
    }
    variables.set(index, names);
    qualifiers.set(index, types);
  }
  const ground = (
    predicate: Immutable<Predicate>,
    bindings: Immutable<Bindings>,
  ): Immutable<Fact> => ({
    name: predicate.name,
    terms: predicate.terms.map((term) => resolve(term, bindings)),
  });
  const equalityAliases = new WeakMap<object, readonly (readonly [string, string])[]>();
  const equalityTypes = new WeakMap<object, ReadonlyMap<string, string>>();
  function copyBindings(bindings: Immutable<Bindings>): Bindings {
    const copy = { ...bindings };
    equalityAliases.set(copy, equalityAliases.get(bindings) ?? []);
    equalityTypes.set(copy, equalityTypes.get(bindings) ?? new Map());
    return copy;
  }
  const observations = new Map<
    string,
    readonly { readonly fact: Immutable<Fact>; readonly bindings: Bindings }[]
  >();
  function matches(predicate: Immutable<Predicate>, bindings: Immutable<Bindings>) {
    tick();
    const key = stringifyValues([predicate, bindingKey(bindings), constraintKey(bindings)]);
    const known = observations.get(key);
    if (known) return known;
    const result = context!.match(predicate, { ...bindings });
    if (result.kind !== "success") throw new ValidationFailure(result.kind, result.reason);
    const aliases = equalityAliases.get(bindings) ?? [];
    const types = equalityTypes.get(bindings) ?? new Map();
    const propagated = result.matches.flatMap((row) => {
      const bindings = context!.propagateAliases(row.bindings, aliases);
      if (!bindings) return [];
      equalityAliases.set(bindings, aliases);
      for (const [name, qualifier] of types)
        if (Object.hasOwn(bindings, name) && !sourceQualifierMatches(bindings[name], qualifier))
          return [];
      equalityTypes.set(bindings, types);
      return [{ ...row, bindings }];
    });
    observations.set(key, propagated);
    return propagated;
  }
  function unique(rows: readonly Bindings[]): Bindings[] {
    const result = new Map<string, Bindings>();
    for (const row of rows) {
      tick();
      result.set(stringifyValues([bindingKey(row), constraintKey(row)]), row);
    }
    if (result.size > input.limits.maxTuples)
      throw new ValidationFailure("incomplete", "Local binding frontier exceeds maxTuples");
    return [...result.values()];
  }
  function pattern(
    predicate: Immutable<Predicate>,
    bindings: Immutable<Bindings>,
  ): Immutable<Predicate> {
    return {
      name: predicate.name,
      terms: predicate.terms.map((term) =>
        term.kind === "variable" && Object.hasOwn(bindings, term.name) ? bindings[term.name] : term,
      ),
    };
  }
  function observe(
    body: Immutable<Condition> | undefined,
    bindings: Immutable<Bindings>,
    depth: number,
  ): Bindings[] {
    tick(depth);
    if (!body) return [copyBindings(bindings)];
    if (body.kind === "and") {
      let rows: Bindings[] = [copyBindings(bindings)];
      for (const child of body.conditions) {
        const next: Bindings[] = [];
        for (const row of rows)
          for (const output of observe(child, row, depth + 1)) {
            tick();
            next.push(output);
            if (next.length > input.limits.maxTuples)
              throw new ValidationFailure("incomplete", "Local binding join exceeds maxTuples");
          }
        rows = unique(next);
      }
      return rows;
    }
    if (body.kind === "or")
      return unique(body.conditions.flatMap((child) => observe(child, bindings, depth + 1)));
    if (body.kind === "not")
      return observe(body.condition, bindings, depth + 1).length ? [] : [copyBindings(bindings)];
    if (!comparisons.has(body.predicate.name))
      return matches(body.predicate, bindings).map((row) => row.bindings);
    if (body.predicate.name === "eq") {
      const [left, right] = body.predicate.terms;
      const row = context!.unifyEquality(left, right, {
        bindings: { ...bindings },
        supports: [],
        aliases: equalityAliases.get(bindings) ?? [],
        types: equalityTypes.get(bindings),
      });
      if (!row) return [];
      equalityAliases.set(row.bindings, row.aliases ?? []);
      equalityTypes.set(row.bindings, row.types ?? new Map());
      return [row.bindings];
    }
    const fact = ground(body.predicate, bindings);
    const [left, right] = fact.terms;
    return context!.compareTerms(fact.name, left, right) ? [copyBindings(bindings)] : [];
  }
  // Head aliases stay symbolic until a completed relation binds them; caller and clause names have separate scopes.
  function clauseBody(
    ruleIndex: number,
    query: Immutable<Predicate>,
    namespace = "rule",
    retainUnadmitted = false,
  ) {
    const rule = input.rules[ruleIndex];
    if (relation(rule.head) !== relation(query)) return null;
    const parents = new Map<string, string>(),
      values = new Map<string, Immutable<GroundTerm>>(),
      types = new Map<string, string>();
    let compatible = true;
    function root(key: string): string {
      while (parents.get(key) !== key) {
        tick();
        key = parents.get(key)!;
      }
      return key;
    }
    function slot(term: Immutable<Term>, scope: string): string {
      if (term.kind === "runtime")
        throw new ValidationFailure("unsupported", "Static evidence cannot certify runtime terms");
      const key = term.kind === "variable" ? `${scope}:${term.name}` : `ground:${termKey(term)}`;
      if (!parents.has(key)) parents.set(key, key);
      const target = root(key);
      if (term.kind === "variable") {
        const type = scope === "rule" ? qualifiers.get(ruleIndex)!.get(term.name) : term.qualifier;
        if (type) {
          if (types.has(target) && types.get(target) !== type) compatible = false;
          types.set(target, type);
        }
      } else values.set(target, term);
      return target;
    }
    function join(left: string, right: string) {
      left = root(left);
      right = root(right);
      const a = values.get(left),
        b = values.get(right),
        ta = types.get(left),
        tb = types.get(right);
      if ((a && b && termKey(a) !== termKey(b)) || (ta && tb && ta !== tb)) compatible = false;
      const value = a ?? b,
        type = ta ?? tb;
      if (value && type && (value.kind !== "identity" || value.type !== type)) compatible = false;
      parents.set(right, left);
      if (value) values.set(left, value);
      if (type) types.set(left, type);
    }
    for (const name of variables.get(ruleIndex)!) slot({ kind: "variable", name }, "rule");
    rule.head.terms.forEach((term, index) =>
      join(slot(term, "rule"), slot(query.terms[index], "query")),
    );
    if (!compatible && !retainUnadmitted) return null;
    function substitute(term: Immutable<Term>, preserveOccurrence = false): Immutable<Term> {
      if (term.kind !== "variable") return term;
      const target = root(`rule:${term.name}`),
        value = values.get(target);
      return (
        value ?? {
          kind: "variable",
          name: `${namespace}:${target}`,
          ...(preserveOccurrence && term.qualifier ? { qualifier: term.qualifier } : {}),
        }
      );
    }
    function body(
      source: Immutable<Condition> | undefined,
      depth = 0,
    ): Immutable<Condition> | undefined {
      tick(depth);
      if (!source) return undefined;
      if (source.kind === "predicate")
        return {
          kind: "predicate",
          predicate: {
            name: source.predicate.name,
            terms: source.predicate.terms.map((term) => substitute(term, true)),
          },
        };
      if (source.kind === "not")
        return { kind: "not", condition: body(source.condition, depth + 1)! };
      return {
        kind: source.kind,
        conditions: source.conditions.map((child) => body(child, depth + 1)!),
      };
    }
    return {
      admitted: compatible,
      body: body(rule.body),
      bindings: Object.fromEntries(
        [...variables.get(ruleIndex)!].map((name) => [
          name,
          substitute({ kind: "variable", name }),
        ]),
      ),
    };
  }

  function substitute(
    source: Immutable<Condition> | undefined,
    aliases: Readonly<Record<string, Immutable<Term>>>,
    depth = 0,
  ): Immutable<Condition> | undefined {
    tick(depth);
    if (!source) return undefined;
    if (source.kind === "predicate")
      return {
        kind: "predicate",
        predicate: {
          name: source.predicate.name,
          terms: source.predicate.terms.map((term) => {
            if (term.kind !== "variable") return term;
            const alias = aliases[term.name] ?? term;
            return alias.kind === "variable" && term.qualifier
              ? { ...alias, qualifier: term.qualifier }
              : alias;
          }),
        },
      };
    if (source.kind === "not")
      return { kind: "not", condition: substitute(source.condition, aliases, depth + 1)! };
    return {
      kind: source.kind,
      conditions: source.conditions.map((child) => substitute(child, aliases, depth + 1)!),
    };
  }

  function constraintKey(bindings: Immutable<Bindings>): string {
    const edges = (equalityAliases.get(bindings) ?? []).map(([left, right]) =>
      [left, right].sort(),
    );
    edges.sort((a, b) => {
      const x = stringifyValues(a),
        y = stringifyValues(b);
      return x < y ? -1 : x > y ? 1 : 0;
    });
    const types = [...(equalityTypes.get(bindings) ?? new Map())].sort(([a], [b]) =>
      a < b ? -1 : a > b ? 1 : 0,
    );
    return stringifyValues([edges, types]);
  }
  function allowsEquality(
    bindings: Immutable<Bindings>,
    left: Immutable<Term>,
    right: Immutable<Term>,
  ): boolean {
    const a =
      left.kind === "variable" && Object.hasOwn(bindings, left.name) ? bindings[left.name] : left;
    const b =
      right.kind === "variable" && Object.hasOwn(bindings, right.name)
        ? bindings[right.name]
        : right;
    if (a.kind === "runtime" || b.kind === "runtime")
      throw new ValidationFailure("unsupported", "Static evidence cannot certify runtime terms");
    if (a.kind !== "variable" && b.kind !== "variable") return context.compareTerms("eq", a, b);
    if (a.kind !== "variable" || b.kind !== "variable") return false;
    const reachable = new Set([a.name]);
    let changed: boolean;
    do {
      changed = false;
      for (const [left, right] of equalityAliases.get(bindings) ?? [])
        if (reachable.has(left) || reachable.has(right))
          for (const name of [left, right])
            if (!reachable.has(name)) {
              reachable.add(name);
              changed = true;
            }
    } while (changed);
    return reachable.has(b.name);
  }
  return {
    matches,
    unique,
    pattern,
    observe,
    clauseBody,
    substitute,
    constraintKey,
    allowsEquality,
  };
}

export { ValidationFailure as SourceObservationFailure };

function resolve(term: Immutable<Term>, bindings: Immutable<Bindings>): Immutable<GroundTerm> {
  if (term.kind === "runtime")
    throw new ValidationFailure("unsupported", "Static evidence cannot certify runtime terms");
  if (term.kind !== "variable") return term;
  if (!Object.hasOwn(bindings, term.name))
    throw new ValidationFailure("invalid", `Missing source binding ${term.name}`);
  return bindings[term.name];
}
function termKey(term: Immutable<Term>): string {
  if (term.kind === "runtime") return stringifyValues(["runtime", term.name]);
  if (term.kind === "variable")
    return stringifyValues(["variable", term.name, term.qualifier ?? null]);
  return stringifyValues(
    term.kind === "identity"
      ? ["identity", term.type, term.id]
      : ["constant", typeof term.value === "bigint" ? "number" : typeof term.value, term.value],
  );
}
function atom(fact: Immutable<Fact>): string {
  return stringifyValues([fact.name, fact.terms.map(termKey)]);
}
function boundPatternKey(predicate: Immutable<Predicate>, bindings: Immutable<Bindings>): string {
  const variables = new Map<string, number>();
  const terms = predicate.terms.map((term) => {
    if (term.kind !== "variable") return termKey(term);
    if (!term.qualifier && Object.hasOwn(bindings, term.name)) return termKey(bindings[term.name]);
    if (!variables.has(term.name)) variables.set(term.name, variables.size);
    return ["variable", variables.get(term.name), term.qualifier || null];
  });
  const supplied = Object.entries(bindings).flatMap(([name, value]) => {
    const index = variables.get(name);
    return index === undefined ? [] : ([[index, termKey(value)]] as const);
  });
  supplied.sort(([left], [right]) => left - right);
  return stringifyValues([predicate.name, terms, supplied]);
}
function bindingsBelongTo(predicate: Immutable<Predicate>, bindings: Immutable<Bindings>): boolean {
  const names = new Set(
    predicate.terms.flatMap((term) => (term.kind === "variable" ? [term.name] : [])),
  );
  return Object.keys(bindings).every((name) => names.has(name));
}
export function sourceQualifierChecks(
  rule: Immutable<{ head: Predicate; body?: Condition }>,
  bindings: Immutable<Bindings>,
) {
  return sourceVariableQualifiers(rule).flatMap(({ name, type: qualifier }) => {
    if (!Object.hasOwn(bindings, name)) return [];
    const value = bindings[name];
    const actual = {
      kind: "constant" as const,
      value: stringifyValues(
        value.kind === "identity"
          ? ["identity", value.type]
          : [
              "constant",
              typeof value.value === "number" || typeof value.value === "bigint"
                ? "int"
                : typeof value.value === "boolean"
                  ? "bool"
                  : "str",
            ],
      ),
    };
    return [
      {
        actual,
        expected: {
          kind: "constant" as const,
          value: stringifyValues(sourceQualifierTag(qualifier)),
        },
        matches: sourceQualifierMatches(value, qualifier),
      },
    ];
  });
}
export function sourceVariableQualifiers(rule: Immutable<{ head: Predicate; body?: Condition }>) {
  const variables = new Map<string, string | undefined>();
  const visitPredicate = (predicate: Immutable<Predicate>) => {
    for (const term of predicate.terms)
      if (term.kind === "variable") {
        if (!variables.has(term.name)) variables.set(term.name, term.qualifier);
        else if (term.qualifier) variables.set(term.name, term.qualifier);
      }
  };
  function visit(body: Immutable<Condition> | undefined) {
    if (!body) return;
    if (body.kind === "predicate") visitPredicate(body.predicate);
    else if (body.kind === "not") visit(body.condition);
    else body.conditions.forEach(visit);
  }
  visitPredicate(rule.head);
  visit(rule.body);
  return [...variables].flatMap(([name, type]) => (type ? [{ name, type }] : []));
}
/** Derive source SCC identity from predicate signatures without trusting compiler region IDs. */
export function sourceRecursiveComponents(
  rules: readonly Immutable<{ head: Predicate; body?: Condition }>[],
  tick: () => void = () => {},
): ReadonlyMap<string, string> {
  const dependencies = new Map<string, Set<string>>();
  for (const rule of rules) {
    const from = relation(rule.head),
      edges = dependencies.get(from) ?? new Set<string>();
    dependencies.set(from, edges);
    const pending = rule.body ? [rule.body] : [];
    while (pending.length) {
      tick();
      const body = pending.pop()!;
      if (body.kind === "predicate") {
        if (!comparisons.has(body.predicate.name)) edges.add(relation(body.predicate));
      } else if (body.kind === "not") pending.push(body.condition);
      else pending.push(...body.conditions);
    }
  }
  const reachable = (start: string) => {
    const found = new Set<string>(),
      pending = [...(dependencies.get(start) ?? [])];
    while (pending.length) {
      tick();
      const current = pending.pop()!;
      if (found.has(current)) continue;
      found.add(current);
      pending.push(...(dependencies.get(current) ?? []));
    }
    return found;
  };
  const closure = new Map([...dependencies.keys()].map((key) => [key, reachable(key)]));
  const components = new Map<string, string>();
  for (const key of dependencies.keys()) {
    if (!closure.get(key)!.has(key)) continue;
    const members = [...dependencies.keys()]
      .filter((candidate) => closure.get(key)!.has(candidate) && closure.get(candidate)?.has(key))
      .sort();
    components.set(key, stringifyValues(members));
  }
  return components;
}
function relation(predicate: Immutable<Predicate>): string {
  return stringifyValues([predicate.name, predicate.terms.length]);
}
function bindingKey(bindings: Immutable<Bindings>): string {
  return stringifyValues(
    Object.keys(bindings)
      .sort()
      .map((name) => [name, termKey(bindings[name])]),
  );
}
class ValidationFailure extends Error {
  constructor(
    readonly kind: "invalid" | "unsupported" | "incomplete",
    message: string,
  ) {
    super(message);
  }
}
