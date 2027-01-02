import { rejectRuntimeConstantOverrides } from "./evaluation/program-operations.js";
import { EngineError } from "./errors.js";
import type { GroundType, ClauseProgram, TermType } from "./planning/query-types.js";
import type { ParameterReference, SqlBackendTypes } from "./planning/contracts.js";
import type { EvaluationOptions, GroundTerm, Query } from "./index.js";
import { qualifierType, sameTermType } from "./type-symbols.js";
import type { ProgramPreparation } from "./query-preparation.js";
import type { PreparedSql } from "./planning/execution/execute.js";
import { isFailure } from "./planning/execution/execute.js";

export type PostgresPhysicalType =
  | "text"
  | "uuid"
  | "integer"
  | "bigint"
  | "boolean"
  | "timestamptz:s"
  | "timestamptz:ms";
export type SqlitePhysicalType = "text" | "integer" | "boolean";
export type SqlPhysicalType = PostgresPhysicalType | SqlitePhysicalType;

export type SqlTraversalDirection = "auto" | "resource" | "actor";

export type SqlCompositionOptions<T extends SqlPhysicalType = SqlPhysicalType> = Pick<
  EvaluationOptions,
  "contextFacts" | "runtimeBindings"
> & {
  readonly startParameter?: number;
  readonly physicalType?: T;
};

export type SqlFragment<
  T extends SqlPhysicalType = SqlPhysicalType,
  D extends "postgres" | "sqlite" = "postgres" | "sqlite",
  V = unknown,
  C = unknown,
> = {
  readonly sql: string;
  readonly parameters: readonly V[];
  readonly startParameter: number;
  readonly nextParameter: number;
  readonly physicalType: T;
  readonly dialect: D;
  readonly parameterOrigins: readonly ParameterReference<C>[];
};

export type SqlCompositionRequest<T extends SqlPhysicalType> = {
  readonly query: Query;
  readonly position: number;
  readonly column: string;
  readonly table?: string;
  /** Optional physical type attached directly to the primary outer column. */
  readonly columnPhysicalType?: T;
  readonly withTable?: string;
  /** Optional second outer column (actor at position 0) for two-column correlation. */
  readonly actorColumn?: {
    readonly ref: string;
    readonly physicalType?: T;
  };
  readonly kind: "enumerate" | "exists";
  readonly options?: SqlCompositionOptions<T> & {
    /** Force a correlated EXISTS subquery instead of the default semi-join. */
    readonly correlated?: boolean;
    /** Select traversal direction for recursive resource checks. */
    readonly traversal?: SqlTraversalDirection;
    /** PostgreSQL membership defaults to a semi-join. Use "correlated" to request EXISTS. */
    readonly strategy?: "semi-join" | "correlated";
  };
};

/** SQL shape owned by the lowering cache. Outer parameter offsets and output aliases are applied after binding. */
export type SqlCompositionShape =
  | { readonly kind: "enumerate"; readonly physicalType: SqlPhysicalType }
  | {
      readonly kind: "exists";
      readonly strategy?: "semi-join" | "correlated";
      readonly traversal?: SqlTraversalDirection;
      readonly physicalType: SqlPhysicalType;
      readonly position: number;
      readonly column: string;
      readonly actorColumn?: string;
      readonly actorPhysicalType?: SqlPhysicalType;
      readonly withTable?: string;
    };

type PreparedDecision<B extends SqlBackendTypes> =
  | { readonly kind: "single"; readonly statement: PreparedSql<B> }
  | {
      readonly kind: "allow-with-deny";
      readonly allow: PreparedSql<B>;
      readonly deny: PreparedSql<B>;
    };

type PreparedComposition<B extends SqlBackendTypes> =
  | { readonly kind: "empty" }
  | PreparedDecision<B>;

export type PrepareCorrelatedSql<B extends SqlBackendTypes> = (
  query: Query,
  prepare: (query: Query) => PreparedSql<B>,
) => PreparedDecision<B>;

type PhysicalMapping<T extends SqlPhysicalType> = {
  readonly type: GroundType;
  readonly physicalType: T;
};

type ResolvedCompositionRequest<T extends SqlPhysicalType> = ReturnType<
  typeof resolveCompositionRequest<T>
>;

