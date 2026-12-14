import { EngineError } from "../errors.js";
import {
  withOperationLease,
  withOperationLeaseAsync,
  type OperationLeaseProvider,
} from "../store/operation-lease.js";
import type { Diagnostic, ProgramPlan, Immutable } from "../planning/goal-ir/types.js";
import {
  isRuntimePredicate,
  runtimePredicate,
  validateRuntimeName,
  RUNTIME_PREDICATE_PREFIX,
} from "../runtime-context.js";
import { stringifyValues } from "@useverdict/values";
import type { ProofResult, BindingsResult } from "../public-contract.js";
import { validateGroundTerm } from "../store/encoding.js";
import { validateGroundFact } from "../static-facts.js";
import { runtimeDependencies } from "./dependency-template-cache.js";
import { buildFactKey } from "./cache-key.js";
import { isBoundQuery, type Fact, type Query, type BoundQuery, type GroundTerm } from "../types.js";
import type {
  ExecutionOutcome,
  ExecutionScope,
  Failure,
  StoreCapabilities,
  BackendCapabilities,
} from "../planning/experiments/contracts.js";
import { diagnoseGroundFactHeads } from "../planning/goal-ir/input-validation.js";
import { formatBindingsResult } from "../planning/public-results.js";
import type {
  CheckEvaluation,
  ProofEvaluation,
  CheckEvaluationAsync,
  ProofEvaluationAsync,
  CheckOutcome,
  ProofOutcome,
} from "../planning/experiments/result-paths.js";
import type { SqlRuntimeInput } from "../planning/experiments/execute.js";
import type {
  EvaluationOptions,
  CapturedBoundQuery,
  CapturedBoundQueryAsync,
  RuntimeContext,
  SqliteSourceAsync,
} from "./program-types.js";

/** A captured program and independently assembled computations; no operation constructs caches. */
export type ProgramOperationContext = OperationLeaseProvider & {
  readonly policy: ProgramPlan;
  readonly runtimeConstants?: readonly string[];
  readonly runtimeDependencies?: (query: Query) => readonly string[];
  readonly getCapabilities: () => StoreCapabilities;
  readonly check: CheckEvaluation;
  readonly proof: ProofEvaluation;
  readonly evaluateQuery: (
    input: SqlRuntimeInput & { readonly result: "bindings" },
  ) => ExecutionOutcome;
};
export type ProgramOperationContextAsync = Omit<
  ProgramOperationContext,
  "getCapabilities" | "check" | "proof" | "evaluateQuery"
> & {
  readonly getCapabilities: () => Promise<StoreCapabilities>;
  readonly check: CheckEvaluationAsync;
  readonly proof: ProofEvaluationAsync;
  readonly evaluateQuery: (
    input: SqlRuntimeInput & { readonly result: "bindings" },
  ) => Promise<ExecutionOutcome>;
};

export type CheckOperationContext = Pick<
  ProgramOperationContext,
  | "policy"
  | "runtimeConstants"
  | "runtimeDependencies"
  | "getCapabilities"
  | "check"
  | "acquireOperationLease"
>;
export type ProofOperationContext = Pick<
  ProgramOperationContext,
  | "policy"
  | "runtimeConstants"
  | "runtimeDependencies"
  | "getCapabilities"
  | "proof"
  | "acquireOperationLease"
>;
export type CheckOperationContextAsync = Pick<
  ProgramOperationContextAsync,
  | "policy"
  | "runtimeConstants"
  | "runtimeDependencies"
  | "getCapabilities"
  | "check"
  | "acquireOperationLease"
>;
export type ProofOperationContextAsync = Pick<
  ProgramOperationContextAsync,
  | "policy"
  | "runtimeConstants"
  | "runtimeDependencies"
  | "getCapabilities"
  | "proof"
  | "acquireOperationLease"
>;

export type QueryOperationContext = Pick<
  ProgramOperationContext,
  "policy" | "runtimeConstants" | "runtimeDependencies" | "getCapabilities" | "evaluateQuery"
>;
export type QueryOperationContextAsync = Pick<
  ProgramOperationContextAsync,
  "policy" | "runtimeConstants" | "runtimeDependencies" | "getCapabilities" | "evaluateQuery"
