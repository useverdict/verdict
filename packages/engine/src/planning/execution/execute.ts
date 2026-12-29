import { isIntegerValue, normalizeInteger } from "@useverdict/values";
import {
  canonicalSerialize,
  createSemanticPreparationCache,
  createSqlLoweringCache,
} from "./preparation-cache.js";
import type { GroundTerm, Query, Term } from "../../types.js";
import type {
  CacheMode,
  Executable,
  ExecutionLimits,
  ExecutionOutcome,
  ExperimentalRuntime,
  Failure,
  ParameterReference,
  SemanticCacheIdentity,
  SqlCacheIdentity,
  SqlBackendTypes,
  SqliteBackendTypes,
  SqlBackend,
  StatementExecutor,
  StatementExecutorAsync,
  RuntimeDependencies,
  SqlRow,
} from "../contracts.js";
import type {
  GroundType,
  Immutable,
  PlanOutcome,
  ClauseProgram,
  QuerySlot,
  QuerySlotValues,
  PreparedQuery,
  SpecializeInput,
} from "../query-types.js";

const utf8 = new TextEncoder();

/**
 * Creates the shared experimental execution runtime from injected semantic and
 * SQL producers. The runtime owns cache lifecycle and parameter binding only.
 */
export function createExperimentalRuntime<B extends SqlBackendTypes = SqliteBackendTypes>(
  dependencies: RuntimeDependencies<B>,
): ExperimentalRuntime<B> {
  const runtime = createSqlRuntime(dependencies);
  return {
    ...runtime,
    evaluate(input) {
      const failure = validateLimits(input.limits);
      if (failure) return failure;
      return runtime.evaluate({ ...input, maxRows: input.limits.maxRows });
    },
  };
}

export type SqlRuntimeInput<B extends SqlBackendTypes = SqliteBackendTypes> = {
  readonly policy: ClauseProgram;
  readonly query: Immutable<Query>;
  readonly result: SpecializeInput["result"];
  readonly parameterizedPositions?: readonly number[];
  readonly capabilities: B["capabilities"];
  /** Optional post-query completeness check, not an adapter execution bound. */
  readonly maxRows?: number;
  /** SQL DISTINCT result bound after cached preparation; zero selects DISTINCT without a row cap. */
  readonly distinctLimit?: number;
};

export type PreparedSql<B extends SqlBackendTypes = SqliteBackendTypes> = {
  readonly encoding?: B["encoding"];
  readonly executable: Executable<B>;
  readonly parameters: readonly B["value"][];
  readonly values: QuerySlotValues;
  readonly maxRows?: number;
};

export type SqlPreparation<B extends SqlBackendTypes = SqliteBackendTypes> = {
  readonly compileProgram: RuntimeDependencies<B>["compileProgram"];
  readonly prepare: (input: SqlRuntimeInput<B>) => PreparedSql<B> | Failure;
  readonly clearCaches: (layer: "semantic" | "sql" | "both") => void;
};

export type SqlPreparationOptions = {
  readonly cache?: {
    readonly maxSemanticEntries?: number;
    readonly maxSqlEntries?: number;
    readonly maxSqlBytes?: number;
  };
};

type PlanCacheLimits = {
  readonly maxSemanticEntries: number;
  readonly maxSqlEntries: number;
  readonly maxSqlBytes: number;
};

const DEFAULT_PLAN_CACHE_LIMITS: PlanCacheLimits = {
  maxSemanticEntries: 64,
  maxSqlEntries: 64,
  maxSqlBytes: 4 * 1024 * 1024,
};
export type SqlRuntime<B extends SqlBackendTypes = SqliteBackendTypes> = SqlPreparation<B> & {
  readonly evaluate: (
    input: SqlRuntimeInput<B>,
    executor?: StatementExecutor<B["value"]>,
  ) => ExecutionOutcome;
};
export type SqlRuntimeAsync<B extends SqlBackendTypes = SqliteBackendTypes> = SqlPreparation<B> & {
  readonly evaluate: (
    input: SqlRuntimeInput<B>,
    executor?: StatementExecutorAsync<B["value"]>,
  ) => Promise<ExecutionOutcome>;
};

/** Creates synchronous SQL execution with per-instance caches and no implicit row or time limit. */
export function createSqlRuntime<B extends SqlBackendTypes = SqliteBackendTypes>(
  dependencies: RuntimeDependencies<B>,
  options?: SqlPreparationOptions,
): SqlRuntime<B> {
  const runtime = createSqlPreparation(dependencies, options);
  return { ...runtime, ...createPreparedRuntime(runtime, dependencies.adapter) };
}

