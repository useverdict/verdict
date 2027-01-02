import type {
  ContextDeclaration,
  GroundTerm,
  ProgramDefinition,
  Rule,
  Bindings,
} from "@useverdict/engine";
import {
  isRuntimePredicate,
  contextDeclarations,
  buildDefinitions,
  linearizeClosure,
  specializeClauses,
  buildSqlPlan,
  planArguments,
  expandRuntimeRules,
  compilerStage,
  decodeWitness,
  normalizeBindingRows,
} from "@useverdict/engine/internal";
import type {
  BackendCapabilities,
  Decode,
  Executable,
  ParameterReference,
  PostgresPhysicalType,
  PreparedQuery,
  SqlBackend,
  SqlCacheIdentity,
  SqlLowering,
  Strategy,
  PlanRequest,
} from "@useverdict/engine/internal";
import type { PostgresOuterRow } from "./static.js";
import { encodeContextArray } from "./context-array.js";
import { groundTag } from "./fact-sources.js";
import { typeTag, type PostgresFactSource } from "./config.js";
import { decodeTerm, encodeTermValue } from "./transport.js";
import { emitPostgres, postgresProfile } from "./emit.js";
import { bindUuidParameters, compactUnusedParameters, uuidParameterValue } from "./uuid.js";

/** Immutable catalog and PostgreSQL's statement legality limits. */
export type PostgresCapabilities = BackendCapabilities & {
  readonly sources: readonly PostgresFactSource[];
  readonly contextDeclarations?: readonly ContextDeclaration[];
  readonly defensiveCollation?: boolean;
  readonly useSearchPath?: boolean;
  readonly sqlComments?: boolean;
  readonly maxStorageVariants?: number;
  readonly contextUuidTags?: readonly string[];
  readonly outerRow?: PostgresOuterRow;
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
  readonly staticCheckExpression?: boolean;
};
/** Native PostgreSQL transport requires no identity registry or row codec. */
export type PostgresBackendTypes = {
  readonly capabilities: PostgresCapabilities;
  readonly encoding: null;
  readonly component: "text" | "uuid";
  readonly columns: { tag: string; value: string };
  readonly value: string | null;
};