>;

export function checkProgramQuery(
  context: CheckOperationContext,
  query: BoundQuery,
  options?: EvaluationOptions,
): boolean {
  return withOperationLease(context, () => {
    requireBoundQuery(query);
    const captured = captureEvaluationInput(
      query,
      options,
      context.policy,
      context.runtimeDependencies,
      context.runtimeConstants,
    );
    const capabilities = contextCapabilities(readCapabilities(context), captured.facts);
    return checkDecision(
      context.check({ policy: context.policy, query: captured.query, capabilities }),
    );
  });
}

export function queryProgram(
  context: QueryOperationContext,
  query: Query,
  options?: EvaluationOptions,
): BindingsResult {
  const captured = captureEvaluationInput(
    query,
    options,
    context.policy,
    context.runtimeDependencies,
    context.runtimeConstants,
  );
  const capabilities = contextCapabilities(readCapabilities(context), captured.facts);
  return formatBindingsResult(
    context.evaluateQuery({
      policy: context.policy,
      query: captured.query,
      result: "bindings",
      distinctLimit: options?.distinctLimit,
      capabilities,
    }),
    captured.query,
  );
}

export function captureBoundQuery(
  context: CheckOperationContext & ProofOperationContext,
  query: BoundQuery,
  options?: EvaluationOptions,
): CapturedBoundQuery {
  return withOperationLease(context, () => {
    const input = captureBoundInput(context, query, options);
    let snapshot: ExecutionScope = { kind: "statement" };
    return {
      query: input.query,
      programId: input.policy.programId,
      get executionScope() {
        return snapshot;
      },
      check: () =>
        withOperationLease(context, () => {
          const outcome = context.check(refreshCapturedInput(context, input));
          const decision = checkDecision(outcome);
          if (outcome.kind === "success") snapshot = outcome.snapshot ?? { kind: "statement" };
          return decision;
        }),
      proof: () =>
        withOperationLease(context, () => {
          const result = formatProof(
            context.proof(refreshCapturedInput(context, input)),
            input.query,
            input.policy.programId,
            input.capabilities.contextFacts ?? [],
          );
          snapshot = result.context.executionScope;
          return result;
        }),
    };
  });
}

function captureBoundInput(
  context: ProofOperationContext,
  query: BoundQuery,
  options?: EvaluationOptions,
) {
  requireBoundQuery(query);
  const captured = captureEvaluationInput(
    query,
    options,
    context.policy,
    context.runtimeDependencies,
    context.runtimeConstants,
  );
  query = captured.query;
  const capabilities = contextCapabilities(readCapabilities(context), captured.facts);
  return { policy: context.policy, query, capabilities };
}

export function proveProgramQuery(
  context: ProofOperationContext,
  query: BoundQuery,
  options?: EvaluationOptions,
): ProofResult {
  return withOperationLease(context, () => {
    const input = captureBoundInput(context, query, options);
    return formatProof(
      context.proof(input),
      input.query,
      input.policy.programId,
      input.capabilities.contextFacts ?? [],
    );
  });
}

export async function checkProgramQueryAsync(
  context: CheckOperationContextAsync,
  query: BoundQuery,
  options?: EvaluationOptions,
): Promise<boolean> {
  const captured = captureBoundRequest(context, query, options);
  return withOperationLeaseAsync(context, async () => {
    const input = await captureBoundInputAsync(context, captured);
    return checkDecision(await context.check(input));
  });
}

export async function queryProgramAsync(
  context: QueryOperationContextAsync,
  query: Query,
  options?: EvaluationOptions,
): Promise<BindingsResult> {
  const captured = captureEvaluationInput(
    query,
    options,
    context.policy,
    context.runtimeDependencies,
    context.runtimeConstants,
  );
  const capabilities = contextCapabilities(await readCapabilitiesAsync(context), captured.facts);
  return formatBindingsResult(
    await context.evaluateQuery({
      policy: context.policy,
      query: captured.query,
      result: "bindings",
      distinctLimit: options?.distinctLimit,
      capabilities,
    }),
    captured.query,
  );
}

