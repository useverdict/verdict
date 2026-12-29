import type { GroundTerm, ProgramDefinition, Query, Term } from "@useverdict/engine";
import { createQueryCompiler, EngineError, isFailure } from "@useverdict/engine/internal";
import type {
  PostgresPhysicalType,
  ClauseProgram,
  SqlCompositionShape,
} from "@useverdict/engine/internal";
import { createPostgresCapabilities, createPostgresPolicyPreparation } from "./preparation.js";
import type { PostgresCompilationOptions } from "./preparation.js";
import type { PostgresCapabilities } from "./backend.js";
import { typeTag } from "./config.js";
import { sqlTypeName } from "./timestamptz.js";

/** One validated SQL expression supplied by a build-time template caller. */
export type PostgresStaticInput = {
  readonly sql: string;
  readonly physical: PostgresPhysicalType;
  readonly qualifier?: string;
};

/** Map of static SQL expressions keyed by bind origin (`query:0`, `query:2`, `runtime:<name>`). */
export type PostgresStaticInputs = Readonly<Record<string, PostgresStaticInput>>;

/** Outer column reference for static correlated or semi-join authorization predicates. */
export type PostgresStaticOuterColumn = {
  readonly reference: string;
  readonly physical: PostgresPhysicalType;
  readonly qualifier?: string;
};

/** A host relation whose key is the resource argument of this call. */
export type PostgresOuterRow = {
  readonly schema: string;
  readonly table: string;
  readonly key: string;
  readonly qualifier: string;
  readonly qualifierSchema?: string;
  readonly type: string;
};

/** Request for build-time static SQL compilation with zero residual Verdict parameters. */
export type PostgresStaticCompileRequest = {
  readonly query: Query;
  /** Query with parameterized/outer positions represented as typed variables for dependency analysis. */
  readonly dependencyQuery: Query;
  readonly mode: "check" | "bindings";
  readonly parameterizedPositions?: readonly number[];
  readonly policyLiterals?: Readonly<Record<number, GroundTerm>>;
  readonly staticInputs: PostgresStaticInputs;
  readonly runtime?: Readonly<Record<string, GroundTerm>>;
  readonly correlated?: boolean;
  readonly outerRow?: PostgresOuterRow;
  readonly outer?: PostgresStaticOuterColumn & { readonly position: number };
  readonly outerActor?: PostgresStaticOuterColumn;
  readonly projection?: { readonly physical: PostgresPhysicalType };
  readonly candidates?: {
    readonly sql: string;
    readonly physical: PostgresPhysicalType;
    readonly qualifier?: string;
  };
};

/** Build-time static PostgreSQL compiler backed by the production planner and renderer. */
export interface PostgresStaticCompiler {
  physicalTypes(dependencyQuery: Query): ReadonlyMap<string, ReadonlySet<PostgresPhysicalType>>;
  compile(request: PostgresStaticCompileRequest): string;
}

/**
 * Prepares a PostgreSQL policy for build-time static SQL generation without opening a connection.
 */