const strategy: Strategy = {
  candidate: "postgres-clause-plan",
  renderer: "postgres-native-v5",
  recursion: "linear-walk-v1",
  rewrites: [],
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
  plan: PreparedQuery,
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

/** Capture the rule set once, then lower each specialized request through
 * the shared structured planner. The emitter alone sees PostgreSQL syntax. */
export function createPostgresLowering(
  definition: ProgramDefinition,
): SqlLowering<PostgresBackendTypes> {
  const rules = structuredClone(expandRuntimeRules(definition.rules)) as Rule[];
  return (semantic, capabilities) => {
    const shape = semantic.specialization;
    const composition = capabilities.composition;
    const program = {
      preserveAlternatives:
        !capabilities.sqlComments &&
        capabilities.sources.length > 0 &&
        semantic.result.kind !== "proof" &&
        (semantic.result.kind === "check" ||
          !!composition ||
          !!shape.setOutput ||
          shape.query.name === "authorize"),
      rules,
      sources: capabilities.sources.filter((s) => !isRuntimePredicate(s.predicate)),
      context: contextDeclarations(
        {
          ...definition,
          contextDeclarations: capabilities.contextDeclarations ?? definition.contextDeclarations,
        },
        capabilities.contextFacts ?? [],
      ),
      unrestrictedArity: true,
    };
    const definitions = buildDefinitions(program);
    const root = `${shape.query.name}/${shape.query.arity}`;
    if (!definitions.has(root))
      definitions.set(root, { ...shape.query, clauses: [], facts: [], sources: [], context: [] });
    const args = planArguments(shape, composition);
    for (const [i, arg] of args.entries()) {
      const literal = capabilities.staticPolicyLiterals?.[i];
      if (literal) args[i] = { tag: groundTag(literal), literal };
      else if (capabilities.staticInputs?.[`query:${i}`] && !arg.outer)
        args[i] = {
          slot: i,
          otherLiteral: arg.otherLiteral,
          tag: arg.tag,
          physical: capabilities.staticInputs[`query:${i}`].physical,
        };
    }
    const membership =
      composition?.kind === "exists" &&
      composition.strategy === "semi-join" &&
      !composition.actorColumn &&
      !composition.withTable &&
      !capabilities.outerRow
        ? args[composition.position].outer
        : undefined;
    if (membership && composition?.kind === "exists")
      args[composition.position] = { variable: "value", tag: args[composition.position].tag };
    const context = (capabilities.contextFacts ?? []).map((f) => ({
      name: f.name,
      tags: f.terms.map(groundTag),
    }));
    const clauses = compilerStage("lowering.clauses", () =>
      specializeClauses(
        definitions,
        root,
        args.map(({ tag, slot, literal, otherLiteral, outer, physical }) => ({
          tag,
          slot,
          literal,
          otherLiteral,
          outer,
          physical,
        })),
        context,
        definition,
        semantic.result.kind === "proof",
        !!shape.setOutput,
      ),
    );
    if (!linearizeClosure(clauses, context))
      return {
        kind: "unsupported",
        code: "nonlinear-recursion",
        reason: "The recursive arm needs more than one working row.",
        diagnostics: [],
      };
    if (composition) {
      for (const def of clauses.order)
        for (const clause of def.clauses)
          for (const test of clause.tests) {
            if (!["lt", "lte", "gt", "gte"].includes(test.predicate.name)) continue;
            const identity = test.predicate.terms.some(
              (term) =>
                term.kind === "identity" ||
                (term.kind === "variable" &&
                  clause.joins.some((join) =>
                    join.predicate.terms.some(
                      (t, i) =>
                        t.kind === "variable" &&
                        t.name === term.name &&
                        clauses.definitions
                          .get(join.relation!)
                          ?.sources.some((source) => source.terms[i]?.type.kind === "identity"),
                    ),
                  )),
            );
            if (identity)
              return {
                kind: "invalid",
                code: "invalid-identity-operand",
                reason: "Identity terms cannot be compared as constants.",
                diagnostics: [],
              };
          }
    }
    const profile = {
      ...postgresProfile,
      preserveTextCollation: !!capabilities.defensiveCollation,
    };
    let rootTable: PlanRequest["rootTable"];
    if (composition?.kind === "exists" && capabilities.outerRow) {
      const { schema, table, key } = capabilities.outerRow;
      rootTable = {
        schema: schema || "public",
        table,
        key,
        path: args[composition.position].outer!,
      };
    }
    if (composition?.kind === "exists" && composition.withTable) {
      const parts = composition.withTable.split(".");
      const table = parts.at(-1)!;
      const schema = parts.length === 2 ? parts[0] : "public";
      const arg = args[composition.position];
      const path = arg.outer!;
      const key = path.at(-1)!;
      if (
        (path.length === 3 && (path[0] !== schema || path[1] !== table)) ||
        !capabilities.sources.some(
          (source) =>
            (source.schema || "public") === schema &&
            source.table === table &&
            source.primaryKey === key &&
            source.terms.some(
              (term) =>
                term.column === key &&
                term.physicalType === composition.physicalType &&
                typeTag(term.type) === arg.tag,
            ),
        )
      )
        throw new TypeError(
          "A table assertion requires a matching @table and @primary_key mapping",
        );
      rootTable = { schema, table, key, path };
    }
    const request: PlanRequest = {
      rootTable,
      reservedAliases: Object.values(capabilities.staticInputs ?? {}).flatMap((input) =>
        input.qualifier ? [input.qualifier] : [],
      ),
      scalarInputs: new Map(
        Object.entries(capabilities.staticInputs ?? {}).map(([origin, input]) => [
          origin,
          input.physical,
        ]),
      ),
      profile,
      mode: membership ? "bindings" : semantic.result.kind,
      scans: new Map(),
      context,
      arguments: args,
      maxStorageVariants: capabilities.maxStorageVariants,
      contextUuidTags: capabilities.contextUuidTags,
      projection: !!membership || composition?.kind === "enumerate",
      projectionType: composition?.physicalType,
      membership: membership ? { op: "external", path: membership } : undefined,
      fragment: !membership && composition?.kind === "exists",
      distinct:
        (!!definition.dataInvariants?.length &&
          !!shape.setOutput &&
          !composition &&
          args.some((a) => a.variable)) ||
        composition?.kind === "enumerate" ||
        (!membership &&
          semantic.result.kind === "bindings" &&
          (shape.query.name === "authorize" ||
            shape.query.name.startsWith("__verdict_filter_result") ||
            (shape.query.name === "allow" && clauses.recursive.size > 0))),
      setOutput: shape.setOutput,
      comments: capabilities.sqlComments,
    };
    const plan = compilerStage("lowering.sql-plan", () => buildSqlPlan(clauses, request));
    const check = semantic.result.kind === "check" && !composition;
    const empty =
      plan.body.op === "select" &&
      plan.body.block.tests.some((t) => t.op === "literal" && t.value === false) &&
      !plan.ctes.length;

    const expression =
      empty && (check || request.fragment || membership)
        ? "FALSE"
        : compilerStage("lowering.postgres-render", () =>
            emitPostgres(plan, {
              inputs: capabilities.staticInputs,
              comments: capabilities.sqlComments,
              check: check && !plan.validation,
            }),
          );
    const sql =
      check && !capabilities.staticCheckExpression
        ? plan.validation
          ? `SELECT COALESCE(MAX(invalid_identity_operand),0) AS invalid_identity_operand, COUNT(*) > 0 AS result FROM (${expression}) AS verdict_result`
          : `SELECT ${expression} AS result`
        : expression;
    if (
      plan.origins.length > capabilities.limits.maxParameters ||
      new TextEncoder().encode(sql).length > capabilities.limits.maxSqlBytes
    )
      return {
        kind: "unsupported",
        code:
          plan.origins.length > capabilities.limits.maxParameters
            ? "parameter-limit"
            : "sql-length-limit-exceeded",
        reason: "PostgreSQL statement exceeds the configured limits",
        diagnostics: [],
      };
    const parameters: ParameterReference<"text" | "uuid">[] = capabilities.staticInputs
      ? []
      : plan.origins.map((origin) => {
          if (origin.startsWith("typed-context:")) {
            const [predicate, tags, argumentPosition, arrayComponent] = JSON.parse(
              origin.slice(14),
            );
            return { kind: "context-array", predicate, tags, argumentPosition, arrayComponent };
          }
          if (origin.startsWith("context-array:")) {
            const [, id, pos, component] = origin.split(":");
            const slash = id.lastIndexOf("/");
            return {
              kind: "context-array",
              predicate: id.slice(0, slash),
              tags: Array(Number(id.slice(slash + 1))).fill(null),
              argumentPosition: Number(pos),
              arrayComponent: component === "tag" ? "tag" : "value",
            };
          }
          const slot = shape.slots.find((s) => s.argumentPosition === Number(origin.slice(6)))!;
          return {
            kind: "query-slot",
            querySlot: slot.id,
            type: slot.type,
            encodedComponent: "text",
          };
        });
    const output = semantic.result.kind === "check" ? [] : semantic.result.outputs;
    const finalized = capabilities.staticInputs
      ? { sql, parameters: [] }
      : (() => {
          const compact = compactUnusedParameters(sql, parameters);
          return bindUuidParameters(compact.sql, compact.parameters);
        })();
    const executable: Executable<PostgresBackendTypes> = {
      version: 1,
      ...finalized,
      ...(request.distinct &&
      shape.setOutput &&
      !plan.validation &&
      !plan.membership &&
      ((definition.dataInvariants?.length && plan.body.op === "except") ||
        clauses.uniqueProjection ||
        (plan.body.op === "select" && plan.body.block.distinct) ||
        (plan.body.op === "compound" && plan.body.distinct))
        ? { distinctOutput: true }
        : {}),
      ...(empty &&
      (!composition || composition.kind === "enumerate") &&
      semantic.result.kind !== "proof"
        ? { precomputedRows: check ? [{ result: false }] : [] }
        : {}),
      output: {
        result: semantic.result,
        bindings: output.map((term, i) => ({
          name: term.name,
          type: term.type,
          source: { kind: "columns", columns: { tag: `t${i}_tag`, value: `t${i}_value` } },
        })),
      },
      trace:
        semantic.result.kind === "proof"
          ? {
              format: "clause-witness-v1",
              nodes: [{ node: semantic.root, ruleIndex: null, columns: { steps: "proof_steps" } }],
            }
          : null,
      strategy,
      optimizations: clauses.optimizations,
      diagnostics: [],
      decode:
        semantic.result.kind === "proof"
          ? decodeWitness<PostgresBackendTypes>(rules, decodeTerm)
          : decodeRows,
    };
    return { kind: "ok", executable };
  };
}

const decodeRows: Decode<PostgresBackendTypes> = ({ rows, output }) => {
  if (rows.some((row) => Number(row.invalid_identity_operand) === 1))
    return {
      kind: "invalid",
      code: "identity-comparison",
      reason: "Identity terms cannot be compared as constants.",
      diagnostics: [],
    };
  if (output.result.kind === "check")
    return {
      kind: "success",
      normalization: "typed-set",
      rawMultiplicity: { kind: "unavailable", reason: "Check has no binding multiplicity." },
      answer: { kind: "boolean", value: rows[0]?.result === true },
    };
  const bindings: Bindings[] = rows.map((row) =>
    Object.fromEntries(
      output.bindings.map((b, i) => [
        b.name,
        decodeTerm([row[`t${i}_tag`], String(row[`t${i}_value`])]),
      ]),
    ),
  );
  return normalizeBindingRows(bindings);
};
