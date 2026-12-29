import { parseProgram, validateProgramDeclarations } from "@useverdict/language";
import type {
  BodyNode,
  ClauseNode,
  ConstantNode,
  FactDeclarationNode,
  FactDeclarationType,
  IdentityNode,
  VerifyStatement,
  PredicateNode,
  ProgramNode,
  ScalarDefinition,
  TermNode,
} from "@useverdict/language";
import { checkAssumptions } from "./assumptions.js";
import { Lowering, variable } from "./lowering.js";
import { Z3Solver, type SmtSolver } from "./solver.js";

/** Status of a predicate equivalence check across all valid database states. */
export type DiffStatus = "equivalent" | "different" | "unknown";

/** Configuration options for {@link diffPrograms} and {@link diffSources}. */
export interface DiffOptions {
  /** Custom SMT-LIB2 solver instance. Defaults to a per-call {@link Z3Solver}. */
  solver?: SmtSolver;
  /** Maximum unrolling depth for recursive rules (default `8`). */
  recursionBound?: number;
  /**
   * Target predicate as `"name"` or `"name/arity"`. Defaults to `"authorize/3"`
   * under `@profile("authorization")`; under `@profile("general")` every derived
   * predicate defined in either program is compared, in sorted order.
   */
  predicate?: string;
}

/** A rule clause implicated in a divergence, with its original source position. */
export interface ImplicatedRule {
  /** Source offset of the clause head within its own program. */
  position: number;
  /** `name/arity` summary of the implicated clause. */
  summary: string;
}

/**
 * Concrete divergence witness extracted from the solver model: the shared base
 * facts and `$runtime` scalar assignments under which the two programs disagree.
 */
export interface DiffCounterexample {
  /** Base facts in `.vd` syntax extracted from the solver model, greedily minimized. */
  facts: string[];
  /** `$runtime` scalar assignments keyed by scalar name without the leading `$`. */
  runtime: Record<string, string>;
  /** The divergent call rendered with concrete counterexample arguments. */
  violatedCall: string;
  /** Ready-to-paste inline `test` block reproducing the divergence. */
  regressionTestSource: string;
  /** Rules in the base program that caused the divergence. */
  implicatedBaseRules?: ImplicatedRule[];
  /** Rules in the head program that caused the divergence. */
  implicatedHeadRules?: ImplicatedRule[];
}

/** Outcome of one symmetric refutation direction for a single predicate. */
export interface DiffDirectionResult {
  /** `different` when the refutation is satisfiable, `equivalent` when unsat, `unknown` when undecided or qualified away. */
  status: DiffStatus;
  durationMs: number;
  counterexample?: DiffCounterexample;
  error?: string;
}

/** Outcome of both refutation directions for a single predicate. */
export interface PredicateDiffResult {
  /** `name/arity` of the compared predicate. */
  predicate: string;
  status: DiffStatus;
  durationMs: number;
  /** Set when the comparison reaches recursive rules unrolled to this depth bound. */
  recursionBound?: number;
  widened: DiffDirectionResult;
  narrowed: DiffDirectionResult;
}

/** Aggregate result returned by {@link diffPrograms} and {@link diffSources}. */
export interface DiffReport {
  /** `true` exactly when every checked predicate is `equivalent`. */
  equivalent: boolean;
  status: DiffStatus;
  predicates: PredicateDiffResult[];
  /** Why the combined assumptions prevented comparison. */
  error?: string;
  /** Time spent initializing the bundled Z3 solver, omitted when no predicates run or a custom solver is supplied. */
  solverStartupMs?: number;
}

type Side = "base" | "head";
const PREFIX: Record<Side, string> = { base: "base@", head: "head@" };

/** Which side of the diff a combined clause came from, with its original span. */
interface ClauseOrigin {
  side: Side;
  position: number;
  name: string;
  arity: number;
  key: string;
}

interface Combined {
  program: ProgramNode;
  /** Renamed derived-predicate key to the shared declared base-relation key it includes. */
  relations: Map<string, string>;
  /** Synthetic clause span start to its originating program and original clause. */
  origins: Map<number, ClauseOrigin>;
  /** Bodyless ground clauses per side, participating in fixpoint depth qualification. */
  staticFacts: Record<Side, number>;
}

const SPAN = { start: 0, end: 0 };

function keyOf(name: string, arity: number) {
  return name + "_" + arity;
}

