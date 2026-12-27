import {
  mappedContextAffinities,
  sqlitePredicateKey,
} from "./relational-ir/sqlite-mapped-context.js";
import { sqlitePreparationBackend } from "../store/sqlite-preparation.js";
import { selectMaintainedClosures } from "./relational-ir/maintained-closure.js";
import type { RelationalPlan } from "./relational-ir/types.js";
import { REACHABILITY_RENDERER_VERSION } from "./relational-ir/sqlite-reachability.js";
import { REACHABILITY_OPERATOR_VERSION } from "./relational-ir/reachability.js";
import type { AuthorizationReachabilityStrategy } from "./relational-ir/types.js";
import {
  compilerStage,
  skippedCompilerStage,
  hasSelectedLoweringObserver,
  withSqliteRenderAttempt,
  publishSelectedLoweringArtifacts,
  type PhysicalSelectionObservation,
} from "./compiler-stages.js";
import { verifyForLowering } from "./goal-ir/specialize.js";
import type { SemanticPlan } from "./goal-ir/types.js";
import type { DeriveSqlCacheIdentity, SqlLowering, Strategy, Executable } from "./contracts.js";
import {
  lowerRelational,
  lowerAnalyzedRelational,
  createRelationalRewriteAnalysis,
  type EnumerationMode,
} from "./relational-ir/lower.js";
import { verifyRelational } from "./relational-ir/verify.js";
import { renderSqlite, RelationalFailure, type RenderedSqlite } from "./relational-ir/sqlite.js";
import { decode, createProofDecode } from "./relational-ir/decode.js";
import type { SqliteLoweringOptions } from "./relational-ir/sqlite-options.js";

