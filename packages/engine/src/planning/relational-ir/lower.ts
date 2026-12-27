import { foldLiteralDisjunctions } from "./literal-disjunctions.js";
import { candidateDomains } from "./candidate-domains.js";
import { selectReachability, mapReachabilityChildren } from "./reachability.js";
import { composeAcyclicProof } from "./acyclic-proof.js";
import { compilerStage } from "../compiler-stages.js";
import { relationGoals } from "../goal-ir/compile-program.js";
import { comparisonMayRejectIdentity } from "../goal-ir/input-validation.js";
import { walkBindingPaths } from "../goal-ir/binding-paths.js";
import type { Goal } from "../goal-ir/types.js";
import { stringifyValues } from "@useverdict/values";
import { findProgramImplicationRoutes } from "../goal-ir/program-implications.js";
import { flattenProgramImplications } from "./flatten-program-implications.js";
import type { PredicateKey, SemanticPlan, SemanticTerm } from "../goal-ir/types.js";
import { createTransitivityRecognizer } from "./transitivity.js";
import { findCommonRelationProbes } from "./factor-common-relation-probes.js";
import { proofRouteExpressions } from "./proof-route.js";
import { factorProofBodies } from "./factor-proof-bodies.js";
import type {
  LiteralDemand,
  AuthorizationReachabilityStrategy,
  Column,
  Expression,
  Operator,
  Predicate,
  RelationalPlan,
  SuccessfulTrace,
  SupportReference,
} from "./types.js";
type OperatorInput = Operator extends infer O
  ? O extends Operator
    ? Omit<O, "id" | "origins">
    : never
  : never;

export type EnumerationMode = "typed-set" | "public-bag";

const MAX_FOLD_ROWS = 8;

/** Identifies the positional lowerer contract for consumers loading historical engine revisions. */
export const RELATIONAL_LOWERING_INTERFACE = "strategy-third-v1";

/** Maps scoped bindings to columns; public bags retain acyclic derivations, not recursive proofs. */
export function lowerRelational(
  semantic: SemanticPlan,
  enumeration: EnumerationMode = "typed-set",
  authorizationReachability: AuthorizationReachabilityStrategy = "baseline",
  closedPredicate?: (predicate: PredicateKey) => boolean,
): RelationalPlan {
  return lowerAnalyzedRelational(
    createRelationalRewriteAnalysis(semantic, closedPredicate),
    enumeration,
    authorizationReachability,
  );
}

/**
 * Lower using recognition bound to the exact semantic input.
 * @param analysis Request-local recognition shared with strategy reporting.
 * @param enumeration Multiplicity contract of the output.
 * @param authorizationReachability Selected hierarchy strategy.
 * @returns The relational plan for rendering.
 */
export function lowerAnalyzedRelational(
  analysis: RelationalRewriteAnalysis,
  enumeration: EnumerationMode = "typed-set",
  authorizationReachability: AuthorizationReachabilityStrategy = "baseline",
  retainProofRoutes = false,
): RelationalPlan {
  const { semantic } = analysis;
  const baseline = constructBaseline(analysis, enumeration);
  if (retainProofRoutes) return composeAcyclicProof(baseline);
  if (
    (semantic.result.kind !== "check" && semantic.result.kind !== "proof") ||
    authorizationReachability === "baseline" ||
    enumeration === "public-bag"
  )
    return compilerStage("lowering.acyclic-proof", () =>
      foldLiteralDisjunctions(composeAcyclicProof(baseline)),
    );
  const selected = selectReachability(
    baseline,
    (source) => constructBaseline(createRelationalRewriteAnalysis(source), "typed-set"),
    authorizationReachability,
  );
  return compilerStage("lowering.acyclic-proof", () =>
    foldLiteralDisjunctions(composeAcyclicProof(selected)),
  );

  function constructBaseline(
    source: RelationalRewriteAnalysis,
    mode: EnumerationMode,
  ): RelationalPlan {
    const constructed = constructRelational(source, mode);
    return source.semantic.proofSource
      ? constructed
      : compilerStage("lowering.implication-flattening", () =>
          flattenProgramImplications(constructed, source.implications),
        );
  }
}

export type RelationalFactoring = {
  readonly relationProbes: ReturnType<typeof findCommonRelationProbes>;
  readonly literalBodies: ReturnType<typeof findCommonLiteralBodies>;
};

type RelationalRewriteAnalysis = {
  readonly semantic: SemanticPlan;
  readonly closedPredicate?: (predicate: PredicateKey) => boolean;
  readonly relationProbes: ReturnType<typeof findCommonRelationProbes>;
  readonly literalBodies: ReturnType<typeof findCommonLiteralBodies>;
  readonly implications: ReturnType<typeof findProgramImplicationRoutes>;
};

/**
 * Share unfiltered recognition for one lowering invocation.
 * @param semantic Exact semantic plan inspected by each recognizer.
 * @returns Lazily computed analyses with a lifetime scoped to the caller.
 */
export function createRelationalRewriteAnalysis(
  semantic: SemanticPlan,
  closedPredicate?: (predicate: PredicateKey) => boolean,
): RelationalRewriteAnalysis {
  let relationProbes: ReturnType<typeof findCommonRelationProbes> | undefined;
  let literalBodies: ReturnType<typeof findCommonLiteralBodies> | undefined;
  let implications: ReturnType<typeof findProgramImplicationRoutes> | undefined;
  return {
    semantic,
    closedPredicate,
    get relationProbes() {
      return compilerStage(
        "lowering.relation-probe-analysis",
        () => (relationProbes ??= findCommonRelationProbes(semantic)),
        relationProbes === undefined ? "ran" : "reused",
      );
    },
    get literalBodies() {
      return compilerStage(
        "lowering.literal-body-analysis",
        () => (literalBodies ??= findCommonLiteralBodies(semantic)),
        literalBodies === undefined ? "ran" : "reused",
      );
    },
    get implications() {
      if (semantic.result.kind !== "check" && semantic.result.kind !== "proof")
        return (implications ??= new Map());
      return compilerStage(
        "lowering.implication-analysis",
        () => (implications ??= findProgramImplicationRoutes(semantic)),
        implications === undefined ? "ran" : "reused",
      );
    },
  };
}

/** Factoring analyses select shared construction trees while retaining original occurrences. */
export function analyzeRelationalFactoring(semantic: SemanticPlan): RelationalFactoring {
  const analysis = createRelationalRewriteAnalysis(semantic);
  return {
    relationProbes: analysis.relationProbes,
    literalBodies: constructionLiteralBodies(analysis),
  };
}

/**
 * Analyze factoring groups safe for relational construction.
 * @param semantic Plan whose clause inputs may be used by implication routes.
 * @returns The literal body groups available for factoring.
 */
export function analyzeRelationalLiteralBodies(
  semantic: SemanticPlan,
): ReturnType<typeof findCommonLiteralBodies> {
  return constructionLiteralBodies(createRelationalRewriteAnalysis(semantic));
}

/**
 * Preserve the original clause inputs consumed by implication reconstruction.
 * @param analysis Recognition before consumer-specific filtering.
 * @returns The literal body groups available for construction.
 */
function constructionLiteralBodies(
  analysis: RelationalRewriteAnalysis,
): ReturnType<typeof findCommonLiteralBodies> {
  const groups = analysis.literalBodies;
  const { semantic } = analysis;
  if (semantic.result.kind !== "check" && semantic.result.kind !== "proof") return groups;
  const routes = analysis.implications;
  if (!routes.size || !groups.size) return groups;
  const clauses = new Set<string>();
  for (const paths of routes.values()) {
    for (const path of paths) for (const step of path.steps) clauses.add(step.clause.id);
  }
  const available = new Map(groups);
  // Intermediate route definitions also need their original clause inputs.
  for (const definition of semantic.definitions)
    if (routes.has(definition.id) || definition.clauses.some((clause) => clauses.has(clause.id)))
      available.delete(definition.id);
  return available;
}

/**
 * Construct scoped operator trees before implication flattening or reachability selection.
 * A separate Proof source assembles already-lowered membership and evidence plans;
 * transform those inputs separately with assembleProofRelational for another composition.
 */
export function lowerRelationalBaseline(
  semantic: SemanticPlan,
  enumeration: EnumerationMode = "typed-set",
  factoring?: RelationalFactoring,
): RelationalPlan {
  return foldLiteralDisjunctions(
    constructRelational(createRelationalRewriteAnalysis(semantic), enumeration, factoring),
  );
}

/**
 * Build the operator graph and attach source evidence.
 * @param analysis Recognition bound to the semantic input.
 * @param enumeration Multiplicity contract of the output.
 * @param factoring Optional construction groups selected by an independent composition.
 * @returns The operator graph before outer implication and reachability selection.
 */