function derivedKeys(program: ProgramNode): Set<string> {
  return new Set(program.clauses.map((clause) => keyOf(clause.head.name, clause.head.args.length)));
}

/** Rename predicate references within one program's rule bodies to its namespace. */
function renameBody(body: BodyNode | undefined, renames: ReadonlyMap<string, string>): BodyNode {
  switch (body?.kind) {
    case "predicate":
      return {
        ...body,
        name: renames.get(keyOf(body.name, body.args.length)) ?? body.name,
      };
    case "not":
      return { ...body, operand: renameBody(body.operand, renames) };
    case "and":
    case "or":
      return { ...body, operands: body.operands.map((operand) => renameBody(operand, renames)) };
    default:
      return body!;
  }
}

/** Strip source spans so combined-program structures compare structurally. */
function stripSpans(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(stripSpans);
  if (value && typeof value === "object") {
    const clean: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value)) if (k !== "span") clean[k] = stripSpans(v);
    return clean;
  }
  return value;
}

type GroundLiteral = ConstantNode | IdentityNode;

function literalEqual(a: GroundLiteral, b: GroundLiteral): boolean {
  if (a.kind !== b.kind) return false;
  if (a.kind === "identity" && b.kind === "identity")
    return a.typeName === b.typeName && a.id === b.id;
  if (a.kind === "string" && b.kind === "string") return a.value === b.value;
  if (a.kind === "integer" && b.kind === "integer") return BigInt(a.value) === BigInt(b.value);
  return a.kind === "boolean" && b.kind === "boolean" && a.value === b.value;
}

const describeType = (t: FactDeclarationType): string =>
  t.kind === "identity" ? t.name : t.kind === "literal" ? `${t.term.kind} literal` : t.kind;

/** Full declaration-type equality: identity types compare by name, literals by term. */
const declarationTypeEqual = (a: FactDeclarationType, b: FactDeclarationType): boolean => {
  if (a.kind !== b.kind) return false;
  if (a.kind === "identity" && b.kind === "identity") return a.name === b.name;
  if (a.kind === "literal" && b.kind === "literal") return literalEqual(a.term, b.term);
  return true;
};

const describeLiteral = (value: GroundLiteral): string =>
  value.kind === "identity"
    ? `${value.typeName}:${JSON.stringify(value.id)}`
    : value.kind === "integer"
      ? String(value.value)
      : JSON.stringify(value.value);

/**
 * Combine two validated programs into one namespaced program for a shared SMT
 * session: derived predicates (and recursive depth predicates) are renamed into
 * `base@`/`head@` namespaces while `declare` relations, entity sorts, `$runtime`
 * scalars, and named constants stay shared. Mismatched profiles, shared predicate
 * signatures, `$runtime` scalar types, constant values, and physical `@table`
 * projections are rejected with a clear error.
 */
