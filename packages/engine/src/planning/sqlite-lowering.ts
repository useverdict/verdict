import type { ProgramDefinition } from "../public-contract.js";
import { isRuntimePredicate, expandRuntimeRules } from "../runtime-context.js";
import { sqlitePreparationBackend } from "../store/sqlite-preparation.js";
import type { Rule } from "../types.js";
import { buildDefinitions } from "./clause-ir/definitions.js";
import { specializeClauses } from "./clause-ir/specialize.js";
import { compilerStage } from "./compiler-stages.js";
import { buildSqlPlan, type PlanRequest } from "./build-sql-plan.js";
import { emitSqlite, sqliteProfile } from "./sqlite-emitter.js";
import { literalStorage, logicalTag } from "./storage.js";
import type {
  DeriveSqlCacheIdentity,
  ParameterReference,
  SqlLowering,
  Strategy,
} from "./contracts.js";
import { planArguments } from "./arguments.js";
import { decode } from "./decode.js";
import { decodeWitness } from "./witness.js";

const baseStrategy: Strategy = {
  candidate: "B0",
  renderer: "sqlite-clause-plan-v1",
  recursion: "linear-walk-v1",
  rewrites: [],
  applications: [],
  rejectedGuards: [],
};

/** Capture the policy once. The SQL cache key includes the ordered context
 * type shape because static tags can remove individual type-code columns. */
export function createSqliteLowering(
  definition: ProgramDefinition,
  enumeration: "public-bag" | "typed-set" = "public-bag",
): {
  backend: typeof sqlitePreparationBackend;
  lower: SqlLowering;
  deriveSqlCacheIdentity: DeriveSqlCacheIdentity;
} {
  const rules = structuredClone(expandRuntimeRules(definition.rules)) as Rule[];
  const strategyFor = (capabilities: Parameters<SqlLowering>[1]): Strategy => ({
    ...baseStrategy,
    renderer:
      baseStrategy.renderer +
      enumeration +
      JSON.stringify(
        capabilities.contextFacts?.map((f) => f.terms.map((t) => literalStorage(t).tag)) ?? [],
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
    const definitions = buildDefinitions({
      rules: plan.rules ?? rules,
      sources,
      context: definition.contextDeclarations?.map((d) => ({
        ...d,
        terms: d.terms.map((t, i) =>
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
    });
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
        for (const fact of capabilities.contextFacts ?? []) {
          if (fact.name !== def.name || fact.terms.length !== def.arity) continue;
          def.context.push({
            predicate: def.name,
            terms: fact.terms.map((t) =>
              t.kind === "identity"
                ? { kind: "identity", type: t.type }
                : {
                    kind: "constant",
                    valueType:
                      typeof t.value === "string"
                        ? "string"
                        : typeof t.value === "boolean"
                          ? "boolean"
                          : "number",
                  },
            ),
          });
        }
      }
    const args = planArguments(plan.specialization, composition);
    const context = (capabilities.contextFacts ?? []).map((f) => ({
      name: f.name,
      tags: f.terms.map((t) => literalStorage(t).tag!),
    }));
    if (shape.actionClass === null) {
      for (const def of definitions.values()) {
        if (def.arity === 3 && ["allow", "deny", "authorize"].includes(def.name))
          def.clauses = def.clauses.filter((c) => c.head.terms[1].kind === "variable");
      }
    }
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
        args.map(({ tag, slot, literal, outer }) => ({ tag, slot, literal, outer })),
      ),
    );
    const sqlPlan = compilerStage("lowering.sql-plan", () =>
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
        distinct: composition?.kind === "enumerate" || enumeration === "typed-set",
        setOutput: shape.setOutput,
      }),
    );
    if (sqlPlan.origins.length > capabilities.limits.maxParameters)
      return {
        kind: "unsupported",
        code: "parameter-limit",
        reason: "SQLite parameter limit exceeded",
        diagnostics: [],
      };
    const parameters = sqlPlan.origins.map((origin): ParameterReference => {
      const [kind, first, second] = origin.split(":");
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
        sql: compilerStage("lowering.sqlite-render", () => emitSqlite(sqlPlan, codec, derived)),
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