export function createPostgresStaticCompiler(
  definition: ProgramDefinition,
  options: PostgresCompilationOptions,
): PostgresStaticCompiler {
  const baseCapabilities = createPostgresCapabilities(options);
  const preparation = createPostgresPolicyPreparation(definition);
  const queryCompiler = createQueryCompiler(preparation, () => baseCapabilities);
  const contextDeclarations = new Set(
    [...(definition.contextDeclarations ?? []), ...(options.contextDeclarations ?? [])].map(
      ({ predicate, terms }) => `${predicate}/${terms.length}`,
    ),
  );
  const hasMappedAllow = baseCapabilities.sources.some(
    ({ predicate, terms }) => predicate === "allow" && terms.length === 3,
  );

  function checkDependencies(request: PostgresStaticCompileRequest): void {
    const sourceDeps = queryCompiler.sourceDependencies(request.dependencyQuery);
    for (const dep of sourceDeps) {
      const key = `${dep.name}/${dep.arity}`;
      if (contextDeclarations.has(key)) {
        throw new EngineError(
          "invalid_input",
          `SQL generation requires @context relation ${dep.name}/${dep.arity} to be supplied by a table`,
          { code: "unsupported-context" },
        );
      }
    }
    const runtimeDeps = queryCompiler.runtimeDependencies(request.dependencyQuery);
    for (const name of runtimeDeps) {
      if (!request.runtime || !(name in request.runtime)) {
        throw new EngineError("invalid_input", `missing runtime binding $${name}`, {
          code: "missing-runtime-bindings",
        });
      }
    }
  }

  function prepareStatement(
    query: Query,
    request: PostgresStaticCompileRequest,
    shape: SqlCompositionShape | undefined,
    result: "check" | "bindings",
    staticCheckExpression: boolean,
    parameterizedPositions?: readonly number[],
  ): string {
    const staticKey = JSON.stringify([
      baseCapabilities.key,
      shape ?? null,
      staticCheckExpression,
      request.staticInputs,
      request.outerRow ?? null,
      request.policyLiterals ?? null,
    ]);
    const capabilities: PostgresCapabilities = {
      ...baseCapabilities,
      ...(shape ? { composition: shape } : {}),
      staticInputs: request.staticInputs,
      outerRow: request.outerRow,
      staticPolicyLiterals: request.policyLiterals,
      staticCheckExpression,
      key: staticKey,
    };
    const captured = preparation.capture(
      query,
      request.runtime && Object.keys(request.runtime).length > 0
        ? { runtimeBindings: request.runtime }
        : undefined,
      () => capabilities,
    );
    const prepared = preparation.stages.prepare({
      ...captured.input,
      result,
      ...(parameterizedPositions?.length ? { parameterizedPositions } : {}),
    });
    if (isFailure(prepared)) throw EngineError.fromFailure(prepared);
    return prepared.executable.sql;
  }

  function isRecursive(
    query: Query,
    request: PostgresStaticCompileRequest,
    physical: PostgresPhysicalType,
  ): boolean {
    const shape: SqlCompositionShape = { kind: "enumerate", physicalType: physical };
    const capabilities: PostgresCapabilities = {
      ...baseCapabilities,
      composition: shape,
      staticInputs: request.staticInputs,
      staticPolicyLiterals: request.policyLiterals,
      key: JSON.stringify([baseCapabilities.key, shape, "static-check"]),
    };
    const captured = preparation.capture(
      query,
      request.runtime && Object.keys(request.runtime).length > 0
        ? { runtimeBindings: request.runtime }
        : undefined,
      () => capabilities,
    );
    const context = preparation.stages.context({ ...captured.input, result: "bindings" });
    if (isFailure(context)) throw EngineError.fromFailure(context);
    const semantic = preparation.stages.semantic(context);
    if (isFailure(semantic)) {
      if (semantic.code === "unbound-output") return true;
      throw EngineError.fromFailure(semantic);
    }
    return !!semantic.plan.clauses?.recursive.size;
  }

  function compileCorrelatedDecision(
    query: Query,
    request: PostgresStaticCompileRequest,
    shape: SqlCompositionShape,
    parameterizedPositions?: readonly number[],
  ): string {
    if (query.name !== "authorize") {
      return prepareStatement(query, request, shape, "check", false, parameterizedPositions);
    }
    const allow = prepareStatement(
      { name: "allow", terms: query.terms },
      request,
      shape,
      "check",
      false,
      parameterizedPositions,
    );
    if (allow === "FALSE") return "FALSE";
    const deny = prepareStatement(
      { name: "deny", terms: query.terms },
      request,
      shape,
      "check",
      false,
      parameterizedPositions,
    );
    if (deny === "FALSE") return allow;
    return `EXISTS (SELECT 1 WHERE (${allow}) AND NOT (${deny}))`;
  }

  function compile(request: PostgresStaticCompileRequest): string {
    checkDependencies(request);

    if (
      (request.query.name === "authorize" || request.query.name === "allow") &&
      !hasMappedAllow &&
      !request.projection &&
      !actionMayBeAllowed(preparation.policy, request.query)
    ) {
      return emptyStaticSql(request);
    }

    if (request.candidates) {
      const alias = candidateAlias(request);
      const reference = `"${alias}"."value"`;
      const candidateOuter: PostgresStaticOuterColumn & { readonly position: number } = {
        position: 2,
        reference,
        physical: request.candidates.physical,
        qualifier: alias,
      };
      const predicateSql = compile({
        ...request,
        candidates: undefined,
        projection: undefined,
        outer: candidateOuter,
        staticInputs: {
          ...request.staticInputs,
          "query:2": {
            sql: reference,
            physical: request.candidates.physical,
            qualifier: alias,
          },
        },
      });
      if (predicateSql === "FALSE") {
        return `SELECT NULL::${sqlTypeName(request.candidates.physical)} AS "value" WHERE FALSE`;
      }
      return `SELECT DISTINCT ${reference} AS "value" FROM unnest(${request.candidates.sql}) AS "${alias}"("value") WHERE ${reference} IS NOT NULL AND (${predicateSql})`;
    }

    if (request.projection) {
      const shape: SqlCompositionShape = {
        kind: "enumerate",
        physicalType: request.projection.physical,
      };
      return prepareStatement(
        request.query,
        request,
        shape,
        "bindings",
        false,
        request.parameterizedPositions,
      );
    }

    if (request.outer) {
      const { outer, outerActor } = request;
      if (outerActor) {
        const terms = request.query.terms.slice();
        const paramPositions = new Set(request.parameterizedPositions ?? []);
        terms[0] = sampleFromTerm(terms[0]);
        terms[outer.position] = sampleFromTerm(terms[outer.position]);
        paramPositions.add(0);
        paramPositions.add(outer.position);
        const shape: SqlCompositionShape = {
          kind: "exists",
          strategy: "correlated",
          physicalType: outer.physical,
          position: outer.position,
          column: outer.reference,
          actorColumn: outerActor.reference,
          actorPhysicalType: outerActor.physical,
        };
        return compileCorrelatedDecision({ ...request.query, terms }, request, shape, [
          ...paramPositions,
        ]);
      }

      const recursive = isRecursive(request.query, request, outer.physical);
      if (
        !recursive &&
        !request.correlated &&
        !request.outerRow &&
        !request.query.terms.some((term, i) => i !== outer.position && term.kind === "variable")
      ) {
        const shape: SqlCompositionShape = {
          kind: "exists",
          strategy: "semi-join",
          physicalType: outer.physical,
          position: outer.position,
          column: outer.reference,
        };
        return prepareStatement(
          request.query,
          request,
          shape,
          "bindings",
          false,
          request.parameterizedPositions,
        );
      }

      const terms = request.query.terms.slice();
      const paramPositions = new Set(request.parameterizedPositions ?? []);
      terms[outer.position] = sampleFromTerm(terms[outer.position]);
      paramPositions.add(outer.position);
      const shape: SqlCompositionShape = {
        kind: "exists",
        strategy: "correlated",
        physicalType: outer.physical,
        position: outer.position,
        column: outer.reference,
      };
      return compileCorrelatedDecision({ ...request.query, terms }, request, shape, [
        ...paramPositions,
      ]);
    }

    return prepareStatement(
      request.query,
      request,
      undefined,
      "check",
      true,
      request.parameterizedPositions,
    );
  }

  return {
    physicalTypes(dependencyQuery: Query): ReadonlyMap<string, ReadonlySet<PostgresPhysicalType>> {
      const deps = queryCompiler.sourceDependencies(dependencyQuery);
      const reachable = new Set(deps.map(({ name, arity }) => `${name}/${arity}`));
      const types = new Map<string, Set<PostgresPhysicalType>>();
      for (const source of baseCapabilities.sources) {
        if (!reachable.has(`${source.predicate}/${source.terms.length}`)) continue;
        for (const term of source.terms) {
          const tag = typeTag(term.type);
          let set = types.get(tag);
          if (!set) {
            set = new Set();
            types.set(tag, set);
          }
          set.add(term.physicalType);
        }
      }
      return types;
    },
    compile,
  };
}