export async function captureBoundQueryAsync(
  context: CheckOperationContextAsync & ProofOperationContextAsync,
  query: BoundQuery,
  options?: EvaluationOptions,
): Promise<CapturedBoundQueryAsync> {
  const captured = captureBoundRequest(context, query, options);
  return withOperationLeaseAsync(context, async () => {
    const input = await captureBoundInputAsync(context, captured);
    let snapshot: ExecutionScope = { kind: "statement" };
    return {
      query: input.query,
      programId: input.policy.programId,
      get executionScope() {
        return snapshot;
      },
      check: () =>
        withOperationLeaseAsync(context, async () => {
          const outcome = await context.check(await refreshCapturedInputAsync(context, input));
          const decision = checkDecision(outcome);
          if (outcome.kind === "success") snapshot = outcome.snapshot ?? { kind: "statement" };
          return decision;
        }),
      proof: () =>
        withOperationLeaseAsync(context, async () => {
          const result = formatProof(
            await context.proof(await refreshCapturedInputAsync(context, input)),
            input.query,
            input.policy.programId,
            input.capabilities.contextFacts ?? [],
          );
          snapshot = result.context.executionScope;
          return result;
        }),
    };
  });
}

function captureBoundRequest(
  context: Pick<ProofOperationContext, "policy" | "runtimeConstants" | "runtimeDependencies">,
  query: BoundQuery,
  options?: EvaluationOptions,
) {
  requireBoundQuery(query);
  const captured = captureEvaluationInput(
    query,
    options,
    context.policy,
    context.runtimeDependencies,
    context.runtimeConstants,
  );
  return captured;
}

async function captureBoundInputAsync(
  context: Pick<
    ProofOperationContextAsync,
    "policy" | "runtimeConstants" | "runtimeDependencies" | "getCapabilities"
  >,
  captured: ReturnType<typeof captureBoundRequest>,
) {
  const capabilities = contextCapabilities(await readCapabilitiesAsync(context), captured.facts);
  return { policy: context.policy, query: captured.query, capabilities };
}

export async function proveProgramQueryAsync(
  context: ProofOperationContextAsync,
  query: BoundQuery,
  options?: EvaluationOptions,
): Promise<ProofResult> {
  const captured = captureBoundRequest(context, query, options);
  return withOperationLeaseAsync(context, async () => {
    const input = await captureBoundInputAsync(context, captured);
    return formatProof(
      await context.proof(input),
      input.query,
      input.policy.programId,
      input.capabilities.contextFacts ?? [],
    );
  });
}

function checkDecision(outcome: CheckOutcome): boolean {
  if (outcome.kind !== "success") throw EngineError.fromFailure(outcome);
  return outcome.answer.value;
}

export function requireBoundQuery(query: Query): asserts query is BoundQuery {
  if (!isBoundQuery(query))
    throw EngineError.fromFailure({
      kind: "invalid" as const,
      code: "bound-query",
      reason: "Check and proof require a fully bound query.",
      diagnostics: [],
    });
}

