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
import { evaluateReferenceContext } from "./reference-evaluator.js";

export type SuccessfulEvidenceResult = {
  readonly kind: "valid" | "invalid" | "unsupported" | "incomplete";
  readonly valid: boolean;
  readonly issues: readonly string[];
};
type Input = Omit<Parameters<EvaluateReference>[0], "result"> & {
  readonly evidence: TraceEvidence;
};
type Witness = readonly string[];
type Alternatives = readonly Witness[];
type SourceWitness = { readonly witness: Witness; readonly names: ReadonlySet<string> };
type SourceAlternatives = readonly SourceWitness[];
const comparisons = new Set(["eq", "neq", "lt", "lte", "gt", "gte"]);

/**
 * Validate every supplied positive proof, independently of reference witness order.
 * Rule/fact claims are terminals for local source-body matching. Only local Boolean
 * alternatives are expanded; recursive proof paths are never enumerated. All nodes
 * must also have finite grounding in the supplied graph, not merely in the oracle.
 * Free queries, negative evidence, storage fact IDs and grouping-only cycles are
 * outside this slice. Work exhaustion is non-accepting.
 * Callers must separately compare outcome kind, truth and normalized bindings.
 */
export function validateSuccessfulEvidence(input: Input): SuccessfulEvidenceResult {
  const finish = (
    kind: SuccessfulEvidenceResult["kind"],
    issues: readonly string[],
  ): SuccessfulEvidenceResult => ({ kind, valid: kind === "valid", issues });
  try {
    const { outcome, context } = evaluateReferenceContext({ ...input, result: "check" });
    if (outcome.kind !== "success") return finish(outcome.kind, [outcome.reason]);
    if (!context || outcome.answer.kind !== "boolean" || !outcome.answer.value)
      return finish("invalid", ["Successful evidence requires a true completed reference answer"]);
    if (input.query.terms.some((term) => term.kind === "variable"))
      return finish("unsupported", ["Successful evidence validation requires a ground query"]);
    let work = 0;
    const workLimit = input.limits.maxTuples * input.limits.maxIterations;
    function tick(amount = 1) {
      work += amount;
      if (work > workLimit)
        throw new ValidationFailure("incomplete", "Successful evidence work limit exceeded");
    }
    if (Array.isArray(input.evidence?.nodes)) {
      tick(input.evidence.nodes.length);
      for (const node of input.evidence.nodes)
        if (Array.isArray(node?.supports)) tick(node.supports.length);
    }
    const issues: string[] = [];
    const graph = readEvidenceGraph(input.evidence, "actual", issues);
    if (!graph) return finish("invalid", issues);
    if (!graph.roots.length) return finish("invalid", ["Successful evidence has no roots"]);
    const reachable = new Set<string>(),
      pending = [...graph.roots];
    while (pending.length) {
      tick();
      const id = pending.pop()!;
      if (reachable.has(id)) continue;
      reachable.add(id);
      for (const support of graph.nodes.get(id)!.supports) pending.push(support);
    }
    if (reachable.size !== graph.nodes.size)
      return finish("invalid", ["Actual evidence has disconnected nodes"]);
    const stored = new Set(input.facts.map(atom));
    const local = new Map<string, Alternatives>();
    const comparisonClaims = new Map<
      string,
      Extract<TraceEvidence["nodes"][number]["claim"], { kind: "comparison" }>
    >();
    for (const node of graph.nodes.values()) {
      if (node.status !== "matched")
        return finish("invalid", [`Successful node ${node.id} is not matched`]);
      const claim = node.claim;
      if (claim.kind === "fact") {
        if (!stored.has(atom(claim.fact)) || node.supports.length)
          return finish("invalid", [`Fact ${node.id} is not an unconditional stored fact`]);
        if (claim.factId !== null)
          return finish("unsupported", ["Reference facts do not carry storage IDs"]);
        local.set(node.id, [[atom(claim.fact)]]);
      } else if (claim.kind === "rule") {
        if (!Number.isSafeInteger(claim.ruleIndex) || !input.rules[claim.ruleIndex])
          return finish("invalid", [`Unknown original rule at ${node.id}`]);
        local.set(node.id, [[atom(claim.head)]]);
      } else if (claim.kind === "comparison") {
        if (
          node.supports.length ||
          !context.comparisonSupports(claim.operator, claim.left, claim.right)
        )
          return finish("invalid", [`False or unsupported comparison at ${node.id}`]);
        const token = comparison(claim.operator, claim.left, claim.right);
        comparisonClaims.set(token, claim);
        local.set(node.id, [[token]]);
      } else if (claim.kind !== "and" && claim.kind !== "or") {
        return finish("unsupported", [
          `Claim ${claim.kind} requires strict failure/negation validation`,
        ]);
      }
    }
    function unique(rows: Alternatives): Alternatives {
      const result = new Map<string, Witness>();
      for (const row of rows) {
        tick();
        const sorted = [...new Set(row)].sort();
        result.set(stringifyValues(sorted), sorted);
        if (result.size > input.limits.maxTuples)
          throw new ValidationFailure("incomplete", "Local evidence alternatives exceed maxTuples");
      }
      return [...result.values()];
    }
    function conjunction(children: readonly Alternatives[]): Alternatives {
      let rows: Alternatives = [[]];
      for (const child of children) {
        const joined: string[][] = [];
        for (const left of rows)
          for (const right of child) {
            tick();
            joined.push([...left, ...right]);
            if (joined.length > input.limits.maxTuples)
              throw new ValidationFailure(
                "incomplete",
                "Local evidence conjunction exceeds maxTuples",
              );
          }
        rows = unique(joined);
      }
      return rows;
    }
    // Rule claims terminate local matching even when their support graph is recursive.
    while (local.size < graph.nodes.size) {
      const before = local.size;
      for (const node of graph.nodes.values()) {
        tick();
        if (local.has(node.id) || node.supports.some((id) => !local.has(id))) continue;
        const children = node.supports.map((id) => local.get(id)!);
        local.set(
          node.id,
          node.claim.kind === "and" ? conjunction(children) : unique(children.flat()),
        );
      }
      if (before === local.size)
        return finish("unsupported", [
          "Grouping-only support cycles are outside positive validation",
        ]);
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
    function sourceUnique(rows: SourceAlternatives): SourceAlternatives {
      const result = new Map<string, SourceWitness>();
      for (const row of rows) {
        tick();
        const witness = [...new Set(row.witness)].sort();
        const names = [...row.names].sort();
        result.set(stringifyValues([witness, names]), { witness, names: new Set(names) });
        if (result.size > input.limits.maxTuples)
          throw new ValidationFailure("incomplete", "Source alternatives exceed maxTuples");
      }
      return [...result.values()];
    }
    function sourceConjunction(children: readonly SourceAlternatives[]): SourceAlternatives {
      let rows: SourceAlternatives = [{ witness: [], names: new Set() }];
      for (const child of children) {
        const joined: SourceWitness[] = [];
        for (const left of rows)
          for (const right of child) {
            tick();
            joined.push({
              witness: [...left.witness, ...right.witness],
              names: new Set([...left.names, ...right.names]),
            });
            if (joined.length > input.limits.maxTuples)
              throw new ValidationFailure(
                "incomplete",
                "Source evidence conjunction exceeds maxTuples",
              );
          }
        rows = sourceUnique(joined);
      }
      return rows;
    }
    function predicateNames(predicate: Immutable<Predicate>): Set<string> {
      return new Set(
        predicate.terms.flatMap((term) => (term.kind === "variable" ? [term.name] : [])),
      );
    }
    function bodyWitnesses(
      body: Immutable<Condition> | undefined,
      bindings: Immutable<Bindings>,
    ): SourceAlternatives {
      tick();
      if (!body) return [{ witness: [], names: new Set() }];
      if (body.kind === "not")
        throw new ValidationFailure(
          "unsupported",
          "Negated rule bodies require strict failure/negation validation",
        );
      if (body.kind === "and")
        return sourceConjunction(body.conditions.map((child) => bodyWitnesses(child, bindings)));
      if (body.kind === "or")
        return sourceUnique(body.conditions.flatMap((child) => bodyWitnesses(child, bindings)));
      const predicate = body.predicate;
      const names = predicateNames(predicate);
      if (predicate.name === "eq") {
        const terms = predicate.terms.map((term) =>
          term.kind === "variable" && Object.hasOwn(bindings, term.name)
            ? bindings[term.name]
            : term,
        );
        return context!.comparisonSupports("eq", terms[0], terms[1])
          ? [
              {
                witness: [comparison("eq", terms[0], terms[1])],
                names: new Set([...names].filter((name) => Object.hasOwn(bindings, name))),
              },
            ]
          : [];
      }
      if ([...names].some((name) => !Object.hasOwn(bindings, name))) return [];
      const fact = ground(predicate, bindings);
      if (comparisons.has(predicate.name)) {
        const [left, right] = fact.terms;
        return context!.compareTerms(predicate.name, left, right)
          ? [{ witness: [comparison(predicate.name, left, right)], names }]
          : [];
      }
      return context!.unify(predicate, fact, { ...bindings }) && context!.hasTuple(fact)
        ? [{ witness: [atom(fact)], names }]
        : [];
    }
    for (const node of graph.nodes.values()) {
      if (node.claim.kind !== "rule") continue;
      const claim = node.claim,
        source = input.rules[claim.ruleIndex];
      const bodies = source.body ? [source.body] : [];
      while (bodies.length) {
        tick();
        const body = bodies.pop()!;
        if (body.kind === "not")
          throw new ValidationFailure(
            "unsupported",
            "Negated rule bodies require strict failure/negation validation",
          );
        if (body.kind !== "predicate")
          for (const condition of body.conditions) bodies.push(condition);
      }
      const names = Object.keys(claim.bindings);
      if (
        !context.unifyRule(claim.ruleIndex, claim.head, { ...claim.bindings }) ||
        !context.hasTuple(claim.head)
      )
        return finish("invalid", [`Original head/source bindings do not match at ${node.id}`]);
      const expected = bodyWitnesses(source.body, claim.bindings);
      const actual = conjunction(node.supports.map((id) => local.get(id)!));
      let required: ReadonlySet<string>[] = [predicateNames(source.head)];
      for (const rawRow of actual) {
        const row = [
          ...new Set(
            rawRow.map((token) => {
              const comparisonClaim = comparisonClaims.get(token);
              if (!comparisonClaim) return token;
              const terms = [comparisonClaim.left, comparisonClaim.right].map((term) =>
                term.kind === "variable" && Object.hasOwn(claim.bindings, term.name)
                  ? claim.bindings[term.name]
                  : term,
              );
              return comparison(comparisonClaim.operator, terms[0], terms[1]);
            }),
          ),
        ].sort();
        const candidates = expected.filter(
          (source) => stringifyValues(source.witness) === stringifyValues(row),
        );
        if (!candidates.length) {
          required = [];
          break;
        }
        required = sourceUnique(
          required.flatMap((known) =>
            candidates.map((candidate) => ({
              witness: [],
              names: new Set([...known, ...candidate.names]),
            })),
          ),
        ).map((candidate) => candidate.names);
      }
      if (
        !actual.length ||
        !required.some((set) => names.length === set.size && names.every((name) => set.has(name)))
      )
        return finish("invalid", [`Original body support does not match at ${node.id}`]);
    }
    const expectedRoot = stringifyValues([atom(input.query as Immutable<Fact>)]);
    for (const root of graph.roots) {
      const rows = local.get(root)!;
      if (!rows.length || rows.some((row) => stringifyValues(row) !== expectedRoot))
        return finish("invalid", [`Root ${root} does not prove the query`]);
    }
    const grounded = finiteGrounding(graph, tick);
    if (grounded.size !== graph.nodes.size)
      return finish("invalid", ["Evidence contains a successful claim without finite grounding"]);
    return finish("valid", []);
  } catch (error) {
    if (error instanceof ValidationFailure) return finish(error.kind, [error.message]);
    throw error;
  }
}

function resolve(term: Immutable<Term>, bindings: Immutable<Bindings>): Immutable<GroundTerm> {
  if (term.kind === "runtime") throw Error("Static evidence cannot certify runtime terms");
  if (term.kind !== "variable") return term;
  if (!Object.hasOwn(bindings, term.name))
    throw new ValidationFailure("invalid", `Missing source binding ${term.name}`);
  return bindings[term.name];
}
function termKey(term: Immutable<Term>) {
  if (term.kind === "runtime") return ["runtime", term.name];
  if (term.kind === "variable") return ["variable", term.name, term.qualifier ?? null];
  return term.kind === "identity"
    ? ["identity", term.type, term.id]
    : ["constant", typeof term.value === "bigint" ? "number" : typeof term.value, term.value];
}
function atom(fact: Immutable<Fact>): string {
  return stringifyValues(["atom", fact.name, fact.terms.map(termKey)]);
}
function comparison(operator: string, left: Immutable<Term>, right: Immutable<Term>): string {
  return stringifyValues(["comparison", operator, termKey(left), termKey(right)]);
}
class ValidationFailure extends Error {
  constructor(
    readonly kind: "invalid" | "unsupported" | "incomplete",
    message: string,
  ) {
    super(message);
  }
}
