import { contextShape, contextDeclarations } from "./invariant.js";
import type { ProgramDefinition } from "../public-contract.js";
import { isRuntimePredicate, expandRuntimeRules } from "../runtime-context.js";
import { sqlitePreparationBackend } from "../store/sqlite-preparation.js";
import type { Rule } from "../types.js";
import { buildDefinitions } from "./clause-ir/definitions.js";
import { linearizeClosure } from "./clause-ir/walk.js";
import type { SqlPlan } from "./sql-plan.js";
import type { ContextDeclaration } from "../fact-source.js";
import { specializeClauses } from "./clause-ir/specialize.js";
import { compilerStage } from "./compiler-stages.js";
import { buildSqlPlan, type PlanRequest } from "./build-sql-plan.js";
import { emitSqlite, sqliteProfile } from "./sqlite-emitter.js";
import { literalStorage, logicalTag } from "./storage.js";
import type {
  DeriveSqlCacheIdentity,
  LoweringResult,
  ParameterReference,
  SqlLowering,
  Strategy,
} from "./contracts.js";
import { planArguments } from "./query.js";
import { decode } from "./decode.js";
import { decodeWitness } from "./witness.js";

export type SqlLoweringFailure = Exclude<LoweringResult, { kind: "ok" }>;

export type SqlitePlanTransformContext = {
  readonly plan: Parameters<SqlLowering>[0];
  readonly clauses: ReturnType<typeof specializeClauses>;
  readonly capabilities: Parameters<SqlLowering>[1];
  readonly codec: NonNullable<Parameters<SqlLowering>[2]>;
};

type Enumeration = "public-bag" | "typed-set";

export type SqliteLoweringOptions = {
  readonly enumeration?: Enumeration;
  /** Use a distinct stable identifier for each SQL-producing transform configuration. */
  readonly renderer?: string;
  readonly transformPlan?: (
    plan: SqlPlan,
    context: SqlitePlanTransformContext,
  ) => SqlPlan | SqlLoweringFailure;
};

const baseStrategy: Strategy = {
  candidate: "B0",
  renderer: "sqlite-clause-plan-v5",
  recursion: "linear-walk-v1",
  rewrites: [],
  applications: [],
  rejectedGuards: [],
};

/** Capture the policy once. The SQL cache key includes the ordered context
 * type shape because static tags can remove individual type-code columns. */