/** Validate the identifier grammar shared by both Direct backends. */
export function quoteSqlCompositionIdentifier(ref: string, maxSegments: number): string {
  if (typeof ref !== "string") throw new TypeError("Expected a SQL identifier");
  const segments = ref.split(".");
  if (
    segments.length > maxSegments ||
    segments.some(
      (part) =>
        !/^[\p{L}_][\p{L}\p{M}\p{N}_$]*$/u.test(part) || new TextEncoder().encode(part).length > 63,
    )
  )
    throw new TypeError(`Invalid SQL identifier: ${ref}`);
  return segments.map((part) => `"${part}"`).join(".");
}

/** Compile and bind a fragment through the backend's ordinary policy-scoped preparation. */
export function compileSqlComposition<
  B extends SqlBackendTypes,
  T extends SqlPhysicalType,
  D extends "postgres" | "sqlite",
>(
  assembly: ProgramPreparation<B>,
  target: B["capabilities"],
  dialect: D,
  request: SqlCompositionRequest<T>,
  mappings: readonly PhysicalMapping<T>[],
  hasMappedAllow: boolean,
  prepareCorrelated?: PrepareCorrelatedSql<B>,
  resolveOuterRow?: (
    table: string,
    ref: string,
    type: GroundType,
    physicalType: T,
  ) => B["capabilities"],
): SqlFragment<T, D, B["value"], B["component"]> {
  rejectRuntimeConstantOverrides(assembly.runtimeConstants, request.options?.runtimeBindings);
  if (request.table !== undefined) {
    if (request.kind !== "exists" || request.position !== 2)
      throw new TypeError("SQL table assertions require a resource column");
    if (dialect !== "postgres" || !resolveOuterRow)
      throw new TypeError("SQL table assertions require PostgreSQL");
    if (!request.column.includes("."))
      throw new TypeError("A table assertion requires a qualified resource column");
  }
  const resolved = resolveCompositionRequest(request, mappings, dialect);
  if (request.table !== undefined && resolveOuterRow)
    target = resolveOuterRow(
      request.table,
      request.column,
      resolveColumnType(resolved.qualifier, resolved.candidates, resolved.physicalType),
      resolved.physicalType,
    );
  const prepared = prepareComposition(
    assembly,
    target,
    resolved,
    hasMappedAllow,
    prepareCorrelated,
  );
  return assembleFragment(prepared, resolved, dialect, target.limits);
}