export function combine(base: ProgramNode, head: ProgramNode): Combined {
  const baseProfile = base.profile ?? "authorization";
  const headProfile = head.profile ?? "authorization";
  if (baseProfile !== headProfile)
    throw Error(
      `Cannot diff programs with mismatched profiles: base declares '@profile("${baseProfile}")' and head declares '@profile("${headProfile}")'`,
    );
  const general = baseProfile === "general";

  const baseDeclarations = new Map(
    base.factDeclarations.map((d) => [keyOf(d.name, d.types.length), d] as const),
  );
  const headDeclarations = new Map(
    head.factDeclarations.map((d) => [keyOf(d.name, d.types.length), d] as const),
  );
  const declarations = [...base.factDeclarations];
  for (const declaration of head.factDeclarations) {
    const k = keyOf(declaration.name, declaration.types.length);
    const other = baseDeclarations.get(k);
    if (!other) {
      declarations.push(declaration);
      continue;
    }
    if (
      other.types.length !== declaration.types.length ||
      other.types.some((t, i) => !declarationTypeEqual(t, declaration.types[i]!))
    )
      throw Error(
        `Cannot diff: shared predicate '${declaration.name}/${declaration.types.length}' has incompatible declarations (base: ${other.types.map(describeType).join(", ")}; head: ${declaration.types.map(describeType).join(", ")})`,
      );
    const annotationKey = (d: FactDeclarationNode) =>
      JSON.stringify(stripSpans(d.annotations ?? []));
    if (annotationKey(other) !== annotationKey(declaration))
      throw Error(
        `Cannot diff: shared predicate '${declaration.name}/${declaration.types.length}' maps different @table/@where physical projections in base and head`,
      );
  }

  const scalars = new Map(base.scalarDefinitions.map((d) => [d.name, d] as const));
  for (const definition of head.scalarDefinitions) {
    const other = scalars.get(definition.name);
    if (other && !scalarEqual(other, definition))
      throw Error(
        `Cannot diff: shared scalar '$${definition.name}' has incompatible definitions (base: ${describeScalar(other)}; head: ${describeScalar(definition)})`,
      );
    if (!other) scalars.set(definition.name, definition);
  }

  /**
   * Arity-aware predicate renames for one side: every derived key of that side's
   * own program is namespaced, and under the authorization profile the
   * `allow`/`deny`/`authorize` builtins are namespaced too so file-scoped
   * assumptions constrain that side's rules. Keys are `name_arity` so an
   * overloaded arity that is declared (not derived) keeps its shared relation.
   */
  const renamesOf = (program: ProgramNode, side: Side) => {
    const renames = new Map<string, string>();
    for (const k of derivedKeys(program))
      renames.set(k, PREFIX[side] + k.slice(0, k.lastIndexOf("_")));
    if (!general)
      for (const name of ["allow", "deny", "authorize"])
        renames.set(keyOf(name, 3), PREFIX[side] + name);
    return renames;
  };
  const clauses: ClauseNode[] = [];
  const origins = new Map<number, ClauseOrigin>();
  let counter = 0;
  const addSide = (program: ProgramNode, side: Side) => {
    const prefix = PREFIX[side];
    const renames = renamesOf(program, side);
    for (const clause of program.clauses) {
      const start = counter++;
      const arity = clause.head.args.length;
      const renamed = renames.get(keyOf(clause.head.name, arity)) ?? clause.head.name;
      clauses.push({
        ...clause,
        head: { ...clause.head, name: renamed },
        body: renameBody(clause.body, renames),
        span: { start, end: start },
      });
      origins.set(start, {
        side,
        position: clause.span.start,
        name: clause.head.name,
        arity,
        key: keyOf(renamed, arity),
      });
    }
    if (!general) {
      const start = counter++;
      const args: TermNode[] = [
        { kind: "variable", name: "u", span: SPAN },
        { kind: "variable", name: "action", span: SPAN },
        { kind: "variable", name: "resource", span: SPAN },
      ];
      const call = (name: string): PredicateNode => ({
        kind: "predicate",
        name,
        args: args.map((term) => ({ ...term })),
        span: SPAN,
      });
      clauses.push({
        kind: "clause",
        label: undefined,
        head: call(prefix + "authorize"),
        body: {
          kind: "and",
          operands: [
            call(prefix + "allow"),
            {
              kind: "not",
              operand: call(prefix + "deny"),
              span: SPAN,
            },
          ],
          span: SPAN,
        },
        span: { start, end: start },
      });
      origins.set(start, {
        side,
        position: 0,
        name: "authorize",
        arity: 3,
        key: keyOf(prefix + "authorize", 3),
      });
    }
  };
  addSide(base, "base");
  addSide(head, "head");

  const renameStatement = (statement: VerifyStatement, renames: ReadonlyMap<string, string>) => ({
    ...statement,
    constraint: renameBody(statement.constraint, renames),
    ...(statement.body !== undefined ? { body: renameBody(statement.body, renames) } : {}),
  });
  const assumptions = [
    ...(base.assumptions ?? []).map((s) => renameStatement(s, renamesOf(base, "base"))),
    ...(head.assumptions ?? []).map((s) => renameStatement(s, renamesOf(head, "head"))),
  ];

  // Share declared relations only with the side that declares them: a namespaced
  // derived predicate reads the shared base relation only when its own program
  // declares that predicate, never merely because the other side does.
  const relations = new Map<string, string>();
  for (const k of baseDeclarations.keys()) relations.set(PREFIX.base + k, k);
  for (const k of headDeclarations.keys()) relations.set(PREFIX.head + k, k);

  const program: ProgramNode = {
    kind: "program",
    profile: base.profile,
    scalarDefinitions: [...scalars.values()],
    scalarAssignments: [],
    clauses,
    factDeclarations: declarations,
    tests: [],
    assumptions: assumptions.length ? assumptions : undefined,
    queries: [],
    queryBlocks: [],
    assertions: [],
    mutations: [],
    span: SPAN,
  };
  return {
    program,
    relations,
    origins,
    staticFacts: {
      base: base.clauses.filter((clause) => !clause.body).length,
      head: head.clauses.filter((clause) => !clause.body).length,
    },
  };
}

