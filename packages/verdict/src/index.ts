import type { ContextModes } from "@useverdict/engine";
import { rejectRuntimeConstantOverrides } from "@useverdict/engine";
export { createPostgresSqlCompiler } from "@useverdict/postgres";
export type {
  PostgresSqlCompilation,
  PostgresSqlCompilationOptions,
  PostgresSqlCompilerProgram,
} from "@useverdict/postgres";
import { sqlMethods } from "./sql.js";
import type { CompositionFragment, SqlMethods } from "./sql.js";
export { column } from "./sql.js";
export type {
  SqlColumnReference,
  SqlColumnOptions,
  SqlCompositionOptions,
  SqlAuthorizedIdsOptions,
  SqlIsAuthorizedOptions,
  SqlFragment,
  SqlAuthorizedIdsResult,
  SqlIsAuthorizedResult,
  SqlAuthorizedIdsArguments,
  SqlIsAuthorizedArguments,
  PostgresPhysicalType,
  SqlitePhysicalType,
  SqlMethods,
  SqlTraversalDirection,
} from "./sql.js";
export type { ResultBoundOptions, ResultOverflowMode } from "./result-bounds.js";
import { createQueryMethod } from "./query.js";
import type { ClientQueryMethod } from "./query.js";
export { QueryLimitExceededError } from "./query.js";
export type { QueryRequestOptions, TruncatedQueryResult, ClientQueryMethod } from "./query.js";
import { authorizationMethods } from "./authorization.js";
import type { AuthorizationMethods, EnforceErrorOption } from "./authorization.js";
export { AuthorizationDeniedError, EnumerationLimitExceededError } from "./authorization.js";
export type {
  ClientReturn,
  EnforceErrorOption,
  EnforceRequestOptions,
  FilterRequestOptions,
  EnumerateRequestOptions,
  EnumerationResult,
  EnumerationPlaceholder,
  EnumerationArguments,
  EnumerationPosition,
} from "./authorization.js";
export { TableVerificationError } from "@useverdict/engine";
export type {
  GroundTerm,
  Identity,
  Constant,
  Variable,
  Term,
  Query,
  BoundQuery,
  BindingsResult,
  ProofResult,
  EvaluationOptions,
  Fact,
  TableMismatchIssue,
} from "@useverdict/engine";
export { identity, constant, fact, wildcard } from "./terms.js";
import {
  parseProgram,
  compileProgram,
  composeAuthorizationRules,
  validateAuthorizationContextFacts,
  validateAuthorizationSources,
  validateClientProfile,
} from "@useverdict/language";
import type { ValidationProfile } from "@useverdict/language";
import type {
  Backend,
  BackendAccess,
  BoundQuery,
  Query,
  GroundTerm,
  BindingsResult,
  ProofResult,
  FactSource,
  EvaluationOptions,
} from "@useverdict/engine";

/** Minimal evaluation contract shared by synchronous and asynchronous database backends. */
export interface VerdictProgram {
  check(query: BoundQuery, options?: EvaluationOptions): boolean | Promise<boolean>;
  query(query: Query, options?: EvaluationOptions): BindingsResult | Promise<BindingsResult>;
  prove(query: BoundQuery, options?: EvaluationOptions): ProofResult | Promise<ProofResult>;
}

/** SQL inspection over policy inputs without database execution. */
export interface VerdictCompilationProgram {
  compile(query: Query, options?: EvaluationOptions): unknown;
}

export type VerdictCompilationClient<
  P extends VerdictCompilationProgram,
  Profile extends ValidationProfile,
> = Pick<P, "compile"> &
  Pick<P, Extract<keyof P, "auditInvariant">> &
  (Profile extends "authorization"
    ? P extends { compileSql: (...args: never[]) => infer F }
      ? { readonly sql: SqlMethods<Extract<F, CompositionFragment>> }
      : {}
    : {});

type VerdictClientFor<P, Profile extends ValidationProfile> = P extends VerdictProgram
  ? VerdictClient<P, Profile>
  : P extends VerdictCompilationProgram
    ? VerdictCompilationClient<P, Profile>
    : never;

/** Native evaluation options and execution mode are preserved; query bounds explicitly signal overflow. */
export type VerdictClient<
  P extends VerdictProgram,
  Profile extends ValidationProfile = "authorization",
> = Pick<P, "check" | "prove"> & { query: ClientQueryMethod<P> } & Pick<
    P,
    Extract<keyof P, "verifyTables">
  > &
  (Profile extends "authorization"
    ? AuthorizationMethods<P> &
        (P extends { compileSql: (...args: never[]) => infer F }
          ? { readonly sql: SqlMethods<Extract<F, CompositionFragment>> }
          : {}) & {
          authorize(
            actor: GroundTerm,
            action: string,
            resource: GroundTerm,
            options?: Parameters<P["check"]>[1],
          ): ReturnType<P["check"]>;
        }
    : {});

/** Full client with generic evaluation and authorization conveniences. */
export type AuthorizationClient<P extends VerdictProgram> = VerdictClient<P, "authorization">;
/** Full general-profile client with generic evaluation and no authorization conveniences. */
export type GeneralClient<P extends VerdictProgram> = VerdictClient<P, "general">;

/**
 * Compiles `.vd` program text using an explicit construction profile and matching backend.
 * @param options Program source, authoritative profile, optional key/runtime options, and backend.
 * @returns Generic evaluation operations and, for authorization, a decision with deny precedence.
 */
export function createClient<
  P extends VerdictProgram | VerdictCompilationProgram,
  S,
  O,
  A extends BackendAccess,
  Profile extends ValidationProfile,