/** Resolve the target representation and call-site options before policy preparation. */
function resolveCompositionRequest<T extends SqlPhysicalType>(
  request: SqlCompositionRequest<T>,
  mappings: readonly PhysicalMapping<T>[],
  dialect: "postgres" | "sqlite",
) {
  const { options, position, kind } = request;
  const traversal = options?.traversal;
  if (
    traversal !== undefined &&
    traversal !== "auto" &&
    traversal !== "resource" &&
    traversal !== "actor"
  ) {
    throw new TypeError(`Unknown traversal direction: ${String(traversal)}`);
  }
  const startParameter = options?.startParameter === undefined ? 1 : options.startParameter;
  if (!Number.isSafeInteger(startParameter) || startParameter < 1)
    throw new TypeError("startParameter must be a positive integer");
  const column = quoteSqlCompositionIdentifier(request.column, kind === "exists" ? 3 : 1);
  if (request.withTable) {
    if (kind !== "exists" || position !== 2 || !request.column.includes("."))
      throw new TypeError("A table assertion requires a qualified resource column");
    quoteSqlCompositionIdentifier(request.withTable, 2);
  }
  const token = request.query.terms[position];
  if (token.kind !== "variable") throw new TypeError("SQL composition requires a target variable");
  const qualifier = qualifierType(token.qualifier);
  if (kind === "enumerate" && qualifier.kind === "any")
    throw new TypeError("SQL enumeration requires a logical type qualifier");

  let actorColumn: string | undefined;
  let actorToken: (typeof request.query.terms)[number] | undefined;
  let actorQualifier: TermType | undefined;
  let actorCandidates: readonly PhysicalMapping<T>[] | undefined;
  let actorPhysicalType: T | undefined;

  if (request.actorColumn) {
    if (kind !== "exists" || position !== 2)
      throw new TypeError("Two-column SQL correlation requires actor and resource columns");
    if (options?.physicalType !== undefined)
      throw new TypeError(
        "Specify physical types on each column when correlating two outer columns",
      );
    actorColumn = quoteSqlCompositionIdentifier(request.actorColumn.ref, 3);
    const actorParts = request.actorColumn.ref.split(".");
    const resourceParts = request.column.split(".");
    if (actorParts.length < 2 || resourceParts.length < 2)
      throw new TypeError("Two-column correlated SQL requires qualified outer columns");
    const actorAlias = actorParts[actorParts.length - 2];
    const resourceAlias = resourceParts[resourceParts.length - 2];
    if (actorAlias === resourceAlias)
      throw new TypeError(
        `Two-column correlated SQL requires distinct table aliases (both use "${actorAlias}")`,
      );
    actorToken = request.query.terms[0];
    if (actorToken.kind !== "variable")
      throw new TypeError("Two-column SQL correlation requires an actor target variable");
    actorQualifier = qualifierType(actorToken.qualifier);
    actorCandidates = mappings.filter(
      ({ type }) => actorQualifier!.kind === "any" || sameTermType(type, actorQualifier!),
    );
    const actorTypes = [...new Set(actorCandidates.map(({ physicalType }) => physicalType))];
    actorPhysicalType =
      request.actorColumn.physicalType ?? (actorTypes.length === 1 ? actorTypes[0] : undefined);
    if (
      !actorPhysicalType ||
      !compatible(actorQualifier, actorPhysicalType, dialect) ||
      (actorTypes.length > 0 && !actorTypes.includes(actorPhysicalType))
    )
      throw new TypeError(
        `Cannot resolve actor SQL physical type (requested ${request.actorColumn.physicalType ?? "inference"}, mapped ${actorTypes.join(", ") || "none"})`,
      );
  }

  const candidates = mappings.filter(
    ({ type }) => qualifier.kind === "any" || sameTermType(type, qualifier),
  );
  const types = [...new Set(candidates.map(({ physicalType }) => physicalType))];
  const requestedPhysical = request.columnPhysicalType ?? options?.physicalType;
  const physicalType = requestedPhysical ?? (types.length === 1 ? types[0] : undefined);
  if (
    !physicalType ||
    !compatible(qualifier, physicalType, dialect) ||
    (types.length > 0 && !types.includes(physicalType))
  )
    throw new TypeError(
      `Cannot resolve SQL physical type (requested ${requestedPhysical ?? "inference"}, mapped ${types.join(", ") || "none"})`,
    );

  return {
    ...request,
    column,
    actorColumn,
    actorToken,
    actorQualifier,
    actorCandidates,
    actorPhysicalType,
    startParameter,
    token,
    qualifier,
    candidates,
    physicalType,
    dialect,
  };
}

function resolveColumnType<T extends SqlPhysicalType>(
  qualifier: TermType,
  candidates: readonly PhysicalMapping<T>[],
  physicalType: T,
): GroundType {
  const matches = candidates.filter((candidate) => candidate.physicalType === physicalType);
  const type = qualifier.kind !== "any" ? qualifier : matches[0]?.type;
  if (
    !type ||
    (qualifier.kind === "any" && matches.some((match) => !sameTermType(type, match.type)))
  )
    throw new TypeError("A correlated SQL column requires an unambiguous logical type qualifier");

  return type;
}