/** Executes prepared statements using the default or current request executor. */
export function createPreparedRuntime<B extends SqlBackendTypes = SqliteBackendTypes>(
  preparation: Pick<SqlPreparation<B>, "prepare">,
  adapter: StatementExecutor<B["value"]>,
): Pick<SqlRuntime<B>, "evaluate"> {
  return {
    evaluate(input: SqlRuntimeInput<B>, executor = adapter): ExecutionOutcome {
      const prepared = preparation.prepare(input);
      if (isFailure(prepared)) return prepared;
      const rows = executePrepared(executor, prepared);
      return isFailure(rows) ? rows : decodePrepared(prepared, rows);
    },
  };
}

/** Keeps compilation in process and awaits exactly one query on the injected async adapter. */
export function createSqlRuntimeAsync<B extends SqlBackendTypes = SqliteBackendTypes>(
  dependencies: Omit<RuntimeDependencies<B>, "adapter"> & {
    readonly adapter: StatementExecutorAsync<B["value"]>;
  },
  options?: SqlPreparationOptions,
): SqlRuntimeAsync<B> {
  const runtime = createSqlPreparation(dependencies, options);
  return { ...runtime, ...createPreparedRuntimeAsync(runtime, dependencies.adapter) };
}

/** Awaits prepared execution without retaining the request executor in compilation state. */
export function createPreparedRuntimeAsync<B extends SqlBackendTypes = SqliteBackendTypes>(
  preparation: Pick<SqlPreparation<B>, "prepare">,
  adapter: StatementExecutorAsync<B["value"]>,
): Pick<SqlRuntimeAsync<B>, "evaluate"> {
  return {
    async evaluate(input: SqlRuntimeInput<B>, executor = adapter): Promise<ExecutionOutcome> {
      const prepared = preparation.prepare(input);
      if (isFailure(prepared)) return prepared;
      const rows = await executePreparedAsync(executor, prepared);
      if (isFailure(rows)) return rows;
      return decodePrepared(prepared, rows);
    },
  };
}

/** Shares synchronous cache lookup, compilation and parameter binding across adapter wrappers. */
export function createSqlPreparation<B extends SqlBackendTypes = SqliteBackendTypes>(
  dependencies: Omit<RuntimeDependencies<B>, "adapter">,
  options?: SqlPreparationOptions,
): SqlPreparation<B> {
  return createSqlPreparationStages(dependencies, options);
}

export type SqlPreparationStages<B extends SqlBackendTypes = SqliteBackendTypes> =
  SqlPreparation<B> & {
    readonly context: (input: SqlRuntimeInput<B>) => SqlPreparationContext<B> | Failure;
    readonly bind: (prepared: ExecutablePrepared<B>) => PreparedSql<B> | Failure;
    readonly semantic: SemanticPreparationStage<B>;
    readonly executable: ExecutablePreparationStage<B>;
  };

/** One producer assembly owns caches shared by independently selected result paths. */
export function createSqlPreparationStages<B extends SqlBackendTypes = SqliteBackendTypes>(
  dependencies: Omit<RuntimeDependencies<B>, "adapter">,
  options?: SqlPreparationOptions,
): SqlPreparationStages<B> {
  const limits = normalizeCacheLimits(options?.cache);
  const planPreparation = createPreparedQueryPreparation(dependencies);
  const sqlLowering = createSqlLowering(dependencies);
  const semanticCache = createSemanticPreparationCache(planPreparation, limits.maxSemanticEntries);
  const sqlCache = createSqlLoweringCache(sqlLowering, limits.maxSqlEntries, limits.maxSqlBytes);
  const prepareSemantic = createSemanticPreparation(
    dependencies,
    usesSemanticCache(dependencies.cacheMode) ? semanticCache.prepare : planPreparation,
  );
  const prepareExecutable = createExecutablePreparation(
    dependencies,
    usesSqlCache(dependencies.cacheMode) ? sqlCache.prepare : sqlLowering,
  );
  return {
    compileProgram: dependencies.compileProgram,
    context: (input) => createPreparationContext(input, dependencies.backend),
    bind: (prepared) => bindPreparedSql(prepared, dependencies.backend),
    semantic: prepareSemantic,
    executable: prepareExecutable,
    prepare(input) {
      const invalid = validateDistinctLimit(input);
      if (invalid) return invalid;
      const context = createPreparationContext(input, dependencies.backend);
      if (isFailure(context)) return context;
      const semantic = prepareSemantic(context);
      if (isFailure(semantic)) return semantic;
      const executable = prepareExecutable(semantic);
      if (isFailure(executable)) return executable;
      const bound = bindPreparedSql(executable, dependencies.backend);
      return isFailure(bound) ? bound : limitDistinctBindings(bound, input);
    },
    clearCaches(layer) {
      if (layer === "semantic" || layer === "both") semanticCache.clear();
      if (layer === "sql" || layer === "both") sqlCache.clear();
    },
  };
}