/** Configures one relational candidate without creating an engine, store, cache, or executor. */
export function createRelationalLowering(
  mode: "B0" = "B0",
  options: {
    readonly enumeration?: EnumerationMode;
    readonly maintainedClosure?: "persisted-witness-v1";
    readonly authorizationReachability?: AuthorizationReachabilityStrategy;
    readonly sqlite?: SqliteLoweringOptions;
    /** Checks compiler-owned plan invariants in development/test compositions. Defaults to false. */
    readonly verifyPlan?: boolean;
    readonly rendering?: { readonly render: typeof renderSqlite; readonly identity: string };
  } = {},
): {
  backend: typeof sqlitePreparationBackend;
  lower: SqlLowering;
  deriveSqlCacheIdentity: DeriveSqlCacheIdentity;
} {
  const reachability = options.authorizationReachability ?? "baseline";
  const selectsReachability = (plan: SemanticPlan) =>
    reachability !== "baseline" && (plan.result.kind === "check" || plan.result.kind === "proof");
  const enumerationFor = (plan: SemanticPlan): EnumerationMode | undefined =>
    selectsReachability(plan) ? "typed-set" : options.enumeration;
  const makeStrategy = (reachability: boolean): Strategy => ({
    candidate: mode,
    renderer:
      (options.maintainedClosure
        ? "persisted-witness-v1/pre-demand-source-filter-v2/proof-stream-v1/proof-jsonb-v1/"
        : "") +
      (reachability ? `${REACHABILITY_RENDERER_VERSION}/` : "") +
      (options.rendering ? `${options.rendering.identity}/` : "") +
      (!reachability && options.enumeration === "public-bag"
        ? "relational-sqlite-v33-integer-comparisons-public-bag-v1"
        : "relational-sqlite-v33-integer-comparisons"),
    recursion: `tagged-scc-union-cte-v1/authorization-${reachability ? options.authorizationReachability : "baseline"}/${REACHABILITY_OPERATOR_VERSION}`,
    rewrites: [
      "factor-common-relation-probe-v3",
      "factor-common-literal-body-v6",
      "factor-proof-body-v2",
      "flatten-policy-implication-v1",
      "shared-compound-materialization-v1",
      "redundant-predicate-elimination-v1",
      ...(options.sqlite?.inlinePolicyLiterals !== false ? ["inline-policy-literals-v1"] : []),
      ...(options.sqlite?.policyLiteralParameterReuse !== false
        ? ["policy-literal-parameter-reuse-v1"]
        : []),
      ...(options.sqlite?.unaryFusion !== false ? ["unary-sql-fusion-v2"] : []),
    ],
    applications: [],
    rejectedGuards: [],
  });
  const baselineStrategy = makeStrategy(false);
  const reachabilityStrategy = makeStrategy(true);
  const strategyFor = (
    plan: SemanticPlan,
    capabilities: import("./contracts.js").StoreCapabilities,
  ): Strategy => {
    const strategy = selectsReachability(plan) ? reachabilityStrategy : baselineStrategy;
    // Context values are rebound, but their storage classes determine the emitted casts.
    const affinities = mappedContextAffinities(capabilities);
    const baseRenderer = affinities?.byPredicate.size
      ? `${strategy.renderer}/mapped-context-affinity-v1/${affinities.key}`
      : strategy.renderer;
    // Composition validation depends on whether context positions may hold identities.
    const identityShape =
      capabilities.composition && capabilities.contextFacts?.length
        ? JSON.stringify(
            capabilities.contextFacts.map((fact) =>
              fact.terms.map((term) => term.kind === "identity"),
            ),
          )
        : undefined;
    const renderer = identityShape
      ? `${baseRenderer}/context-identity/${identityShape}`
      : baseRenderer;
    return options.maintainedClosure
      ? {
          ...strategy,
          renderer,
          recursion:
            strategy.recursion + "/" + JSON.stringify(capabilities.maintainedClosures ?? []),
        }
      : renderer === strategy.renderer
        ? strategy
        : { ...strategy, renderer };
  };
  const lower: SqlLowering = (plan, capabilities, codec) =>
    compilerStage("lowering", () => lowerPlan(plan, capabilities, codec));
  const lowerPlan: SqlLowering = (plan, capabilities, codec) => {
    const { diagnostics } = compilerStage(
      "lowering.semantic-verification",
      () => verifyForLowering(plan),
      (result) => (result.reused ? "reused" : "ran"),
    );
    if (diagnostics.length)
      return {
        kind: "invalid",
        code: diagnostics[0].code,
        reason: diagnostics[0].reason,
        diagnostics,
      };
    try {
      const rejectedGuards: Strategy["rejectedGuards"][number][] = [];
      const layout = capabilities.layout;
      const openPredicates =
        layout.kind === "split-table"
          ? new Set([
              ...layout.tables.map(({ predicate }) =>
                sqlitePredicateKey(predicate.name, predicate.arity),
              ),
              ...(capabilities.contextFacts ?? []).map((fact) =>
                sqlitePredicateKey(fact.name, fact.terms.length),
              ),
            ])
          : undefined;
      const analysis = createRelationalRewriteAnalysis(
        plan,
        openPredicates &&
          ((predicate) => !openPredicates.has(sqlitePredicateKey(predicate.name, predicate.arity))),
      );
      let relational = compilerStage("lowering.relational", () => {
        try {
          return lowerAnalyzedRelational(
            analysis,
            capabilities.composition ? "typed-set" : enumerationFor(plan),
            selectsReachability(plan) ? reachability : "baseline",
          );
        } catch (error) {
          if (
            !(error instanceof RelationalFailure) ||
            error.kind !== "unsupported" ||
            error.code !== "reachability-projection" ||
            !selectsReachability(plan)
          )
            throw error;
          rejectedGuards.push({
            rewrite: REACHABILITY_OPERATOR_VERSION,
            diagnostic: { code: error.code, reason: error.message, nodeIds: [plan.root] },
          });
          return lowerAnalyzedRelational(
            analysis,
            capabilities.composition ? "typed-set" : enumerationFor(plan),
          );
        }
      });
      const ordinaryRelational = relational;
      if (options.maintainedClosure) {
        const source = plan.authorizationReachability?.source;
        const candidate = source ? lowerRelational(source, enumerationFor(plan)) : relational;
        const selected = selectMaintainedClosures(
          candidate,
          capabilities,
          plan.authorizationReachability,
        );
        if (selected.maintainedClosures) relational = selected;
      }
      const applications = compilerStage("lowering.rewrite-applications", () =>
          rewriteApplications(analysis),
        ),
        errors = options.verifyPlan
          ? compilerStage("lowering.relational-verification", () => verifyRelational(relational))
          : (skippedCompilerStage("lowering.relational-verification"), []);
      if (errors.length)
        return {
          kind: "invalid",
          code: errors[0].code,
          reason: errors[0].reason,
          diagnostics: errors,
        };
      let renderAttempt = 0;
      let selectedPhysical: PhysicalSelectionObservation | undefined;
      const render = () => {
        const operation = () =>
          (options.rendering?.render ?? renderSqlite)(
            relational,
            capabilities,
            codec,
            undefined,
            options.sqlite,
          );
        if (!hasSelectedLoweringObserver()) return operation();
        const observed = withSqliteRenderAttempt(renderAttempt++, operation);
        selectedPhysical = observed.physical;
        return observed.value;
      };
      const rendered = compilerStage("lowering.sqlite-render", () => {
        try {
          const rendered = render();
          if (
            (relational.reachabilitySource || relational.maintainedClosures) &&
            new TextEncoder().encode(rendered.sql).byteLength > capabilities.limits.maxSqlBytes
          )
            throw new RelationalFailure(
              "unsupported",
              "sql-length-limit-exceeded",
              "Reachability exceeds the declared SQL byte limit.",
            );
          return rendered;
        } catch (error) {
          if (
            !(error instanceof RelationalFailure) ||
            error.kind !== "unsupported" ||
            !(relational.reachabilitySource || relational.maintainedClosures) ||
            ![
              "reachability-renderer",
              "parameter-limit",
              "sql-length-limit-exceeded",
              "recursive-cte",
              "nonlinear-recursion",
              "compound-recursion",
              "compound-limit",
            ].includes(error.code)
          )
            throw error;
          rejectedGuards.push({
            rewrite: relational.maintainedClosures
              ? "persisted-witness-v1"
              : REACHABILITY_OPERATOR_VERSION,
            diagnostic: { code: error.code, reason: error.message, nodeIds: [plan.root] },
          });
          relational = relational.maintainedClosures
            ? ordinaryRelational
            : lowerAnalyzedRelational(
                analysis,
                capabilities.composition ? "typed-set" : enumerationFor(plan),
              );
          return render();
        }
      });
      const executable = assembleRelationalExecutable(plan, relational, rendered, {
        ...strategyFor(plan, capabilities),
        applications,
        rejectedGuards,
      });
      if (selectedPhysical)
        publishSelectedLoweringArtifacts({
          semantic: plan,
          relational,
          rendered,
          executable: {
            version: executable.version,
            parameters: executable.parameters,
            output: executable.output,
            trace: executable.trace,
            strategy: executable.strategy,
            diagnostics: executable.diagnostics,
          },
          capabilities,
          renderAttempt: selectedPhysical.renderAttempt,
          physical: selectedPhysical,
          selection: "selected",
        });
      return { kind: "ok", executable };
    } catch (error) {
      if (error instanceof RelationalFailure)
        return { kind: error.kind, code: error.code, reason: error.message, diagnostics: [] };
      throw error;
    }
  };
  const deriveSqlCacheIdentity: DeriveSqlCacheIdentity = (plan, capabilities, codec) => {
    const strategy = strategyFor(plan, capabilities);
    return {
      kind: "ok",
      identity: {
        contractVersion: plan.version,
        producerVersion: plan.producerVersion,
        programId: plan.programId,
        specialization: plan.specialization,
        candidate: strategy.candidate,
        renderer: strategy.renderer,
        recursion: strategy.recursion,
        rewrites: strategy.rewrites,
        result: plan.result,
        capabilityKey: capabilities.key,
        ...(codec ? { encodingKey: codec.key } : {}),
      },
    };
  };
  return { backend: sqlitePreparationBackend, lower, deriveSqlCacheIdentity };
}
const defaultRelationalLowering = createRelationalLowering("B0");
export const lower: SqlLowering = defaultRelationalLowering.lower;
export const deriveSqlCacheIdentity: DeriveSqlCacheIdentity =
  defaultRelationalLowering.deriveSqlCacheIdentity;