function scalarEqual(a: ScalarDefinition, b: ScalarDefinition): boolean {
  if (a.kind === "declare" && b.kind === "declare") return a.type === b.type;
  if (a.kind === "const" && b.kind === "const") return literalEqual(a.value, b.value);
  return false;
}

function describeScalar(definition: ScalarDefinition): string {
  return definition.kind === "declare"
    ? `declare ${definition.type}`
    : `const ${describeLiteral(definition.value)}`;
}

interface Target {
  name: string;
  arity: number;
  baseKey: string;
  headKey: string;
}

/**
 * Resolve which predicates to compare. Under `@profile("authorization")` the
 * default target is `authorize/3`; under `@profile("general")` the default is
 * every derived predicate defined in either program, in sorted order. An
 * explicit `"name"` or `"name/arity"` request must resolve to exactly one
 * predicate or a clear error is thrown.
 */
export function resolveTargets(
  base: ProgramNode,
  head: ProgramNode,
  combined: Combined,
  predicate?: string,
): Target[] {
  const profile = combined.program.profile ?? "authorization";
  const derived = new Map<string, { name: string; arity: number }>();
  for (const program of [base, head])
    for (const clause of program.clauses) {
      const arity = clause.head.args.length;
      derived.set(
        clause.head.name + "/" + arity,
        derived.get(clause.head.name + "/" + arity) ?? { name: clause.head.name, arity },
      );
    }
  if (profile !== "general")
    for (const name of ["allow", "deny", "authorize"]) derived.set(name + "/3", { name, arity: 3 });
  const label = (candidate: { name: string; arity: number }) =>
    candidate.name + "/" + candidate.arity;
  if (predicate === undefined) {
    if (profile !== "general")
      return [
        {
          name: "authorize",
          arity: 3,
          baseKey: PREFIX.base + "authorize_3",
          headKey: PREFIX.head + "authorize_3",
        },
      ];
    const sorted = [...derived.values()].sort((a, b) =>
      a.name === b.name ? a.arity - b.arity : a.name.localeCompare(b.name),
    );
    if (!sorted.length)
      throw Error(
        "Cannot diff: neither program defines a derived predicate to compare; pass an explicit --predicate",
      );
    return sorted.map((candidate) => ({
      name: candidate.name,
      arity: candidate.arity,
      baseKey: PREFIX.base + keyOf(candidate.name, candidate.arity),
      headKey: PREFIX.head + keyOf(candidate.name, candidate.arity),
    }));
  }
  const match = /^(.+?)\/(\d+)$/.exec(predicate);
  const name = match?.[1];
  const arity = match ? Number(match[2]) : undefined;
  const matches = [...derived.values()].filter(
    (candidate) =>
      candidate.name === (name ?? predicate) && (arity === undefined || candidate.arity === arity),
  );
  if (matches.length > 1)
    throw Error(
      `Cannot diff: ambiguous predicate '${predicate}' matches ${matches.map(label).join(", ")}`,
    );
  if (!matches.length) {
    const available = [...derived.values()].map(label).sort().join(", ");
    throw Error(
      `Cannot diff: predicate '${predicate}' is not defined in either program${available ? ` (available: ${available})` : ""}`,
    );
  }
  const candidate = matches[0]!;
  return [
    {
      name: candidate.name,
      arity: candidate.arity,
      baseKey: PREFIX.base + keyOf(candidate.name, candidate.arity),
      headKey: PREFIX.head + keyOf(candidate.name, candidate.arity),
    },
  ];
}

/** Render one assertion argument from the extracted solver model. */
function renderTerm(
  term: TermNode,
  values: Record<string, string>,
  program: ProgramNode,
): string | undefined {
  const name = variable(term);
  if (name) return values["v_" + name];
  if (term.kind === "runtime") {
    const definition = program.scalarDefinitions.find((d) => d.name === term.name);
    return definition?.kind === "const"
      ? renderTerm(definition.value, values, program)
      : (values["runtime_" + term.name] ?? "$" + term.name);
  }
  if (term.kind === "identity") return term.typeName + ":" + JSON.stringify(term.id);
  if (term.kind === "integer") return String(term.value);
  if (term.kind === "string" || term.kind === "boolean") return JSON.stringify(term.value);
  return undefined;
}

