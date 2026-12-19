import { isTimestampStorage, sqlTypeName, timestampBound } from "./timestamptz.js";
import type { ContextDeclaration } from "@useverdict/engine";
import { encodeContextArray, declaredContextTags } from "./context-array.js";
import {
  createProofEvidenceDecode,
  lowerRelational,
  selectRootInlineDefinition,
  inlineRootDefinition,
  verifyRelational,
  sqlOuterColumn,
} from "@useverdict/engine/internal";
import type { SemanticPlan } from "@useverdict/engine/internal";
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
};
/** Native PostgreSQL transport requires no identity registry or row codec. */
export type PostgresBackendTypes = {
  readonly capabilities: PostgresCapabilities;
  readonly encoding: null;
  readonly component: "text";
  readonly columns: TermSql;
  readonly value: string;
};

const utf8 = new TextEncoder();

const strategy: Strategy = {
  candidate: "postgres-relational-v2",
  renderer: "postgres-native-columns-v17-context-arrays",
  recursion: "postgres-scc-transitivity-reachability-v3",
  rewrites: [
    "implication-flattening",
    "acyclic-proof",
    "literal-pooling",
    "unary-fusion",
    "literal-values",
    "root-inline",
    "native-restrictions",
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

/** Backend-owned operand validation and physical text encoding for shared binding. */
export const postgresBackend: SqlBackend<PostgresBackendTypes> = {
  encodeContextArray,
  prepareEncoding() {
    return null;
  },
  encodingKey: () => undefined,
  encodeComponent(term) {
    return { kind: "ok", value: encodeTermValue(term) };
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
    const originalPlan = lowerRelational(
      semantic,
      semantic.result.kind === "bindings" && !capabilities.composition ? "public-bag" : "typed-set",
      "resource-first-v1",
    );
    const diagnostics = verifyRelational(originalPlan);
    if (diagnostics.length)
      return {
        kind: "invalid",
        code: "invalid-plan",
        reason: diagnostics.map((d) => d.reason).join("; "),
        diagnostics,
      };
    const plan = pruneEmptyRelations(
      originalPlan,
      capabilities.sources,
      capabilities.contextFacts,
      capabilities.contextDeclarations,
    );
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
    const renderer = new PostgresRenderer(
      plan,
      capabilities.sources,
      capabilities.contextFacts,
      composition,
      capabilities.contextDeclarations,
    );
    if (composition) {
      const output = { result: semantic.result, bindings: [] };
      const ctePrefix = () =>
        renderer.ctes.length ? `WITH RECURSIVE ${renderer.ctes.join(", ")} ` : "";
      let sql: string;
      let parameters = renderer.parameters as readonly (typeof renderer.parameters)[number][];
      if (composition.kind === "exists" && composition.strategy !== "semi-join") {
        const root = renderer.renderMembership(plan.root);
        if (plan.root.kind === "empty") sql = "FALSE";
        else {
          renderer.ctes.unshift(
            `"verdict_outer_column" AS (SELECT ${composition.column} AS "value")`,
          );
          ({ sql, parameters } = finalizeExists(
            "SELECT 1 WHERE " + sqlOuterColumn() + " IS NOT NULL AND EXISTS (" + root + ")",
            renderer.ctes,
            renderer.parameters,
          ));
        }
      } else {
        const cast = composition.physicalType;
        const distinct = composition.kind === "exists" ? "" : "DISTINCT ";
        if (plan.root.kind === "empty")
          sql = `SELECT NULL::${sqlTypeName(cast)} AS "value" WHERE FALSE`;
        else {
          const root =
            composition.kind === "exists"
              ? renderer.renderMembership(plan.root)
              : renderer.render(plan.root);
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
          const outer = composition.column + (cast === "text" ? '::text COLLATE "C"' : "");
          sql = plan.root.kind === "empty" ? "FALSE" : `${outer} IN (${sql})`;
        }
      }
      if (renderComparisonValidation(renderer, originalPlan))
        return {
          kind: "invalid",
          code: "invalid-identity-operand",
          reason: "SQL ordering requires operands that cannot contain identities.",
          diagnostics: [],
        };
      return {
        kind: "ok",
        executable: {
          version: semantic.version,
          sql,
          parameters,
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
      declaredContext || capabilities.contextFacts?.length
        ? undefined
        : (renderMappedForwarding(semantic, capabilities.sources) ??
          renderMappedReachability(semantic, capabilities.sources));
    const collection =
      mapped || declaredContext
        ? undefined
        : renderMappedCollection(semantic, capabilities.sources, capabilities.contextFacts ?? []);
    const fitsCollection =
      collection &&
      collection.parameters.length <= capabilities.limits.maxParameters &&
      utf8.encode(collection.sql).byteLength <= capabilities.limits.maxSqlBytes;
    const direct =
      mapped ??
      (fitsCollection ? collection : undefined) ??
      (declaredContext
        ? undefined
        : renderMappedJoins(semantic, capabilities.sources, capabilities.contextFacts));
    const omitted = direct ? undefined : selectRootInlineDefinition(plan, 10000);
    const selectedRoot = omitted ? inlineRootDefinition(plan.root, omitted) : plan.root;
    const domain = describeMappedProofDomain(semantic, renderer.sources, renderer.contextFacts);
    const path =
      domain && plan.checkWithProof
        ? renderMappedProofPath(domain, plan.checkWithProof, capabilities.limits)
        : undefined;
    const proofMembership =
      domain && !path ? prepareMappedProofDomain(domain, renderer) : undefined;
    const root =
      direct || path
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
      sql =
        direct?.sql ??
        (root === null ? "SELECT FALSE AS result" : `SELECT EXISTS (${root}) AS result`);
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
        sql = `SELECT ${select} FROM (${root}) AS result`;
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
    const validation = direct || path ? null : renderComparisonValidation(renderer, originalPlan);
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
    return {
      kind: "ok",
      executable: {
        version: semantic.version,
        sql: renderer.ctes.length ? `WITH RECURSIVE ${renderer.ctes.join(", ")} ${sql}` : sql,
        ...(!direct && !path && root === null && validation === null
          ? { precomputedRows: [{ result: false }] }
          : {}),
        parameters: direct?.parameters ?? path?.parameters ?? renderer.parameters,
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

/** Classify physical capability boundaries without turning them into denials. */
function unsupported(code: string, reason: string): Failure & { kind: "unsupported" } {
  return { kind: "unsupported", code, reason, diagnostics: [] };
}