/** Reports the same recognized applications for production lowering and split-stage measurements. */
export function relationalRewriteApplications(plan: SemanticPlan): Strategy["applications"] {
  return rewriteApplications(createRelationalRewriteAnalysis(plan));
}

/**
 * Report recognized rewrites for the input plan, before construction-specific filtering.
 * @param analysis Recognition shared with construction when available.
 * @returns Reported rewrite IDs and source nodes in recognition order.
 */
function rewriteApplications(
  analysis: ReturnType<typeof createRelationalRewriteAnalysis>,
): Strategy["applications"] {
  const { implications, relationProbes, literalBodies } = analysis;
  return [
    ...[...implications.keys()].map((definition) => ({
      rewrite: "flatten-policy-implication-v1",
      nodeIds: [definition],
    })),
    ...relationProbes.map((probe) => ({
      rewrite: "factor-common-relation-probe-v3",
      nodeIds: [probe.or.id, ...probe.branches.map((branch) => branch.id)],
    })),
    ...[...literalBodies]
      .filter(([definition]) => !implications.has(definition))
      .flatMap(([, groups]) =>
        groups.map((group) => ({
          rewrite: "factor-common-literal-body-v6",
          nodeIds: group.flatMap((body) => [body.clause.id, ...body.nodes]),
        })),
      ),
  ];
}

/** Bind SQL columns and evidence decoding to the relational plan that produced them. */
export function assembleRelationalExecutable(
  plan: SemanticPlan,
  relational: RelationalPlan,
  rendered: RenderedSqlite,
  strategy: Strategy,
): Executable {
  return {
    version: 1,
    sql: rendered.sql,
    parameters: rendered.parameters,
    output: {
      result: plan.result,
      bindings:
        plan.result.kind === "check"
          ? []
          : plan.result.outputs.map((output, index) => ({
              name: output.name,
              type: output.type,
              source: { kind: "columns", columns: rendered.outputs[index] },
            })),
    },
    trace: relational.checkWithProof
      ? {
          format: "authorization-proof-v1",
          nodes: [{ node: plan.root, ruleIndex: null, columns: { steps: "proof_steps" } }],
        }
      : null,
    strategy,
    diagnostics: [],
    decode: relational.checkWithProof ? createProofDecode(relational.checkWithProof) : decode,
  };
}