/**
 * Build the symmetric refutation statement for one direction: the witness
 * `body` holds while the negated `constraint` does not.
 */
function directionStatement(
  direction: "widened" | "narrowed",
  target: Target,
  args: readonly TermNode[],
): VerifyStatement {
  const predicate = (side: Side): PredicateNode => ({
    kind: "predicate",
    name: PREFIX[side] + target.name,
    args: args.map((term) => ({ ...term })),
    span: SPAN,
  });
  const base = predicate("base");
  const head = predicate("head");
  return {
    kind: "assert",
    span: SPAN,
    body: direction === "widened" ? head : base,
    constraint: direction === "widened" ? base : head,
  };
}

/** Which sides' rule clauses can be responsible for a divergence in this direction. */
function responsibleSides(
  direction: "widened" | "narrowed",
  target: Target,
  profile: string | undefined,
): { side: Side; keys: string[] }[] {
  const authorization = profile !== "general" && target.name === "authorize" && target.arity === 3;
  if (authorization)
    return direction === "widened"
      ? [
          { side: "head", keys: [PREFIX.head + "allow_3"] },
          { side: "base", keys: [PREFIX.base + "deny_3"] },
        ]
      : [
          { side: "base", keys: [PREFIX.base + "allow_3"] },
          { side: "head", keys: [PREFIX.head + "deny_3"] },
        ];
  return [
    {
      side: direction === "widened" ? "head" : "base",
      keys: [direction === "widened" ? target.headKey : target.baseKey],
    },
  ];
}