export function createSqliteLowering(
  definition: ProgramDefinition,
  options: Enumeration | SqliteLoweringOptions = "public-bag",
): {
  backend: typeof sqlitePreparationBackend;
  lower: SqlLowering;
  deriveSqlCacheIdentity: DeriveSqlCacheIdentity;
} {
  const {
    enumeration = "public-bag",
    renderer,
    transformPlan,
  } = typeof options === "string" ? { enumeration: options } : options;
  const rules = structuredClone(expandRuntimeRules(definition.rules)) as Rule[];
  const strategyFor = (capabilities: Parameters<SqlLowering>[1]): Strategy => ({
    ...baseStrategy,
    renderer:
      baseStrategy.renderer +
      (renderer === undefined ? "" : JSON.stringify(renderer)) +
      enumeration +
      contextShape(definition, capabilities.contextFacts ?? []) +
      JSON.stringify(
        capabilities.contextFacts?.map((f) => [
          f.name,
          f.terms.map((t) => literalStorage(t).tag),
        ]) ?? [],
      ),
  });
  const deriveSqlCacheIdentity: DeriveSqlCacheIdentity = (plan, capabilities, codec) => ({
    kind: "ok",
    identity: {
      contractVersion: plan.version,
      producerVersion: plan.producerVersion,
      programId: plan.programId,
      specialization: plan.specialization,
      candidate: baseStrategy.candidate,
      renderer: strategyFor(capabilities).renderer,
      recursion: baseStrategy.recursion,
      rewrites: baseStrategy.rewrites,
      result: plan.result,
      capabilityKey: capabilities.key,
      encodingKey: codec?.key,
    },
  });
  const lower: SqlLowering = (plan, capabilities, codec) => {
    if (!codec) throw new Error("Missing SQLite term codec");
    const shape = plan.specialization;
    const composition = capabilities.composition;
    const scans = new Map<
      string,
      PlanRequest["scans"] extends ReadonlyMap<string, infer T> ? T : never
    >();
    const layout = capabilities.layout;
    const derived = new Map<string, string>();
    const sources =
      layout.kind === "split-table" ? layout.tables.flatMap((t) => t.sources ?? []) : [];
    const program = {
      preserveAlternatives:
        sources.length > 0 &&
        plan.result.kind !== "proof" &&
        (plan.result.kind === "check" ||
          !!composition ||
          !!shape.setOutput ||
          shape.query.name === "authorize" ||
          enumeration === "typed-set"),
      rules: plan.rules ?? rules,
      sources,
      context: contextDeclarations(definition, capabilities.contextFacts ?? []).map((d) => ({
        ...d,
        terms: d.terms.map((t, i) =>
          !definition.dataInvariants?.length &&
          d.terms.length > 0 &&
          definition.contextDeclarations?.filter((x) => x.predicate === d.predicate).length === 1 &&
          capabilities.contextFacts?.some(
            (f) =>
              f.name === d.predicate &&
              f.terms.length === d.terms.length &&
              (t.kind === "identity" || t.kind === "constant") &&
              logicalTag(t) !== literalStorage(f.terms[i]).tag,
          )
            ? { kind: "any" as const }
            : t,
        ),
      })),
      unrestrictedArity: true,
    };
    const definitions = buildDefinitions(program);
    const root = `${shape.query.name}/${shape.query.arity}`;
    if (!definitions.has(root))
      definitions.set(root, { ...shape.query, clauses: [], facts: [], sources: [], context: [] });
    if (layout.kind === "single-table") {
      for (const [id, def] of definitions)
        if (!isRuntimePredicate(def.name) && def.arity <= layout.terms.length)
          scans.set(id, layout);
    } else {
      for (const table of layout.tables)
        if (!table.sources && !isRuntimePredicate(table.predicate.name)) {
          const id = `${table.predicate.name}/${table.predicate.arity}`;
          if (table.sql) derived.set(id, table.sql);
          scans.set(id, { ...table, derived: !!table.sql });
        }
    }
    if (layout.kind === "split-table")
      for (const table of layout.tables) {
        const def = definitions.get(`${table.predicate.name}/${table.predicate.arity}`);
        if (!def || !table.typeCodes) continue;
        const terms = table.typeCodes.map((code) =>
          code === null
            ? { kind: "any" as const }
            : code >= 16
              ? { kind: "identity" as const, type: codec.identityType(code) }
              : {
                  kind: "constant" as const,
                  valueType:
                    code === 1
                      ? ("string" as const)
                      : code === 2
                        ? ("boolean" as const)
                        : ("number" as const),
                },
        );
        def.context.push({ predicate: def.name, terms });
      }
    for (const fact of capabilities.contextFacts ?? []) {
      const id = `${fact.name}/${fact.terms.length}`;
      const def = definitions.get(id);
      if (!def) continue;
      if (
        definition.contextDeclarations?.some(
          (d) => d.predicate === fact.name && d.terms.length === fact.terms.length,
        ) &&
        def.context.some((d) =>
          d.terms.every((t, i) =>
            t.kind === "identity" || t.kind === "constant"
              ? logicalTag(t) === literalStorage(fact.terms[i]).tag
              : true,
          ),
        )
      )
        continue;
      // A matching mapped source already supplies this layout. Introducing a
      // second variant would repeat the enclosing join for the same tags.
      if (
        def.sources.some((source) =>
          source.terms.every(
            (term, i) => logicalTag(term.type) === literalStorage(fact.terms[i]).tag,
          ),
        )
      )
        continue;
      // A scan without column type metadata may also supply other logical types.
      const scan = scans.get(id);
      const unknown = scan && !("typeCodes" in scan && scan.typeCodes);
      def.context.push({
        predicate: fact.name,
        terms: fact.terms.map((t): ContextDeclaration["terms"][number] => {
          if (unknown) return { kind: "any" };
          if (t.kind === "identity") return { kind: "identity", type: t.type };
          return {
            kind: "constant",
            valueType:
              typeof t.value === "string"
                ? "string"
                : typeof t.value === "boolean"
                  ? "boolean"
                  : "number",
          };
        }),
      });
    }
    const args = planArguments(plan.specialization, composition);
    const context = (capabilities.contextFacts ?? []).map((f) => ({
      name: f.name,
      tags: f.terms.map((t) => literalStorage(t).tag!),
    }));
    let rootTable: PlanRequest["rootTable"];
    if (composition?.kind === "exists" && composition.withTable) {
      const parts = composition.withTable.split(".");
      const table = parts.at(-1)!;
      const schema = parts.length === 2 ? parts[0] : "main";
      const arg = args[composition.position];
      const path = arg.outer!;
      const key = path.at(-1)!;
      if (
        (path.length === 3 && (path[0] !== schema || path[1] !== table)) ||
        !sources.some(
          (source) =>
            (source.schema ?? "main") === schema &&
            source.table === table &&
            source.primaryKey === key &&
            source.terms.some(
              (t) =>
                t.column === key &&
                logicalTag(t.type) === arg.tag &&
                (t.physicalType ?? "text") === composition.physicalType,
            ),
        )
      )
        throw new TypeError(
          "A table assertion requires a matching @table and @primary_key mapping",
        );
      rootTable = { schema, table, key, path };
    }
    const membership =
      composition?.kind === "exists" &&
      composition.strategy === "semi-join" &&
      !composition.actorColumn &&
      !rootTable
        ? args[composition.position].outer
        : undefined;
    if (membership && composition?.kind === "exists")
      args[composition.position] = { variable: "value", tag: args[composition.position].tag };
    const selected = compilerStage("lowering.clauses", () =>
      specializeClauses(
        definitions,
        root,
        args.map(({ tag, slot, literal, otherLiteral, outer }) => ({
          tag,
          slot,
          literal,
          otherLiteral,
          outer,
        })),
        context,
        definition,
        plan.result.kind === "proof",
        !!shape.setOutput,
      ),
    );
    if (!linearizeClosure(selected, context))
      return {
        kind: "unsupported",
        code: "nonlinear-recursion",
        reason: "The recursive arm needs more than one working row.",
        diagnostics: [],
      };
    const original = compilerStage("lowering.sql-plan", () =>
      buildSqlPlan(selected, {
        profile: {
          ...sqliteProfile,
          useNativeLayouts: sources.length > 0,
          storageEncoding: sources.length ? "mapped" : "split",
          maxCompoundTerms: capabilities.limits.maxCompoundTerms,
        },
        mode: membership ? "bindings" : plan.result.kind,
        scans,
        context,
        arguments: args,
        rootTable,
        projection: !!membership || composition?.kind === "enumerate",
        membership: membership ? { op: "external", path: membership } : undefined,
        fragment: !membership && composition?.kind === "exists",
        distinct:
          (!!definition.dataInvariants?.length &&
            !!shape.setOutput &&
            !composition &&
            args.some((a) => a.variable)) ||
          composition?.kind === "enumerate" ||
          enumeration === "typed-set",
        setOutput: shape.setOutput,
      }),
    );
    const sqlPlan = transformPlan
      ? transformPlan(original, { plan, clauses: selected, capabilities, codec })
      : original;
    if ("kind" in sqlPlan) return sqlPlan;
    if (sqlPlan.origins.length > capabilities.limits.maxParameters)
      return {
        kind: "unsupported",
        code: "parameter-limit",
        reason: "SQLite parameter limit exceeded",
        diagnostics: [],
      };
    const parameters = sqlPlan.origins.map((origin): ParameterReference => {
      const [kind, first, second] = origin.split(":");
      if (kind === "typed-array") {
        const [predicate, tags] = JSON.parse(origin.slice(12));
        return {
          kind: "context-array",
          predicate,
          tags,
          argumentPosition: 0,
          arrayComponent: "unit",
        };
      }
      if (kind === "array") {
        const predicate = origin.slice(6);
        const arity = Number(predicate.split("/").at(-1));
        return {
          kind: "context-array",
          predicate: predicate.slice(0, predicate.lastIndexOf("/")),
          tags: Array(arity).fill(null),
          argumentPosition: 0,
          arrayComponent: "unit",
        };
      }
      if (kind === "context")
        return {
          kind: "context-term",
          factIndex: Number(first),
          argumentPosition: Number(second),
          encodedComponent: "val",
        };
      const slot = shape.slots.find((s) => s.argumentPosition === Number(first))!;
      return { kind: "query-slot", querySlot: slot.id, type: slot.type, encodedComponent: "val" };
    });
    const output = plan.result.kind === "check" ? [] : plan.result.outputs;
    return {
      kind: "ok",
      executable: {
        version: 1,
        ...(definition.dataInvariants?.length &&
          shape.setOutput &&
          !sqlPlan.validation &&
          (sqlPlan.body.op === "except" ||
            selected.uniqueProjection ||
            (sqlPlan.body.op === "select" && sqlPlan.body.block.distinct) ||
            (sqlPlan.body.op === "compound" && sqlPlan.body.distinct)) && { distinctOutput: true }),
        ...(sources.length &&
        (!composition || composition.kind === "enumerate") &&
        plan.result.kind !== "proof" &&
        sqlPlan.body.op === "select" &&
        sqlPlan.body.block.tests.some((t) => t.op === "literal" && t.value === false)
          ? { precomputedRows: [] }
          : {}),
        sql: compilerStage("lowering.sqlite-render", () =>
          composition?.kind === "exists" &&
          sqlPlan.body.op === "select" &&
          sqlPlan.body.block.tests.some((t) => t.op === "literal" && t.value === false)
            ? "FALSE"
            : emitSqlite(sqlPlan, codec, derived),
        ),
        parameters,
        output: {
          result: plan.result,
          bindings: output.map((term, i) => ({
            name: term.name,
            type: term.type,
            source: { kind: "columns", columns: { typeCode: `t${i}_typeCode`, val: `t${i}_val` } },
          })),
        },
        trace:
          plan.result.kind === "proof"
            ? {
                format: "clause-witness-v1",
                nodes: [{ node: plan.root, ruleIndex: null, columns: { steps: "proof_steps" } }],
              }
            : null,
        optimizations: selected.optimizations,
        strategy: strategyFor(capabilities),
        diagnostics: [],
        decode:
          plan.result.kind === "proof"
            ? decodeWitness(rules, ([code, value], encoding) =>
                encoding!.decode(Number(code), code === 2 ? Number(value) : value),
              )
            : decode,
      },
    };
  };
  return { backend: sqlitePreparationBackend, lower, deriveSqlCacheIdentity };
}