/** Validate the free output and prepare the backend's selected query shape. */
function prepareComposition<B extends SqlBackendTypes, T extends SqlPhysicalType>(
  assembly: ProgramPreparation<B>,
  target: B["capabilities"],
  request: ResolvedCompositionRequest<T>,
  hasMappedAllow: boolean,
  prepareCorrelated?: PrepareCorrelatedSql<B>,
): PreparedComposition<B> {
  const { options, kind, physicalType, startParameter, position, column } = request;
  const capture = (query: Query, shape: SqlCompositionShape) => {
    const capabilities = {
      ...target,
      composition: shape,
      key: JSON.stringify([target.key, shape]),
    };
    const captured = assembly.capture(query, options, () => capabilities);
    return {
      ...captured.input,
      result:
        shape.kind === "exists" && shape.strategy !== "semi-join"
          ? ("check" as const)
          : ("bindings" as const),
    };
  };
  const prepare = (query: Query, shape: SqlCompositionShape) => {
    const prepared = assembly.stages.prepare(capture(query, shape));
    if (isFailure(prepared)) throw EngineError.fromFailure(prepared);
    return prepared;
  };

  const enumeration = { kind: "enumerate", physicalType } as const;
  const impossibleAction =
    request.query.name === "authorize" &&
    !hasMappedAllow &&
    !actionMayBeAllowed(assembly.policy, request.query, options);

  if (kind === "exists" || impossibleAction) {
    // Validate the free output before grounding it for correlated membership or
    // emitting a parameter-free denial for a statically absent action.
    const context = assembly.stages.context(capture(request.query, enumeration));
    if (isFailure(context)) throw EngineError.fromFailure(context);
    const semantic = assembly.stages.semantic(context);
    if (isFailure(semantic)) throw EngineError.fromFailure(semantic);
  }
  verifyParameterLimit(startParameter - 1, target.limits.maxParameters);
  if (impossibleAction) return { kind: "empty" };
  if (kind === "enumerate") {
    const statement = prepare(request.query, enumeration);
    return statement.executable.precomputedRows?.length === 0
      ? { kind: "empty" }
      : { kind: "single", statement };
  }

  const type = resolveColumnType(request.qualifier, request.candidates, physicalType);
  const terms = request.query.terms.slice();
  const forceCorrelated =
    Boolean(options?.correlated) ||
    options?.strategy === "correlated" ||
    request.actorColumn !== undefined ||
    request.table !== undefined;
  const traversal = options?.traversal;
  if (!request.withTable && !forceCorrelated && traversal !== "actor") {
    const qualifier =
      type.kind === "identity" ? type.type : type.valueType === "number" ? "int" : type.valueType;
    terms[position] = { ...request.token, qualifier };
    return {
      kind: "single",
      statement: prepare(
        { ...request.query, terms },
        { kind, physicalType, position, column, strategy: "semi-join", traversal },
      ),
    };
  }
  terms[position] = representative(type);
  if (
    request.actorColumn &&
    request.actorQualifier &&
    request.actorCandidates &&
    request.actorPhysicalType
  ) {
    const actorMatches = request.actorCandidates.filter(
      (c) => c.physicalType === request.actorPhysicalType,
    );
    const actorType =
      request.actorQualifier.kind !== "any" ? request.actorQualifier : actorMatches[0]?.type;
    if (
      !actorType ||
      (request.actorQualifier.kind === "any" &&
        actorMatches.some((match) => !sameTermType(actorType, match.type)))
    )
      throw new TypeError(
        "A correlated SQL actor column requires an unambiguous logical type qualifier",
      );
    terms[0] = representative(actorType);
  }
  const query = { ...request.query, terms };
  const shape: SqlCompositionShape = {
    kind,
    physicalType,
    position,
    column,
    ...(forceCorrelated
      ? { strategy: "correlated" as const }
      : options?.strategy === "semi-join"
        ? { strategy: "semi-join" as const }
        : {}),
    ...(request.withTable ? { withTable: request.withTable } : {}),
    ...(traversal ? { traversal } : {}),
    ...(request.actorColumn
      ? { actorColumn: request.actorColumn, actorPhysicalType: request.actorPhysicalType }
      : {}),
  };
  return prepareCorrelated
    ? prepareCorrelated(query, (probe) => prepare(probe, shape))
    : { kind: "single", statement: prepare(query, shape) };
}

/** Assemble SQL and ordered bind metadata for the caller's parameter space. */
function assembleFragment<
  B extends SqlBackendTypes,
  T extends SqlPhysicalType,
  D extends "postgres" | "sqlite",
>(
  prepared: PreparedComposition<B>,
  request: ResolvedCompositionRequest<T>,
  dialect: D,
  limits: B["capabilities"]["limits"],
): SqlFragment<T, D, B["value"], B["component"]> {
  const { kind, column, physicalType, startParameter } = request;
  if (prepared.kind === "empty") {
    const cast =
      dialect === "postgres"
        ? physicalType === "timestamptz:s" || physicalType === "timestamptz:ms"
          ? "timestamptz"
          : physicalType
        : physicalType === "text"
          ? "TEXT"
          : "INTEGER";
    return {
      sql:
        kind === "exists"
          ? "FALSE"
          : dialect === "postgres"
            ? `SELECT NULL::${cast} AS ${column} WHERE FALSE`
            : `SELECT CAST(NULL AS ${cast}) AS ${column} WHERE FALSE`,
      // The SQL remains composable for host queries. Direct consumers can
      // evaluate a statically empty projection without opening a cursor.
      [Symbol.for("verdict.staticEmpty")]: true,
      parameters: [],
      parameterOrigins: [],
      startParameter,
      nextParameter: startParameter,
      physicalType,
      dialect,
    };
  }

  const statements =
    prepared.kind === "single" ? [prepared.statement] : [prepared.allow, prepared.deny];
  const parameters = statements.flatMap((statement) => statement.parameters);
  const nextParameter = startParameter + parameters.length;
  verifyParameterLimit(nextParameter - 1, limits.maxParameters);
  const offset = startParameter - 1;
  const render = ({ executable }: PreparedSql<B>, shift: number) =>
    shift === 0 ? executable.sql : shiftParameters(executable.sql, dialect, shift);
  let sql =
    prepared.kind === "single"
      ? render(prepared.statement, offset)
      : `EXISTS (SELECT 1 WHERE ${render(prepared.allow, offset)} AND NOT ${render(prepared.deny, offset + prepared.allow.parameters.length)})`;
  if (kind === "enumerate" && column !== '"value"')
    sql = `SELECT "value" AS ${column} FROM (${sql}) AS verdict_values`;
  if (new TextEncoder().encode(sql).length > limits.maxSqlBytes)
    throw new EngineError("unsupported_evaluation", "SQL exceeds the SQL byte limit", {
      code: "sql-length-limit-exceeded",
    });
  return {
    sql,
    parameters,
    startParameter,
    nextParameter,
    physicalType,
    dialect,
    parameterOrigins: structuredClone(
      statements.flatMap((statement) => statement.executable.parameters),
    ),
  };
}