/** One symmetric refutation check for one predicate, reusing the verify soundness machinery. */
async function checkDirection(
  solver: SmtSolver,
  combined: Combined,
  direction: "widened" | "narrowed",
  target: Target,
  args: readonly TermNode[],
  bound: number,
): Promise<{ result: DiffDirectionResult; recursive: boolean }> {
  const started = performance.now();
  const statement = directionStatement(direction, target, args);
  const statements = [statement];
  const relations = { relations: combined.relations };
  const lowering = new Lowering(combined.program, bound, relations);
  const solved = await solver.solve(lowering.build(statements, statement), lowering.declarations);
  let status: DiffStatus =
    solved.status === "unsat" ? "equivalent" : solved.status === "sat" ? "different" : "unknown";
  let error: string | undefined;
  let counterexample: DiffCounterexample | undefined;
  if (solved.status === "sat" && (!solved.values || !solved.facts)) {
    if (lowering.recursive) {
      // Without concrete witness facts the fixpoint re-qualification below cannot
      // run, so a recursive divergence cannot be told apart from a truncation
      // artifact of the bounded unrolling.
      status = "unknown";
      error =
        "counterexample withheld: the solver reported satisfiable without an extracted model, " +
        "and a recursive divergence cannot be qualified against bounded-unrolling truncation " +
        "without concrete witness facts";
    }
  } else if (solved.status === "sat" && solved.values && solved.facts) {
    const witness = { facts: [...solved.facts], values: solved.values };
    // Greedy closed-world minimization: with the refutation's free variables and
    // `$runtime` scalars fixed to the extracted witnesses, drop every candidate
    // base fact whose removal still leaves the refutation satisfiable. A fresh
    // lowering per probe avoids leaking dropped synthetic identities and literals.
    for (let i = 0; i < witness.facts.length; ) {
      const reduced = witness.facts.filter((_, index) => index !== i);
      const probe = new Lowering(combined.program, bound, relations);
      const result = await solver.solve(
        probe.build(statements, statement, { facts: reduced, values: witness.values }),
        probe.declarations,
      );
      if (result.status === "sat") witness.facts.splice(i, 1);
      else i++;
    }
    // Bounded-recursion qualification: a recursive divergence found under shallow
    // unrolling may be a truncation artifact, so re-check it on the minimized
    // finite fact set at fixpoint depth before reporting a counterexample. Static
    // ground facts from both programs participate in every derivation.
    if (lowering.recursive) {
      const staticFacts = combined.staticFacts.base + combined.staticFacts.head;
      const fixpoint = Math.max(bound + 1, witness.facts.length + staticFacts + 1);
      const qualified = new Lowering(combined.program, fixpoint, relations);
      const check = await solver.solve(
        qualified.build(
          statements,
          statement,
          {
            facts: witness.facts,
            values: witness.values,
          },
          true,
        ),
        qualified.declarations,
      );
      if (check.status !== "sat") {
        status = "unknown";
        counterexample = undefined;
        error =
          `counterexample withheld: the recursive divergence found at bound ${bound} ` +
          `could not be confirmed at a fixed point by depth ${fixpoint} ` +
          `and may be a bounded-unrolling truncation artifact`;
      }
    }
    if (status === "different") {
      const values = solved.values;
      const rendered = args.map((term) => renderTerm(term, values, combined.program));
      if (rendered.every((value) => value !== undefined)) {
        const violatedCall = target.name + "(" + rendered.join(", ") + ")";
        // Only runtime scalars referenced by reachable rules are meaningful.
        const runtime = lowering.runtime(solved.values);
        const implicatedBase: ImplicatedRule[] = [];
        const implicatedHead: ImplicatedRule[] = [];
        // A fresh lowering for the closed counterexample: minimization probes
        // accumulated identities and literals that would over-constrain it.
        const pinned = new Lowering(combined.program, bound, relations);
        const closed = pinned.build(statements, statement, witness);
        for (const responsible of responsibleSides(direction, target, combined.program.profile)) {
          for (const [position, origin] of combined.origins) {
            if (origin.side !== responsible.side || !responsible.keys.includes(origin.key))
              continue;
            const query = pinned.clauseProbe(position, args);
            if (query === undefined) continue;
            const fired = await solver.solve(closed + "\n" + query, pinned.declarations);
            if (fired.status === "sat")
              (responsible.side === "base" ? implicatedBase : implicatedHead).push({
                position: origin.position,
                summary: origin.name + "/" + origin.arity,
              });
          }
        }
        const lines = [
          ...Object.entries(runtime).map(([name, value]) => "let $" + name + " = " + value + ";"),
          ...witness.facts,
          "assert " + (direction === "widened" ? "not " : "") + violatedCall + ";",
        ];
        counterexample = {
          facts: witness.facts,
          runtime,
          violatedCall,
          regressionTestSource:
            "test " +
            JSON.stringify(
              "regression: " +
                target.name +
                "/" +
                target.arity +
                (direction === "widened" ? " widened" : " narrowed"),
            ) +
            " {\n  " +
            lines.join("\n  ") +
            "\n}",
          ...(implicatedBase.length ? { implicatedBaseRules: implicatedBase } : {}),
          ...(implicatedHead.length ? { implicatedHeadRules: implicatedHead } : {}),
        };
      }
    }
  }
  return {
    result: {
      status,
      durationMs: performance.now() - started,
      ...(counterexample ? { counterexample } : {}),
      ...(error ? { error } : {}),
    },
    recursive: lowering.recursive,
  };
}

/**
 * Element-wise merge of the two sides' resolved target signatures: undefined slots
 * are filled from the other side (an empty policy leaves the target signature to the
 * deriving side) and conflicting non-undefined types are rejected cleanly instead of
 * silently comparing a call against the wrong sort.
 */
function mergeSignatures(
  target: Target,
  base: (string | undefined)[] | undefined,
  head: (string | undefined)[] | undefined,
): (string | undefined)[] | undefined {
  if (!base) return head;
  if (!head) return base;
  return base.map((type, i) => {
    const other = head[i];
    if (!type) return other;
    if (other && other !== type)
      throw Error(
        `Cannot diff: '${target.name}/${target.arity}' resolves conflicting argument types ` +
          `(base: ${type}, head: ${other} at position ${i})`,
      );
    return type;
  });
}