>(options: {
  readonly program: string;
  readonly contextModes?: ContextModes;
  readonly profile: Profile;
  readonly key?: string;
  readonly backend: Backend<P, S, O, A>;
  readonly runtimeOptions?: O;
  readonly error?: EnforceErrorOption;
}): VerdictClientFor<P, Profile> {
  const profile = options.profile;
  validateClientProfile(profile);
  if (typeof options.program !== "string") throw new TypeError("program must be a string");
  const storage = "source" in options.backend ? options.backend.source : options.backend.store;
  const sources: readonly FactSource[] =
    storage && typeof storage === "object" && "sources" in storage && Array.isArray(storage.sources)
      ? storage.sources
      : [];
  const parsed = parseProgram(options.program);
  if (!parsed.ok) throw parsed.error;
  // Strip @verdict: directive comments at runtime while preserving doc comments for sqlComments.
  const nonDirectiveComments = (parsed.program.comments ?? []).filter(
    (comment) => !/^\s*@verdict:/i.test(comment.text),
  );
  const document = compileProgram(
    { ...parsed.program, comments: nonDirectiveComments },
    {
      profile,
      sources,
      ...(options.backend.capabilities.facts === "writable" &&
        !parsed.program.database &&
        parsed.program.factDeclarations.some((d) =>
          d.annotations?.some((a) => a.kind === "context"),
        ) && { hostMode: "managed" as const }),
    },
    undefined,
    options.program,
  );

  if (profile === "authorization") validateAuthorizationSources(sources);
  if (
    options.backend.capabilities.facts === "read-only" &&
    storage &&
    typeof storage === "object" &&
    "database" in storage &&
    !document.database
  )
    throw new TypeError('SQL backends require @database("postgres") or @database("sqlite")');
  if (
    document.database &&
    storage &&
    typeof storage === "object" &&
    "database" in storage &&
    storage.database !== document.database
  )
    throw new TypeError("Program database dialect does not match backend dialect");
  const rules =
    profile === "authorization"
      ? composeAuthorizationRules(document.clauses, "authorize")
      : document.clauses;
  const checkRuntimeBindings = (request?: EvaluationOptions) =>
    rejectRuntimeConstantOverrides(document.runtimeConstants, request?.runtimeBindings);
  const prepared = options.backend.evaluator.createProgram(
    {
      key: options.key,
      runtimeConstants: document.runtimeConstants,
      contextDeclarations: document.contextDeclarations,
      dataInvariants: document.dataInvariants,
      contextModes: options.contextModes,
      rules,
    },
    options.runtimeOptions,
  );
  const sql =
    profile === "authorization" &&
    "compileSql" in prepared &&
    typeof prepared.compileSql === "function"
      ? { sql: sqlMethods(prepared.compileSql.bind(prepared), checkRuntimeBindings) }
      : {};
  if (!("check" in prepared)) {
    const compile = (query: Query, request?: EvaluationOptions) => {
      checkRuntimeBindings(request);
      if (profile === "authorization") validateAuthorizationContextFacts(request?.contextFacts);
      return prepared.compile(query, request);
    };
    return Object.freeze({
      compile,
      ...sql,
      ...("auditInvariant" in prepared &&
        typeof prepared.auditInvariant === "function" && {
          auditInvariant: prepared.auditInvariant.bind(prepared),
        }),
    }) as unknown as VerdictClientFor<P, Profile>;
  }

  type ExecutionProgram = Extract<P, VerdictProgram>;
  const program = prepared as ExecutionProgram;
  const client = {
    check: ((
      query: Parameters<ExecutionProgram["check"]>[0],
      request?: Parameters<ExecutionProgram["check"]>[1],
    ): ReturnType<ExecutionProgram["check"]> => {
      checkRuntimeBindings(request);
      if (profile === "authorization") validateAuthorizationContextFacts(request?.contextFacts);
      return program.check(query, request) as ReturnType<ExecutionProgram["check"]>;
    }) as ExecutionProgram["check"],
    query: createQueryMethod(program, profile === "authorization", checkRuntimeBindings),
    prove: ((
      query: Parameters<ExecutionProgram["prove"]>[0],
      request?: Parameters<ExecutionProgram["prove"]>[1],
    ): ReturnType<ExecutionProgram["prove"]> => {
      checkRuntimeBindings(request);
      if (profile === "authorization") validateAuthorizationContextFacts(request?.contextFacts);
      return program.prove(query, request) as ReturnType<ExecutionProgram["prove"]>;
    }) as ExecutionProgram["prove"],
    ...("verifyTables" in program && typeof program.verifyTables === "function"
      ? { verifyTables: program.verifyTables.bind(program) }
      : {}),
  };
  if (profile === "general")
    return Object.freeze(client) as unknown as VerdictClientFor<P, Profile>;
  return Object.freeze({
    ...client,
    ...sql,
    ...authorizationMethods(
      program,
      (rules) =>
        options.backend.evaluator.createProgram(
          {
            rules,
            runtimeConstants: document.runtimeConstants,
            contextDeclarations: document.contextDeclarations,
            dataInvariants: document.dataInvariants,
            contextModes: options.contextModes,
          },
          options.runtimeOptions,
        ) as ExecutionProgram,
      rules,
      options.error,
      options.backend.capabilities.execution === "async",
      sources.map((source) => source.predicate),
      checkRuntimeBindings,
    ),
    authorize(
      actor: GroundTerm,
      action: string,
      resource: GroundTerm,
      request?: Parameters<ExecutionProgram["check"]>[1],
    ): ReturnType<ExecutionProgram["check"]> {
      checkRuntimeBindings(request);
      validateAuthorizationContextFacts(request?.contextFacts);
      return program.check(
        { name: "authorize", terms: [actor, { kind: "constant", value: action }, resource] },
        request,
      ) as ReturnType<ExecutionProgram["check"]>;
    },
  }) as unknown as VerdictClientFor<P, Profile>;
}
