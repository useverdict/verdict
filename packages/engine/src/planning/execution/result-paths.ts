import type {
  CanonicalAnswer,
  Executable,
  ExecutionOutcome,
  Failure,
  OutputMapping,
  SqlBackendTypes,
  SqliteBackendTypes,
  StatementExecutor,
  StatementExecutorAsync,
  SqlRow,
  Success,
  TraceMapping,
} from "../contracts.js";
import type { ResultRequirements, SemanticPlan } from "../goal-ir/types.js";
import {
  decodePrepared,
  executePrepared,
  executePreparedAsync,
  isFailure,
  type PreparedSql,
  type SemanticPrepared,
  type SqlPreparationStages,
  type SqlRuntimeInput,
} from "./execute.js";

type DecisionMode = "check" | "proof";
export type DecisionInput<B extends SqlBackendTypes = SqliteBackendTypes> = Omit<
  SqlRuntimeInput<B>,
  "result"
>;
export type CheckOutcome =
  | (Omit<Success, "answer"> & {
      readonly answer: Extract<CanonicalAnswer, { kind: "boolean" }>;
    })
  | Failure;
export type ProofOutcome =
  | (Omit<Success, "answer"> & {
      readonly answer: Extract<CanonicalAnswer, { kind: "proof" }>;
    })
  | Failure;
export type CheckExecutable<B extends SqlBackendTypes = SqliteBackendTypes> = Omit<
  Executable<B>,
  "output" | "trace"
> & {
  readonly output: Omit<OutputMapping<B["columns"]>, "result"> & {
    readonly result: Extract<ResultRequirements, { kind: "check" }>;
  };
  readonly trace: null;
};
export type ProofExecutable<B extends SqlBackendTypes = SqliteBackendTypes> = Omit<
  Executable<B>,
  "output" | "trace"
> & {
  readonly output: Omit<OutputMapping<B["columns"]>, "result"> & {
    readonly result: Extract<ResultRequirements, { kind: "proof" }>;
  };
  readonly trace: TraceMapping;
};
export type PreparedCheckSql<B extends SqlBackendTypes = SqliteBackendTypes> = Omit<
  PreparedSql<B>,
  "executable"
> & {
  readonly executable: CheckExecutable<B>;
};
export type PreparedProofSql<B extends SqlBackendTypes = SqliteBackendTypes> = Omit<
  PreparedSql<B>,
  "executable"
> & {
  readonly executable: ProofExecutable<B>;
};
export type CheckPreparation<B extends SqlBackendTypes = SqliteBackendTypes> = (
  input: DecisionInput<B>,
) => PreparedCheckSql<B> | Failure;
export type ProofPreparation<B extends SqlBackendTypes = SqliteBackendTypes> = (
  input: DecisionInput<B>,
) => PreparedProofSql<B> | Failure;
export type CheckEvaluation<B extends SqlBackendTypes = SqliteBackendTypes> = (
  input: DecisionInput<B>,
  executor?: StatementExecutor<B["value"]>,
) => CheckOutcome;
export type ProofEvaluation<B extends SqlBackendTypes = SqliteBackendTypes> = (
  input: DecisionInput<B>,
  executor?: StatementExecutor<B["value"]>,
) => ProofOutcome;
export type CheckEvaluationAsync<B extends SqlBackendTypes = SqliteBackendTypes> = (
  input: DecisionInput<B>,
  executor?: StatementExecutorAsync<B["value"]>,
) => Promise<CheckOutcome>;
export type ProofEvaluationAsync<B extends SqlBackendTypes = SqliteBackendTypes> = (
  input: DecisionInput<B>,
  executor?: StatementExecutorAsync<B["value"]>,
) => Promise<ProofOutcome>;

export type DecisionPlan<Mode extends DecisionMode> = SemanticPlan & {
  readonly result: Extract<ResultRequirements, { kind: Mode }>;
};
export type DecisionSemantic<
  Mode extends DecisionMode,
  B extends SqlBackendTypes = SqliteBackendTypes,
> = SemanticPrepared<B> & {
  readonly plan: DecisionPlan<Mode>;
};
type DecisionPrepared<Mode extends DecisionMode, B extends SqlBackendTypes> = Mode extends "check"
  ? PreparedCheckSql<B>
  : PreparedProofSql<B>;