export type SqlPreparationContext<B extends SqlBackendTypes = SqliteBackendTypes> = {
  readonly input: SqlRuntimeInput<B>;
  readonly encoding: B["encoding"];
  readonly cacheScope?: unknown;
};
export type SemanticPreparationInput<B extends SqlBackendTypes = SqliteBackendTypes> = {
  readonly context: SqlPreparationContext<B>;
  readonly identity: SemanticCacheIdentity;
};
export type SemanticPrepared<B extends SqlBackendTypes = SqliteBackendTypes> =
  SqlPreparationContext<B> & {
    readonly plan: PreparedQuery;
    readonly values: QuerySlotValues;
  };
export type SqlLoweringInput<B extends SqlBackendTypes = SqliteBackendTypes> = {
  readonly semantic: SemanticPrepared<B>;
  readonly identity: SqlCacheIdentity;
};
export type ExecutablePrepared<B extends SqlBackendTypes = SqliteBackendTypes> =
  SemanticPrepared<B> & { readonly executable: Executable<B> };
export type PreparedQueryPreparation<B extends SqlBackendTypes = SqliteBackendTypes> = (
  input: SemanticPreparationInput<B>,
) => PreparedQuery | Failure;
export type SemanticPreparationStage<B extends SqlBackendTypes = SqliteBackendTypes> = (
  context: SqlPreparationContext<B>,
) => SemanticPrepared<B> | Failure;
export type SqlLowered<B extends SqlBackendTypes = SqliteBackendTypes> = {
  readonly executable: Executable<B>;
  readonly sqlBytes: number;
};
export type SqlLoweringStage<B extends SqlBackendTypes = SqliteBackendTypes> = (
  input: SqlLoweringInput<B>,
) => SqlLowered<B> | Failure;
export type ExecutablePreparationStage<B extends SqlBackendTypes = SqliteBackendTypes> = (
  semantic: SemanticPrepared<B>,
) => ExecutablePrepared<B> | Failure;

/** Validates shared limits before asking the backend for request encoding state. */
export function createPreparationContext<B extends SqlBackendTypes = SqliteBackendTypes>(
  input: SqlRuntimeInput<B>,
  backend: SqlBackend<B>,
): SqlPreparationContext<B> | Failure {
  if (input.maxRows !== undefined && (!Number.isFinite(input.maxRows) || input.maxRows < 0))
    return invalidFailure("invalid-max-rows", "maxRows must be a finite nonnegative number.");
  const encoding = invoke(() => backend.prepareEncoding(input));
  if (isFailure(encoding)) return encoding;
  const scope = invoke(() => backend.cacheScope?.(input.capabilities));
  if (isFailure(scope)) return scope;
  return { input, encoding, cacheScope: scope };
}

/** Preserve symbolic arguments when deriving and rechecking semantic cache identity. */
function specializationInput<B extends SqlBackendTypes>(
  input: SqlRuntimeInput<B>,
  query = input.query,
): SpecializeInput {
  const shape = input.capabilities.composition;
  return {
    query,
    result: input.result,
    parameterizedPositions: input.parameterizedPositions,
    ...(input.distinctLimit !== undefined ? { setOutput: true } : {}),
    ...(shape?.kind === "exists" ? { correlatedArgument: shape.position } : {}),
  };
}

/** Specializes without caching and validates the producer's declared semantic identity. */
export function createPreparedQueryPreparation<B extends SqlBackendTypes = SqliteBackendTypes>(
  dependencies: Pick<RuntimeDependencies<B>, "specialize">,
): PreparedQueryPreparation<B> {
  return ({ context: { input }, identity }) => {
    const specialization = invoke(() =>
      dependencies.specialize(input.policy, specializationInput(input), input.capabilities),
    );
    if (isFailure(specialization)) return specialization;
    if (specialization.kind !== "ok") return planFailure(specialization);
    const plan = specialization.plan;

    if (!sameIdentity(identity, actualSemanticIdentity(plan))) {
      return invalidFailure(
        "semantic-identity-mismatch",
        "The specialized plan does not match the semantic cache identity declared before specialization.",
      );
    }
    return plan;
  };
}