export function formatProof(
  outcome: ProofOutcome,
  query: BoundQuery,
  programId: string,
  contextFacts: readonly Immutable<Fact>[],
): ProofResult {
  if (outcome.kind !== "success") throw EngineError.fromFailure(outcome);
  const bindings = Object.fromEntries(
    contextFacts
      .filter((fact) => isRuntimePredicate(fact.name))
      .map((fact) => [fact.name.slice(RUNTIME_PREDICATE_PREFIX.length), fact.terms[0]]),
  );
  const base = {
    context: {
      ...(Object.keys(bindings).length ? { runtimeBindings: bindings } : {}),
      programId,
      query,
      executionScope: outcome.snapshot ?? { kind: "statement" as const },
    },
  };
  if (!outcome.answer.value)
    return {
      ...base,
      result: false,
      evidence: null,
      reason: "The query has no matching derivation.",
    };
  const evidence = outcome.answer.evidence;
  if (!evidence)
    return {
      ...base,
      evidence: null,
      reason:
        outcome.answer.kind === "proof" && outcome.answer.incompleteReason
          ? outcome.answer.incompleteReason
          : "The SQL result did not contain a proof.",
      result: true,
    };
  const nodes = new Map(evidence.nodes.map((node) => [node.id, node]));
  for (const node of evidence.nodes) {
    if (node.claim.kind !== "not") continue;
    const absence = nodes.get(node.supports[0]);
    if (
      node.supports.length !== 1 ||
      !(
        absence?.claim.kind === "no-match" ||
        (absence?.claim.kind === "absence" &&
          absence.claim.query.terms.every((term) => term.kind !== "variable"))
      )
    )
      return {
        ...base,
        evidence: null,
        reason: "A negated goal lacks a certified no-match claim.",
        result: true,
      };
  }
  const present = new Map<string, Immutable<Fact>>();
  const absent = new Map<string, Immutable<Fact>>();
  for (const node of evidence.nodes) {
    if (node.claim.kind === "fact") present.set(stringifyValues(node.claim.fact), node.claim.fact);
    if (
      node.claim.kind === "absence" &&
      node.claim.query.terms.every((term) => term.kind !== "variable")
    )
      absent.set(stringifyValues(node.claim.query), node.claim.query as Immutable<Fact>);
  }
  const coarse = evidence.nodes.some((node) => node.claim.kind === "no-match");
  const contextKeys = new Set(contextFacts.map(buildFactKey));
  const contextPredicates = new Set(
    contextFacts.map((fact) => JSON.stringify([fact.name, fact.terms.length])),
  );
  const requestScoped =
    Object.keys(bindings).length > 0 ||
    (coarse && contextFacts.length > 0) ||
    [...present.values()].some((fact) => contextKeys.has(buildFactKey(fact))) ||
    [...absent.values()].some((fact) =>
      contextPredicates.has(JSON.stringify([fact.name, fact.terms.length])),
    );
  return {
    ...base,
    evidence: {
      scope: requestScoped ? "request" : "store",
      trace: evidence,
      ...(coarse ? { invalidation: "coarse" as const } : {}),
      present: [...present.values()],
      absent: [...absent.values()],
    },
    result: true,
  };
}

/** Rejects program-wide Semantic IR diagnostics before a facade can evaluate a query. */
export function captureProgram(policy: ProgramPlan): ProgramPlan {
  assertNoProgramDiagnostics(policy.diagnostics);
  return policy;
}

/**
 * Converts captured rule diagnostics to an input error with the original order.
 * @param diagnostics Diagnostics from policy compilation or ground fact heads.
 * @throws EngineError when the diagnostics are nonempty.
 */
function assertNoProgramDiagnostics(diagnostics: readonly Diagnostic[]): void {
  const diagnostic = diagnostics[0];
  if (!diagnostic) return;
  throw EngineError.fromFailure({
    kind: "invalid" as const,
    code: diagnostic.code,
    reason: diagnostic.reason,
    diagnostics,
  });
}

export function readCapabilities(
  source: Pick<RuntimeContext, "getCapabilities">,
): StoreCapabilities {
  try {
    return captureCapabilities(source.getCapabilities());
  } catch (cause) {
    throw capabilityDiscoveryFailure(cause);
  }
}

export async function readCapabilitiesAsync(
  source: Pick<SqliteSourceAsync, "getCapabilities">,
): Promise<StoreCapabilities> {
  try {
    return captureCapabilities(await source.getCapabilities());
  } catch (cause) {
    throw capabilityDiscoveryFailure(cause);
  }
}

export function captureCapabilities(capabilities: StoreCapabilities): StoreCapabilities {
  return capabilities.contextFacts?.length
    ? { ...capabilities, contextFacts: structuredClone(capabilities.contextFacts) }
    : capabilities;
}

/** Preserves the public execution-error shape and the original capability failure. */
export function capabilityDiscoveryFailure(cause: unknown): Error & Failure {
  const reason =
    cause instanceof Error
      ? cause.message
      : "An injected capability-discovery dependency threw a non-Error value.";
  return EngineError.fromFailure({
    cause,
    kind: "execution-error" as const,
    code: "capability-discovery-failed",
    reason,
    diagnostics: [] as const,
  });
}