function constructRelational(
  analysis: RelationalRewriteAnalysis,
  enumeration: EnumerationMode,
  factoring?: RelationalFactoring,
): RelationalPlan {
  const { semantic } = analysis;
  if (semantic.proofSource) {
    const membership = lowerAnalyzedRelational(
      createRelationalRewriteAnalysis({
        ...semantic,
        proofSource: undefined,
        result: { kind: "check" },
      }),
      enumeration,
      "baseline",
      true,
    );
    const source = lowerRelational(semantic.proofSource, enumeration);
    return assembleProofRelational(semantic, membership, source);
  }

  const recursiveSourceDefinitions = new Set(
    semantic.typeSpecialization?.source.definitions
      .filter((definition) => definition.region !== null)
      .map((definition) => definition.id),
  );
  const goals = new Map(semantic.goals.map((goal) => [goal.id, goal]));
  const definitionById = new Map(
    semantic.definitions.map((definition) => [definition.id, definition]),
  );
  const rootGoal = goals.get(semantic.root)!;
  const finiteFacts = new Map<string, readonly (readonly SemanticTerm[])[]>();
  const finiteLiteralKeys = new Map(
    semantic.literals.map((literal) => [literal.id, stringifyValues(literal.value)]),
  );
  if (analysis.closedPredicate && semantic.result.kind !== "proof") {
    for (const definition of semantic.definitions) {
      if (
        !analysis.closedPredicate(definition.predicate) ||
        definition.region !== null ||
        !definition.clauses.length ||
        definition.predicate.name === "authorize"
      )
        continue;
      const rows = new Map<string, readonly SemanticTerm[]>();
      for (const clause of definition.clauses) {
        if (
          goals.get(clause.goal)?.kind !== "true" ||
          clause.head.some((term) => term.kind !== "policy-literal")
        ) {
          rows.clear();
          break;
        }
        rows.set(
          stringifyValues(
            clause.head.map((term) =>
              term.kind === "policy-literal" ? finiteLiteralKeys.get(term.literal) : null,
            ),
          ),
          clause.head,
        );
      }
      if (rows.size) finiteFacts.set(definition.id, [...rows.values()]);
    }
  }
  const matchFiniteRows = (
    rows: readonly (readonly SemanticTerm[])[],
    arguments_: readonly { value: Expression | null; target?: Column }[],
  ) => {
    const rowKey = (term: SemanticTerm) =>
      term.kind === "policy-literal" ? finiteLiteralKeys.get(term.literal) : undefined;
    const matched = rows.filter((row) => {
      for (let i = 0; i < arguments_.length; i++) {
        const arg = arguments_[i];
        const key = rowKey(row[i]);
        if (
          arg.value?.kind === "policy-literal" &&
          key !== finiteLiteralKeys.get(arg.value.literal)
        )
          return false;
        if (arg.target) {
          for (let j = 0; j < i; j++) {
            if (arguments_[j].target?.id === arg.target.id && key !== rowKey(row[j])) return false;
          }
        }
      }
      return true;
    });
    if (matched.length <= 1)
      return { matched, singleVaryingVar: null as string | null, filterOnly: true };
    const varyingPositions: number[] = [];
    for (let i = 0; i < arguments_.length; i++) {
      const first = rowKey(matched[0][i]);
      if (matched.some((row) => rowKey(row[i]) !== first)) varyingPositions.push(i);
    }
    if (!varyingPositions.length)
      return { matched, singleVaryingVar: null as string | null, filterOnly: true };
    const firstVar = arguments_[varyingPositions[0]].target?.id ?? null;
    const singleVaryingVar =
      firstVar !== null && varyingPositions.every((i) => arguments_[i].target?.id === firstVar)
        ? firstVar
        : null;
    return { matched, singleVaryingVar, filterOnly: false };
  };
  // Estimate expansion across the entire conjunctive input, including earlier folds.
  const foldedRows = new WeakMap<Operator, number>();
  const recursiveScopes = new Set(
    semantic.definitions
      .filter((definition) => definition.region)
      .flatMap((definition) => definition.clauses.map((clause) => clause.scope)),
  );
  const scopeById = new Map(semantic.scopes.map((scope) => [scope.id, scope]));
  /** OR branch scopes inherit their enclosing recursive definition's tuple semantics. */
  function unionSemantics(scope: string): "bag" | "set" {
    if (enumeration !== "public-bag") return "set";
    let current: string | null = scope;
    while (current !== null) {
      if (recursiveScopes.has(current)) return "set";
      current = scopeById.get(current)?.parent ?? null;
    }
    return "bag";
  }
  const variables = new Map(semantic.variables.map((variable) => [variable.id, variable]));
  const origins: Record<string, string[]> = {};
  const commonRelationProbes = new Map(
    (factoring?.relationProbes ?? analysis.relationProbes).map((probe) => [probe.or.id, probe]),
  );
  const references = new Map<string, string>();
  const relationTerms = new Map<string, Expression[]>();
  let serial = 0;
  const eliminateUnitJoins = semantic.result.kind === "check" || semantic.result.kind === "proof";
  const retainedUnits = new Set<string>();
  const retainUnit = (op: Operator) => {
    if (op.kind !== "unit" || retainedUnits.has(op.id)) return;
    retainedUnits.add(op.id);
    for (const origin of op.origins) (origins[origin] ??= []).push(op.id);
  };
  const column = (id: string): Column => ({ id, type: variables.get(id)?.type ?? { kind: "any" } });
  const make = (origin: string | readonly string[], shape: OperatorInput): Operator => {
    const id = "op:" + serial++;
    const operatorOrigins = [...new Set(typeof origin === "string" ? [origin] : origin)];
    // A shared OR unit can be absorbed by a call and retained by another branch.
    // Register units only when a parent retains them, never by deleting a shared entry.
    if (!eliminateUnitJoins || shape.kind !== "unit")
      for (const semanticOrigin of operatorOrigins) (origins[semanticOrigin] ??= []).push(id);
    if (eliminateUnitJoins) {
      if ("input" in shape) retainUnit(shape.input);
      if ("inner" in shape) retainUnit(shape.inner);
      if ("left" in shape) retainUnit(shape.left);
      if ("right" in shape) retainUnit(shape.right);
      if (shape.kind === "union") shape.inputs.forEach(retainUnit);
    }
    const operator = { ...shape, id, origins: operatorOrigins } as Operator;
    if (finiteFacts.size) {
      const count = (child: Operator) => foldedRows.get(child) ?? 1;
      const rows =
        operator.kind === "join"
          ? count(operator.left) * count(operator.right)
          : operator.kind === "union"
            ? operator.inputs.reduce((sum, child) => sum + count(child), 0)
            : "input" in operator
              ? count(operator.input)
              : 1;
      foldedRows.set(operator, Math.min(rows, MAX_FOLD_ROWS + 1));
    }
    return operator;
  };
  const unit = (origin: string): Operator =>
    make(origin, { kind: "unit", columns: [], semantics: "bag" });
  const expr = (term: SemanticTerm): Expression =>
    term.kind === "variable" ? { kind: "column", column: term.variable } : term;
  const project = (
    origin: string | readonly string[],
    input: Operator,
    values: readonly { column: Column; value: Expression }[],
  ): Operator =>
    make(origin, {
      kind: "project",
      input,
      values,
      columns: values.map((v) => v.column),
      semantics: "bag",
    });
  const select = (
    origin: string | readonly string[],
    input: Operator,
    predicate: Predicate,
  ): Operator =>
    make(origin, {
      kind: "select",
      input,
      predicate,
      columns: input.columns,
      semantics: input.semantics,
    });
  const bind = (
    origin: string | readonly string[],
    input: Operator,
    target: Column,
    value: Expression,
  ): Operator =>
    input.columns.some((c) => c.id === target.id)
      ? select(origin, input, {
          kind: "equal",
          left: { kind: "column", column: target.id },
          right: value,
        })
      : project(origin, input, [
          ...input.columns.map((c) => ({
            column: c,
            value: { kind: "column" as const, column: c.id },
          })),
          { column: target, value },
        ]);
  const restrictTypes = (
    definition: SemanticPlan["definitions"][number],
    input: Operator,
    terms: readonly Expression[],
  ): Operator => {
    const restrictions = definition.typeRestriction;
    if (!restrictions) return input;
    const typed = restrictions.arguments.reduce(
      (retained, type, position) =>
        type.kind === "any"
          ? retained
          : select(definition.id, retained, { kind: "type", value: terms[position], type }),
      input,
    );
    return (
      restrictions.literals?.reduce(
        (retained, literal, position) =>
          literal === null
            ? retained
            : select(definition.id, retained, {
                kind: "equal",
                left: terms[position],
                right: { kind: "policy-literal", literal },
              }),
        typed,
      ) ?? typed
    );
  };
  /** Completes body-missing outputs from finite nonrecursive calls; demand origins are not proofs. */
  type GroundExpression = Exclude<SemanticTerm, { kind: "variable" }>;
  type Invocation = readonly (GroundExpression | null)[];
  const invocationVariants = new Map<string, Invocation[]>();
  const pendingInvocations: { definition: string; invocation: Invocation }[] = [];
  const addInvocation = (definition: string, invocation: Invocation) => {
    if (definitionById.get(definition)?.region !== null) return;
    const variants = invocationVariants.get(definition) ?? [];
    const key = stringifyValues(invocation);
    if (variants.some((candidate) => stringifyValues(candidate) === key)) return;
    variants.push(invocation);
    invocationVariants.set(definition, variants);
    pendingInvocations.push({ definition, invocation });
  };
  const resolveGround = (
    term: SemanticTerm,
    environment: ReadonlyMap<string, GroundExpression>,
  ): GroundExpression | null =>
    term.kind === "variable" ? (environment.get(term.variable) ?? null) : term;
  const propagateInvocation = (
    id: string,
    environment: Map<string, GroundExpression>,
  ): Map<string, GroundExpression> => {
    const g = goals.get(id)!;
    if (g.kind === "and") {
      let output = environment;
      for (const child of g.goals) output = propagateInvocation(child, output);
      return output;
    }
    if (g.kind === "or") {
      const branches = g.branches.map((branch) => {
        const output = propagateInvocation(branch.goal, new Map(environment));
        for (const exported of branch.exports) {
          const value = resolveGround(exported.value, output);
          if (value) output.set(exported.target, value);
        }
        return output;
      });
      for (const [variable, value] of branches[0] ?? [])
        if (
          branches.every(
            (branch) => stringifyValues(branch.get(variable)) === stringifyValues(value),
          )
        )
          environment.set(variable, value);
      return environment;
    }
    if (g.kind === "relation") {
      addInvocation(
        g.reference.definition,
        g.arguments.map((term) => resolveGround(term, environment)),
      );
      return environment;
    }
    if (g.kind === "equal") {
      const left = resolveGround(g.left, environment);
      const right = resolveGround(g.right, environment);
      if (g.left.kind === "variable" && right) environment.set(g.left.variable, right);
      if (g.right.kind === "variable" && left) environment.set(g.right.variable, left);
      return environment;
    }
    if (g.kind === "not") propagateInvocation(g.goal, new Map(environment));
    return environment;
  };
  compilerStage("lowering.invocation-analysis", () => {
    if (rootGoal.kind === "relation")
      addInvocation(
        rootGoal.reference.definition,
        rootGoal.arguments.map((term) => (term.kind === "variable" ? null : term)),
      );
    for (let index = 0; index < pendingInvocations.length; index++) {
      const { definition: definitionId, invocation } = pendingInvocations[index];
      const definition = definitionById.get(definitionId)!;
      for (const clause of definition.clauses) {
        const environment = new Map<string, GroundExpression>();
        clause.head.forEach((term, position) => {
          const value = invocation[position];
          if (term.kind === "variable" && value && !environment.has(term.variable))
            environment.set(term.variable, value);
        });
        propagateInvocation(clause.goal, environment);
      }
    }
  });
  // Recursive callers are absent from invocationVariants. Their transitive callees must stay unrestricted.
  const recursiveCallees = new Set(
    semantic.definitions.filter((d) => d.region !== null).map((d) => d.id),
  );
  for (const id of recursiveCallees)
    for (const clause of definitionById.get(id)!.clauses)
      for (const call of relationGoals(goals, clause.goal))
        recursiveCallees.add(call.reference.definition);

  const domains = candidateDomains(semantic);

  /** Restrict a completed helper only when every incoming call agrees on the same ground expression. */
  function restrictInvocation(definition: string, input: Operator): Operator {
    const variants = invocationVariants.get(definition);
    let output = input;
    domains.get(definition)?.forEach((domain, position) => {
      if (!domain || domain === definition) return;
      const candidateColumn = {
        id: `candidate-domain:${definition}:${position}`,
        type: { kind: "any" as const },
      };
      const scan = make(definition, {
        kind: "reference",
        definition: domain,
        columns: [candidateColumn],
        semantics: "set",
        demand: null,
        specialization: null,
      });
      const inner = select(definition, scan, {
        kind: "equal",
        left: { kind: "column", column: candidateColumn.id },
        right: { kind: "column", column: input.columns[position].id },
      });
      // EXISTS filters bags without multiplying rows when request facts contain duplicates.
      const correlation = [input.columns[position].id];
      const absent = make(definition, {
        kind: "anti",
        input: unit(definition),
        inner,
        correlation,
        columns: [],
        semantics: "bag",
      });
      output = make(definition, {
        kind: "anti",
        input: output,
        inner: absent,
        correlation,
        columns: input.columns,
        semantics: "bag",
      });
    });
    if (!variants?.length || recursiveCallees.has(definition)) return output;
    variants[0].forEach((value, position) => {
      if (
        !value ||
        !variants.every((variant) => stringifyValues(variant[position]) === stringifyValues(value))
      )
        return;
      output = select(definition, output, {
        kind: "equal",
        left: { kind: "column", column: input.columns[position].id },
        right: value,
      });
    });
    return output;
  }
  function completeClauseRows<T extends { input: Operator }>(
    definition: SemanticPlan["definitions"][number],
    clause: SemanticPlan["definitions"][number]["clauses"][number],
    rows: readonly T[],
  ): T[] {
    if (definition.region !== null) return [...rows];
    return rows.flatMap((row) => {
      const missing = [
        ...new Set(
          clause.head.flatMap((term) =>
            term.kind === "variable" &&
            !row.input.columns.some((candidate) => candidate.id === term.variable)
              ? [term.variable]
              : [],
          ),
        ),
      ];
      if (missing.length === 0) return [row];
      const completions = new Map<string, ReadonlyMap<string, GroundExpression>>();
      for (const invocation of invocationVariants.get(definition.id) ?? []) {
        const values = new Map<string, GroundExpression>();
        clause.head.forEach((term, position) => {
          const value = invocation[position];
          if (term.kind === "variable" && value && !values.has(term.variable))
            values.set(term.variable, value);
        });
        if (!missing.every((variable) => values.has(variable))) continue;
        const key = stringifyValues(missing.map((variable) => values.get(variable)));
        completions.set(key, values);
      }
      if (completions.size === 0) return [row];
      const values = [...completions.values()];
      if (values.length === 1) {
        let input = row.input;
        for (const variable of missing)
          input = bind(clause.id, input, column(variable), values[0].get(variable)!);
        return [{ ...row, input }];
      }
      const domainInputs = values.map((completion) => {
        let input = unit(clause.id);
        for (const variable of missing)
          input = bind(clause.id, input, column(variable), completion.get(variable)!);
        return input;
      });
      const domain = make(clause.id, {
        kind: "union",
        inputs: domainInputs,
        columns: missing.map(column),
        semantics: "set",
      });
      return [
        {
          ...row,
          input: make(clause.id, {
            kind: "join",
            left: row.input,
            right: domain,
            columns: [...row.input.columns, ...missing.map(column)],
            semantics: "bag",
          }),
        },
      ];
    });
  }
  const inputDependent = compilerStage("lowering.input-dependence-analysis", () => {
    const inputDependent = new Set(
      semantic.definitions
        .filter(
          (definition) =>
            definition.region === null &&
            definition.clauses.some((clause) => {
              let requiresInput = false;
              const paths = walkBindingPaths(
                goals,
                clause.goal,
                { bound: new Map(), pending: [] },
                (goal, bound) => {
                  // A head qualifier needs its caller-supplied value before the type check.
                  const typedTerm = goal.kind === "type" ? goal.term : undefined;
                  if (
                    ((goal.kind === "compare" || goal.kind === "not") &&
                      goal.requiredBindings.some((variable) => !bound.has(variable))) ||
                    (typedTerm?.kind === "variable" &&
                      !bound.has(typedTerm.variable) &&
                      clause.head.some(
                        (term) => term.kind === "variable" && term.variable === typedTerm.variable,
                      ))
                  )
                    requiresInput = true;
                },
              );
              return (
                requiresInput ||
                paths.some((path) =>
                  clause.head.some(
                    (term, position) =>
                      term.kind === "variable" &&
                      !path.bound.has(term.variable) &&
                      (containsEquality(clause.goal) ||
                        invocationVariants.get(definition.id)?.some((args) => !args[position])),
                  ),
                )
              );
            }),
        )
        .map((definition) => definition.id),
    );
    function callsInputDependent(id: string): boolean {
      const g = goals.get(id)!;
      if (g.kind === "relation") return inputDependent.has(g.reference.definition);
      if (g.kind === "and") return g.goals.some(callsInputDependent);
      if (g.kind === "not") return callsInputDependent(g.goal);
      if (g.kind === "or") return g.branches.some((branch) => callsInputDependent(branch.goal));
      return false;
    }
    let dependentChanged = true;
    while (dependentChanged) {
      dependentChanged = false;
      for (const definition of semantic.definitions)
        if (
          definition.region === null &&
          !inputDependent.has(definition.id) &&
          definition.clauses.some((clause) => callsInputDependent(clause.goal))
        ) {
          inputDependent.add(definition.id);
          dependentChanged = true;
        }
    }
    return inputDependent;
  });
  const callEntries = new Map<string, Operator[]>();
  function relationCall(
    id: string,
    input: Operator,
    reference: {
      definition: string;
      demand: string | null;
      specialization: string | null;
      literalDemands?: readonly LiteralDemand[];
    },
    arguments_: readonly { value: Expression | null; target?: Column }[],
    kind: "scan" | "reference",
    additionalOrigins: readonly string[] = [],
  ): { input: Operator; scan: string; terms: Expression[] } {
    if (kind === "reference" && inputDependent.has(reference.definition)) {
      const stored = relationCall(id, input, reference, arguments_, "scan", additionalOrigins);
      const definition = definitionById.get(reference.definition)!;
      const inputs: Operator[] = [stored.input];
      for (const clause of definition.clauses) {
        let entry = input;
        clause.head.forEach((head, position) => {
          const argument = arguments_[position];
          const value: Expression = argument.target
            ? { kind: "column", column: argument.target.id }
            : argument.value!;
          if (value.kind === "column" && !input.columns.some((c) => c.id === value.column)) return;
          if (head.kind === "variable")
            entry = bind(clause.id, entry, column(head.variable), value);
          else entry = select(clause.id, entry, { kind: "equal", left: expr(head), right: value });
        });
        callEntries.set(clause.id, [...(callEntries.get(clause.id) ?? []), entry]);
        let result = goal(clause.goal, entry);
        if (result.kind === "empty" || clause.head.some((head) => !available(result, head)))
          continue;
        clause.head.forEach((head, position) => {
          result = bind(
            clause.id,
            result,
            {
              id: (stored.terms[position] as Extract<Expression, { kind: "column" }>).column,
              type: { kind: "any" },
            },
            expr(head),
          );
          const target = arguments_[position].target;
          // Entry already constrained each supplied argument. Rechecking a wildcard
          // here would correlate an otherwise independent negated call.
          if (target && !input.columns.some((c) => c.id === target.id))
            result = bind(id, result, target, expr(head));
        });
        inputs.push(
          project(
            id,
            result,
            stored.input.columns.map((column) => ({
              column,
              value: { kind: "column", column: column.id },
            })),
          ),
        );
      }
      return {
        ...stored,
        input: make(id, {
          kind: "union",
          inputs,
          columns: stored.input.columns,
          semantics: enumeration === "public-bag" ? "bag" : "set",
        }),
      };
    }
    const absorbsUnit = eliminateUnitJoins && input.kind === "unit" && input.columns.length === 0;
    const operatorOrigins = [id, ...additionalOrigins, ...(absorbsUnit ? input.origins : [])];
    const cs = arguments_.map((_, index) => ({
      id: `${id}:${serial}:arg:${index}`,
      type: { kind: "any" as const },
    }));
    const rows =
      kind === "reference" && !reference.literalDemands?.length
        ? finiteFacts.get(reference.definition)
        : undefined;
    const finiteMatch = rows ? matchFiniteRows(rows, arguments_) : undefined;
    const isLiteralSetFilter = Boolean(
      finiteMatch &&
      (finiteMatch.filterOnly ||
        (finiteMatch.singleVaryingVar !== null &&
          input.columns.some((c) => c.id === finiteMatch.singleVaryingVar))),
    );
    const fold =
      finiteMatch &&
      finiteMatch.matched.length <= MAX_FOLD_ROWS &&
      (isLiteralSetFilter ||
        finiteMatch.matched.length * (foldedRows.get(input) ?? 1) <= MAX_FOLD_ROWS);
    const ref = fold
      ? finiteMatch.matched.length === 0
        ? make(operatorOrigins, { kind: "empty", columns: cs, semantics: "set" })
        : finiteMatch.matched.length === 1
          ? project(
              operatorOrigins,
              unit(id),
              cs.map((column, position) => ({
                column,
                value: expr(finiteMatch.matched[0][position]),
              })),
            )
          : make(operatorOrigins, {
              kind: "union",
              inputs: finiteMatch.matched.map((row) =>
                project(
                  operatorOrigins,
                  unit(id),
                  cs.map((column, position) => ({ column, value: expr(row[position]) })),
                ),
              ),
              columns: cs,
              semantics: "set",
            })
      : make(operatorOrigins, {
          kind,
          ...reference,
          columns: cs,
          semantics:
            enumeration === "public-bag" && !definitionById.get(reference.definition)?.region
              ? "bag"
              : "set",
        });
    let joined = absorbsUnit
      ? ref
      : make(operatorOrigins, {
          kind: "join",
          left: input,
          right: ref,
          columns: [...input.columns, ...cs],
          semantics: "bag",
        });
    arguments_.forEach((term, index) => {
      const value: Expression = { kind: "column", column: cs[index].id };
      joined = term.target
        ? bind(operatorOrigins, joined, term.target, value)
        : select(operatorOrigins, joined, { kind: "equal", left: value, right: term.value! });
    });
    if (fold && isLiteralSetFilter) foldedRows.set(joined, foldedRows.get(input) ?? 1);
    return {
      input: joined,
      scan: ref.id,
      terms: cs.map((c) => ({ kind: "column", column: c.id })),
    };
  }
  /** Map original EDB demand inputs to the correlated row consumed by the shared call. */
  function literalBodyReference(group: readonly LiteralBody[], columns: readonly Column[]) {
    const first = group[0];
    if (!first.parameterizedDemandInputs.length) return first.call.reference;
    return {
      ...first.call.reference,
      demand: null,
      literalDemands: group.map((body) => ({
        origin: body.call.id,
        demand: body.call.reference.demand!,
        bindings: body.parameterizedDemandInputs.map((position) => ({
          position,
          literal: (
            body.call.arguments[position] as Extract<SemanticTerm, { kind: "policy-literal" }>
          ).literal,
          column: columns[body.bodyPositions.indexOf(position)].id,
        })),
      })),
    };
  }
  type OrGoal = Extract<SemanticPlan["goals"][number], { kind: "or" }>;
  type TypeGoal = Extract<SemanticPlan["goals"][number], { kind: "type" }>;
  const lowerOr = (g: OrGoal, input: Operator, conditionalTypes: readonly TypeGoal[]) => {
    if (g.branches.length === 0)
      return make(g.id, { kind: "empty", columns: input.columns, semantics: "bag" });
    const common = g.branches[0].exports.filter((output) =>
      g.branches.every((branch) =>
        branch.exports.some((candidate) => candidate.target === output.target),
      ),
    );
    const outputs = [
      ...input.columns,
      ...common
        .filter((output) => !input.columns.some((column) => column.id === output.target))
        .map((output) => column(output.target)),
    ];
    const factored = commonRelationProbes.get(g.id);
    if (factored) {
      const branchOrigins = factored.branches.map((branch) => branch.id);
      const domainColumns: Column[] = factored.differingPositions.map((position) => ({
        id: g.id + ":literal-domain:" + position,
        type: { kind: "any" },
      }));
      const domainInputs = factored.branches.map((branch) =>
        project(
          branch.id,
          unit(branch.id),
          factored.differingPositions.map((position, index) => ({
            column: domainColumns[index],
            value: expr(branch.arguments[position]),
          })),
        ),
      );
      const domain = make(branchOrigins, {
        kind: "union",
        inputs: domainInputs,
        columns: domainColumns,
        semantics: semantic.result.kind === "bindings" ? unionSemantics(g.scope) : "set",
      });
      let child = make([g.id, ...branchOrigins], {
        kind: "join",
        left: input,
        right: domain,
        columns: [...input.columns, ...domainColumns],
        semantics: "bag",
      });
      const first = factored.branches[0];
      const relation = relationCall(
        first.id,
        child,
        first.reference,
        first.arguments.map((argument, index) =>
          factored.differingPositions.includes(index)
            ? { value: null, target: domainColumns[factored.differingPositions.indexOf(index)] }
            : argument.kind === "variable"
              ? { value: null, target: column(argument.variable) }
              : { value: expr(argument) },
        ),
        "reference",
        branchOrigins.slice(1),
      );
      for (const branch of factored.branches) {
        references.set(branch.id, relation.scan);
        relationTerms.set(branch.id, relation.terms);
      }
      child = relation.input;
      for (const output of factored.or.branches[0].exports)
        child = bind(g.id, child, column(output.target), expr(output.value));
      for (const check of conditionalTypes)
        if (
          check.term.kind === "variable" &&
          factored.or.branches[0].exports.some(
            (output) =>
              output.target ===
              (check.term as Extract<SemanticTerm, { kind: "variable" }>).variable,
          )
        )
          child = select(check.id, child, {
            kind: "type",
            value: expr(check.term),
            type: check.type,
          });
      return project(
        g.id,
        child,
        outputs.map((output) => ({
          column: output,
          value: { kind: "column", column: output.id },
        })),
      );
    }
    const inputs = g.branches.map((branch) => {
      let child = goal(branch.goal, input);
      for (const output of branch.exports)
        child = bind(g.id, child, column(output.target), expr(output.value));
      for (const check of conditionalTypes) {
        if (check.term.kind !== "variable") continue;
        const variable = check.term.variable;
        if (branch.exports.some((output) => output.target === variable))
          child = select(check.id, child, {
            kind: "type",
            value: expr(check.term),
            type: check.type,
          });
      }
      return project(
        g.id,
        child,
        outputs.map((output) => ({
          column: output,
          value: { kind: "column", column: output.id },
        })),
      );
    });
    return make(g.id, {
      kind: "union",
      inputs,
      columns: outputs,
      semantics: unionSemantics(g.scope),
    });
  };
  type Lane = { input: Operator; pending: readonly Extract<Goal, { kind: "equal" }>[] };
  function containsEquality(id: string): boolean {
    const g = goals.get(id)!;
    return (
      g.kind === "equal" ||
      (g.kind === "and" && g.goals.some(containsEquality)) ||
      (g.kind === "or" && g.branches.some((b) => containsEquality(b.goal)))
    );
  }
  const available = (input: Operator, term: SemanticTerm) =>
    term.kind !== "variable" || input.columns.some((c) => c.id === term.variable);
  function settle(lane: Lane): Lane {
    let input = lane.input,
      pending = [...lane.pending],
      changed = true;
    const aliases = new Map<string, Set<string>>();
    for (const g of pending) {
      if (g.left.kind !== "variable" || g.right.kind !== "variable") continue;
      const members = new Set([
        ...(aliases.get(g.left.variable) ?? [g.left.variable]),
        ...(aliases.get(g.right.variable) ?? [g.right.variable]),
      ]);
      const types = new Set(
        [...members].flatMap((id) => {
          const type = variables.get(id)?.type;
          return type && type.kind !== "any" ? [stringifyValues(type)] : [];
        }),
      );
      if (types.size > 1)
        return {
          input: make(g.id, { kind: "empty", columns: input.columns, semantics: "bag" }),
          pending: [],
        };
      for (const id of members) aliases.set(id, members);
    }
    while (changed) {
      changed = false;
      pending = pending.filter((g) => {
        const left = available(input, g.left),
          right = available(input, g.right);
        if (!left && !right) return true;
        if (!left || !right) {
          const target = (!left ? g.left : g.right) as Extract<SemanticTerm, { kind: "variable" }>;
          input = bind(g.id, input, column(target.variable), expr(!left ? g.right : g.left));
          const type = variables.get(target.variable)?.type;
          if (type && type.kind !== "any")
            input = select(g.id, input, { kind: "type", value: expr(target), type });
        } else
          input = select(g.id, input, { kind: "equal", left: expr(g.left), right: expr(g.right) });
        changed = true;
        return false;
      });
    }
    return { input, pending };
  }
  function lanes(id: string, lane: Lane): Lane[] {
    const g = goals.get(id)!;
    if (g.kind === "false") return [];
    if (g.kind === "and")
      return g.goals.reduce(
        (paths, child) =>
          mergeLanes(
            id,
            paths.flatMap((path) => lanes(child, path)),
          ),
        [lane],
      );
    if (
      g.kind === "or" &&
      lane.pending.length === 0 &&
      g.branches.length > 0 &&
      g.branches.every((branch) => {
        const child = goals.get(branch.goal)!;
        return (
          child.kind === "relation" &&
          definitionById.get(child.reference.definition)!.clauses.length === 0 &&
          stringifyValues(branch.exports.map((output) => output.target).sort()) ===
            stringifyValues(g.branches[0].exports.map((output) => output.target).sort())
        );
      })
    ) {
      const outputs = g.branches[0].exports.map((output) => column(output.target));
      const renamed = outputs.map((output) => ({
        ...output,
        id: `${g.id}:independent:${output.id}`,
      }));
      const inputs = g.branches.map((branch) => {
        const child = plainGoal(branch.goal, unit(branch.goal));
        return project(
          id,
          child,
          renamed.map((column, index) => ({
            column,
            value: expr(
              branch.exports.find((output) => output.target === outputs[index].id)!.value,
            ),
          })),
        );
      });
      const domain = make(id, {
        kind: "union",
        inputs,
        columns: renamed,
        semantics: unionSemantics(g.scope),
      });
      let result = make(id, {
        kind: "join",
        left: lane.input,
        right: domain,
        columns: [...lane.input.columns, ...renamed],
        semantics: "bag",
      });
      for (let index = 0; index < outputs.length; index++)
        result = bind(id, result, outputs[index], { kind: "column", column: renamed[index].id });
      return [
        {
          input: project(
            id,
            result,
            result.columns
              .filter((column) => !renamed.some((alias) => alias.id === column.id))
              .map((column) => ({ column, value: { kind: "column", column: column.id } })),
          ),
          pending: [],
        },
      ];
    }
    if (g.kind === "or")
      return g.branches.flatMap((branch) =>
        lanes(branch.goal, lane).map((path) => {
          let input = path.input;
          for (const output of branch.exports)
            if (available(input, output.value))
              input = bind(g.id, input, column(output.target), expr(output.value));
          const columns = input.columns.filter(
            (c) =>
              lane.input.columns.some((old) => old.id === c.id) ||
              branch.exports.some((output) => output.target === c.id),
          );
          return settle({
            input: project(
              g.id,
              input,
              columns.map((column) => ({ column, value: { kind: "column", column: column.id } })),
            ),
            pending: path.pending,
          });
        }),
      );
    if (g.kind === "equal") return [settle({ input: lane.input, pending: [...lane.pending, g] })];
    if (g.kind === "type" && !available(lane.input, g.term)) return [lane];
    return [settle({ input: plainGoal(id, lane.input), pending: lane.pending })];
  }
  function mergeLanes(id: string, paths: readonly Lane[]): Lane[] {
    const groups = new Map<string, Lane[]>();
    for (const path of paths) {
      const key = stringifyValues([
        path.input.columns,
        path.pending.map((goal) => stringifyValues(goal)).sort(),
      ]);
      groups.set(key, [...(groups.get(key) ?? []), path]);
    }
    return [...groups.values()].map((group) =>
      group.length === 1
        ? group[0]
        : {
            input: make(id, {
              kind: "union",
              inputs: group.map((path) => path.input),
              columns: group[0].input.columns,
              semantics: unionSemantics(goals.get(id)!.scope),
            }),
            pending: group[0].pending,
          },
    );
  }
  function goal(id: string, input: Operator): Operator {
    if (!containsEquality(id)) return plainGoal(id, input);
    const paths = lanes(id, { input, pending: [] });
    if (!paths.length) return make(id, { kind: "empty", columns: input.columns, semantics: "bag" });
    const common = paths[0].input.columns.filter((c) =>
      paths.every((path) => path.input.columns.some((other) => other.id === c.id)),
    );
    const inputs = paths.map((path) =>
      project(
        id,
        path.input,
        common.map((column) => ({ column, value: { kind: "column", column: column.id } })),
      ),
    );
    return inputs.length === 1
      ? inputs[0]
      : make(id, {
          kind: "union",
          inputs,
          columns: common,
          semantics: unionSemantics(goals.get(id)!.scope),
        });
  }
  /** Keeps sequential binding and explicit branch exports supplied by the semantic producer. */
  function goalMentionsVariable(id: string, variable: string): boolean {
    const g = goals.get(id)!;
    switch (g.kind) {
      case "true":
      case "false":
        return false;
      case "and":
        return g.goals.some((child) => goalMentionsVariable(child, variable));
      case "or":
        return g.branches.some(
          (branch) =>
            goalMentionsVariable(branch.goal, variable) ||
            branch.exports.some(
              (exp) =>
                exp.target === variable ||
                (exp.value.kind === "variable" && exp.value.variable === variable),
            ),
        );
      case "not":
        return g.requiredBindings.includes(variable) || goalMentionsVariable(g.goal, variable);
      case "relation":
        return g.arguments.some((term) => term.kind === "variable" && term.variable === variable);
      case "equal":
      case "compare":
        return [g.left, g.right].some(
          (term) => term.kind === "variable" && term.variable === variable,
        );
      case "type":
        return g.term.kind === "variable" && g.term.variable === variable;
    }
  }
  function plainGoal(id: string, input: Operator): Operator {
    const hoisted = hoistedGateGoals.get(id);
    if (hoisted) {
      if (hoisted.goal.kind === "not") return input;
      let bound = input;
      hoisted.call.arguments.forEach((term, index) => {
        if (term.kind === "variable" && !bound.columns.some((c) => c.id === term.variable))
          bound = bind(id, bound, column(term.variable), expr(hoisted.arguments[index]));
      });
      return bound;
    }
    const g = goals.get(id)!;
    switch (g.kind) {
      case "true":
        return input;
      case "false":
        return make(id, { kind: "empty", columns: input.columns, semantics: "bag" });
      case "and": {
        let current = input;
        const deferred = new Map<number, string[]>();
        for (let index = 0; index < g.goals.length; index++) {
          if (current.kind === "empty") break;
          const next = goals.get(g.goals[index])!;
          if (
            next.kind === "relation" &&
            !hoistedGateGoals.has(next.id) &&
            finiteFacts.has(next.reference.definition)
          ) {
            const match = matchFiniteRows(
              finiteFacts.get(next.reference.definition)!,
              next.arguments.map((term) =>
                term.kind === "variable"
                  ? { value: null, target: column(term.variable) }
                  : { value: expr(term) },
              ),
            );
            const varying = match.singleVaryingVar;
            if (
              varying !== null &&
              match.matched.length >= 2 &&
              match.matched.length <= MAX_FOLD_ROWS &&
              !current.columns.some((c) => c.id === varying) &&
              next.arguments.every(
                (term) =>
                  term.kind !== "variable" ||
                  term.variable === varying ||
                  current.columns.some((c) => c.id === term.variable),
              )
            ) {
              let binder = -1;
              for (let j = index + 1; j < g.goals.length; j++) {
                const candidate = goals.get(g.goals[j])!;
                if (
                  candidate.kind === "relation" &&
                  !hoistedGateGoals.has(candidate.id) &&
                  candidate.arguments.some(
                    (term) => term.kind === "variable" && term.variable === varying,
                  )
                ) {
                  binder = j;
                  break;
                }
                if (goalMentionsVariable(candidate.id, varying)) break;
              }
              if (binder >= 0) {
                const list = deferred.get(binder) ?? [];
                list.push(next.id);
                deferred.set(binder, list);
                continue;
              }
            }
          }
          if (next.kind !== "or") {
            current = goal(next.id, current);
          } else {
            const conditionalTypes: TypeGoal[] = [];
            while (index + 1 < g.goals.length) {
              const check = goals.get(g.goals[index + 1])!;
              if (check.kind !== "type" || check.term.kind !== "variable") break;
              const variable = check.term.variable;
              if (
                !next.branches.some((branch) =>
                  branch.exports.some((output) => output.target === variable),
                ) ||
                next.branches.every((branch) =>
                  branch.exports.some((output) => output.target === variable),
                )
              )
                break;
              conditionalTypes.push(check);
              index++;
            }
            current = lowerOr(next, current, conditionalTypes);
          }
          for (const deferredId of deferred.get(index) ?? []) {
            if (current.kind === "empty") break;
            current = goal(deferredId, current);
          }
        }
        return current;
      }
      case "relation": {
        const relation = relationCall(
          id,
          input,
          g.reference,
          g.arguments.map((term) =>
            term.kind === "variable"
              ? { value: null, target: column(term.variable) }
              : { value: expr(term) },
          ),
          "reference",
        );
        references.set(id, relation.scan);
        relationTerms.set(id, relation.terms);
        return relation.input;
      }
      case "equal": {
        const { left, right } = g;
        if (left.kind === "variable" && !input.columns.some((c) => c.id === left.variable))
          return bind(id, input, column(left.variable), expr(right));
        if (right.kind === "variable" && !input.columns.some((c) => c.id === right.variable))
          return bind(id, input, column(right.variable), expr(left));
        return select(id, input, { kind: "equal", left: expr(g.left), right: expr(g.right) });
      }
      case "type":
        return select(id, input, { kind: "type", value: expr(g.term), type: g.type });
      case "compare": {
        // A scalar qualifier restricts the operand domain before ordering validation.
        let operands = input;
        if (g.operator !== "eq" && g.operator !== "neq")
          for (const term of [g.left, g.right]) {
            if (term.kind !== "variable") continue;
            const type = variables.get(term.variable)?.type;
            if (type?.kind === "constant")
              operands = select(id, operands, { kind: "type", value: expr(term), type });
          }
        return select(id, operands, {
          kind: "compare",
          left: expr(g.left),
          right: expr(g.right),
          operator: g.operator,
        });
      }
      case "not": {
        const captured = project(
          id,
          unit(id),
          g.requiredBindings.map((id) => ({
            column: column(id),
            value: { kind: "column", column: id },
          })),
        );
        return make(id, {
          kind: "anti",
          input,
          inner: goal(g.goal, captured),
          correlation: g.requiredBindings,
          columns: input.columns,
          semantics: input.semantics,
        });
      }
      case "or":
        return lowerOr(g, input, []);
    }
  }
  const hoistedGateGoals = new Map<string, ActorGate>();
  type ActorGate = {
    goal: Goal;
    call: Extract<Goal, { kind: "relation" }>;
    arguments: GroundExpression[];
    key: string;
  };
  /** Match a common extensional actor/action gate across every derived authorization route. */
  function commonActorGates(definition: SemanticPlan["definitions"][number]): ActorGate[][] {
    if (
      semantic.result.kind === "proof" ||
      semantic.demandProgram ||
      analysis.implications.size ||
      !analysis.closedPredicate?.(definition.predicate) ||
      definition.region !== null ||
      recursiveCallees.has(definition.id) ||
      inputDependent.has(definition.id) ||
      definition.predicate.arity !== 3 ||
      !["allow", "deny"].includes(definition.predicate.name) ||
      semantic.goals.some(
        (goal) => goal.kind === "compare" && comparisonMayRejectIdentity(semantic, goal),
      )
    )
      return [];
    const variants = invocationVariants.get(definition.id);
    if (!variants?.length || !definition.clauses.length) return [];
    const flatten = (id: string): Goal[] => {
      const goal = goals.get(id)!;
      return goal.kind === "and" ? goal.goals.flatMap(flatten) : [goal];
    };
    const perClause = definition.clauses.map((clause) => {
      const parts = flatten(clause.goal);
      const resource = clause.head[2];
      return parts.flatMap((goal): ActorGate[] => {
        const call = goal.kind === "not" ? goals.get(goal.goal) : goal;
        if (
          call?.kind !== "relation" ||
          definitionById.get(call.reference.definition)?.clauses.length !== 0
        )
          return [];
        const args: GroundExpression[] = [];
        for (const term of call.arguments) {
          if (term.kind !== "variable") {
            args.push(term);
            continue;
          }
          const position = clause.head.findIndex(
            (head) => head.kind === "variable" && head.variable === term.variable,
          );
          if (
            position < 0 ||
            position >= 2 ||
            (resource.kind === "variable" && resource.variable === term.variable)
          )
            return [];
          const value: GroundExpression | null = variants[0][position];
          if (
            !value ||
            !variants.every(
              (variant) => stringifyValues(variant[position]) === stringifyValues(value),
            )
          )
            return [];
          if (
            goal.kind !== "not" &&
            !parts.some(
              (part) =>
                part.kind === "relation" &&
                part.id !== goal.id &&
                part.arguments.some(
                  (arg) => arg.kind === "variable" && arg.variable === term.variable,
                ) &&
                part.arguments.some((arg) => stringifyValues(arg) === stringifyValues(resource)),
            )
          )
            return [];
          args.push(value);
        }
        return [
          {
            goal,
            call,
            arguments: args,
            key: stringifyValues([goal.kind, call.reference.definition, args]),
          },
        ];
      });
    });
    const common: ActorGate[][] = [];
    for (const gate of perClause[0]) {
      if (common.some((matches) => matches[0].key === gate.key)) continue;
      const matches = perClause.map((gates) =>
        gates.find((candidate) => candidate.key === gate.key),
      );
      if (matches.every((match) => match !== undefined)) common.push(matches);
    }
    return common;
  }
  /** Combine every common gate into a zero-column relation with at most one row. */
  function applyActorGates(input: Operator, gates: readonly ActorGate[][]): Operator {
    for (const matches of gates) {
      const { goal, call, arguments: args } = matches[0];
      const gate = relationCall(
        call.id,
        unit(goal.id),
        { ...call.reference, demand: null },
        args.map((value) => ({ value })),
        "reference",
        matches.map((match) => match.goal.id),
      ).input;
      const filter =
        goal.kind === "not"
          ? make(goal.id, {
              kind: "anti",
              input: unit(goal.id),
              inner: gate,
              correlation: [],
              columns: [],
              semantics: "set",
            })
          : make(goal.id, { kind: "exists", input: gate, columns: [], semantics: "set" });
      input = make(goal.id, {
        kind: "join",
        left: filter,
        right: input,
        columns: input.columns,
        semantics: input.semantics,
      });
    }
    return input;
  }
  const literalGroups = factoring?.literalBodies ?? constructionLiteralBodies(analysis);
  const definitions = compilerStage("lowering.definition-construction", () =>
    semantic.definitions.map((definition) => {
      const columns = definition.formals.map(column);
      const groups = literalGroups.get(definition.id) ?? [];
      const actorGates = groups.length ? [] : commonActorGates(definition);
      for (const matches of actorGates)
        for (const match of matches) hoistedGateGoals.set(match.goal.id, match);
      const groupedClauses = new Set(
        groups.flatMap((group) => group.map((body) => body.clause.id)),
      );
      const clauses = definition.clauses
        .filter((clause) => !groupedClauses.has(clause.id))
        .map((clause) => {
          const rows = inputDependent.has(definition.id)
            ? [{ input: make(clause.id, { kind: "empty", columns, semantics: "bag" }) }]
            : completeClauseRows(definition, clause, [
                { input: goal(clause.goal, unit(clause.id)) },
              ]);
          const inputs = rows.map((row) =>
            row.input.kind === "empty"
              ? make(clause.id, { kind: "empty", columns, semantics: "bag" })
              : project(
                  clause.id,
                  row.input,
                  columns.map((c, index) => ({ column: c, value: expr(clause.head[index]) })),
                ),
          );
          return {
            id: clause.id,
            input:
              inputs.length === 1
                ? inputs[0]
                : make(clause.id, {
                    kind: "union",
                    inputs,
                    columns,
                    semantics: unionSemantics(clause.scope),
                  }),
          };
        });
      const inputs: Operator[] = [];
      if (definition.edb === "include")
        inputs.push(
          make(definition.id, {
            kind: "scan",
            definition: definition.id,
            demand: null,
            specialization: null,
            columns,
            semantics: "set",
          }),
        );
      inputs.push(...clauses.map((clause) => clause.input));
      for (const group of groups) {
        const first = group[0];
        const clauseOrigins = group.map((body) => body.clause.id);
        const callOrigins = group.map((body) => body.call.id);
        const conjunction = first.atoms.filter((atom) => atom.kind === "relation").length > 1;
        const bodyOrigins = group.flatMap((body) => body.nodes);
        const headLiterals: Column[] = first.headPositions.map((position) => ({
          id: first.clause.id + ":head-literal-domain:" + position,
          type: { kind: "any" },
        }));
        const bodyLiterals: Column[] = (conjunction ? [] : first.bodyPositions).map((position) => ({
          id: first.clause.id + ":body-literal-domain:" + position,
          type: { kind: "any" },
        }));
        const domain = make([...clauseOrigins, ...bodyOrigins], {
          kind: "union",
          inputs: group.map((body) =>
            project(body.clause.id, unit(body.clause.id), [
              ...body.headPositions.map((position, index) => ({
                column: headLiterals[index],
                value: expr(body.clause.head[position]),
              })),
              ...(conjunction ? [] : body.bodyPositions).map((position, index) => ({
                column: bodyLiterals[index],
                value: expr(body.call.arguments[position]),
              })),
            ]),
          ),
          columns: [...headLiterals, ...bodyLiterals],
          semantics: "bag",
        });
        let input: Operator = domain;
        if (conjunction) {
          first.atoms.forEach((atom, index) => {
            const origins = group.map((body) => body.atoms[index].id);
            input =
              atom.kind === "type"
                ? select(origins, input, { kind: "type", value: expr(atom.term), type: atom.type })
                : relationCall(
                    atom.id,
                    input,
                    atom.reference,
                    atom.arguments.map((term) =>
                      term.kind === "variable"
                        ? { value: null, target: column(term.variable) }
                        : { value: expr(term) },
                    ),
                    "reference",
                    origins.slice(1),
                  ).input;
          });
        } else {
          const relation = relationCall(
            first.call.id,
            domain,
            literalBodyReference(group, bodyLiterals),
            first.call.arguments.map((term, position) =>
              term.kind === "policy-literal"
                ? { value: null, target: bodyLiterals[first.bodyPositions.indexOf(position)] }
                : {
                    value: null,
                    target: column((term as Extract<SemanticTerm, { kind: "variable" }>).variable),
                  },
            ),
            "reference",
            callOrigins.slice(1),
          );
          input = relation.input;
          first.types.forEach((check, index) => {
            input = select(
              group.map((body) => body.types[index].id),
              input,
              { kind: "type", value: expr(check.term), type: check.type },
            );
          });
        }
        inputs.push(
          project(
            [...clauseOrigins, ...bodyOrigins],
            input,
            columns.map((c, index) => ({
              column: c,
              value:
                first.clause.head[index].kind === "policy-literal"
                  ? { kind: "column", column: headLiterals[first.headPositions.indexOf(index)].id }
                  : expr(first.clause.head[index]),
            })),
          ),
        );
      }
      const input = restrictTypes(
        definition,
        make(definition.id, {
          kind: "union",
          inputs,
          columns,
          semantics:
            enumeration === "public-bag" &&
            !definition.region &&
            !recursiveSourceDefinitions.has(
              definition.typeRestriction?.sourceDefinition ?? definition.id,
            )
              ? "bag"
              : "set",
        }),
        columns.map((c) => ({ kind: "column", column: c.id })),
      );
      return {
        id: definition.id,
        columns,
        input: applyActorGates(restrictInvocation(definition.id, input), actorGates),
        clauses: groups.length ? [] : clauses,
        region: definition.region,
        tupleKey: columns.map((c) => c.id),
      };
    }),
  );
  let root = compilerStage("lowering.root-construction", () => {
    let root = goal(semantic.root, unit(semantic.root));
    for (const variable of semantic.specialization.variables)
      if (variable.type.kind !== "any")
        root = select(semantic.root, root, {
          kind: "type",
          value: { kind: "column", column: variable.id },
          type: variable.type,
        });
    return root;
  });
  const recognizeTransitivity = createTransitivityRecognizer(semantic);
  const definitionIndex = new Map(definitions.map((definition) => [definition.id, definition]));
  const transitiveClosures = compilerStage("lowering.transitivity-analysis", () =>
    semantic.regions.flatMap((region) => {
      const recognized = recognizeTransitivity(region);
      if (!recognized) return [];
      const definition = definitionIndex.get(recognized.definition)!;
      const step = definition.clauses.find((clause) => clause.id === recognized.stepClause)!.input;
      const inputs =
        definition.input.kind === "union" ? definition.input.inputs : [definition.input];
      return [
        {
          region: region.id,
          definition: definition.id,
          seed: make(region.id, {
            kind: "union",
            inputs: inputs.filter((input) => input !== step),
            columns: definition.columns,
            semantics: "set",
          }),
          step,
          seedReference: references.get(recognized.seedGoal)!,
        },
      ];
    }),
  );
  if (semantic.result.kind === "check" || semantic.result.kind === "proof")
    root = make(semantic.root, {
      kind: "exists",
      input: root,
      columns: [],
      semantics: "set",
    });
  else
    root = project(
      semantic.root,
      root,
      semantic.result.outputs.map((output, index) => ({
        column: { id: `output:${index}`, type: output.type },
        value: expr(output.value),
      })),
    );
  const originalProof = semantic.result.kind === "proof" ? lowerProofEvidence() : undefined;
  const checkWithProof = originalProof
    ? factorProofBodies(semantic, originalProof, make, analysis.implications)
    : undefined;
  if (semantic.result.kind === "proof" && !checkWithProof)
    throw Error(`Missing proof trace for ${rootGoal.kind}`);
  return {
    semantic,
    root,
    definitions,
    fixedpoints: semantic.regions,
    demands: semantic.demands,
    semanticToOperators: origins,
    transitiveClosures,
    ...(checkWithProof ? { checkWithProof } : {}),
  };

  function lowerProofEvidence(): SuccessfulTrace | undefined {
    const rootGoal = goals.get(semantic.root)!;
    if (rootGoal.kind !== "relation") return undefined;
    const nodes: SuccessfulTrace["nodes"][number][] = [];
    const batches: SuccessfulTrace["batches"][number][] = [];
    const sourceByGoal = new Map(
      semantic.presentation?.nodes.map((node) => [node.goal, node.id] as const),
    );
    const sourceByClause = new Map(
      semantic.presentation?.definitions.flatMap((definition) =>
        definition.clauses.map((clause) => [clause.clause, clause.body] as const),
      ),
    );
    const descriptor = (
      origin: string,
      arity: number,
      claim: SuccessfulTrace["nodes"][number]["claim"],
    ): number => {
      const id = nodes.length;
      const sourceId = sourceByGoal.get(origin) ?? sourceByClause.get(origin);
      nodes.push({
        id,
        origin,
        arity,
        claim,
        ...(semantic.result.kind === "proof" && sourceId ? { sourceId } : {}),
      });
      return id;
    };
    const tuples = new Map(
      semantic.definitions.map((d) => [d.id, descriptor(d.id, d.formals.length, { kind: "or" })]),
    );
    type Tree =
      | {
          origin: string;
          claim: SuccessfulTrace["nodes"][number]["claim"];
          terms: Expression[];
          children: Tree[];
        }
      | { relation: string; terms: Expression[] };
    type Alternative = { input: Operator; children: Tree[]; pending: Lane["pending"] };
    function alternatives(
      id: string,
      input: Operator,
      pending: Lane["pending"] = [],
    ): Alternative[] {
      const g = goals.get(id)!;
      if (g.kind === "and") {
        let rows: Alternative[] = [{ input, children: [], pending }];
        for (const child of g.goals)
          rows = rows.flatMap((row) =>
            alternatives(child, row.input, row.pending).map((next) => ({
              input: next.input,
              pending: next.pending,
              children: [...row.children, ...next.children],
            })),
          );
        return rows.map((row) => ({
          input: row.input,
          pending: row.pending,
          children: [{ origin: id, claim: { kind: "and" }, terms: [], children: row.children }],
        }));
      }
      if (g.kind === "or")
        return g.branches.flatMap((branch) =>
          alternatives(branch.goal, input, pending).map((row) => {
            let output = row.input;
            for (const exported of branch.exports)
              if (available(output, exported.value))
                output = bind(id, output, column(exported.target), expr(exported.value));
            return {
              input: output,
              pending: row.pending,
              children: [{ origin: id, claim: { kind: "or" }, terms: [], children: row.children }],
            };
          }),
        );
      const settled =
        g.kind === "equal"
          ? settle({ input, pending: [...pending, g] })
          : g.kind === "type" && !available(input, g.term)
            ? { input, pending }
            : settle({ input: goal(id, input), pending });
      const children: Tree[] =
        g.kind === "relation"
          ? [{ relation: g.reference.definition, terms: g.arguments.map(expr) }]
          : g.kind === "not"
            ? [
                {
                  origin: id,
                  claim: { kind: "not" },
                  terms: [],
                  children: (() => {
                    const negated = goals.get(g.goal)!;
                    // The successful anti operator certifies the whole subquery. Locals are
                    // existential and have no witness values in the outer successful row.
                    const noMatch: Tree[] = [
                      {
                        origin: id,
                        claim: { kind: "no-match", bindings: [] },
                        terms: g.requiredBindings.map((column) => ({ kind: "column", column })),
                        children: [],
                      },
                    ];
                    if (negated.kind !== "relation") return noMatch;
                    const definition = definitionById.get(negated.reference.definition)!;
                    if (
                      definition.edb !== "include" ||
                      definition.clauses.length ||
                      definition.region ||
                      negated.arguments.some(
                        (term) =>
                          term.kind === "variable" && !g.requiredBindings.includes(term.variable),
                      )
                    )
                      return noMatch;
                    return [
                      {
                        origin: g.goal,
                        claim: {
                          kind: "absence",
                          name: definition.predicate.name,
                          stratum: definition.stratum,
                        },
                        terms: negated.arguments.map(expr),
                        children: [],
                      },
                    ];
                  })(),
                },
              ]
            : g.kind === "compare" || g.kind === "equal"
              ? [
                  {
                    origin: id,
                    claim: { kind: "comparison", operator: g.kind === "equal" ? "eq" : g.operator },
                    terms: [expr(g.left), expr(g.right)],
                    children: [],
                  },
                ]
              : [];
      return [{ input: settled.input, children, pending: settled.pending }];
    }
    for (const d of semantic.definitions) {
      const terms: Expression[] = d.formals.map((id) => ({ kind: "column", column: id }));
      if (d.edb === "include") {
        const tuple = { node: tuples.get(d.id)!, terms };
        const fact = {
          node: descriptor(d.id, terms.length, {
            kind: "relation",
            name: d.predicate.name,
            stratum: d.stratum,
          }),
          terms,
        };
        batches.push({
          input: restrictTypes(
            d,
            make(d.id, {
              kind: "scan",
              definition: d.id,
              demand: null,
              specialization: null,
              columns: d.formals.map(column),
              semantics: "set",
            }),
            terms,
          ),
          claims: [tuple, fact],
          edges: [{ parent: tuple, child: fact, order: 0 }],
        });
      }
      for (const clause of d.clauses) {
        const head = clause.head.map(expr);
        const ruleIndex = semantic.provenance.find(
          (p) => p.clause === clause.id && p.ruleIndex !== null,
        )!.ruleIndex!;
        for (const originalAlternative of completeClauseRows(
          d,
          clause,
          (inputDependent.has(d.id)
            ? (callEntries.get(clause.id) ?? [])
            : [unit(clause.id)]
          ).flatMap((entry) => alternatives(clause.goal, entry)),
        )) {
          const alternative = {
            ...originalAlternative,
            input: restrictTypes(d, originalAlternative.input, head),
          };
          const selected = clause.sourceVariables.filter((source) =>
            alternative.input.columns.some((column) => column.id === source.variable),
          );
          const environment: Expression[] = [
            ...head,
            ...selected.map((source) => ({
              kind: "column" as const,
              column: source.variable,
            })),
          ];
          // One proof key per complete alternative prevents OR branches becoming conjunctive supports.
          const rule = {
            node: descriptor(clause.id, environment.length, {
              kind: "rule",
              name: d.predicate.name,
              arity: head.length,
              ruleIndex,
              bindings: selected.map((source) => source.name),
            }),
            terms: environment,
          };
          const tuple = { node: tuples.get(d.id)!, terms: head };
          const claims: SupportReference[] = [tuple, rule];
          const edges: SuccessfulTrace["batches"][number]["edges"][number][] = [
            { parent: tuple, child: rule, order: 0 },
          ];
          function support(tree: Tree): SupportReference {
            if ("relation" in tree) {
              const called = definitionById.get(tree.relation)!;
              if (
                semantic.result.kind === "proof" &&
                called.edb === "include" &&
                called.clauses.length === 0 &&
                called.region === null
              ) {
                const fact = {
                  node: descriptor(called.id, tree.terms.length, {
                    kind: "relation",
                    name: called.predicate.name,
                    stratum: called.stratum,
                  }),
                  terms: tree.terms,
                };
                claims.push(fact);
                return fact;
              }
              return { node: tuples.get(tree.relation)!, terms: tree.terms };
            }
            let claim = tree.claim;
            let terms = tree.terms;
            if (claim.kind === "no-match")
              claim = {
                ...claim,
                bindings: terms.map((term, index) => ({
                  name:
                    clause.sourceVariables.find(
                      (source) => term.kind === "column" && source.variable === term.column,
                    )?.name ?? (term.kind === "column" ? term.column : `capture_${index}`),
                  term: index,
                })),
              };
            if (
              claim.kind === "comparison" &&
              claim.operator === "eq" &&
              terms.some(
                (term) =>
                  term.kind === "column" &&
                  !alternative.input.columns.some((c) => c.id === term.column),
              )
            ) {
              const concrete: Expression[] = [];
              const pattern = terms.map((term) => {
                if (
                  term.kind !== "column" ||
                  alternative.input.columns.some((c) => c.id === term.column)
                ) {
                  concrete.push(term);
                  return concrete.length - 1;
                }
                const variable = clause.sourceVariables.find(
                  (source) => source.variable === term.column,
                );
                return { kind: "variable" as const, name: variable?.name ?? term.column };
              });
              claim = { ...claim, pattern };
              terms = concrete;
            }
            const values =
              claim.kind === "comparison"
                ? [...terms, ...environment]
                : tree.claim.kind === "absence" || tree.claim.kind === "no-match"
                  ? tree.terms
                  : environment;
            const reference = {
              node: descriptor(tree.origin, values.length, claim),
              terms: values,
            };
            claims.push(reference);
            for (const [order, child] of tree.children.entries())
              edges.push({ parent: reference, child: support(child), order });
            return reference;
          }
          for (const [order, child] of alternative.children.entries())
            edges.push({ parent: rule, child: support(child), order });
          const batch: SuccessfulTrace["batches"][number] = {
            input: alternative.input,
            claims,
            edges,
            ...(d.edb === "include" ? { unlessStored: { definition: d.id, terms: head } } : {}),
          };
          batches.push(batch);
        }
      }
    }
    const groups: NonNullable<SuccessfulTrace["groups"]>[number][] = [];
    if (semantic.result.kind === "proof") {
      for (const [definitionId, bodies] of literalGroups)
        for (const group of bodies) {
          // General positive recovery retains the complete original source recipes.
          if (group[0].atoms.filter((atom) => atom.kind === "relation").length > 1) continue;
          const indexes = group.map((body) =>
            batches.findIndex((batch) =>
              batch.claims.some(
                (claim) =>
                  nodes[claim.node].origin === body.clause.id &&
                  nodes[claim.node].claim.kind === "rule",
              ),
            ),
          );
          if (indexes.some((index) => index < 0)) continue;
          const first = group[0];
          const original = batches[indexes[0]];
          const originalExpressions = proofRouteExpressions(original);
          const headLiterals: Column[] = first.headPositions.map((position) => ({
            id: first.clause.id + ":proof-head-literal:" + position,
            type: { kind: "any" },
          }));
          const bodyLiterals: Column[] = first.bodyPositions.map((position) => ({
            id: first.clause.id + ":proof-body-literal:" + position,
            type: { kind: "any" },
          }));
          const selection: Column = {
            id: first.clause.id + ":proof-route",
            type: { kind: "any" },
          };
          const literalColumns = new Map<string, string>();
          for (const [terms, positions, columns] of [
            [first.clause.head, first.headPositions, headLiterals],
            [first.call.arguments, first.bodyPositions, bodyLiterals],
          ] as const)
            positions.forEach((position, index) => {
              const term = terms[position];
              if (term.kind === "policy-literal")
                literalColumns.set(term.literal, columns[index].id);
            });
          const rename = (term: Expression): Expression =>
            term.kind === "policy-literal" && literalColumns.has(term.literal)
              ? { kind: "column", column: literalColumns.get(term.literal)! }
              : term;
          const signature = (body: LiteralBody, batch: SuccessfulTrace["batches"][number]) => {
            const names = new Map<string, number>();
            const slots = new Map<string, number>();
            for (const term of [...body.clause.head, ...body.call.arguments]) {
              if (term.kind === "variable" && !names.has(term.variable))
                names.set(term.variable, names.size);
              if (term.kind === "policy-literal" && !slots.has(term.literal))
                slots.set(term.literal, slots.size);
            }
            // The matcher checked fixed values, types and the complete alias partition.
            // Source expressions can therefore use the same correlated domain slots.
            return proofRouteExpressions(batch).map((term) =>
              term.kind === "column" && names.has(term.column)
                ? ["head", names.get(term.column)]
                : term.kind === "policy-literal" && slots.has(term.literal)
                  ? ["domainLiteral", slots.get(term.literal)]
                  : term.kind === "policy-literal"
                    ? [
                        "literal",
                        semantic.literals.find((literal) => literal.id === term.literal)!.value,
                      ]
                    : term,
            );
          };
          if (
            group.some(
              (body, i) =>
                stringifyValues(signature(body, batches[indexes[i]])) !==
                stringifyValues(signature(first, original)),
            )
          )
            continue;
          const domain = make(
            group.map((body) => body.clause.id),
            {
              kind: "union",
              inputs: group.map((body, i) =>
                project(body.clause.id, unit(body.clause.id), [
                  ...body.headPositions.map((position, index) => ({
                    column: headLiterals[index],
                    value: expr(body.clause.head[position]),
                  })),
                  ...body.bodyPositions.map((position, index) => ({
                    column: bodyLiterals[index],
                    value: expr(body.call.arguments[position]),
                  })),
                  { column: selection, value: { kind: "proof-route", index: indexes[i] } },
                ]),
              ),
              columns: [...headLiterals, ...bodyLiterals, selection],
              semantics: "bag",
            },
          );
          let input = relationCall(
            first.call.id,
            domain,
            literalBodyReference(group, bodyLiterals),
            first.call.arguments.map((term, position) => ({
              value: null,
              target:
                term.kind === "policy-literal"
                  ? bodyLiterals[first.bodyPositions.indexOf(position)]
                  : column((term as Extract<SemanticTerm, { kind: "variable" }>).variable),
            })),
            "reference",
            group.slice(1).map((body) => body.call.id),
          ).input;
          for (const check of first.types)
            input = select(check.id, input, {
              kind: "type",
              value: expr(check.term),
              type: check.type,
            });
          const rows = completeClauseRows(definitionById.get(definitionId)!, first.clause, [
            { input },
          ]);
          if (rows.length !== 1) continue;
          const reference = (ref: SupportReference): SupportReference => ({
            ...ref,
            terms: ref.terms.map(rename),
          });
          const grouped: NonNullable<SuccessfulTrace["groups"]>[number] = {
            indexes,
            selection: { kind: "column", column: selection.id },
            expressions: originalExpressions.map(rename),
            batch: {
              ...original,
              input: rows[0].input,
              claims: original.claims.map(reference),
              edges: original.edges.map((edge) => ({
                ...edge,
                parent: reference(edge.parent),
                child: reference(edge.child),
              })),
              ...(original.unlessStored
                ? {
                    unlessStored: {
                      ...original.unlessStored,
                      terms: original.unlessStored.terms.map(rename),
                    },
                  }
                : {}),
            },
          };
          groups.push(grouped);
        }
    }
    const trace: SuccessfulTrace = {
      nodes,
      batches,
      ...(groups.length ? { groups } : {}),
      root: {
        node: tuples.get(rootGoal.reference.definition)!,
        terms: rootGoal.arguments.map(expr),
      },
    };
    return trace;
  }
}