/** Captures slot values after specialization and validates assumptions before SQL callbacks. */
export function createSemanticPreparation<B extends SqlBackendTypes = SqliteBackendTypes>(
  dependencies: Pick<RuntimeDependencies<B>, "deriveSemanticCacheIdentity">,
  preparePlan: PreparedQueryPreparation<B>,
): SemanticPreparationStage<B> {
  return (context) => {
    const { input } = context;
    const semanticIdentityResult = invoke(() =>
      dependencies.deriveSemanticCacheIdentity(
        input.policy,
        specializationInput(input),
        input.capabilities,
      ),
    );
    if (isFailure(semanticIdentityResult)) return semanticIdentityResult;
    const plan = preparePlan({ context, identity: semanticIdentityResult.identity });
    if (isFailure(plan)) return plan;
    const valuesResult = querySlotValues(plan.parameters, input.query);
    if (isFailure(valuesResult)) return valuesResult;
    for (const assumption of plan.specialization.assumptions) {
      if (assumption.kind === "slot-other-value") {
        const capturedQuery = otherValueQuery(plan, valuesResult, assumption.slot);
        if (!capturedQuery)
          return invalidFailure("slot-assumption-mismatch", "Invalid captured other-value shape.");
        const capturedIdentity = invoke(() =>
          dependencies.deriveSemanticCacheIdentity(
            input.policy,
            specializationInput(input, capturedQuery),
            input.capabilities,
          ),
        );
        if (isFailure(capturedIdentity)) return capturedIdentity;
        if (!sameIdentity(capturedIdentity.identity, actualSemanticIdentity(plan)))
          return invalidFailure(
            "slot-assumption-mismatch",
            "The captured query does not belong to its policy's other-value class.",
          );
      }
      if (assumption.kind !== "slot-value") continue;
      const captured = valuesResult[assumption.slot];
      if (!captured || !sameGroundValue(captured, assumption.value))
        return invalidFailure(
          "slot-assumption-mismatch",
          "The captured query value does not match its specialization assumption.",
        );
    }

    return { ...context, plan, values: valuesResult };
  };
}

/** Lowers without caching and validates SQL identity and the store's SQL byte limit. */
export function createSqlLowering<B extends SqlBackendTypes = SqliteBackendTypes>(
  dependencies: Pick<RuntimeDependencies<B>, "lower" | "backend">,
): SqlLoweringStage<B> {
  return ({ semantic: { input, plan, encoding: evaluationEncoding }, identity }) => {
    const lowering = invoke(() => dependencies.lower(plan, input.capabilities, evaluationEncoding));
    if (isFailure(lowering)) return lowering;
    if (lowering.kind !== "ok") return lowering;
    const executable = lowering.executable;
    const encodingKey = invoke(() => dependencies.backend.encodingKey(evaluationEncoding));
    if (isFailure(encodingKey)) return encodingKey;

    if (
      !sameIdentity(identity, actualSqlIdentity(plan, executable, input.capabilities, encodingKey))
    ) {
      return invalidFailure(
        "sql-identity-mismatch",
        "The lowered executable does not match the SQL cache identity declared before lowering.",
      );
    }

    const sqlBytes = utf8.encode(executable.sql).byteLength;
    if (sqlBytes > input.capabilities.limits.maxSqlBytes) {
      return unsupportedFailure(
        "sql-length-limit-exceeded",
        `The executable requires ${sqlBytes} SQL bytes, exceeding the store limit of ${input.capabilities.limits.maxSqlBytes}.`,
      );
    }
    return { executable, sqlBytes };
  };
}

/** Derives SQL identity using the captured evaluation encoding before calling the selected lowerer. */
export function createExecutablePreparation<B extends SqlBackendTypes = SqliteBackendTypes>(
  dependencies: Pick<RuntimeDependencies<B>, "deriveSqlCacheIdentity">,
  lower: SqlLoweringStage<B>,
): ExecutablePreparationStage<B> {
  return (semantic) => {
    const { input, plan, encoding } = semantic;
    const identity = invoke(() =>
      dependencies.deriveSqlCacheIdentity(plan, input.capabilities, encoding),
    );
    if (isFailure(identity)) return identity;
    const lowered = lower({ semantic, identity: identity.identity });
    return isFailure(lowered) ? lowered : { ...semantic, executable: lowered.executable };
  };
}

