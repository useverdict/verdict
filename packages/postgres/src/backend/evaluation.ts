import { createPostgresCapabilities, createPostgresProgramPreparation } from "./preparation.js";
import { withPostgresSnapshot } from "../adapters/lifecycle.js";
import { verifyPostgresTables } from "./schema.js";
import {
  formatBindingsResult,
  formatProof,
  requireBoundQuery,
  EngineError,
  createPreparedRuntimeAsync,
  createCheckPreparation,
  createProofPreparation,
  createCheckEvaluationAsync,
  createProofEvaluationAsync,
} from "@useverdict/engine/internal";
import type { ProgramPreparation, StatementExecutorAsync } from "@useverdict/engine/internal";
import type {
  BoundQuery,
  BindingsResult,
  Fact,
  GroundTerm,
  ProgramDefinition,
  ProofResult,
  Query,
  RuntimeOptions,
} from "@useverdict/engine";
import { PostgresBackendError } from "./config.js";
import type { PostgresFactSource } from "./config.js";
import type { PostgresBackendTypes, PostgresCapabilities } from "./backend.js";
import type {
  PostgresAdapter,
  PostgresBoundSession,
  PostgresConnectionSelection,
} from "../adapters/types.js";

export { PostgresBackendError } from "./config.js";
export type { PostgresFactSource, PostgresTerm } from "./config.js";

/** PostgreSQL compiler retention options. */
export type PostgresRuntimeOptions = RuntimeOptions;

export type PostgresConnectionOptions<Conn = never, Tx = never> = PostgresConnectionSelection<
  Conn,
  Tx
>;

export type PostgresExecutionOptions<Conn = never, Tx = never> = {
  readonly adapter: PostgresAdapter<Conn, Tx>;
};

export type PostgresEvaluationOptions<Conn = never, Tx = never> = PostgresExecutionOptions<
  Conn,
  Tx
> & {
  readonly sources: readonly PostgresFactSource[];
  readonly defensiveCollation?: boolean;
  readonly useSearchPath?: boolean;
  readonly sqlComments?: boolean;
  readonly maxStorageVariants?: number;
};

export type PostgresRequestOptions<Conn = never, Tx = never> = PostgresConnectionOptions<Conn, Tx> &
  PostgresEvaluationRequest;

export type PostgresEvaluationRequest = {
  /** Query-only SQL DISTINCT row bound; ordinary queries preserve duplicate bindings. */
  readonly distinctLimit?: number;
  readonly contextFacts?: readonly Fact[];
  readonly runtimeBindings?: Readonly<Record<string, GroundTerm>>;
};

/** Policy-scoped evaluation over live PostgreSQL relations. */
export type PostgresProgramEvaluator<Conn = never, Tx = never> = PostgresQueryEvaluator<
  PostgresRequestOptions<Conn, Tx>
> & {
  /**
   * Checks tables and views declared with `@table(...)` for existence, column types,
   * deterministic `text` collations, and read access using `SELECT ... LIMIT 0`.
   * @throws {TableVerificationError} If any check reports a mismatch.
   */
  verifyTables(options?: PostgresConnectionOptions<Conn, Tx>): Promise<void>;
};

export type PostgresQueryEvaluator<Request extends PostgresEvaluationRequest> = {
  check(query: BoundQuery, options?: Request): Promise<boolean>;
  prove(query: BoundQuery, options?: Request): Promise<ProofResult>;
  query(query: Query, options?: Request): Promise<BindingsResult>;
  runtimeDependencies(query: Query): readonly string[];
};

// Enumerable so filter can merge its per-chunk context with the snapshot options.
const snapshotSession = Symbol("postgresSnapshotSession");
type SnapshotSession = { session?: PostgresBoundSession };

