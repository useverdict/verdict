import { createPostgresCapabilities, createPostgresPolicyPreparation } from "./preparation.js";
import type { Backend, Query } from "@useverdict/engine";
import {
  compileSqlComposition,
  createProofPreparation,
  createQueryCompiler,
  EngineError,
  isFailure,
  requireBoundQuery,
} from "@useverdict/engine/internal";
import type {
  CompilationOptions,
  PolicyPreparation,
  SqlCompilation,
  SqlCompositionRequest,
  PrepareCorrelatedSql,
  PostgresPhysicalType,
  SqlFragment,
} from "@useverdict/engine/internal";
import type { PostgresBackendTypes, PostgresCapabilities } from "./backend.js";
import type { PostgresCompilationOptions } from "./preparation.js";
import { typeTag } from "./config.js";
import type { PostgresFactSource } from "./config.js";
import { createPostgresPolicyEvaluator } from "./evaluation.js";
import type {
  PostgresExecutionOptions,
  PostgresPolicyEvaluator,
  PostgresRuntimeOptions,
} from "./evaluation.js";

/** Read-only declared PostgreSQL relations; application code owns their data and schema. */
export interface PostgresFactSources {
  readonly database: "postgres";
  readonly sources: readonly PostgresFactSource[];
}

type PostgresSqlComposition = {
  compileSql(
    request: SqlCompositionRequest<PostgresPhysicalType>,
  ): SqlFragment<PostgresPhysicalType, "postgres", string | null, "text" | "uuid">;
};

export type PostgresProgram<Conn = never, Tx = never> = PostgresPolicyEvaluator<Conn, Tx> &
  PostgresSqlComposition;

export type PostgresSqlCompilationOptions = Omit<CompilationOptions, "result"> & {
  readonly result?: "check" | "bindings" | "proof";
};

export type PostgresSqlCompilation = Omit<SqlCompilation<PostgresBackendTypes>, "result"> & {
  readonly result: NonNullable<PostgresSqlCompilationOptions["result"]>;
};

export type PostgresSqlCompilerProgram = PostgresSqlComposition & {
  compile(query: Query, options?: PostgresSqlCompilationOptions): PostgresSqlCompilation;
};

/** Assembles evaluation with matching read-only relations without acquiring a connection. */
export function createPostgresBackend<Conn = never, Tx = never>(
  options: PostgresExecutionOptions<Conn, Tx> &
    Pick<
      PostgresCompilationOptions,
      "sources" | "defensiveCollation" | "useSearchPath" | "sqlComments" | "maxStorageVariants"
    >,
): Backend<PostgresProgram<Conn, Tx>, PostgresFactSources, PostgresRuntimeOptions, "read-only"> {
  const { adapter } = options;
  return assemblePostgres(options, (definition, preparation, capabilities, runtimeOptions) =>
    createPostgresPolicyEvaluator(
      definition,
      {
        sources: capabilities.sources,
        adapter,
        defensiveCollation: capabilities.defensiveCollation,
        useSearchPath: capabilities.useSearchPath,
        sqlComments: capabilities.sqlComments,
        maxStorageVariants: capabilities.maxStorageVariants,
      },
      runtimeOptions,
      preparation,
    ),
  );
}

/** Prepares PostgreSQL statements and fragments without opening a database connection. */
export function createPostgresSqlCompiler(
  options: PostgresCompilationOptions,
): Backend<PostgresSqlCompilerProgram, PostgresFactSources, PostgresRuntimeOptions, "read-only"> {
  return assemblePostgres(options, (_definition, preparation, capabilities) => {
    const compiler = createQueryCompiler(preparation, () => capabilities);
    const prepareProof = createProofPreparation(preparation.stages);
    return {
      compile(query: Query, request?: PostgresSqlCompilationOptions): PostgresSqlCompilation {
        const { result, ...inputs } = request ?? {};
        if (result !== "proof") return compiler.compile(query, { ...inputs, result });

        requireBoundQuery(query);
        const captured = preparation.capture(query, inputs, () => capabilities);
        const prepared = prepareProof(captured.input);
        if (isFailure(prepared)) throw EngineError.fromFailure(prepared);
        const { executable, parameters } = prepared;
        return {
          target: structuredClone(captured.input.capabilities),
          invocation: captured.query,
          result,
          statements: [
            {
              sql: executable.sql,
              parameters,
              parameterOrigins: structuredClone(executable.parameters),
            },
          ],
          output: structuredClone(executable.output),
          diagnostics: structuredClone(executable.diagnostics),
        };
      },
    };
  });
}