/** Binds executable placeholders using the captured query values and declared parameter origins. */
export function bindPreparedSql<B extends SqlBackendTypes = SqliteBackendTypes>(
  prepared: ExecutablePrepared<B>,
  backend: SqlBackend<B>,
): PreparedSql<B> | Failure {
  const { input, plan, executable, values: valuesResult, encoding: evaluationEncoding } = prepared;
  const parameters = bindParameters(
    executable.parameters,
    plan.parameters,
    valuesResult,
    input.capabilities,
    evaluationEncoding,
    backend,
  );
  if (isFailure(parameters)) return parameters;

  return {
    executable,
    parameters,
    values: valuesResult,
    maxRows: input.maxRows,
    encoding: evaluationEncoding,
  };
}

/** Applies stable facade defaults and rejects ambiguous or lossy cache limits. */
function normalizeCacheLimits(options: SqlPreparationOptions["cache"]): PlanCacheLimits {
  const limits = {
    maxSemanticEntries: options?.maxSemanticEntries ?? DEFAULT_PLAN_CACHE_LIMITS.maxSemanticEntries,
    maxSqlEntries: options?.maxSqlEntries ?? DEFAULT_PLAN_CACHE_LIMITS.maxSqlEntries,
    maxSqlBytes: options?.maxSqlBytes ?? DEFAULT_PLAN_CACHE_LIMITS.maxSqlBytes,
  };
  for (const [name, value] of Object.entries(limits))
    if (!Number.isSafeInteger(value) || value < 0)
      throw new RangeError(`${name} must be a nonnegative safe integer.`);
  return limits;
}

/** Returns precomputed rows or executes the statement and classifies adapter exceptions. */
export function executePrepared<B extends SqlBackendTypes = SqliteBackendTypes>(
  adapter: StatementExecutor<B["value"]>,
  prepared: PreparedSql<B>,
): readonly SqlRow[] | Failure {
  const { sql, precomputedRows } = prepared.executable;
  if (precomputedRows !== undefined) return precomputedRows;
  return invoke(() => adapter.query(sql, ...prepared.parameters), "sql-query-failed");
}

/** Returns precomputed rows or awaits the statement and classifies adapter exceptions. */
export async function executePreparedAsync<B extends SqlBackendTypes = SqliteBackendTypes>(
  adapter: StatementExecutorAsync<B["value"]>,
  prepared: PreparedSql<B>,
): Promise<readonly SqlRow[] | Failure> {
  const { sql, precomputedRows } = prepared.executable;
  if (precomputedRows !== undefined) return precomputedRows;
  try {
    return await adapter.query(sql, ...prepared.parameters);
  } catch (error) {
    return executionFailure("sql-query-failed", errorMessage(error), error);
  }
}

/** Decodes returned rows without an adapter or host-side program evaluation. */
export function decodePrepared<B extends SqlBackendTypes = SqliteBackendTypes>(
  prepared: PreparedSql<B>,
  rows: readonly SqlRow[],
): ExecutionOutcome {
  if (prepared.maxRows !== undefined && rows.length > prepared.maxRows) {
    return incompleteFailure(
      "max-rows-exceeded",
      `The SQL adapter returned ${rows.length} rows, exceeding the limit of ${prepared.maxRows}.`,
    );
  }
  const { executable, values } = prepared;
  const outcome = invoke(
    () =>
      executable.decode({
        rows,
        output: executable.output,
        trace: executable.trace,
        values,
        encoding: prepared.encoding,
      }),
    "decode-failed",
  );
  if (isFailure(outcome)) return outcome;
  const expected =
    executable.output.result.kind === "check" ? "boolean" : executable.output.result.kind;
  return outcome.answer.kind === expected
    ? outcome
    : executionFailure(
        "decode-failed",
        `The ${executable.output.result.kind} executable decoded a ${outcome.answer.kind} answer.`,
        undefined,
      );
}