export type LiteralBody = {
  clause: SemanticPlan["definitions"][number]["clauses"][number];
  call: Extract<SemanticPlan["goals"][number], { kind: "relation" }>;
  types: Extract<SemanticPlan["goals"][number], { kind: "type" }>[];
  varyingHeadPositions: number[];
  headPositions: number[];
  bodyPositions: number[];
  parameterizedDemandInputs: number[];
  /** Ordered clause-local positive atoms; multi-call groups retain concrete body literals. */
  atoms: Extract<SemanticPlan["goals"][number], { kind: "relation" | "type" }>[];
  /** Includes nested conjunction nodes whose origins must remain live. */
  nodes: string[];
};

/** Groups equivalent positive clause bodies across supported arities before allocating their execution trees.
 * Inverts bag join distributivity after exact alpha-equivalence of bodies and demands;
 * every original head and body literal remains a separate live domain occurrence.
 * Calcite e2e77aaf172ce997b92a9e574b5fcf77a6dc297a JoinUnionTransposeRule.onMatch
 * implements the forward identity, not this inverse recognizer. */
export function findCommonLiteralBodies(semantic: SemanticPlan): Map<string, LiteralBody[][]> {
  const result = new Map<string, LiteralBody[][]>();
  if (
    semantic.result.kind !== "check" &&
    semantic.result.kind !== "proof" &&
    semantic.result.kind !== "bindings"
  )
    return result;
  const goals = new Map(semantic.goals.map((goal) => [goal.id, goal]));
  const variables = new Map(semantic.variables.map((variable) => [variable.id, variable]));
  const literals = new Map(semantic.literals.map((literal) => [literal.id, literal.value]));
  const demands = new Map(semantic.demands.map((demand) => [demand.id, demand]));
  const definitions = new Map(
    semantic.definitions.map((definition) => [definition.id, definition]),
  );
  const scopes = new Map(semantic.scopes.map((scope) => [scope.id, scope]));
  for (const definition of semantic.definitions) {
    if (
      definition.region !== null ||
      definition.formals.length < 1 ||
      definition.formals.length > 3
    )
      continue;
    const claimed = new Set<string>();
    const repeated: LiteralBody[][] = [];
    // At most seven subsets exist for the supported arities. Try the complete
    // tuple first so duplicate clauses do not consume a subset of a larger group.
    const positionSets = Array.from({ length: (1 << definition.formals.length) - 1 }, (_, index) =>
      definition.formals.flatMap((_, position) =>
        (index + 1) & (1 << position) ? [position] : [],
      ),
    ).sort((a, b) => b.length - a.length);
    for (const varyingHeadPositions of positionSets) {
      const groups = new Map<string, LiteralBody[]>();
      for (const clause of definition.clauses) {
        if (claimed.has(clause.id)) continue;
        if (clause.head.some((term) => term.kind !== "variable" && term.kind !== "policy-literal"))
          continue;
        const headValues = varyingHeadPositions
          .map((position) => clause.head[position])
          .map((term) => (term.kind === "policy-literal" ? literals.get(term.literal) : undefined));
        if (headValues.some((value) => value?.kind !== "constant")) continue;
        const atoms: LiteralBody["atoms"] = [];
        const localNodes: string[] = [];
        // Bound traversal as well as the resulting vocabulary, including nested AND nodes.
        const collect = (id: string): boolean => {
          const goal = goals.get(id);
          if (!goal || goal.scope !== clause.scope || localNodes.length >= 16) return false;
          localNodes.push(id);
          if (goal.kind === "and") return goal.goals.every(collect);
          if (goal.kind !== "relation" && goal.kind !== "type") return false;
          atoms.push(goal);
          return true;
        };
        if (!collect(clause.goal) || atoms[0]?.kind !== "relation") continue;
        const calls = atoms.filter((atom) => atom.kind === "relation");
        const call = calls[0];
        const types = atoms.filter((atom) => atom.kind === "type");
        const conjunction = calls.length > 1;
        // Bindings sharing is acyclic. Preserve recursive membership as an
        // ordinary set-valued reference, including specialized source copies.
        if (
          semantic.result.kind === "bindings" &&
          calls.some((call) => {
            const target = definitions.get(call.reference.definition);
            const source = target?.typeRestriction?.sourceDefinition;
            return target?.region !== null || (source && definitions.get(source)?.region !== null);
          })
        )
          continue;
        // Preserve the single-call path; broader sharing is nonrecursive and capture-free.
        if (
          (!conjunction &&
            (atoms.length > 3 || atoms.slice(1).some((atom) => atom.kind !== "type"))) ||
          (conjunction &&
            (scopes.get(clause.scope)?.captures.length !== 0 ||
              calls.some((call) => definitions.get(call.reference.definition)?.region !== null))) ||
          calls.some(
            (call) =>
              call.arguments.length < 1 ||
              call.arguments.length > 3 ||
              call.arguments.some(
                (term) => term.kind !== "variable" && term.kind !== "policy-literal",
              ),
          )
        )
          continue;
        const callVariables = new Set(
          calls.flatMap((call) =>
            call.arguments.flatMap((term) => (term.kind === "variable" ? [term.variable] : [])),
          ),
        );
        if (
          clause.head.some(
            (term) => term.kind === "variable" && !callVariables.has(term.variable),
          ) ||
          types.some(
            (check) => check.term.kind !== "variable" || !callVariables.has(check.term.variable),
          )
        )
          continue;
        // A guard must follow a producer for its variable. Do not move guards or calls.
        const produced = new Set<string>();
        let validOrder = true;
        for (const atom of atoms) {
          if (atom.kind === "relation")
            for (const term of atom.arguments) {
              if (term.kind === "variable") produced.add(term.variable);
            }
          else if (atom.term.kind !== "variable" || !produced.has(atom.term.variable))
            validOrder = false;
        }
        if (!validOrder) continue;
        const variableNames = new Map<string, number>();
        for (const term of [...clause.head, ...calls.flatMap((call) => call.arguments)])
          if (term.kind === "variable" && !variableNames.has(term.variable))
            variableNames.set(term.variable, variableNames.size);
        if (
          variableNames.size > 16 ||
          [...variableNames.keys()].some((id) => variables.get(id)?.scope !== clause.scope)
        )
          continue;
        const bodyPositions = call.arguments.flatMap((term, position) =>
          term.kind === "policy-literal" ? [position] : [],
        );
        const nodeNames = new Map(localNodes.map((id, index) => [id, index]));
        const node = (id: string) =>
          nodeNames.has(id) ? ["local", nodeNames.get(id)] : ["external", id];
        const term = (value: SemanticTerm): unknown => {
          if (value.kind === "variable")
            return variableNames.has(value.variable)
              ? ["local", variableNames.get(value.variable)]
              : ["external", value.variable];
          if (value.kind === "policy-literal") return ["literal", literals.get(value.literal)];
          return value;
        };
        const demand = call.reference.demand === null ? null : demands.get(call.reference.demand);
        if (demand === undefined) continue;
        const target = definitions.get(call.reference.definition);
        // EDB producers contain every stored/context tuple before the correlated
        // argument filters. Derived, recursive and captured producers stay exact.
        const parameterizeBody =
          !conjunction &&
          target?.region === null &&
          target.clauses.length === 0 &&
          scopes.get(clause.scope)?.captures.length === 0;
        const parameterizedDemandInputs = parameterizeBody
          ? (demand?.inputs.flatMap((input) => {
              const argument = call.arguments[input.position];
              return input.source.kind === "policy-literal" &&
                argument?.kind === "policy-literal" &&
                input.source.literal === argument.literal &&
                literals.get(argument.literal)?.kind === "constant" &&
                input.boundBy.length === 0
                ? [input.position]
                : [];
            }) ?? [])
          : [];
        const bodyTerm = (value: SemanticTerm, position: number): unknown => {
          const literal = value.kind === "policy-literal" ? literals.get(value.literal) : undefined;
          return parameterizeBody && literal?.kind === "constant"
            ? ["bodyLiteral", position, typeof literal.value]
            : term(value);
        };
        // Producers outside this clause must have the same identities. Local producers and
        // consumers use the explicit head/body renaming; no demand edge is discarded.
        const demandShape = (relation: LiteralBody["call"]) => {
          const d =
            relation.reference.demand === null ? null : demands.get(relation.reference.demand);
          if (d === null) return null;
          if (!d) return ["missing", relation.reference.demand];
          return {
            definition: d.definition,
            specialization: d.specialization,
            inputs: d.inputs.map((input) => [
              input.position,
              parameterizedDemandInputs.includes(input.position)
                ? bodyTerm(input.source, input.position)
                : term(input.source),
              input.boundBy.map(node),
            ]),
            consumers: d.consumers.map(node),
            propagation: d.propagation.map((edge) => [edge.from, edge.through.map(node)]),
            unionWith: d.unionWith.length ? [d.id, ...d.unionWith].sort() : [],
          };
        };
        if (
          calls.some(
            (call) => call.reference.demand !== null && !demands.has(call.reference.demand),
          )
        )
          continue;
        const key = stringifyValues([
          headValues.map((value) => (value?.kind === "constant" ? typeof value.value : null)),
          // Literal-ID substitution in Proof is valid only for the same equality
          // partition across head and body occurrences.
          (() => {
            const slots = new Map<string, number>();
            return [...clause.head, ...calls.flatMap((call) => call.arguments)].map((value) => {
              if (value.kind !== "policy-literal") return null;
              if (!slots.has(value.literal)) slots.set(value.literal, slots.size);
              return slots.get(value.literal);
            });
          })(),
          [...variableNames].map(([id, name]) => [name, variables.get(id)?.type]),
          clause.head.map((value, position) =>
            varyingHeadPositions.includes(position) ? ["headLiteral", position] : term(value),
          ),
          atoms.map((atom) =>
            atom.kind === "type"
              ? ["type", term(atom.term), atom.type]
              : [
                  "relation",
                  atom.reference.definition,
                  atom.reference.specialization,
                  atom.arguments.map(bodyTerm),
                  demandShape(atom),
                ],
          ),
        ]);
        const group = groups.get(key);
        const headPositions = clause.head.flatMap((term, position) =>
          term.kind === "policy-literal" ? [position] : [],
        );
        const body = {
          clause,
          call,
          types,
          varyingHeadPositions,
          headPositions,
          bodyPositions,
          parameterizedDemandInputs,
          atoms,
          nodes: localNodes,
        };
        if (group) group.push(body);
        else groups.set(key, [body]);
      }
      for (const group of groups.values()) {
        if (group.length < 2) continue;
        repeated.push(group);
        for (const body of group) claimed.add(body.clause.id);
      }
    }
    if (repeated.length) result.set(definition.id, repeated);
  }
  return result;
}