/** Creates a policy evaluator that borrows a session only when a statement needs SQL. */
export function createPostgresProgramEvaluator<Conn = never, Tx = never>(
  definition: ProgramDefinition,
  options: PostgresEvaluationOptions<Conn, Tx>,
  runtimeOptions?: PostgresRuntimeOptions,
  assembly: ProgramPreparation<PostgresBackendTypes> = createPostgresProgramPreparation(
    definition,
    runtimeOptions,
  ),
): PostgresProgramEvaluator<Conn, Tx> {
  const { adapter } = options;
  const capabilities = createPostgresCapabilities(options);
  type Request = PostgresRequestOptions<Conn, Tx>;
  const evaluator = createPostgresEvaluation<Request>(assembly, capabilities, (request) => {
    const selection = selectConnection<Conn, Tx>(request);
    const snapshot = readSnapshot(request);
    return {
      async query(sql, ...parameters) {
        const run = async (session: PostgresBoundSession) =>
          (await session.query(sql, parameters)).rows;
        if (snapshot) {
          if (!snapshot.session)
            throw new PostgresBackendError(
              "connection-options",
              "The PostgreSQL snapshot has ended.",
            );
          return run(snapshot.session);
        }
        return adapter.withConnection(selection, ({ executor }) => run(executor));
      },
    };
  });

  const program = {
    ...evaluator,
    async verifyTables(request?: PostgresConnectionOptions<Conn, Tx>) {
      const selection = selectConnection<Conn, Tx>(request);
      return adapter.withConnection(selection, ({ executor, transaction }) =>
        verifyPostgresTables(capabilities.sources, executor, transaction),
      );
    },
    async withSnapshot<T>(operation: (options: Request) => T | Promise<T>, request?: Request) {
      const selection = selectConnection<Conn, Tx>(request);
      const existing = readSnapshot(request);
      if (existing) return operation(request!);
      return withPostgresSnapshot(adapter, selection, async (session) => {
        const token: SnapshotSession = { session };
        const snapshotRequest = {
          ...request,
          conn: undefined,
          tx: undefined,
          [snapshotSession]: token,
        };
        try {
          return await operation(snapshotRequest);
        } finally {
          token.session = undefined;
        }
      });
    },
  };
  return program;
}

/** Validates native handles and any snapshot state carried by filter. */
function selectConnection<Conn, Tx>(
  request?: PostgresConnectionOptions<Conn, Tx>,
): PostgresConnectionSelection<Conn, Tx> {
  const { conn, tx } = request ?? {};
  if (conn !== undefined && tx !== undefined)
    throw new PostgresBackendError("connection-options", "Supply only one of conn or tx.");
  if ((conn !== undefined || tx !== undefined) && readSnapshot(request))
    throw new PostgresBackendError(
      "connection-options",
      "Snapshot options cannot be combined with conn or tx.",
    );
  if (tx !== undefined) return { tx };
  if (conn !== undefined) return { conn };
  return {};
}

function readSnapshot(request?: object): SnapshotSession | undefined {
  return (request as { [snapshotSession]?: SnapshotSession } | undefined)?.[snapshotSession];
}

/** Prepares and evaluates policy queries on the selected session. */
export function createPostgresEvaluation<Request extends PostgresEvaluationRequest>(
  assembly: ProgramPreparation<PostgresBackendTypes>,
  capabilities: PostgresCapabilities,
  statementExecutor: (request?: Request) => StatementExecutorAsync<string | null>,
): PostgresQueryEvaluator<Request> {
  const { policy, runtimeDependencies, stages: preparation } = assembly;
  const defaultStatements = statementExecutor();
  const runtime = createPreparedRuntimeAsync<PostgresBackendTypes>(preparation, defaultStatements);
  const check = createCheckEvaluationAsync<PostgresBackendTypes>(
    createCheckPreparation<PostgresBackendTypes>(preparation),
    defaultStatements,
  );
  const proof = createProofEvaluationAsync<PostgresBackendTypes>(
    createProofPreparation<PostgresBackendTypes>(preparation),
    defaultStatements,
  );

  return {
    async check(query, request) {
      const executor = request ? statementExecutor(request) : defaultStatements;
      requireBoundQuery(query);
      const { input } = assembly.capture(query, request, () => capabilities);
      const outcome = await check(input, executor);
      if (outcome.kind !== "success") {
        if (outcome.cause instanceof PostgresBackendError) throw outcome.cause;
        throw EngineError.fromFailure(outcome);
      }
      return outcome.answer.value;
    },
    async query(query, request) {
      const executor = request ? statementExecutor(request) : defaultStatements;
      const captured = assembly.capture(query, request, () => capabilities);
      const outcome = await runtime.evaluate(
        {
          ...captured.input,
          result: "bindings",
          distinctLimit: request?.distinctLimit,
        },
        executor,
      );
      if (outcome.kind !== "success" && outcome.cause instanceof PostgresBackendError)
        throw outcome.cause;
      return formatBindingsResult(outcome, captured.query);
    },
    async prove(query, request) {
      const executor = request ? statementExecutor(request) : defaultStatements;
      requireBoundQuery(query);
      const captured = assembly.capture(query, request, () => capabilities);
      const outcome = await proof(captured.input, executor);
      if (outcome.kind !== "success" && outcome.cause instanceof PostgresBackendError)
        throw outcome.cause;
      return formatProof(outcome, captured.query as BoundQuery, policy.programId, captured.facts);
    },
    runtimeDependencies,
  };
}

/** @deprecated Use PostgresProgramEvaluator instead. */
export type PostgresPolicyEvaluator<Conn = never, Tx = never> = PostgresProgramEvaluator<Conn, Tx>;

/** @deprecated Use createPostgresProgramEvaluator instead. */
export const createPostgresPolicyEvaluator: typeof createPostgresProgramEvaluator =
  createPostgresProgramEvaluator;