/** Returns an explicit failure when an execution limit is not a finite nonnegative value. */
function validateLimits(limits: ExecutionLimits): Failure | null {
  if (!Number.isFinite(limits.maxRows) || limits.maxRows < 0) {
    return invalidFailure("invalid-max-rows", "maxRows must be a finite nonnegative number.");
  }
  if (!Number.isFinite(limits.timeoutMs) || limits.timeoutMs < 0) {
    return invalidFailure("invalid-timeout", "timeoutMs must be a finite nonnegative number.");
  }
  return null;
}

/** Returns whether the selected mode permits semantic-template reuse. */
function usesSemanticCache(mode: CacheMode): boolean {
  return mode === "semantic-only" || mode === "both";
}

/** Returns whether the selected mode permits SQL-template reuse. */
function usesSqlCache(mode: CacheMode): boolean {
  return mode === "SQL-only" || mode === "both";
}

/** Converts a specialized plan into the identity that a producer must declare before a cache lookup. */
function actualSemanticIdentity(plan: PreparedQuery): SemanticCacheIdentity {
  return {
    contractVersion: plan.version,
    producerVersion: plan.producerVersion,
    programId: plan.programId,
    specialization: plan.specialization,
  };
}

/** Reclassify a predicate query from captured slots without rereading mutable source terms. */
function otherValueQuery(plan: PreparedQuery, values: QuerySlotValues, slot: string): Query | null {
  const identity = plan.specialization;
  const selected = plan.parameters.find((parameter) => parameter.id === slot);
  if (
    (plan.result.kind !== "check" &&
      plan.result.kind !== "proof" &&
      plan.result.kind !== "bindings") ||
    identity.result.kind !== plan.result.kind ||
    identity.assumptions.length !== 1 ||
    !selected ||
    identity.arguments.length !== identity.query.arity
  )
    return null;
  const outputs = identity.result.kind === "check" ? [] : identity.result.outputs;
  const outputByVariable = new Map(
    outputs.flatMap((output) =>
      output.value.kind === "variable" ? [[output.value.variable, output] as const] : [],
    ),
  );
  const terms: Term[] = [];
  for (let position = 0; position < identity.query.arity; position++) {
    const argument = identity.arguments[position];
    if (argument.kind === "query-slot") {
      const parameter = plan.parameters.find(
        (parameter) => parameter.argumentPosition === position,
      );
      if (!parameter || argument.slot !== parameter.id) return null;
      const value = values[parameter.id];
      if (!value || (parameter.id === slot && value.kind !== "constant")) return null;
      terms.push(value);
      continue;
    }
    if (argument.kind === "variable") {
      const output = outputByVariable.get(argument.variable);
      if (!output) return null;
      const qualifier =
        output.type.kind === "identity"
          ? output.type.type
          : output.type.kind === "constant"
            ? output.type.valueType === "number"
              ? "int"
              : output.type.valueType
            : undefined;
      terms.push({
        kind: "variable",
        name: output.name,
        ...(qualifier ? { qualifier } : {}),
      });
      continue;
    }
    return null;
  }
  return { name: identity.query.name, terms };
}

/** Converts a lowered executable into the identity that a candidate must declare before a cache lookup. */
function actualSqlIdentity<B extends SqlBackendTypes = SqliteBackendTypes>(
  plan: PreparedQuery,
  executable: Executable<B>,
  capabilities: B["capabilities"],
  encodingKey: string | undefined,
): SqlCacheIdentity {
  return {
    ...actualSemanticIdentity(plan),
    candidate: executable.strategy.candidate,
    renderer: executable.strategy.renderer,
    recursion: executable.strategy.recursion,
    rewrites: executable.strategy.rewrites,
    result: executable.output.result,
    capabilityKey: capabilities.key,
    ...(encodingKey !== undefined ? { encodingKey } : {}),
  };
}

/** Capture query values by declared slot before callbacks run; binding uses these same copies. */
function querySlotValues(
  slots: readonly QuerySlot[],
  query: Immutable<Query>,
): QuerySlotValues | Failure {
  const values: Record<string, GroundTerm> = {};
  const seen = new Set<string>();

  for (const slot of slots) {
    if (
      !slot.id ||
      !Number.isInteger(slot.argumentPosition) ||
      slot.argumentPosition < 0 ||
      seen.has(slot.id)
    ) {
      return invalidFailure(
        "invalid-query-slot",
        "The semantic plan contains an invalid or duplicate query-slot descriptor.",
      );
    }
    seen.add(slot.id);

    const source = query.terms[slot.argumentPosition];
    const term =
      source?.kind === "identity"
        ? { kind: "identity" as const, type: source.type, id: source.id }
        : source?.kind === "constant"
          ? {
              kind: "constant" as const,
              value: isIntegerValue(source.value) ? normalizeInteger(source.value) : source.value,
            }
          : undefined;
    if (!term || !isGroundTerm(term)) {
      return invalidFailure(
        "missing-query-slot",
        `The query does not provide a ground value for slot ${slot.id}.`,
      );
    }
    if (!matchesGroundType(term, slot.type)) {
      return invalidFailure(
        "query-slot-type-mismatch",
        `The query value for slot ${slot.id} does not match its declared type.`,
      );
    }
    values[slot.id] = term;
  }
  return values;
}