function emptyStaticSql(request: PostgresStaticCompileRequest): string {
  const physical = request.projection?.physical ?? request.candidates?.physical;
  if (physical) {
    return `SELECT NULL::${sqlTypeName(physical)} AS "value" WHERE FALSE`;
  }
  return "FALSE";
}

/**
 * Allocates an `unnest` alias for `filter_ids` candidates that is disjoint from every
 * host-supplied qualifier (`outer`, `outerActor`, and `staticInputs`), so the candidate
 * wrapper cannot shadow an outer relation referenced by the compiled predicate.
 */
function candidateAlias(request: PostgresStaticCompileRequest): string {
  const taken = new Set<string>();
  if (request.outer?.qualifier) taken.add(request.outer.qualifier);
  if (request.outerActor?.qualifier) taken.add(request.outerActor.qualifier);
  for (const input of Object.values(request.staticInputs ?? {})) {
    if (input.qualifier) taken.add(input.qualifier);
  }
  if (!taken.has("verdict_candidate")) return "verdict_candidate";
  let suffix = 0;
  while (taken.has(`verdict_candidate_${suffix}`)) suffix++;
  return `verdict_candidate_${suffix}`;
}

function actionMayBeAllowed(policy: ClauseProgram, query: Query): boolean {
  const action = query.terms[1];
  if (action.kind !== "constant" || typeof action.value !== "string") return true;
  const allow = policy.definitions.find(({ name, arity }) => name === "allow" && arity === 3);
  return (
    allow?.clauses.some(({ head }) => {
      const term = head.terms[1];
      return term.kind !== "constant" || term.value === action.value;
    }) ?? false
  );
}

function sampleFromTerm(term: Term): GroundTerm {
  if (term.kind === "identity" || term.kind === "constant") return term;
  const qualifier = term.kind === "variable" ? term.qualifier : undefined;
  if (qualifier === "int" || qualifier === "integer") return { kind: "constant", value: 0 };
  if (qualifier === "boolean" || qualifier === "bool") return { kind: "constant", value: false };
  if (qualifier === "string" || qualifier === "str") return { kind: "constant", value: "" };
  if (qualifier) return { kind: "identity", type: qualifier, id: "verdict_static" };
  return { kind: "constant", value: "" };
}