/** Reject attempts to change any policy constant, including constants outside the selected rules. */
export function rejectRuntimeConstantOverrides(
  runtimeConstants: readonly string[] | undefined,
  bindings: EvaluationOptions["runtimeBindings"],
): void {
  if (!bindings) return;
  const collision = runtimeConstants?.find((name) => Object.hasOwn(bindings, name));
  if (collision !== undefined)
    throw new EngineError("invalid_input", `Cannot override constant '$${collision}'.`, {
      code: "runtime-constant-override",
    });
}

export function captureEvaluationInput<Q extends Query>(
  query: Q,
  options?: EvaluationOptions,
  policy?: ProgramPlan,
  requirements?: (query: Query) => readonly string[],
  runtimeConstants?: readonly string[],
): { query: Q; facts: Fact[] } {
  rejectRuntimeConstantOverrides(runtimeConstants, options?.runtimeBindings);
  const capturedQuery = structuredClone(query);
  const facts = structuredClone(options?.contextFacts ?? []) as Fact[];
  facts.forEach((fact) => {
    validateGroundFact(fact);
    if (isRuntimePredicate(fact.name))
      throw new EngineError(
        "invalid_input",
        "Context facts cannot populate reserved runtime relations.",
        {
          code: "reserved-runtime-predicate",
        },
      );
  });
  if (facts.length) assertNoProgramDiagnostics(diagnoseGroundFactHeads(facts));
  const required = requirements
    ? requirements(capturedQuery)
    : policy
      ? runtimeDependencies(policy, capturedQuery)
      : [
          ...new Set(
            capturedQuery.terms.filter((term) => term.kind === "runtime").map((term) => term.name),
          ),
        ].sort();
  const supplied = options?.runtimeBindings ?? {};
  const missing = required.filter((name) => !Object.hasOwn(supplied, name));
  if (missing.length)
    throw new EngineError("invalid_input", `Missing runtime bindings: ${missing.join(", ")}.`, {
      code: "missing-runtime-bindings",
    });
  const bindings: Record<string, GroundTerm> = Object.create(null);
  const runtimeFacts: Fact[] = required.map((name) => {
    validateRuntimeName(name);
    let fact: Fact;
    try {
      validateGroundFact({ name: runtimePredicate(name), terms: [supplied[name]] });
      validateGroundTerm(supplied[name]);
      bindings[name] = structuredClone(supplied[name]);
      fact = { name: runtimePredicate(name), terms: [bindings[name]] };
    } catch (cause) {
      throw new EngineError(
        "invalid_input",
        `Invalid runtime binding '${name}': ${cause instanceof Error ? cause.message : String(cause)}`,
        {
          code: "invalid-runtime-binding",
          cause,
        },
      );
    }
    return fact;
  });
  capturedQuery.terms = capturedQuery.terms.map((term) =>
    term.kind === "runtime" ? { ...bindings[term.name] } : term,
  );
  return {
    query: capturedQuery,
    facts: [
      ...new Map([...facts, ...runtimeFacts].map((fact) => [buildFactKey(fact), fact])).values(),
    ],
  };
}

export function contextCapabilities<C extends BackendCapabilities>(
  capabilities: C,
  facts: readonly Immutable<Fact>[],
): C {
  const retained = (capabilities.contextFacts ?? []).filter(
    (fact) => !isRuntimePredicate(fact.name),
  );
  if (!facts.length && retained.length === (capabilities.contextFacts?.length ?? 0))
    return capabilities;
  return {
    ...capabilities,
    key: JSON.stringify([capabilities.key, facts.map((fact) => [fact.name, fact.terms.length])]),
    contextFacts: [...retained, ...facts],
  };
}

function refreshCapturedInput(
  context: ProofOperationContext,
  input: ReturnType<typeof captureBoundInput>,
) {
  return context.acquireOperationLease
    ? {
        ...input,
        capabilities: contextCapabilities(
          readCapabilities(context),
          input.capabilities.contextFacts ?? [],
        ),
      }
    : input;
}
async function refreshCapturedInputAsync(
  context: ProofOperationContextAsync,
  input: Awaited<ReturnType<typeof captureBoundInputAsync>>,
) {
  return context.acquireOperationLease
    ? {
        ...input,
        capabilities: contextCapabilities(
          await readCapabilitiesAsync(context),
          input.capabilities.contextFacts ?? [],
        ),
      }
    : input;
}