/** Compare the exact primitive payloads used for both assumption validation and binding. */
function sameGroundValue(left: Immutable<GroundTerm>, right: Immutable<GroundTerm>): boolean {
  return left.kind === "constant"
    ? right.kind === "constant" &&
        (isIntegerValue(left.value) && isIntegerValue(right.value)
          ? normalizeInteger(left.value) === normalizeInteger(right.value)
          : left.value === right.value)
    : right.kind === "identity" && left.type === right.type && left.id === right.id;
}

/** Encodes parameter references in executable placeholder order from their declared immutable origins. */
function bindParameters<B extends SqlBackendTypes = SqliteBackendTypes>(
  references: readonly ParameterReference<B["component"]>[],
  slots: readonly QuerySlot[],
  values: QuerySlotValues,
  capabilities: B["capabilities"],
  encoding: B["encoding"],
  backend: SqlBackend<B>,
): B["value"][] | Failure {
  if (references.length > capabilities.limits.maxParameters) {
    return unsupportedFailure(
      "parameter-limit-exceeded",
      `The executable requires ${references.length} parameters, exceeding the store limit of ${capabilities.limits.maxParameters}.`,
    );
  }
  const slotTypes = new Map(slots.map((slot) => [slot.id, slot.type]));
  const parameters: B["value"][] = [];

  for (const reference of references) {
    if (reference.kind === "context-array") {
      if (!backend.encodeContextArray)
        return unsupportedFailure(
          "unsupported-context-array",
          "The backend cannot encode context arrays.",
        );
      const encoded = invoke(() => backend.encodeContextArray!(reference, capabilities, encoding));
      if (isFailure(encoded)) return encoded;
      parameters.push(encoded.value);
      continue;
    }
    if (reference.kind === "context-term") {
      const value =
        capabilities.contextFacts?.[reference.factIndex]?.terms[reference.argumentPosition];
      if (!value || !isGroundTerm(value))
        return invalidFailure(
          "invalid-context-term",
          "A context parameter has no ground fact term.",
        );
      const encoded = invoke(() =>
        backend.encodeComponent(value, reference.encodedComponent, encoding),
      );
      if (isFailure(encoded)) return encoded;
      parameters.push(encoded.value);
      continue;
    }
    if (reference.kind === "policy-literal") {
      if (!isGroundTerm(reference.policyLiteral.value)) {
        return invalidFailure(
          "invalid-policy-literal",
          "The executable contains a non-ground policy literal parameter.",
        );
      }
      const value = invoke(() =>
        backend.encodeComponent(
          reference.policyLiteral.value,
          reference.encodedComponent,
          encoding,
        ),
      );
      if (isFailure(value)) return value;
      parameters.push(value.value);
      continue;
    }

    const value = values[reference.querySlot];
    const declaredType = slotTypes.get(reference.querySlot);
    if (!value || !declaredType) {
      return invalidFailure(
        "missing-parameter-slot",
        `The executable references unknown query slot ${reference.querySlot}.`,
      );
    }
    if (!matchesGroundType(value, declaredType) || !matchesGroundType(value, reference.type)) {
      return invalidFailure(
        "parameter-type-mismatch",
        `The executable parameter for slot ${reference.querySlot} has an incompatible type.`,
      );
    }
    const encoded = invoke(() =>
      backend.encodeComponent(value, reference.encodedComponent, encoding),
    );
    if (isFailure(encoded)) return encoded;
    parameters.push(encoded.value);
  }
  return parameters;
}

/** Checks runtime terms against the tagged ground type declared by the semantic or SQL descriptor. */
function matchesGroundType(term: Immutable<GroundTerm>, type: GroundType): boolean {
  if (term.kind === "identity") return type.kind === "identity" && term.type === type.type;
  return (
    type.kind === "constant" &&
    (isIntegerValue(term.value) ? "number" : typeof term.value) === type.valueType
  );
}