/** Reject a caller offset or final bind index outside the backend's parameter space. */
function verifyParameterLimit(lastParameter: number, maxParameters: number): void {
  if (lastParameter > maxParameters)
    throw new EngineError("unsupported_evaluation", "SQL exceeds the parameter limit", {
      code: "parameter-limit-exceeded",
    });
}

/** Prove absence only when every possible allow head fixes a different action. */
function actionMayBeAllowed(
  policy: ClauseProgram,
  query: Query,
  options: SqlCompositionOptions | undefined,
): boolean {
  const action = query.terms[1];
  if (action.kind !== "constant" || typeof action.value !== "string") return true;
  if (
    options?.contextFacts?.some(
      (fact) =>
        fact.name === "allow" &&
        fact.terms.length === 3 &&
        fact.terms[1].kind === "constant" &&
        fact.terms[1].value === action.value,
    )
  )
    return true;
  const allow = policy.definitions.find(({ name, arity }) => name === "allow" && arity === 3);
  return (
    allow?.clauses.some(({ head }) => {
      const term = head.terms[1];
      return term.kind !== "constant" || term.value === action.value;
    }) ?? false
  );
}

/** Resolve allowed SQL types for the selected logical type and dialect. */
function compatible(type: TermType, physical: SqlPhysicalType, dialect: string): boolean {
  if (
    !["text", "uuid", "integer", "bigint", "boolean", "timestamptz:s", "timestamptz:ms"].includes(
      physical,
    )
  )
    return false;
  if (
    dialect === "sqlite" &&
    (physical === "uuid" ||
      physical === "bigint" ||
      physical === "timestamptz:s" ||
      physical === "timestamptz:ms")
  )
    return false;
  if (type.kind === "any") return true;
  if (type.kind === "identity" || type.valueType === "string")
    return physical === "text" || physical === "uuid";
  if (type.valueType === "number")
    return (
      physical === "integer" ||
      physical === "bigint" ||
      physical === "timestamptz:s" ||
      physical === "timestamptz:ms"
    );
  return physical === "boolean";
}

/** Supply the logical slot type. Specialization and rendering never depend on this value. */
function representative(type: GroundType): GroundTerm {
  if (type.kind === "identity") return { kind: "identity", type: type.type, id: "verdict_outer" };
  return {
    kind: "constant",
    value: type.valueType === "string" ? "" : type.valueType === "number" ? 0 : false,
  };
}

/** Traverse renderer-owned SQL tokens. Quoted text, identifiers, and comments are opaque. */
function shiftParameters(sql: string, dialect: string, offset: number): string {
  const tokens = /'(?:''|[^'])*'|"(?:""|[^"])*"|--[^\n]*|\/\*[\s\S]*?\*\/|([$?])(\d+)/g;
  const marker = dialect === "postgres" ? "$" : "?";
  return sql.replace(tokens, (token, prefix: string | undefined, index: string | undefined) =>
    prefix === marker ? prefix + (Number(index) + offset) : token,
  );
}

/** Use a FROM-free capture so a caller's alias can coincide with aliases inside the fragment. */
export function sqlOuterColumn(): string {
  return '(SELECT "value" FROM "verdict_outer_column")';
}