/** Combine separately lowered membership and original-source evidence without rewriting their routes. */
export function assembleProofRelational(
  semantic: SemanticPlan,
  membership: RelationalPlan,
  source: RelationalPlan,
): RelationalPlan {
  const sourceOperator = (operator: Operator): Operator => {
    const id = "proof-source:" + operator.id;
    let selected: Operator;
    switch (operator.kind) {
      case "reachability-check":
        selected = { ...mapReachabilityChildren(operator, sourceOperator), id };
        break;
      case "select":
      case "project":
      case "exists":
        selected = { ...operator, id, input: sourceOperator(operator.input) };
        break;
      case "anti":
        selected = {
          ...operator,
          id,
          input: sourceOperator(operator.input),
          inner: sourceOperator(operator.inner),
        };
        break;
      case "join":
        selected = {
          ...operator,
          id,
          left: sourceOperator(operator.left),
          right: sourceOperator(operator.right),
        };
        break;
      case "union":
        selected = { ...operator, id, inputs: operator.inputs.map(sourceOperator) };
        break;
      default:
        selected = { ...operator, id };
        break;
    }
    return selected;
  };
  if (!source.checkWithProof) throw Error("Missing original source proof templates");
  const checkWithProof = {
    ...source.checkWithProof,
    batches: source.checkWithProof.batches.map((batch) => ({
      ...batch,
      input: sourceOperator(batch.input),
    })),
    ...(source.checkWithProof.groups
      ? {
          groups: source.checkWithProof.groups.map((group) => ({
            ...group,
            batch: { ...group.batch, input: sourceOperator(group.batch.input) },
          })),
        }
      : {}),
  };
  const semanticToOperators: Record<string, readonly string[]> = {
    ...membership.semanticToOperators,
  };
  for (const [origin, ids] of Object.entries(source.semanticToOperators))
    semanticToOperators[origin] = [
      ...(semanticToOperators[origin] ?? []),
      ...ids.map((id) => "proof-source:" + id),
    ];
  const selected: RelationalPlan = {
    ...membership,
    semantic,
    checkWithProof,
    semanticToOperators,
    proofSource: {
      semantic: source.semantic,
      definitions: source.definitions.map((definition) => ({
        ...definition,
        input: sourceOperator(definition.input),
        clauses: definition.clauses.map((clause) => ({
          ...clause,
          input: sourceOperator(clause.input),
        })),
      })),
    },
  };
  return selected;
}
