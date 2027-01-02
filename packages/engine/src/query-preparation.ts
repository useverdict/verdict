import type { Condition, ContextModes, Rule } from "./index.js";
import type { Optimization } from "./planning/invariant.js";
import { contextShape, invariantContexts } from "./planning/invariant.js";
import { specialize, specializeSource } from "./planning/query.js";
import type { ClauseProgram, Immutable, PredicateKey, Diagnostic } from "./planning/query-types.js";
import type { SqlPreparationStages, SqlRuntimeInput } from "./planning/execution/execute.js";
import type { ProgramDefinition, Query, EvaluationOptions, RuntimeOptions, Fact } from "./index.js";
import type {
  RuntimeDependencies,
  SqlBackendTypes,
  SqliteBackendTypes,
  ParameterReference,
  OutputMapping,
} from "./planning/contracts.js";
import { compileProgram } from "./planning/query.js";

import { createSqlPreparationStages, isFailure } from "./planning/execution/execute.js";
import { runtimeDependencies } from "./evaluation/runtime-dependencies.js";
import {
  captureEvaluationInput,
  contextCapabilities,
  requireBoundQuery,
  captureProgram,
} from "./evaluation/program-operations.js";
import { validateProgramDefinition } from "./static-facts.js";
import { createCheckPreparation } from "./planning/execution/result-paths.js";
import { EngineError } from "./errors.js";

/** Request inputs shared by executing callers and SQL inspection. */
export type CompilationOptions = EvaluationOptions & {
  readonly result?: "check" | "bindings";
  /** Positions whose ground terms declare parameter types without selecting literal branches. */
  readonly parameterizedPositions?: readonly number[];
};

/** SQL inspection retains effective inputs and backend capabilities without execution handles. */
export type SqlCompilation<B extends SqlBackendTypes = SqliteBackendTypes> = {
  readonly optimizations?: readonly Optimization[];
  readonly target: B["capabilities"];
  readonly invocation: Query;
  readonly result: "check" | "bindings";
  readonly statements: readonly {
    readonly sql: string;
    readonly parameters: readonly B["value"][];
    readonly parameterOrigins: readonly ParameterReference<B["component"]>[];
  }[];
  readonly output: OutputMapping<B["columns"]>;
  readonly diagnostics: readonly Diagnostic[];
};

/** Policy-owned preparation and request capture, with no executor dependency. */
export type ProgramPreparation<B extends SqlBackendTypes = SqliteBackendTypes> = {
  readonly definition: ProgramDefinition;
  readonly policy: ClauseProgram;
  readonly runtimeConstants?: readonly string[];
  readonly runtimeDependencies: (query: Query) => readonly string[];
  readonly stages: SqlPreparationStages<B>;
  readonly capture: (
    query: Query,
    request: EvaluationOptions | undefined,
    getCapabilities: () => B["capabilities"],
  ) => {
    input: Pick<SqlRuntimeInput<B>, "policy" | "query" | "capabilities">;
    query: Query;
    facts: readonly Immutable<Fact>[];
  };
};

/** Concrete query inspection over the selected backend's production preparation. */
export type QueryCompiler<B extends SqlBackendTypes = SqliteBackendTypes> = {
  readonly runtimeDependencies: (query: Query) => readonly string[];
  readonly sourceDependencies: (query: Query) => readonly PredicateKey[];
  readonly compile: (query: Query, options?: CompilationOptions) => SqlCompilation<B>;
  readonly auditInvariant: (id: string, options?: EvaluationOptions) => SqlCompilation<B>;
};

/**
 * Capture a policy and assemble its preparation stages once for both inspection and execution.
 * @param definition Complete policy rules; callers replace the assembly when policy changes.
 * @param producers Matching backend lowering, encoding, and identity computations.
 * @param options Policy-scoped retention options.
 * @param requestCapabilities Backend-specific request capability normalization.
 * @returns Shared policy, stages, and executor-independent request capture.
 */
export function createProgramPreparation<B extends SqlBackendTypes>(
  definition: ProgramDefinition,
  producers: Omit<RuntimeDependencies<B>, "adapter" | "specialize" | "compileProgram">,
  options?: RuntimeOptions,
  requestCapabilities: (
    capabilities: B["capabilities"],
    facts: ReturnType<typeof captureEvaluationInput>["facts"],
  ) => B["capabilities"] = contextCapabilities,
): ProgramPreparation<B> {
  validateProgramDefinition(definition);
  const policy = captureProgram(
    compileProgram({ rules: definition.rules, programId: definition.key ?? "public" }),
  );
  const runtimeConstants =
    definition.runtimeConstants && Object.freeze([...definition.runtimeConstants]);
  const requiredInputs = (query: Query) => runtimeDependencies(policy, query);
  const stages = createSqlPreparationStages<B>(
    { ...producers, compileProgram, specialize },
    options,
  );
  return {
    definition,
    policy,
    runtimeConstants,
    runtimeDependencies: requiredInputs,
    stages,
    capture(
      query: Query,
      request: EvaluationOptions | undefined,
      getCapabilities: () => B["capabilities"],
    ) {
      const captured = captureEvaluationInput(
        query,
        request,
        policy,
        requiredInputs,
        runtimeConstants,
      );
      const capabilities = requestCapabilities(getCapabilities(), captured.facts);
      return {
        input: { policy, query: captured.query, capabilities },
        query: captured.query,
        facts: capabilities.contextFacts ?? [],
      };
    },
  };
}

