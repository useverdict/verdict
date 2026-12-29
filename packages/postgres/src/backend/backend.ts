import type { ContextDeclaration, GroundTerm } from "@useverdict/engine";
import { encodeContextArray, declaredContextTags } from "./context-array.js";
import {
  createProofEvidenceDecode,
  lowerRelational,
  selectRootInlineDefinition,
  inlineRootDefinition,
  verifyRelational,
} from "@useverdict/engine/internal";
import type { PostgresPhysicalType, SemanticPlan } from "@useverdict/engine/internal";
import type {
  BackendCapabilities,
  Decode,
  Executable,
  Failure,
  SqlBackend,
  SqlCacheIdentity,
  SqlLowering,
  Strategy,
} from "@useverdict/engine/internal";
import { normalizeBindingRows } from "@useverdict/engine/internal";
import type { Bindings } from "@useverdict/engine";
import { PostgresBackendError } from "./config.js";
import type { PostgresFactSource } from "./config.js";
import { decodeTerm, encodeTermValue, PostgresRenderer } from "./sql.js";
import type { TermSql } from "./sql.js";
import { renderComparisonValidation } from "./comparison-validation.js";
import { describeMappedProofDomain, prepareMappedProofDomain } from "./proof-domain.js";
import { renderMappedProofPath } from "./proof-path.js";
import { renderProof } from "./proof.js";
import { physicalValue, textValue, uuidFromText } from "./columns.js";
import { isTimestampStorage, sqlTypeName, timestampBound } from "./timestamptz.js";
import { bindUuidParameters, compactUnusedParameters, uuidParameterValue } from "./uuid.js";
import { splitStorageVariants } from "./storage-variants.js";
import { pruneDeadProjections } from "./projection-pruning.js";
import { renderBoundMembership } from "./bound-membership.js";
import { renderArm, ruleProvenanceStep } from "./provenance.js";
import type { ProvenanceStep } from "./provenance.js";
import type { Operator } from "@useverdict/engine/internal";
import { finalizeExists } from "./composition-ctes.js";
import { pruneEmptyRelations } from "./empty-relations.js";
import { renderMappedForwarding } from "./mapped-forwarding.js";
import { renderMappedReachability } from "./mapped-reachability.js";
import { renderMappedJoins } from "./mapped-joins.js";
import { renderMappedCollection } from "./mapped-collection.js";

/** Immutable catalog and PostgreSQL's statement legality limits. */
export type PostgresCapabilities = BackendCapabilities & {
  readonly sources: readonly PostgresFactSource[];
  readonly contextDeclarations?: readonly ContextDeclaration[];
  readonly defensiveCollation?: boolean;
  readonly useSearchPath?: boolean;
  readonly sqlComments?: boolean;
  readonly maxStorageVariants?: number;
  readonly contextUuidTags?: readonly string[];
  readonly staticInputs?: Readonly<
    Record<
      string,
      {
        readonly sql: string;
        readonly physical: PostgresPhysicalType;
        readonly qualifier?: string;
      }
    >
  >;
  readonly staticPolicyLiterals?: Readonly<Record<number, GroundTerm>>;
  readonly outerRow?: import("./static.js").PostgresOuterRow;
  readonly staticCheckExpression?: boolean;
};
/** Native PostgreSQL transport requires no identity registry or row codec. */
export type PostgresBackendTypes = {
  readonly capabilities: PostgresCapabilities;
  readonly encoding: null;
  readonly component: "text" | "uuid";
  readonly columns: TermSql;
  readonly value: string | null;
};

const utf8 = new TextEncoder();

const strategy: Strategy = {
  candidate: "postgres-relational-v2",
  renderer: "postgres-native-columns-v22-outer-row",
  recursion: "postgres-scc-transitivity-reachability-v3",
  rewrites: [
    "implication-flattening",
    "acyclic-proof",
    "literal-inlining",
    "unary-fusion",
    "literal-values",
    "root-inline",
    "native-restrictions",
    "native-uuid-binds",
    "timestamptz-lowering",
    "storage-variants",
    "projection-pruning",
    "bound-membership",
    "empty-relations",
    "precomputed-empty-check",
    "presence-only-rendering",
    "live-composition-ctes",
    "mapped-tuple-forwarding",
    "mapped-joins",
    "mapped-text-reachability",
    "mapped-collection-reachability",
  ],
  applications: [],
  rejectedGuards: [],
};