/** Narrows a query term or untrusted descriptor value to a ground term. */
function isGroundTerm(value: unknown): value is Immutable<GroundTerm> {
  if (!value || typeof value !== "object" || !("kind" in value)) return false;
  if (value.kind === "identity") {
    return (
      "type" in value &&
      typeof value.type === "string" &&
      "id" in value &&
      typeof value.id === "string"
    );
  }
  return (
    value.kind === "constant" &&
    "value" in value &&
    (typeof value.value === "string" ||
      isIntegerValue(value.value) ||
      typeof value.value === "boolean")
  );
}

/** Converts producer plan outcomes to canonical execution failures without treating unsupported work as denial. */
function planFailure(outcome: Exclude<PlanOutcome, { readonly kind: "ok" }>): Failure {
  return {
    kind: outcome.kind,
    code: outcome.code,
    reason: outcome.reason,
    diagnostics: [outcome],
  };
}

/** Executes an injected dependency and converts an unexpected exception to an execution error. */
function invoke<Result>(
  callback: () => Result,
  code = "runtime-dependency-failed",
): Result | Failure {
  try {
    return callback();
  } catch (error) {
    return executionFailure(code, errorMessage(error), error);
  }
}

/** Narrows an execution union to an explicit failure. */
export function isFailure(value: unknown): value is Failure {
  return (
    !!value &&
    typeof value === "object" &&
    "kind" in value &&
    (value.kind === "invalid" ||
      value.kind === "unsupported" ||
      value.kind === "execution-error" ||
      value.kind === "incomplete")
  );
}

/** Compares frozen descriptor identities using their canonical structural representation. */
function sameIdentity(
  left: SemanticCacheIdentity | SqlCacheIdentity,
  right: SemanticCacheIdentity | SqlCacheIdentity,
): boolean {
  return canonicalSerialize(left) === canonicalSerialize(right);
}

/** Returns a canonical invalid failure for an unusable runtime descriptor or input. */
function invalidFailure(code: string, reason: string): Failure {
  return { kind: "invalid", code, reason, diagnostics: [] };
}

/** Returns a canonical unsupported failure when declared store capabilities cannot satisfy an executable. */
function unsupportedFailure(code: string, reason: string): Failure {
  return { kind: "unsupported", code, reason, diagnostics: [] };
}

/** Returns a canonical incomplete failure when a resource bound prevents a complete answer. */
function incompleteFailure(code: string, reason: string): Failure {
  return { kind: "incomplete", code, reason, diagnostics: [] };
}

/** Returns a canonical execution failure for an adapter, dependency, or decoder exception. */
function executionFailure(code: string, reason: string, cause: unknown): Failure {
  return { kind: "execution-error", code, reason, diagnostics: [], cause };
}

/** Converts thrown values to a stable diagnostic string without exposing a non-string object representation. */
function errorMessage(error: unknown): string {
  return error instanceof Error
    ? error.message
    : "An injected runtime dependency threw a non-Error value.";
}

/** Validate query result bounds before compilation, including unsupported result modes. */
function validateDistinctLimit<B extends SqlBackendTypes>(
  input: SqlRuntimeInput<B>,
): Failure | undefined {
  if (input.distinctLimit === undefined) return;
  if (
    input.result !== "bindings" ||
    !Number.isSafeInteger(input.distinctLimit) ||
    input.distinctLimit < 0
  )
    return invalidFailure(
      "invalid-distinct-limit",
      "distinctLimit must be a nonnegative safe integer for bindings queries.",
    );
}

/** Apply a request-owned distinct projection without changing retained SQL or parameter origins. */
function limitDistinctBindings<B extends SqlBackendTypes>(
  prepared: PreparedSql<B>,
  input: SqlRuntimeInput<B>,
): PreparedSql<B> | Failure {
  if (input.distinctLimit === undefined) return prepared;
  const bound = input.distinctLimit === 0 ? "" : ` LIMIT ${input.distinctLimit}`;
  const sql = `SELECT DISTINCT * FROM (${prepared.executable.sql}) AS "verdict_distinct_bindings"${bound}`;
  if (utf8.encode(sql).byteLength > input.capabilities.limits.maxSqlBytes)
    return unsupportedFailure(
      "sql-length-limit-exceeded",
      "The bounded bindings query exceeds the store SQL size limit.",
    );
  return { ...prepared, executable: { ...prepared.executable, sql } };
}