type SharedStages<B extends SqlBackendTypes> = Pick<
  SqlPreparationStages<B>,
  "context" | "semantic" | "executable" | "bind"
>;
export type CheckSemanticPrepared<B extends SqlBackendTypes = SqliteBackendTypes> =
  DecisionSemantic<"check", B>;
export type ProofSemanticPrepared<B extends SqlBackendTypes = SqliteBackendTypes> =
  DecisionSemantic<"proof", B>;
export type CheckSemanticPreparation<B extends SqlBackendTypes = SqliteBackendTypes> = (
  input: DecisionInput<B>,
) => CheckSemanticPrepared<B> | Failure;
export type ProofSemanticPreparation<B extends SqlBackendTypes = SqliteBackendTypes> = (
  input: DecisionInput<B>,
) => ProofSemanticPrepared<B> | Failure;
export type CheckExecutablePreparation<B extends SqlBackendTypes = SqliteBackendTypes> = (
  semantic: CheckSemanticPrepared<B>,
) => PreparedCheckSql<B> | Failure;
export type ProofExecutablePreparation<B extends SqlBackendTypes = SqliteBackendTypes> = (
  semantic: ProofSemanticPrepared<B>,
) => PreparedProofSql<B> | Failure;

export function createCheckSemanticPreparation<B extends SqlBackendTypes = SqliteBackendTypes>(
  prepare: Pick<SharedStages<B>, "context" | "semantic">,
): CheckSemanticPreparation<B> {
  return createDecisionSemanticPreparation("check", prepare);
}

export function createProofSemanticPreparation<B extends SqlBackendTypes = SqliteBackendTypes>(
  prepare: Pick<SharedStages<B>, "context" | "semantic">,
): ProofSemanticPreparation<B> {
  return createDecisionSemanticPreparation("proof", prepare);
}

export function createCheckExecutablePreparation<B extends SqlBackendTypes = SqliteBackendTypes>(
  prepare: Pick<SharedStages<B>, "executable" | "bind">,
): CheckExecutablePreparation<B> {
  return createDecisionExecutablePreparation("check", prepare);
}

export function createProofExecutablePreparation<B extends SqlBackendTypes = SqliteBackendTypes>(
  prepare: Pick<SharedStages<B>, "executable" | "bind">,
): ProofExecutablePreparation<B> {
  return createDecisionExecutablePreparation("proof", prepare);
}

/** Both preparations may receive the same cache-decorated stage instances. */
export function createCheckPreparation<B extends SqlBackendTypes = SqliteBackendTypes>(
  stages: SharedStages<B>,
): CheckPreparation<B> {
  return createDecisionPreparation("check", stages);
}

export function createProofPreparation<B extends SqlBackendTypes = SqliteBackendTypes>(
  stages: SharedStages<B>,
): ProofPreparation<B> {
  return createDecisionPreparation("proof", stages);
}

function createDecisionPreparation<Mode extends DecisionMode, B extends SqlBackendTypes>(
  mode: Mode,
  stages: SharedStages<B>,
): (input: DecisionInput<B>) => DecisionPrepared<Mode, B> | Failure {
  const semantic = createDecisionSemanticPreparation(mode, stages);
  const executable = createDecisionExecutablePreparation(mode, stages);
  return (input) => {
    const selected = semantic(input);
    return isFailure(selected) ? selected : executable(selected);
  };
}

function createDecisionExecutablePreparation<Mode extends DecisionMode, B extends SqlBackendTypes>(
  mode: Mode,
  prepare: Pick<SharedStages<B>, "executable" | "bind">,
): (semantic: DecisionSemantic<Mode, B>) => DecisionPrepared<Mode, B> | Failure {
  return (semantic) => {
    const lowered = prepare.executable(semantic);
    if (isFailure(lowered)) return lowered;
    if (
      lowered.executable.output.result.kind !== mode ||
      (mode === "check" ? lowered.executable.trace !== null : lowered.executable.trace === null)
    )
      return invalidMode(mode, "executable");
    const bound = prepare.bind(lowered);
    // The selected mode and evidence mapping were checked before binding.
    return isFailure(bound) ? bound : (bound as DecisionPrepared<Mode, B>);
  };
}