/** Compare one predicate across both symmetric refutation directions. */
async function diffPredicate(
  solver: SmtSolver,
  combined: Combined,
  target: Target,
  bound: number,
): Promise<PredicateDiffResult> {
  const started = performance.now();
  const probe = new Lowering(combined.program, bound, { relations: combined.relations });
  const signature = mergeSignatures(
    target,
    probe.signatures.get(target.baseKey),
    probe.signatures.get(target.headKey),
  );
  const args: TermNode[] = Array.from({ length: target.arity }, (_, i) => {
    const type = signature?.[i];
    const name = "d" + i;
    return type && type !== "any" && type !== "primitive"
      ? {
          kind: "qualified-variable",
          variable: { kind: "variable", name, span: SPAN },
          qualifier: type,
          span: SPAN,
        }
      : { kind: "variable", name, span: SPAN };
  });
  const directions = {} as Record<"widened" | "narrowed", DiffDirectionResult>;
  let recursive = false;
  for (const direction of ["widened", "narrowed"] as const) {
    try {
      const checked = await checkDirection(solver, combined, direction, target, args, bound);
      directions[direction] = checked.result;
      recursive ||= checked.recursive;
    } catch (error) {
      directions[direction] = { status: "unknown", durationMs: 0, error: String(error) };
    }
  }
  const statuses = [directions.widened.status, directions.narrowed.status];
  const status: DiffStatus = statuses.includes("different")
    ? "different"
    : statuses.includes("unknown")
      ? "unknown"
      : "equivalent";
  return {
    predicate: target.name + "/" + target.arity,
    status,
    durationMs: performance.now() - started,
    ...(recursive ? { recursionBound: bound } : {}),
    widened: directions.widened,
    narrowed: directions.narrowed,
  };
}

/**
 * Symbolically compare two parsed, validated Verdict {@link ProgramNode}s for
 * behavioral equivalence. Both programs share one SMT session — entity sorts,
 * uninterpreted base predicates, `$runtime` scalars, and `assume` axioms are
 * shared, while each program's derived predicates are lowered into `base@` and
 * `head@` namespaces. For each target predicate two symmetric refutation
 * queries are checked: widened (`¬base_P ∧ head_P`) and narrowed
 * (`base_P ∧ ¬head_P`). `equivalent` is `true` exactly when both directions are
 * unsat for every checked predicate.
 */
export async function diffPrograms(
  base: ProgramNode,
  head: ProgramNode,
  options: DiffOptions = {},
): Promise<DiffReport> {
  if (
    options.recursionBound !== undefined &&
    (!Number.isSafeInteger(options.recursionBound) || options.recursionBound < 0)
  )
    throw Error("Invalid recursion bound");
  const bound = options.recursionBound ?? 8;
  const combined = combine(base, head);
  const targets = resolveTargets(base, head, combined, options.predicate);
  const startup = performance.now();
  const owned = options.solver ? undefined : new Z3Solver();
  const solver = options.solver ?? owned!;
  let solverStartupMs: number | undefined;
  try {
    if (owned) {
      await owned.ready();
      solverStartupMs = performance.now() - startup;
    }
    const issue = await checkAssumptions(combined.program, solver, [], bound, {
      relations: combined.relations,
    });
    if (issue) {
      const skipped = { status: "unknown", durationMs: 0 } as const;
      return {
        equivalent: false,
        status: "unknown",
        error: issue.error,
        solverStartupMs,
        predicates: targets.map((target) => ({
          predicate: target.name + "/" + target.arity,
          ...skipped,
          ...(issue.recursionBound !== undefined ? { recursionBound: issue.recursionBound } : {}),
          widened: skipped,
          narrowed: skipped,
        })),
      };
    }
    const predicates: PredicateDiffResult[] = [];
    for (const target of targets)
      predicates.push(await diffPredicate(solver, combined, target, bound));
    return {
      equivalent: predicates.every((result) => result.status === "equivalent"),
      status: predicates.some((result) => result.status === "different")
        ? "different"
        : predicates.some((result) => result.status === "unknown")
          ? "unknown"
          : "equivalent",
      predicates,
      solverStartupMs,
    };
  } finally {
    await owned?.close();
  }
}

/**
 * Parse, validate, and compare two Verdict source strings for behavioral
 * equivalence. Thin wrapper over {@link diffPrograms}.
 */
export async function diffSources(
  baseSource: string,
  headSource: string,
  options?: DiffOptions,
): Promise<DiffReport> {
  const parse = (source: string, label: string) => {
    const parsed = parseProgram(source);
    if (!parsed.ok) throw Error(`${label}: ${parsed.error.message}`);
    const errors = validateProgramDeclarations(parsed.program);
    if (errors.length) throw Error(`${label}: ${errors.map((error) => error.message).join("\n")}`);
    return parsed.program;
  };
  return diffPrograms(parse(baseSource, "base source"), parse(headSource, "head source"), options);
}