function assemblePostgres<P extends object>(
  options: PostgresCompilationOptions,
  createProgram: (
    definition: Parameters<typeof createPostgresPolicyPreparation>[0],
    preparation: PolicyPreparation<PostgresBackendTypes>,
    capabilities: PostgresCapabilities,
    runtimeOptions?: PostgresRuntimeOptions,
  ) => P,
): Backend<P & PostgresSqlComposition, PostgresFactSources, PostgresRuntimeOptions, "read-only"> {
  const capabilities = createPostgresCapabilities(options);
  const { sources } = capabilities;
  const mappings = sources.flatMap(({ terms }) =>
    terms.map(({ type, physicalType }) => ({ type, physicalType })),
  );
  const hasMappedAllow = sources.some(
    ({ predicate, terms }) => predicate === "allow" && terms.length === 3,
  );
  const source = {
    database: "postgres" as const,
    get sources() {
      return structuredClone(sources);
    },
  };
  return {
    source,
    evaluator: {
      createProgram(definition, runtimeOptions) {
        const preparation = createPostgresPolicyPreparation(definition, runtimeOptions);
        return Object.assign(createProgram(definition, preparation, capabilities, runtimeOptions), {
          compileSql: (request: SqlCompositionRequest<PostgresPhysicalType>) =>
            compileSqlComposition(
              preparation,
              capabilities,
              "postgres",
              request,
              mappings,
              hasMappedAllow,
              prepareCorrelatedPostgresDecision,
              (name, ref, type, physicalType) => {
                const [schema, table] = parseTable(name, capabilities.useSearchPath);
                const [key, qualifier, qualifierSchema] = ref.split(".").reverse();
                if (
                  qualifierSchema !== undefined &&
                  (qualifierSchema !== schema || qualifier !== table)
                )
                  throw new TypeError(
                    "A three-part resource column must match the asserted table and its resolved schema",
                  );
                const tag = typeTag(type);
                const matched = sources.some(
                  (source) =>
                    source.schema === schema &&
                    source.table === table &&
                    source.primaryKey === key &&
                    source.terms.some(
                      (term) =>
                        term.column === key &&
                        typeTag(term.type) === tag &&
                        term.physicalType === physicalType,
                    ),
                );
                if (!matched)
                  throw new TypeError(
                    `Table "${name}" must match a policy @table declaring @primary_key("${key}") with the resource's logical and physical types`,
                  );
                return {
                  ...capabilities,
                  outerRow: { schema, table, key, qualifier, qualifierSchema, type: tag },
                };
              },
            ),
        });
      },
    },
    capabilities: { execution: "async", facts: "read-only", transactions: "caller-owned" },
  };
}

/** Prepare separate checks so resource-first lowering can see the positive allow graph. */
const prepareCorrelatedPostgresDecision: PrepareCorrelatedSql<PostgresBackendTypes> = (
  query,
  prepare,
) => {
  if (query.name !== "authorize") return { kind: "single", statement: prepare(query) };
  const { terms } = query;
  const allow = prepare({ name: "allow", terms });
  if (allow.executable.sql === "FALSE") return { kind: "single", statement: allow };
  const deny = prepare({ name: "deny", terms });
  return deny.executable.sql === "FALSE"
    ? { kind: "single", statement: allow }
    : { kind: "allow-with-deny", allow, deny };
};

function parseTable(name: string, useSearchPath?: boolean): [string, string] {
  const parts = name.match(/"(?:[^"]|"")*"|[\p{L}_][\p{L}\p{M}\p{N}_$]*/gu);
  if (!parts || parts.length > 2 || parts.join(".") !== name)
    throw new TypeError("Invalid PostgreSQL table identifier");
  const identifiers = parts.map((part) =>
    part.startsWith('"')
      ? part.slice(1, -1).replaceAll('""', '"')
      : part.replace(/[A-Z]/g, (letter) => letter.toLowerCase()),
  );
  if (
    identifiers.some(
      (part) => !part.trim() || part.includes("\0") || new TextEncoder().encode(part).length > 63,
    )
  )
    throw new TypeError("Invalid PostgreSQL table identifier");
  return identifiers.length === 2
    ? [identifiers[0], identifiers[1]]
    : [useSearchPath ? "" : "public", identifiers[0]];
}