/**
 * Compose database-free inspection over production preparation stages.
 * @param preparation Policy-scoped assembly shared with runtime callers.
 * @param getCapabilities Live or static snapshot provider; discovery must complete outside preparation.
 * @returns Concrete-input compilation, with failures preserving engine classifications.
 */
export function createQueryCompiler<B extends SqlBackendTypes>(
  preparation: ProgramPreparation<B>,
  getCapabilities: () => B["capabilities"],
  prepare?: (definition: ProgramDefinition) => ProgramPreparation<B>,
): QueryCompiler<B> {
  const check = createCheckPreparation(preparation.stages);
  return {
    runtimeDependencies: preparation.runtimeDependencies,
    auditInvariant(id, options) {
      if (!prepare) throw new Error("Invariant audits require a database compiler");
      const definition = preparation.definition;
      const items = definition.dataInvariants?.filter((a) => a.source.id === id);
      if (!id || !items?.length) throw new Error("Unknown data invariant " + id);
      const contexts = invariantContexts(definition, items);
      if (
        !contexts.length &&
        (options?.contextFacts?.length || Object.keys(definition.contextModes ?? {}).length)
      )
        throw new Error("Table-only invariant audit requires empty context");
      const modes = Object.fromEntries(
        contexts.map((d) => [d.predicate + "/" + d.terms.length, "present"]),
      ) as ContextModes;
      if (
        contexts.some((d) => {
          const mode =
            definition.contextModes?.[d.predicate + "/" + d.terms.length] ??
            definition.contextModes?.[d.predicate];
          return mode === "absent" || (definition.templateOnly && mode !== "present");
        })
      )
        throw new Error("Context-dependent invariant requires contextFacts for audit");
      contextShape(
        { ...definition, contextDeclarations: contexts, contextModes: modes },
        options?.contextFacts ?? [],
      );
      const inverse: Record<string, string> = {
        eq: "neq",
        neq: "eq",
        lt: "gte",
        lte: "gt",
        gt: "lte",
        gte: "lt",
      };
      const rules: Rule[] = items.map((item) => {
        const conditions: Condition[] = item.premise.map(({ predicate, negated }) =>
          negated
            ? { kind: "not", condition: { kind: "predicate", predicate } }
            : { kind: "predicate", predicate },
        );
        for (const predicate of item.conclusion) {
          if (item.negative) conditions.push({ kind: "predicate", predicate });
          else if (inverse[predicate.name])
            conditions.push({
              kind: "predicate",
              predicate: { ...predicate, name: inverse[predicate.name] },
            });
          else conditions.push({ kind: "not", condition: { kind: "predicate", predicate } });
        }
        return {
          head: { name: "vd_audit", terms: [{ kind: "constant", value: 1 }] },
          body: { kind: "and", conditions },
        };
      });
      const audit = prepare({ ...definition, rules, dataInvariants: [], audit: true });
      return createQueryCompiler(audit, getCapabilities).compile(
        { name: "vd_audit", terms: [{ kind: "variable", name: "v0" }] },
        options,
      );
    },
    sourceDependencies(query) {
      const selected = specializeSource(preparation.policy, { query, result: "bindings" });
      if (selected.kind !== "ok")
        throw EngineError.fromFailure({ ...selected, diagnostics: selected.diagnostics ?? [] });
      return (selected.plan.clauses?.order ?? []).map(({ name, arity }) => ({ name, arity }));
    },
    compile(query: Query, options?: CompilationOptions): SqlCompilation<B> {
      const result = options?.result ?? "bindings";
      if (result === "check") requireBoundQuery(query);
      const captured = preparation.capture(query, options, getCapabilities);
      const input = { ...captured.input, parameterizedPositions: options?.parameterizedPositions };
      const prepared =
        result === "check" && options?.distinctLimit === undefined
          ? check(input)
          : preparation.stages.prepare({
              ...input,
              result,
              distinctLimit: options?.distinctLimit,
            });
      if (isFailure(prepared)) throw EngineError.fromFailure(prepared);
      return {
        ...(prepared.executable.optimizations?.length && {
          optimizations: structuredClone(prepared.executable.optimizations),
        }),
        target: structuredClone(captured.input.capabilities),
        invocation: captured.query,
        result,
        statements: [
          {
            sql: prepared.executable.sql,
            parameters: prepared.parameters,
            parameterOrigins: structuredClone(prepared.executable.parameters),
          },
        ],
        output: structuredClone(prepared.executable.output),
        diagnostics: structuredClone(prepared.executable.diagnostics),
      };
    },
  };
}

/** @deprecated Use ProgramPreparation instead. */
export type PolicyPreparation<B extends SqlBackendTypes = SqliteBackendTypes> =
  ProgramPreparation<B>;

/** @deprecated Use createProgramPreparation instead. */
export const createPolicyPreparation: typeof createProgramPreparation = createProgramPreparation;