/** Backend-owned operand validation and physical text/UUID encoding for shared binding. */
export const postgresBackend: SqlBackend<PostgresBackendTypes> = {
  encodeContextArray,
  prepareEncoding() {
    return null;
  },
  encodingKey: () => undefined,
  encodeComponent(term, component) {
    const encoded = encodeTermValue(term);
    return {
      kind: "ok",
      value: component === "uuid" ? uuidParameterValue(encoded) : encoded,
    };
  },
};

/** Derive the same identity declared by the native PostgreSQL executable producer. */
export function postgresSqlIdentity(
  plan: SemanticPlan,
  capabilities: PostgresCapabilities,
): { kind: "ok"; identity: SqlCacheIdentity } {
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
    },
  };
}

/** Lower shared relational operators into a native PostgreSQL executable and decoder. */
export const lowerPostgres: SqlLowering<PostgresBackendTypes> = (semantic, capabilities) => {
  try {
    const reachabilityStrategy =
      capabilities.composition?.kind === "exists" && capabilities.composition.traversal === "actor"
        ? "actor-first-v1"
        : "resource-first-v1";
    const originalPlan = lowerRelational(
      semantic,
      semantic.result.kind === "bindings" && !capabilities.composition ? "public-bag" : "typed-set",
      reachabilityStrategy,
    );
    const diagnostics = verifyRelational(originalPlan);
    if (diagnostics.length)
      return {
        kind: "invalid",
        code: "invalid-plan",
        reason: diagnostics.map((d) => d.reason).join("; "),
        diagnostics,
      };
    const emptyPruned = pruneEmptyRelations(
      originalPlan,
      capabilities.sources,
      capabilities.contextFacts,
      capabilities.contextDeclarations,
    );
    const variantSplit = splitStorageVariants(
      emptyPruned,
      capabilities.sources,
      capabilities.contextFacts,
      capabilities.contextDeclarations,
      capabilities.maxStorageVariants ?? 64,
      new Set(capabilities.contextUuidTags ?? []),
      capabilities.staticInputs,
    );
    const plan = pruneDeadProjections(variantSplit);
    if (plan !== originalPlan) {
      const rewriteDiagnostics = verifyRelational(plan);
      if (rewriteDiagnostics.length)
        return {
          kind: "invalid",
          code: "invalid-plan",
          reason: rewriteDiagnostics.map((d) => d.reason).join("; "),
          diagnostics: rewriteDiagnostics,
        };
    }
    const composition = capabilities.composition;
    const isStatic = capabilities.staticInputs !== undefined;
    const renderer = new PostgresRenderer(
      plan,
      capabilities.sources,
      capabilities.contextFacts,
      composition,
      capabilities.contextDeclarations,
      {
        defensiveCollation: capabilities.defensiveCollation,
        contextUuidTags: capabilities.contextUuidTags,
        staticInputs: capabilities.staticInputs,
        outerRow: capabilities.outerRow,
        staticPolicyLiterals: capabilities.staticPolicyLiterals,
      },
    );
    if (composition) {
      const output = { result: semantic.result, bindings: [] };
      const ctePrefix = () =>
        renderer.ctes.length ? `WITH RECURSIVE ${renderer.ctes.join(", ")} ` : "";
      let sql: string;
      let parameters = renderer.parameters as readonly (typeof renderer.parameters)[number][];
      if (composition.kind === "exists" && composition.strategy !== "semi-join") {
        if (plan.root.kind === "empty") sql = "FALSE";
        else {
          const distributed =
            plan.fixedpoints.length === 0
              ? renderBoundMembership(plan.root, renderer, {
                  sqlComments: capabilities.sqlComments,
                  provenanceFor: (op) => operatorProvenance(op, renderer),
                })
              : undefined;
          const rawRoot = distributed ?? renderer.renderMembership(plan.root);
          const root =
            distributed === undefined && capabilities.sqlComments
              ? renderArm({ sql: rawRoot, provenance: operatorProvenance(plan.root, renderer) })
              : rawRoot;
          const predicate = distributed ?? `EXISTS (${root})`;
          const bindOuter = !composition.actorColumn && !isStatic && !capabilities.outerRow;
          const nonnull = composition.actorColumn
            ? `${composition.actorColumn} IS NOT NULL AND ${composition.column} IS NOT NULL`
            : bindOuter
              ? '"verdict_outer_column"."value" IS NOT NULL'
              : `${composition.column} IS NOT NULL`;
          const outer = `LATERAL (SELECT ${composition.column} AS "value") AS "verdict_outer_column"`;
          const singleProbe =
            distributed === undefined && renderer.disjunctions.hasFilters && !renderer.ctes.length;
          const from = bindOuter ? `${outer} CROSS JOIN LATERAL` : "";
          const statement = singleProbe
            ? `SELECT 1 FROM ${from} (${root}) AS ${renderer.safeAlias("verdict_probe")} WHERE ${nonnull}`
            : `SELECT 1 WHERE ${nonnull} AND ${predicate}`;
          ({ sql, parameters } = finalizeExists(
            statement,
            renderer.ctes,
            renderer.parameters,
            isStatic,
          ));
          if (bindOuter && !singleProbe) {
            // Bind the caller's column in the outer SELECT. A scalar CTE lookup can be
            // cached as an InitPlan even when the surrounding expression is correlated.
            sql = `EXISTS (SELECT 1 FROM ${outer} WHERE ${sql})`;
          }
        }
      } else {
        const cast = composition.physicalType;
        const distinct = composition.kind === "exists" ? "" : "DISTINCT ";
        if (plan.root.kind === "empty")
          sql = `SELECT NULL::${sqlTypeName(cast)} AS "value" WHERE FALSE`;
        else {
          const rawRoot =
            composition.kind === "exists"
              ? renderer.renderMembership(plan.root)
              : renderer.render(plan.root);
          const root =
            capabilities.sqlComments && renderer.disjunctions.annotated
              ? renderArm({ sql: rawRoot, provenance: operatorProvenance(plan.root, renderer) })
              : rawRoot;
          const term = renderer.bind(plan.root, "result").values().next().value!;
          if (cast === "uuid" && term.native?.type !== "uuid") {
            const value = uuidFromText({ sql: `(${textValue(term)})`, type: "text" });
            sql = `${ctePrefix()}SELECT ${distinct}"value" FROM (SELECT ${value} AS "value" FROM (${root}) AS result) AS verdict_uuid WHERE "value" IS NOT NULL`;
          } else if (cast === "integer" && term.native?.type !== "integer") {
            const wide = `(${textValue(term)})::bigint`;
            const value = `CASE WHEN ${wide} BETWEEN -2147483648 AND 2147483647 THEN ${wide}::integer END`;
            sql = `${ctePrefix()}SELECT ${distinct}"value" FROM (SELECT ${value} AS "value" FROM (${root}) AS result) AS verdict_integer WHERE "value" IS NOT NULL`;
          } else if (isTimestampStorage(cast) && term.native?.type !== cast) {
            const value = timestampBound(textValue(term), cast, false);
            sql = `${ctePrefix()}SELECT ${distinct}"value" FROM (SELECT ${value} AS "value" FROM (${root}) AS result) AS verdict_ts WHERE "value" IS NOT NULL`;
          } else {
            const value =
              term.native?.type === cast
                ? physicalValue(term, term.native.type)
                : `(${textValue(term)})::${sqlTypeName(cast)}`;
            sql = `${ctePrefix()}SELECT ${distinct}${value} AS "value" FROM (${root}) AS result`;
          }
        }
        if (composition.kind === "exists") {
          const outer =
            composition.column +
            (cast === "text"
              ? capabilities.defensiveCollation
                ? '::text COLLATE "C"'
                : "::text"
              : "");
          sql = plan.root.kind === "empty" ? "FALSE" : `${outer} IN (${sql})`;
        }
      }
      if (
        renderer.renderSourceValidation(originalPlan, (sourceRenderer) =>
          renderComparisonValidation(sourceRenderer, originalPlan),
        )
      )
        return {
          kind: "invalid",
          code: "invalid-identity-operand",
          reason: "SQL ordering requires operands that cannot contain identities.",
          diagnostics: [],
        };
      if (isStatic) {
        if (parameters.length !== 0) {
          return {
            kind: "invalid",
            code: "invalid-parameter",
            reason: "static SQL contains unresolved parameters",
            diagnostics: [],
          };
        }
        return {
          kind: "ok",
          executable: {
            version: semantic.version,
            sql,
            parameters: [],
            output,
            trace: null,
            strategy,
            diagnostics: [],
            decode: () => {
              throw new Error("SQL fragments are decoded by the caller");
            },
          },
        };
      }
      const compacted = compactUnusedParameters(sql, parameters);
      const finalized = bindUuidParameters(compacted.sql, compacted.parameters);
      return {
        kind: "ok",
        executable: {
          version: semantic.version,
          sql: finalized.sql,
          parameters: finalized.parameters,
          output,
          trace: null,
          strategy,
          diagnostics: [],
          decode: () => {
            throw new Error("SQL fragments are decoded by the caller");
          },
        },
      };
    }
    const declaredContext = semantic.definitions.some(
      (definition) =>
        declaredContextTags(definition, capabilities.contextDeclarations) !== undefined,
    );
    const mapped =
      isStatic || declaredContext || capabilities.contextFacts?.length
        ? undefined
        : (renderMappedForwarding(
            semantic,
            capabilities.sources,
            capabilities.defensiveCollation,
          ) ?? renderMappedReachability(semantic, capabilities.sources));
    const collection =
      isStatic || mapped || declaredContext
        ? undefined
        : renderMappedCollection(semantic, capabilities.sources, capabilities.contextFacts ?? []);
    const fitsCollection =
      collection &&
      collection.parameters.length <= capabilities.limits.maxParameters &&
      utf8.encode(collection.sql).byteLength <= capabilities.limits.maxSqlBytes;
    const direct =
      mapped ??
      (fitsCollection ? collection : undefined) ??
      (isStatic || declaredContext
        ? undefined
        : renderMappedJoins(
            semantic,
            capabilities.sources,
            capabilities.contextFacts,
            capabilities.defensiveCollation,
          ));
    const omitted = direct ? undefined : selectRootInlineDefinition(plan, 10000);
    const selectedRoot = omitted ? inlineRootDefinition(plan.root, omitted) : plan.root;
    const domain = describeMappedProofDomain(semantic, renderer.sources, renderer.contextFacts);
    const path =
      domain && plan.checkWithProof
        ? renderMappedProofPath(domain, plan.checkWithProof, capabilities.limits)
        : undefined;
    const proofMembership =
      domain && !path ? prepareMappedProofDomain(domain, renderer) : undefined;
    const distributedCheck =
      !direct &&
      !path &&
      semantic.result.kind === "check" &&
      selectedRoot.kind !== "empty" &&
      plan.fixedpoints.length === 0 &&
      !capabilities.contextFacts?.length &&
      !proofMembership
        ? renderBoundMembership(selectedRoot, renderer, {
            sqlComments: capabilities.sqlComments,
            provenanceFor: (op) => operatorProvenance(op, renderer),
          })
        : undefined;
    const root =
      direct || path || distributedCheck !== undefined
        ? null
        : semantic.result.kind === "check" && selectedRoot.kind === "empty"
          ? null
          : semantic.result.kind === "bindings"
            ? renderer.render(selectedRoot)
            : (proofMembership ?? renderer.renderMembership(selectedRoot));
    let sql: string;
    let decode: Decode<PostgresBackendTypes>;
    let output: Executable<PostgresBackendTypes>["output"] = {
      result: semantic.result,
      bindings: [],
    };
    if (semantic.result.kind === "check") {
      if (direct) {
        sql = direct.sql;
      } else if (distributedCheck !== undefined) {
        sql = capabilities.staticCheckExpression
          ? distributedCheck
          : `SELECT ${distributedCheck} AS result`;
      } else if (root === null) {
        sql = capabilities.staticCheckExpression ? "FALSE" : "SELECT FALSE AS result";
      } else {
        const annotated = capabilities.sqlComments
          ? renderArm({ sql: root, provenance: operatorProvenance(selectedRoot, renderer) })
          : root;
        sql = capabilities.staticCheckExpression
          ? `EXISTS (${annotated})`
          : `SELECT EXISTS (${annotated}) AS result`;
      }
      decode = ({ rows }) => {
        if (rows.length !== 1 || typeof rows[0].result !== "boolean")
          throw new PostgresBackendError("invalid-row", "Invalid PostgreSQL check result.");
        return {
          kind: "success",
          normalization: "typed-set",
          rawMultiplicity: { kind: "unavailable", reason: "Check has no binding multiplicity." },
          answer: { kind: "boolean", value: rows[0].result },
        };
      };
    } else if (semantic.result.kind === "bindings") {
      const outputs = semantic.result.outputs;
      if (direct) sql = direct.sql;
      else {
        const terms = renderer.bind(selectedRoot, "result");
        const select =
          selectedRoot.columns
            .flatMap((column, i) => {
              const term = terms.get(column.id)!;
              return [`${term.tag} AS t${i}_tag`, `${textValue(term)} AS t${i}_value`];
            })
            .join(", ") || "1 AS unit";
        const annotated =
          capabilities.sqlComments && renderer.disjunctions.annotated
            ? renderArm({ sql: root!, provenance: operatorProvenance(selectedRoot, renderer) })
            : root;
        sql = `SELECT ${select} FROM (${annotated}) AS result`;
      }
      output = {
        result: semantic.result,
        bindings: outputs.map((projection, i) => ({
          name: projection.name,
          type: projection.type,
          source: { kind: "columns", columns: { tag: `t${i}_tag`, value: `t${i}_value` } },
        })),
      };
      decode = ({ rows, output: mapping }) => {
        const bindings: Bindings[] = rows.map((row) =>
          Object.fromEntries(
            mapping.bindings.map((binding) => {
              if (binding.source.kind !== "columns")
                throw new PostgresBackendError(
                  "invalid-plan",
                  "Missing PostgreSQL binding columns.",
                );
              return [
                binding.name,
                decodeTerm([row[binding.source.columns.tag], row[binding.source.columns.value]]),
              ];
            }),
          ),
        );
        return normalizeBindingRows(bindings);
      };
    } else if (path) {
      sql = path.sql;
      decode = path.decode;
    } else {
      const trace = plan.checkWithProof;
      if (!trace)
        return unsupported("unsupported-proof", "The compiler did not provide proof descriptors.");
      const rendered = renderProof(trace, {
        render: (operator) => renderer.render(operator),
        bind: (operator, alias) => renderer.bind(operator, alias),
        expression: (expression, terms) => renderer.expression(expression, terms),
        stored: (definition, terms, available) => renderer.stored(definition, terms, available),
      });
      renderer.ctes.push(...rendered.ctes);
      // Membership is authoritative even if route transport cannot be decoded.
      sql = `SELECT proof.proof_steps FROM (SELECT 1 WHERE EXISTS (${root})) AS matched LEFT JOIN LATERAL (${rendered.sql}) AS proof ON TRUE`;
      decode = createProofEvidenceDecode<PostgresBackendTypes>(trace, decodeTerm);
    }
    const validation =
      direct || path
        ? null
        : renderer.renderSourceValidation(originalPlan, (sourceRenderer) =>
            renderComparisonValidation(sourceRenderer, originalPlan),
          );
    if (validation) {
      const originalDecode = decode;
      sql = `SELECT TRUE AS invalid_identity_operand, NULL::jsonb AS verdict_row WHERE EXISTS(SELECT 1 FROM ${validation}) UNION ALL SELECT FALSE AS invalid_identity_operand, to_jsonb(verdict_output) AS verdict_row FROM (${sql}) AS verdict_output WHERE NOT EXISTS(SELECT 1 FROM ${validation})`;
      decode = (input) =>
        input.rows.some((row) => row.invalid_identity_operand === true)
          ? {
              kind: "invalid",
              code: "identity-comparison",
              reason: "Identity terms cannot be compared as constants.",
              diagnostics: [],
            }
          : originalDecode({
              ...input,
              rows: input.rows.map((row) => row.verdict_row as Record<string, unknown>),
            });
    }
    if (isStatic) {
      if (renderer.parameters.length !== 0) {
        return {
          kind: "invalid",
          code: "invalid-parameter",
          reason: "static SQL contains unresolved parameters",
          diagnostics: [],
        };
      }
      const staticSql =
        capabilities.staticCheckExpression && renderer.ctes.length
          ? `EXISTS (WITH RECURSIVE ${renderer.ctes.join(", ")} SELECT 1 WHERE ${sql})`
          : renderer.ctes.length
            ? `WITH RECURSIVE ${renderer.ctes.join(", ")} ${sql}`
            : sql;
      return {
        kind: "ok",
        executable: {
          version: semantic.version,
          sql: staticSql,
          parameters: [],
          output,
          trace: null,
          strategy,
          diagnostics: [],
          decode,
        },
      };
    }
    const rawSql = renderer.ctes.length ? `WITH RECURSIVE ${renderer.ctes.join(", ")} ${sql}` : sql;
    const rawParams = direct?.parameters ?? path?.parameters ?? renderer.parameters;
    const compacted = compactUnusedParameters(rawSql, rawParams);
    const finalized = bindUuidParameters(compacted.sql, compacted.parameters);
    return {
      kind: "ok",
      executable: {
        version: semantic.version,
        sql: finalized.sql,
        ...(!direct &&
        !path &&
        distributedCheck === undefined &&
        root === null &&
        validation === null
          ? { precomputedRows: [{ result: false }] }
          : {}),
        parameters: finalized.parameters,
        output,
        trace:
          semantic.result.kind === "proof"
            ? { format: "postgres-proof-route-v1", nodes: [] }
            : null,
        strategy,
        diagnostics: [],
        decode,
      },
    };
  } catch (error) {
    if (!(error instanceof PostgresBackendError)) throw error;
    return {
      kind: error.code === "invalid-plan" ? "invalid" : "unsupported",
      code: error.code,
      reason: error.message,
      diagnostics: [],
    };
  }
};