function createDecisionSemanticPreparation<Mode extends DecisionMode, B extends SqlBackendTypes>(
  mode: Mode,
  prepare: Pick<SharedStages<B>, "context" | "semantic">,
): (input: DecisionInput<B>) => DecisionSemantic<Mode, B> | Failure {
  return (input) => {
    const context = prepare.context({ ...input, result: mode });
    if (isFailure(context)) return context;
    const prepared = prepare.semantic(context);
    if (isFailure(prepared)) return prepared;
    if (prepared.plan.result.kind !== mode) return invalidMode(mode, "semantic plan");
    return prepared as DecisionSemantic<Mode, B>;
  };
}

function invalidMode(mode: DecisionMode, component: string): Failure {
  return {
    kind: "invalid",
    code: "result-contract",
    reason: `The ${component} does not satisfy the ${mode} contract.`,
    diagnostics: [],
  };
}

export function decodeCheckPrepared<B extends SqlBackendTypes = SqliteBackendTypes>(
  prepared: PreparedCheckSql<B>,
  rows: readonly SqlRow[],
): CheckOutcome {
  // decodePrepared checks the answer kind against the declared executable output.
  return decodePrepared(prepared, rows) as CheckOutcome;
}

export function decodeProofPrepared<B extends SqlBackendTypes = SqliteBackendTypes>(
  prepared: PreparedProofSql<B>,
  rows: readonly SqlRow[],
): ProofOutcome {
  return decodePrepared(prepared, rows) as ProofOutcome;
}

export function createCheckEvaluation<B extends SqlBackendTypes = SqliteBackendTypes>(
  prepare: CheckPreparation<B>,
  adapter: StatementExecutor<B["value"]>,
): CheckEvaluation<B> {
  return createEvaluation(prepare, adapter, decodeCheckPrepared);
}

export function createProofEvaluation<B extends SqlBackendTypes = SqliteBackendTypes>(
  prepare: ProofPreparation<B>,
  adapter: StatementExecutor<B["value"]>,
): ProofEvaluation<B> {
  return createEvaluation(prepare, adapter, decodeProofPrepared);
}

export function createCheckEvaluationAsync<B extends SqlBackendTypes = SqliteBackendTypes>(
  prepare: CheckPreparation<B>,
  adapter: StatementExecutorAsync<B["value"]>,
): CheckEvaluationAsync<B> {
  return createEvaluationAsync(prepare, adapter, decodeCheckPrepared);
}

export function createProofEvaluationAsync<B extends SqlBackendTypes = SqliteBackendTypes>(
  prepare: ProofPreparation<B>,
  adapter: StatementExecutorAsync<B["value"]>,
): ProofEvaluationAsync<B> {
  return createEvaluationAsync(prepare, adapter, decodeProofPrepared);
}

function createEvaluation<
  B extends SqlBackendTypes,
  Prepared extends PreparedSql<B>,
  Outcome extends ExecutionOutcome,
>(
  prepare: (input: DecisionInput<B>) => Prepared | Failure,
  adapter: StatementExecutor<B["value"]>,
  decode: (prepared: Prepared, rows: readonly SqlRow[]) => Outcome,
): (input: DecisionInput<B>, executor?: StatementExecutor<B["value"]>) => Outcome | Failure {
  return (input, executor = adapter) => {
    const prepared = prepare(input);
    if (isFailure(prepared)) return prepared;
    const rows = executePrepared(executor, prepared);
    return isFailure(rows) ? rows : decode(prepared, rows);
  };
}

function createEvaluationAsync<
  B extends SqlBackendTypes,
  Prepared extends PreparedSql<B>,
  Outcome extends ExecutionOutcome,
>(
  prepare: (input: DecisionInput<B>) => Prepared | Failure,
  adapter: StatementExecutorAsync<B["value"]>,
  decode: (prepared: Prepared, rows: readonly SqlRow[]) => Outcome,
): (
  input: DecisionInput<B>,
  executor?: StatementExecutorAsync<B["value"]>,
) => Promise<Outcome | Failure> {
  return async (input, executor = adapter) => {
    const prepared = prepare(input);
    if (isFailure(prepared)) return prepared;
    const rows = await executePreparedAsync(executor, prepared);
    return isFailure(rows) ? rows : decode(prepared, rows);
  };
}