/** Collect distinct rule provenance steps associated with an operator subtree. */
function operatorProvenance(op: Operator, renderer: PostgresRenderer): readonly ProvenanceStep[] {
  const { plan } = renderer;
  const ruleProvenance = plan.semantic.ruleProvenance;
  if (!ruleProvenance?.length) return [];
  const byNode = new Map<string, number>();
  for (const entry of plan.semantic.provenance) {
    if (entry.ruleIndex !== null) byNode.set(entry.node, entry.ruleIndex);
  }
  const steps = new Map<number, ProvenanceStep>();
  const filters = new Map<number, Set<string>>();
  const visit = (node: Operator): void => {
    for (const origin of node.origins) {
      const ruleIndex = byNode.get(origin);
      if (ruleIndex !== undefined && node.kind === "select") {
        const filter = node.predicate;
        const annotation =
          filter.kind === "literal-set" && filter.variable
            ? `[${filter.variable}: ${filter.literals
                .map((l) => {
                  const term = plan.semantic.literals.find((t) => t.id === l.literal)!.value;
                  if (term.kind === "identity") return JSON.stringify(term.id);
                  return typeof term.value === "bigint"
                    ? String(term.value)
                    : JSON.stringify(term.value);
                })
                .join(" | ")}]`
            : undefined;
        if (annotation) {
          const notes = filters.get(ruleIndex) ?? new Set<string>();
          notes.add(annotation);
          filters.set(ruleIndex, notes);
        }
      }
      if (ruleIndex !== undefined && !steps.has(ruleIndex)) {
        const [step] = ruleProvenanceStep(ruleProvenance[ruleIndex]);
        if (step) steps.set(ruleIndex, step);
      }
    }
    switch (node.kind) {
      case "select":
      case "project":
      case "exists":
        visit(node.input);
        break;
      case "join":
        visit(node.left);
        visit(node.right);
        break;
      case "union":
        for (const inp of node.inputs) visit(inp);
        break;
      case "anti":
        visit(node.input);
        break;
      case "reference": {
        const def = plan.definitions.find((d) => d.id === node.definition);
        if (def && def.region === null) visit(def.input);
        break;
      }
    }
  };
  visit(op);
  return [...steps].map(([index, step]) => {
    const notes = filters.get(index);
    if (!notes) return step;
    const suffix = " " + [...notes].join(" ");
    return { ...step, summary: step.summary + suffix, call: step.call + suffix };
  });
}

/** Classify physical capability boundaries without turning them into denials. */
function unsupported(code: string, reason: string): Failure & { kind: "unsupported" } {
  return { kind: "unsupported", code, reason, diagnostics: [] };
}
