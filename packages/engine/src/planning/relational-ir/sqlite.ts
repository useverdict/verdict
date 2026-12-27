import { sqlOuterColumn } from "../../sql-composition.js";
import {
  closureGuard,
  closureMembership,
  closurePredecessors,
} from "./sqlite-maintained-closure.js";
import {
  createEvaluationTermCodec,
  evaluationIdentityAssignments,
  type EvaluationIdentityAssignments,
} from "../../store/identity-codec.js";
import { reachabilityChildren } from "./reachability.js";
import {
  planSqlitePhysical,
  operatorChildren,
  type SqlitePhysicalPlan,
} from "./sqlite-physical.js";
import { renderReachability } from "./sqlite-reachability.js";
import { renderDirectWalkCheck } from "./sqlite-direct-walk.js";
import { isRuntimePredicate } from "../../runtime-context.js";
import {
  compilerStage,
  recordSqlitePhysicalSelection,
  hasSelectedLoweringObserver,
} from "../compiler-stages.js";
import { normalizeInteger, stringifyValues } from "@useverdict/values";
import type { SqliteLoweringOptions } from "./sqlite-options.js";
import type {
  EncodedComponent,
  ParameterReference,
  StoreCapabilities,
  TermColumns,
} from "../contracts.js";
import type { Expression, Operator, Predicate, RelationalPlan } from "./types.js";
import { groundType as groundTypeForLiteral } from "../goal-ir/compile-program.js";
import { renderCheckWithProof } from "./sqlite-proof.js";
import { projectedExclusion } from "./sqlite-exclusion.js";
import { planAcyclicCheck, renderAcyclicCheck } from "./sqlite-acyclic-check.js";
import { renderStoredCheck } from "./sqlite-stored-check.js";
import { mappedContextAffinities, sqlitePredicateKey } from "./sqlite-mapped-context.js";

type Terms = Map<string, TermColumns>;
type ContextFacts = NonNullable<StoreCapabilities["contextFacts"]>;
type ContextRow = { readonly fact: ContextFacts[number]; readonly index: number };
type SplitLayout = Extract<StoreCapabilities["layout"], { kind: "split-table" }>;
type Fragment = {
  from: string[];
  where: string[];
  terms: Terms;
  recursive: number;
  addresses?: ReadonlyMap<string, string>;
};

export type RenderedCteGraph = {
  readonly nodes: readonly {
    readonly name: string;
    readonly kind:
      | "definition"
      | "fixedpoint"
      | "transitive-seed"
      | "fixedpoint-seed"
      | "transitive-closure"
      | "validation"
      | "reachability-input"
      | "reachability-walk"
      | "reachability-result";
    readonly owner: {
      readonly kind: "definition" | "fixedpoint" | "validation" | "reachability";
      readonly id: string;
    };
  }[];
  readonly edges: readonly { readonly from: string; readonly to: string }[];
};
/** Reports a capability or invalid relational plan without converting it to denial. */
export class RelationalFailure extends Error {
  constructor(
    readonly kind: "invalid" | "unsupported",
    readonly code: string,
    reason: string,
  ) {
    super(reason);
  }
}

/** Renders verified operators with unary substitution and explicit recursive SELECT arms. */
export type RenderedSqliteDiagnostic = {
  codecAssignments: EvaluationIdentityAssignments;
  embeddedIdentityAssignments: readonly { type: string; code: number }[];
  payloadColumns: readonly string[];
  physicalColumns: readonly string[];
  validation:
    | { kind: "none" }
    | {
        kind: "identity-ordering";
        markerColumn: "invalid_identity_operand";
        markerIndex: 0;
        normalMarker: 0;
        invalidMarker: 1;
        invalidPayload: "nulls";
        payloadIndices: readonly number[];
        rowWidth: number;
        beforePayload: true;
        independentOfMembership: true;
        outsideRecursiveIdentity: true;
      };
};

export type RenderedSqlite = {
  sql: string;
  parameters: readonly ParameterReference[];
  outputs: readonly TermColumns[];
  cteGraph: RenderedCteGraph;
  diagnostic?: RenderedSqliteDiagnostic;
};

export type SqliteCompoundRendering = {
  readonly union: (selects: readonly string[], semantics: "set" | "bag", limit: number) => string;
  readonly recursiveSeeds: (input: {
    readonly seeds: readonly string[];
    readonly recursiveTerms: number;
    readonly limit: number;
    readonly name: string;
    readonly columns: readonly string[];
  }) => {
    readonly seeds: readonly string[];
    readonly pool?: { readonly name: string; readonly sql: string };
  };
};

const flatCompounds: SqliteCompoundRendering = {
  union(selects, semantics, limit) {
    if (selects.length > limit)
      throw new RelationalFailure(
        "unsupported",
        "compound-limit",
        "Relational union exceeds the declared SQLite compound limit.",
      );
    return selects.join(semantics === "set" ? " UNION " : " UNION ALL ");
  },
  recursiveSeeds({ seeds, recursiveTerms, limit }) {
    if (seeds.length + recursiveTerms > limit)
      throw new RelationalFailure(
        "unsupported",
        "compound-limit",
        "Fixedpoint exceeds the declared compound limit.",
      );
    return { seeds };
  },
};

export function renderSqlite(
  plan: RelationalPlan,
  capabilities: StoreCapabilities,
  codec?: import("../../store/identity-codec.js").EvaluationTermCodec,
  compounds: SqliteCompoundRendering = flatCompounds,
  options: SqliteLoweringOptions = {},
): RenderedSqlite {
  const physical = compilerStage("lowering.sqlite-root-inlining", () =>
    planSqlitePhysical(plan, capabilities.limits.maxCompoundTerms),
  );
  recordSqlitePhysicalSelection(physical);
  return renderSqlitePhysical(physical, capabilities, codec, compounds, options);
}

/** Render a selected physical root without selecting additional root rewrites. */
export function renderSqlitePhysical(
  physicalPlan: SqlitePhysicalPlan,
  capabilities: StoreCapabilities,
  codec?: import("../../store/identity-codec.js").EvaluationTermCodec,
  compounds: SqliteCompoundRendering = flatCompounds,
  options: SqliteLoweringOptions = {},
): RenderedSqlite {
  const observeDiagnostics = hasSelectedLoweringObserver();
  const embeddedIdentityAssignments = observeDiagnostics ? new Map<string, Set<number>>() : null;
  const plan = physicalPlan.relational;
  const composition = capabilities.composition;
  const layout = capabilities.layout;
  const tablesByPredicate = layout.kind === "split-table" ? indexSplitTables(layout) : undefined;
  const contextByPredicate = capabilities.contextFacts?.length
    ? indexContextRows(capabilities.contextFacts)
    : undefined;
  const mappedAffinities = mappedContextAffinities(capabilities);
  const identityNames = new Set<string>();
  const seen = new WeakSet<object>();
  const collect = (value: unknown): void => {
    if (!value || typeof value !== "object" || seen.has(value)) return;
    seen.add(value);
    const object = value as Record<string, unknown>;
    if (object.kind === "identity" && typeof object.type === "string")
      identityNames.add(object.type);
    for (const child of Object.values(object)) collect(child);
  };
  collect(plan.semantic);
  collect(capabilities.contextFacts);
  codec ??= createEvaluationTermCodec(capabilities.identityCodec, identityNames);
  const identityCode = (type: string): number => {
    const code = codec!.identityCode(type);
    if (embeddedIdentityAssignments) {
      let codes = embeddedIdentityAssignments.get(type);
      if (!codes) embeddedIdentityAssignments.set(type, (codes = new Set()));
      codes.add(code);
    }
    return code;
  };
  const groundTypeTag = (type: import("../goal-ir/types.js").GroundType) =>
    stringifyValues(
      type.kind === "identity"
        ? ["identity", type.type]
        : [
            "constant",
            type.valueType === "string" ? "str" : type.valueType === "number" ? "int" : "bool",
          ],
    );
  const components: readonly EncodedComponent[] = ["typeCode", "val"];
  const typeCode = (type: import("../goal-ir/types.js").GroundType): number =>
    type.kind === "identity"
      ? identityCode(type.type)
      : type.valueType === "string"
        ? 1
        : type.valueType === "boolean"
          ? 2
          : 3;
  const integer = (term: TermColumns) => `${term.typeCode} = 3`;
  const identity = (term: TermColumns) => `(${term.typeCode} >= 16 OR ${term.typeCode} < 0)`;
  const definitions = new Map([
    ...plan.definitions.map((d) => [d.id, d] as const),
    ...(plan.proofSource?.definitions.map((d) => [d.id, d] as const) ?? []),
  ]);
  const semanticDefinitions = new Map([
    ...(plan.reachabilitySource?.semantic.definitions.map((d) => [d.id, d] as const) ?? []),
    ...plan.semantic.definitions.map((d) => [d.id, d] as const),
    ...(plan.proofSource?.semantic.definitions.map((d) => [d.id, d] as const) ?? []),
  ]);
  const names = new Map([
    ...plan.definitions.map((d, index) => [d.id, `relation_${index}`] as const),
    ...(plan.proofSource?.definitions.map(
      (d, index) => [d.id, `proof_relation_${index}`] as const,
    ) ?? []),
  ]);
  const sourceDefinitions = new Set(plan.proofSource?.definitions.map((d) => d.id) ?? []);
  const recoveryReferences = new Set(plan.reachabilitySource?.recoveryReferences ?? []);
  const regionNames = new Map(plan.fixedpoints.map((r, index) => [r.id, `fixedpoint_${index}`]));
  const transitiveClosures = new Map(
    plan.transitiveClosures.map((strategy) => [strategy.region, strategy]),
  );
  const literals = new Map(plan.semantic.literals.map((l) => [l.id, l]));
  const rootInlineDefinition = physicalPlan.omittedDefinition;
  const slots = new Map(plan.semantic.parameters.map((s) => [s.id, s]));
  const pending: ParameterReference[] = [];
  const policyParameterKey = (
    reference: Extract<ParameterReference, { kind: "policy-literal" }>,
  ) => {
    if (options.policyLiteralParameterReuse === false)
      return "policy:" + reference.policyLiteral.id + ":" + reference.encodedComponent;
    const value = reference.policyLiteral.value;
    const type = groundTypeTag(groundTypeForLiteral(value));
    if (reference.encodedComponent === "typeCode") return "policy:type:" + type;
    const payload = value.kind === "identity" ? value.id : value.value;
    return (
      "policy:value:" +
      stringifyValues([
        type,
        typeof payload === "number" || typeof payload === "bigint"
          ? normalizeInteger(payload)
          : payload,
      ])
    );
  };
  const parameterKey = (reference: ParameterReference): string =>
    reference.kind === "query-slot"
      ? "query:" + reference.querySlot + ":" + reference.encodedComponent
      : reference.kind === "context-term"
        ? `context:${reference.factIndex}:${reference.argumentPosition}:${reference.encodedComponent}`
        : reference.kind === "policy-literal"
          ? policyParameterKey(reference)
          : JSON.stringify(reference);
  const canonicalTokens: string[] = [];
  const tokenByKey = new Map<string, string>();
  const parameterToken = (reference: ParameterReference): string => {
    const token = `__relational_parameter_${pending.length}__`;
    const key = parameterKey(reference);
    const canonical = tokenByKey.get(key) ?? token;
    tokenByKey.set(key, canonical);
    canonicalTokens.push(canonical);
    pending.push(reference);
    return token;
  };
  const canonical = (sql: string): string =>
    sql.replace(parameterTokens, (token, index: string | undefined) =>
      index === undefined ? token : canonicalTokens[Number(index)],
    );
  const predicateParts = new Map<string, readonly string[]>();
  const optimizePredicates = !plan.checkWithProof && !plan.proofSource;
  const factorCheckExclusions =
    optimizePredicates &&
    plan.semantic.result.kind === "check" &&
    !composition &&
    layout.kind === "split-table" &&
    layout.tables.every((table) => table.sql === undefined && table.mappedScanSql === undefined);
  let renderingWitness = false;
  let aliases = 0;
  const alias = () => `r${aliases++}`;
  let recoveryBindings: {
    readonly aliases: Map<string, string>;
    readonly resolved: Map<string, TermColumns>;
    readonly deferred: Set<string>;
    readonly stored: Set<string>;
  } | null = null;
  const blank = (): Fragment => ({ from: [], where: [], terms: new Map(), recursive: 0 });
  const physical = (index: number): TermColumns =>
    Object.fromEntries(components.map((c) => [c, `t${index}_${c}`])) as unknown as TermColumns;
  const qualify = (name: string, columns: TermColumns): TermColumns =>
    Object.fromEntries(
      components.map((c) => [c, `${quote(name)}.${quote(columns[c]!)}`]),
    ) as unknown as TermColumns;
  const nullTerm = Object.fromEntries(components.map((c) => [c, "NULL"])) as unknown as TermColumns;
  const referenceTarget = (
    op: Operator,
    current: string | null,
  ): { name: string; recursive: boolean } => {
    if (op.kind !== "reference") throw new Error("Expected a relational CTE reference");
    const definition = definitions.get(op.definition)!;
    const seed = current !== null && transitiveClosures.get(current)?.seedReference === op.id;
    const recursive =
      !sourceDefinitions.has(op.definition) &&
      !seed &&
      current !== null &&
      definition.region === current;
    return {
      name: seed
        ? `${regionNames.get(current!)}_seed`
        : recursive
          ? regionNames.get(current!)!
          : names.get(op.definition)!,
      recursive,
    };
  };
  const reachabilityNames = new Map<string, string>();
  const reachabilityName = (op: Operator): string => {
    if (op.kind !== "reachability-check") throw Error("Expected reachability operator");
    const input = op.invocation.input.id;
    if (!reachabilityNames.has(input))
      reachabilityNames.set(input, `reachability_${reachabilityNames.size}`);
    return reachabilityNames.get(input)!;
  };
  const inlineUses = new Map<string, number>();
  const countUses = (op: Operator): void => {
    if (op.kind === "reference")
      inlineUses.set(op.definition, (inlineUses.get(op.definition) ?? 0) + 1);
    operatorChildren(op).forEach(countUses);
  };
  countUses(physicalPlan.root);
  plan.definitions.forEach((definition) => countUses(definition.input));
  const hasInliningBarrier = (op: Operator): boolean =>
    op.kind === "anti" ||
    (op.kind === "select" && op.predicate.kind === "compare") ||
    operatorChildren(op).some(hasInliningBarrier);
  const inlineHelpers =
    !hasInliningBarrier(physicalPlan.root) &&
    !plan.definitions.some((definition) => hasInliningBarrier(definition.input)) &&
    !plan.checkWithProof &&
    !plan.proofSource &&
    !plan.reachabilitySource &&
    !plan.fixedpoints.length;
  const inlining = new Set<string>();
  const renderedReachability = new Set<string>();
  const emptyOperators = new WeakMap<Operator, boolean>();
  const checkingDefinitions = new Set<string>();
  /** Proves absence from operator structure and this statement's captured source catalog. */
  const knownEmpty = (operator: Operator): boolean => {
    const cached = emptyOperators.get(operator);
    if (cached !== undefined) return cached;
    let empty = false;
    switch (operator.kind) {
      case "empty":
        empty = true;
        break;
      case "scan": {
        if (!tablesByPredicate) break;
        const { name, arity } = semanticDefinitions.get(operator.definition)!.predicate;
        const key = sqlitePredicateKey(name, arity);
        empty = !tablesByPredicate.has(key) && !contextByPredicate?.has(key);
        break;
      }
      case "reference": {
        const definition = definitions.get(operator.definition);
        if (definition && definition.region === null && !checkingDefinitions.has(definition.id)) {
          checkingDefinitions.add(definition.id);
          empty = knownEmpty(definition.input);
          checkingDefinitions.delete(definition.id);
        }
        break;
      }
      case "select":
      case "project":
      case "exists":
        empty = knownEmpty(operator.input);
        break;
      case "union":
        empty = operator.inputs.every(knownEmpty);
        break;
      case "join":
        empty = knownEmpty(operator.left) || knownEmpty(operator.right);
        break;
      case "anti":
        empty = knownEmpty(operator.input);
        break;
    }
    emptyOperators.set(operator, empty);
    return empty;
  };
  const operatorDependencies = (root: Operator, current: string | null): string[] => {
    const dependencies = new Set<string>();
    const visited = new Set<string>();
    const visit = (operator: Operator): void => {
      if (visited.has(operator.id)) return;
      visited.add(operator.id);
      if (operator.kind === "reachability-check") {
        dependencies.add(reachabilityName(operator));
        return;
      }
      if (operator.kind === "reference") dependencies.add(referenceTarget(operator, current).name);
      for (const child of operatorChildren(operator)) visit(child);
    };
    visit(root);
    return [...dependencies];
  };
  /** Keeps immutable literal and dynamic slot references separate until placeholder allocation. */
  function expression(e: Expression, terms: Terms): TermColumns {
    if (e.kind === "proof-route") return { typeCode: "3", val: String(e.index) };
    if (e.kind === "term-type") {
      const value = expression(e.value, terms);
      const tags = [
        [1, stringifyValues(["constant", "str"])],
        [2, stringifyValues(["constant", "bool"])],
        [3, stringifyValues(["constant", "int"])],
        ...[
          ...new Set([
            ...identityNames,
            ...capabilities.identityCodec.entries.map((entry) => entry.type),
          ]),
        ].map((type) => [identityCode(type), stringifyValues(["identity", type])]),
      ];
      return {
        typeCode: "1",
        val: `CASE ${value.typeCode} ${tags.map(([code, tag]) => `WHEN ${code} THEN ${literal(String(tag))}`).join(" ")} END`,
      };
    }
    if (e.kind === "ground-type") return { typeCode: "1", val: literal(groundTypeTag(e.type)) };
    if (e.kind === "column") {
      const term = terms.get(e.column) ?? recoveryBindings?.resolved.get(e.column);
      if (!term)
        throw new RelationalFailure(
          "invalid",
          "missing-column",
          `Column ${e.column} is unavailable during rendering.`,
        );
      return term;
    }
    if (e.kind === "query-slot" && composition?.kind === "exists") {
      const slot = slots.get(e.slot)!;
      if (composition.actorColumn && slot.argumentPosition === 0)
        return {
          typeCode: String(typeCode(slot.type)),
          val: '(SELECT "actor" FROM "verdict_outer_column") COLLATE BINARY',
        };
      if (slot.argumentPosition === composition.position)
        return { typeCode: String(typeCode(slot.type)), val: `${sqlOuterColumn()} COLLATE BINARY` };
    }
    return Object.fromEntries(
      components.map((component) => {
        const reference: ParameterReference =
          e.kind === "query-slot"
            ? {
                kind: "query-slot",
                querySlot: e.slot,
                type: slots.get(e.slot)!.type,
                encodedComponent: component,
              }
            : {
                kind: "policy-literal",
                policyLiteral: literals.get(e.literal)!,
                encodedComponent: component,
              };
        const type =
          e.kind === "query-slot"
            ? slots.get(e.slot)!.type
            : groundTypeForLiteral(literals.get(e.literal)!.value);
        if (component === "typeCode") return [component, String(typeCode(type))];
        if (reference.kind === "policy-literal" && options.inlinePolicyLiterals !== false) {
          const encoded = codec!.encode(reference.policyLiteral.value);
          if (encoded.typeCode === 3 || typeof encoded.val === "number")
            return [component, String(encoded.val)];
          if (!encoded.val.includes("\0")) return [component, literal(encoded.val)];
        }
        const token = parameterToken(reference);
        return [
          component,
          component === "val" && type.kind === "constant" && type.valueType === "number"
            ? `CAST(${token} AS INTEGER)`
            : token,
        ];
      }),
    ) as unknown as TermColumns;
  }
  /**
   * Renders a filter and records the top-level equality conjuncts for fragment deduplication.
   * The optional input guarantees use the output column IDs of the filter's input.
   */
  function predicate(p: Predicate, terms: Terms, guarantees?: ColumnGuards): string | null {
    const remember = (parts: readonly string[]): string | null => {
      if (!parts.length) return null;
      const sql = parts.join(" AND ");
      if (optimizePredicates && !renderingWitness) predicateParts.set(sql, parts);
      return sql;
    };
    const implied = (column: Expression, component: EncodedComponent, rhs: string): boolean =>
      column.kind === "column" &&
      guarantees?.get(columnComponent(column.column, component))?.has(canonical(rhs)) === true;
    if (p.kind === "type") {
      const t = expression(p.value, terms);
      const code = String(typeCode(p.type));
      return implied(p.value, "typeCode", code) ? null : remember([`${t.typeCode} = ${code}`]);
    }
    if (p.kind === "literal-set") {
      const column = expression(p.value, terms);
      const values = p.literals.map((literal) => expression(literal, terms));
      const code = values[0].typeCode;
      const parts =
        column.typeCode === code || implied(p.value, "typeCode", code)
          ? []
          : [`${column.typeCode} = ${code}`];
      return remember([...parts, `${column.val} IN (${values.map((v) => v.val).join(", ")})`]);
    }
    const l = expression(p.left, terms),
      r = expression(p.right, terms);
    if (p.kind === "equal" || p.operator === "eq" || p.operator === "neq") {
      const negated = p.kind === "compare" && p.operator === "neq";
      const ground = !negated && guarantees ? groundEquality(p) : null;
      let hasComparison = false;
      const equal = components.flatMap((component) => {
        const left = l[component]!,
          right = r[component]!;
        if (left === right) return [];
        hasComparison = true;
        if (ground && implied(ground.column, component, ground.reversed ? left : right)) return [];
        if (component === "typeCode" && /^-?\d+$/.test(left) && /^-?\d+$/.test(right)) return ["0"];
        return [`${left} IS ${right}`];
      });
      if (negated) return `NOT (${equal.join(" AND ") || "1"})`;
      return hasComparison ? remember(equal) : "1";
    }
    const op = { gt: ">", gte: ">=", lt: "<", lte: "<=" }[p.operator];
    const comparable = `${l.typeCode} IN (1, 2, 3) AND ${r.typeCode} IN (1, 2, 3)`;
    return `${comparable} AND ${l.typeCode} = ${r.typeCode} AND ${l.val} ${op} ${r.val}`;
  }
  /** Renders conjuncts in order. Producers group any disjunctions before passing them here. */
  function renderWhere(where: readonly string[]): string {
    if (!where.length) return "";
    const seen = new Set<string>();
    const groups: string[] = [];
    for (const clause of where) {
      const parts =
        optimizePredicates && !renderingWitness ? predicateParts.get(clause) : undefined;
      const retained = (parts ?? [clause]).filter((part) => {
        const key = parts ? canonical(part) : part;
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
      });
      if (retained.length) groups.push(retained.join(" AND "));
    }
    return groups.length ? ` WHERE ${groups.join(" AND ")}` : "";
  }
  /** Projects fragments into positional physical columns, including nullary relation membership. */
  function select(
    f: Fragment,
    columns: readonly { id: string }[],
    extra: readonly string[] = [],
    normalizeIntegerOutput = false,
  ): string {
    const projection = columns.flatMap((column, index) => {
      const term = f.terms.get(column.id)!;
      const value = normalizeIntegerOutput ? integerOutput(term.typeCode!, term.val!) : term.val!;
      return [
        `${term.typeCode!} AS ${quote(physical(index).typeCode!)}`,
        `${value} AS ${quote(physical(index).val!)}`,
      ];
    });
    return `SELECT ${[...projection, ...extra].join(", ") || '1 AS "unit"'}${f.from.length ? ` FROM ${f.from.join(", ")}` : ""}${renderWhere(f.where)}`;
  }
  /** Reuses one completed relation or direct recursive-table reference with an SCC discriminator. */
  function relation(
    op: Extract<Operator, { kind: "scan" | "reference" }>,
    current: string | null,
  ): Fragment {
    if (op.kind === "reference" && recoveryBindings?.deferred.has(op.id)) {
      const f = blank();
      for (const column of op.columns)
        f.terms.set(column.id, recoveryBindings.resolved.get(column.id)!);
      return f;
    }
    if (op.kind === "reference" && recoveryBindings?.stored.has(op.id))
      op = { ...op, kind: "scan" };
    const f = blank(),
      a = recoveryBindings?.aliases.get(op.id) ?? alias(),
      definition = semanticDefinitions.get(op.definition)!;
    if (op.kind === "scan") {
      const { name, arity } = definition.predicate;
      const key = tablesByPredicate || contextByPredicate ? sqlitePredicateKey(name, arity) : "";
      // Persisted rows cannot populate request-only runtime relations.
      const table = isRuntimePredicate(name)
        ? undefined
        : layout.kind === "single-table"
          ? layout
          : tablesByPredicate?.get(key);
      const mappedScanSql = table && "mappedScanSql" in table ? table.mappedScanSql : undefined;
      const mappedMembership = mappedScanSql && plan.semantic.result.kind === "check";
      const context = contextByPredicate?.get(key);
      const tableSql = mappedScanSql
        ? mappedMembership || context
          ? mappedScanSql
          : `SELECT DISTINCT * FROM (${mappedScanSql})`
        : table && "sql" in table
          ? table.sql
          : undefined;
      const from = tableSql ? `(${tableSql})` : table ? quote(table.table) : "";
      if (!table && !context) {
        f.addresses = new Map([[op.id, "NULL"]]);
        f.where.push("0");
        op.columns.forEach((c) => f.terms.set(c.id, nullTerm));
        return f;
      }
      if (table && table.terms.length < op.columns.length)
        throw new RelationalFailure(
          "unsupported",
          "store-arity",
          "The store has too few term columns.",
        );
      if (context) {
        const columns = op.columns.flatMap((_, i) =>
          components.map((component) => physical(i)[component]!),
        );
        const tuples = context.map(
          ({ fact, index }) =>
            `(${fact.terms
              .flatMap((_, term) =>
                components.map((component) => {
                  return parameterToken({
                    kind: "context-term",
                    factIndex: index,
                    argumentPosition: term,
                    encodedComponent: component,
                  });
                }),
              )
              .join(", ")})`,
        );
        const affinities = mappedAffinities?.byPredicate.get(key);
        const inline = `SELECT ${columns
          .map((column, i) => {
            const input = `column${i + 1}`;
            const component = components[i % components.length];
            if (component === "typeCode") return `${input} AS ${quote(column)}`;
            const affinity = affinities?.[Math.floor(i / components.length)];
            const value = affinity
              ? `CAST(${input} AS ${affinity})`
              : `CASE column${i} WHEN 3 THEN CAST(${input} AS INTEGER) ELSE ${input} END`;
            return `${value} AS ${quote(column)}`;
          })
          .join(", ")} FROM (VALUES ${tuples.join(", ")})`;
        const stored = table
          ? `SELECT ${table.terms
              .slice(0, op.columns.length)
              .flatMap((term, i) =>
                components.map(
                  (component) => `${quote(term[component]!)} AS ${quote(physical(i)[component]!)}`,
                ),
              )
              .join(
                ", ",
              )} FROM ${from}${layout.kind === "single-table" ? ` WHERE ${quote(layout.predicateColumn)} = ${literal(definition.predicate.name)} AND ${quote(layout.arityColumn)} = ${definition.predicate.arity}` : ""} ${mappedMembership ? "UNION ALL" : "UNION"} `
          : "";
        f.from.push(`(${stored}${inline}) AS ${quote(a)}`);
        f.addresses = new Map([[op.id, "NULL"]]);
        op.columns.forEach((c, i) => f.terms.set(c.id, qualify(a, physical(i))));
      } else {
        f.from.push(`${from} AS ${quote(a)}`);
        f.addresses = new Map([
          [
            op.id,
            table!.factIdColumn === null
              ? "NULL"
              : `CAST(${quote(a)}.${quote(table!.factIdColumn)} AS TEXT)`,
          ],
        ]);
        if (layout.kind === "single-table")
          f.where.push(
            `${quote(a)}.${quote(layout.predicateColumn)} = ${literal(definition.predicate.name)}`,
            `${quote(a)}.${quote(layout.arityColumn)} = ${definition.predicate.arity}`,
          );
        op.columns.forEach((c, i) => f.terms.set(c.id, qualify(a, table!.terms[i])));
      }
    } else {
      // Support batches use completed original relations; only the tuple-recursion arm uses S.
      const target = referenceTarget(op, current);
      f.from.push(`${quote(target.name)} AS ${quote(a)}`);
      if (target.recursive) {
        f.recursive = 1;
        f.where.push(`${quote(a)}."member" = ${literal(op.definition)}`);
      }
      op.columns.forEach((c, i) => f.terms.set(c.id, qualify(a, physical(i))));
    }
    return f;
  }
  const closureSelections = plan.maintainedClosures ?? [];
  const [sqliteMajor, sqliteMinor] = capabilities.sqlite.version.split(".").map(Number);
  const binaryProofJson =
    closureSelections.length > 0 && (sqliteMajor > 3 || (sqliteMajor === 3 && sqliteMinor >= 45));
  const closureByDefinition = new Map(
    closureSelections.flatMap((selection) =>
      selection.definitions.map((id) => [id, selection] as const),
    ),
  );
  const closureGuards = new Map<string, string>();
  function closureUsable(selection: (typeof closureSelections)[number]): string {
    const cached = closureGuards.get(selection.consumer.definition);
    if (cached) return cached;
    const source = plan.semantic.recursionAnalysis!.source.definitions.find(
      (definition) => definition.id === selection.consumer.edgeDefinition,
    )!;
    const edge = [...semanticDefinitions.values()].find(
      (definition) =>
        definition.predicate.name === source.predicate.name && definition.predicate.arity === 2,
    )!;
    const columns = edge.formals.map((id) => ({ id, type: { kind: "any" as const } }));
    const probes = source.clauses.map((clause) => {
      const stored = relation(
        {
          kind: "scan",
          id: "closure-policy-edge",
          origins: [edge.id],
          definition: edge.id,
          columns,
          demand: null,
          specialization: null,
          semantics: "set",
        },
        null,
      );
      clause.head.forEach((term, position) => {
        if (term.kind === "variable") throw Error("Unbound fixed closure edge");
        const value = expression(term, new Map()),
          fact = stored.terms.get(columns[position].id)!;
        stored.where.push(
          components.map((component) => `${value[component]} IS ${fact[component]}`).join(" AND "),
        );
      });
      return `EXISTS (${select(stored, columns)})`;
    });
    const guard = [closureGuard(selection), ...probes].join(" AND ");
    closureGuards.set(selection.consumer.definition, guard);
    return guard;
  }
  function closureSeeds(selection: (typeof closureSelections)[number]): string {
    const definition = definitions.get(selection.definitions[0])!;
    const stored = relation(
      {
        ...definition.input,
        kind: "scan",
        definition: definition.id,
        columns: definition.columns,
        demand: null,
        specialization: null,
      },
      null,
    );
    const rows = [select(stored, definition.columns)];
    for (const clause of selection.consumer.clauses)
      if (clause.kind === "fixed-seed") {
        rows.push(
          `SELECT ${clause.head
            .flatMap((term, position) => {
              if (term.kind === "variable") throw Error("Unbound closure seed");
              const value = expression(term, new Map());
              return components.map(
                (component) => `${value[component]} AS ${quote(physical(position)[component]!)}`,
              );
            })
            .join(", ")}`,
        );
      }
    return rows.join(" UNION ");
  }
  const propagateGuards =
    optimizePredicates &&
    capabilities.layout.kind === "split-table" &&
    capabilities.layout.tables.every((table) => !table.sql);
  const operatorGuards = new WeakMap<Operator, ColumnGuards>();

  /**
   * Derives per-component guards for managed compact columns. Compound outputs retain a
   * guard only when every arm exposes the same comparison over a compatible component.
   * An empty set marks an eligible component without a known equality.
   */
  function columnGuards(op: Operator): ColumnGuards {
    const cached = operatorGuards.get(op);
    if (cached) return cached;
    operatorGuards.set(op, noGuards);
    const guards = deriveColumnGuards(op);
    operatorGuards.set(op, guards);
    return guards;
  }

  function deriveColumnGuards(op: Operator): ColumnGuards {
    const guards = new Map<string, ReadonlySet<string>>();
    const copy = (result: string, input: string, source: ColumnGuards): void => {
      for (const component of components) {
        const values = source.get(columnComponent(input, component));
        if (values) guards.set(columnComponent(result, component), values);
      }
    };
    switch (op.kind) {
      case "scan":
        if (knownEmpty(op)) return noGuards;
        for (const column of op.columns)
          for (const component of components)
            guards.set(columnComponent(column.id, component), eligibleComponent);
        return guards;
      case "reference": {
        const definition = definitions.get(op.definition);
        if (!definition || definition.region !== null || closureByDefinition.has(op.definition))
          return noGuards;
        const source = columnGuards(definition.input);
        op.columns.forEach((column, i) => copy(column.id, definition.input.columns[i].id, source));
        return guards;
      }
      case "project": {
        const source = columnGuards(op.input);
        for (const { column, value } of op.values) {
          if (value.kind === "column") {
            copy(column.id, value.column, source);
          } else if (isGround(value)) {
            const term = expression(value, noTerms);
            guards.set(
              columnComponent(column.id, "typeCode"),
              new Set([canonical(term.typeCode!)]),
            );
            // CAST projections give the output numeric affinity, unlike managed payload columns.
            if (!term.val!.startsWith("CAST("))
              guards.set(columnComponent(column.id, "val"), new Set([canonical(term.val!)]));
          }
        }
        return guards;
      }
      case "select": {
        const source = columnGuards(op.input);
        if (!source.size) return source;
        const p = op.predicate;
        const output = new Map(source);
        const add = (column: string, component: EncodedComponent, rhs: string): void => {
          const key = columnComponent(column, component);
          const previous = source.get(key);
          if (previous) output.set(key, new Set([...previous, canonical(rhs)]));
        };
        if (p.kind === "type" && p.value.kind === "column") {
          add(p.value.column, "typeCode", String(typeCode(p.type)));
        } else if (p.kind === "equal" || (p.kind === "compare" && p.operator === "eq")) {
          const ground = groundEquality(p);
          if (!ground) return source;
          const value = expression(ground.value, noTerms);
          for (const component of components)
            add(ground.column.column, component, value[component]!);
        } else {
          return source;
        }
        return output;
      }
      case "join":
        return new Map([...columnGuards(op.left), ...columnGuards(op.right)]);
      case "anti":
        return columnGuards(op.input);
      case "union": {
        const arms = op.inputs.filter((input) => !knownEmpty(input));
        if (!arms.length) return noGuards;
        const sources = arms.map(columnGuards);
        op.columns.forEach((column, i) => {
          for (const component of components) {
            const sets = arms.map((arm, j) =>
              sources[j].get(columnComponent(arm.columns[i].id, component)),
            );
            const [first, ...rest] = sets;
            if (!first || rest.some((set) => !set)) continue;
            guards.set(
              columnComponent(column.id, component),
              new Set([...first].filter((value) => rest.every((set) => set!.has(value)))),
            );
          }
        });
        return guards;
      }
      default:
        return noGuards;
    }
  }

  /** Uses nested relational SELECTs outside fixedpoints; captures remain SQL outer references. */
  function child(op: Operator, outer: Terms, current: string | null, flat: boolean): Fragment[] {
    if (flat) return fragments(op, outer, current, true);
    if (
      options.unaryFusion !== false &&
      outer.size === 0 &&
      current === null &&
      compactUnaryEligible(op)
    )
      return fragments(op, outer, current, false);
    const a = recoveryBindings?.aliases.get(op.id) ?? alias(),
      f = blank();
    f.from.push(`(${query(op, outer, current, false)}) AS ${quote(a)}`);
    op.columns.forEach((column, index) => f.terms.set(column.id, qualify(a, physical(index))));
    return [f];
  }
  function simpleExpression(value: Expression): boolean {
    return (
      value.kind === "column" ||
      value.kind === "policy-literal" ||
      value.kind === "query-slot" ||
      value.kind === "proof-route"
    );
  }
  function unaryEligible(op: Operator): boolean {
    if (op.semantics !== "bag") return false;
    if (op.kind === "project") return op.values.every((v) => simpleExpression(v.value));
    if (op.kind === "select")
      return op.predicate.kind === "type" || op.predicate.kind === "literal-set"
        ? simpleExpression(op.predicate.value)
        : op.predicate.kind === "equal" &&
            simpleExpression(op.predicate.left) &&
            simpleExpression(op.predicate.right);
    return op.kind === "scan" || op.kind === "unit" || op.kind === "empty";
  }
  function setUnaryEligible(op: Operator): boolean {
    if (op.semantics !== "set") return false;
    if (op.kind === "project")
      return (
        op.values.every((value) => simpleExpression(value.value)) &&
        op.input.columns.every((column) =>
          op.values.some(
            (value) => value.value.kind === "column" && value.value.column === column.id,
          ),
        )
      );
    if (op.kind === "select")
      return op.predicate.kind === "type" || op.predicate.kind === "literal-set"
        ? simpleExpression(op.predicate.value)
        : op.predicate.kind === "equal" &&
            simpleExpression(op.predicate.left) &&
            simpleExpression(op.predicate.right);
    return (
      op.kind === "scan" || op.kind === "reference" || op.kind === "unit" || op.kind === "empty"
    );
  }
  function compactUnaryEligible(op: Operator): boolean {
    if (unaryEligible(op) || setUnaryEligible(op) || op.kind === "reference") return true;
    if (op.kind === "union" && op.semantics === "bag" && op.inputs.length === 1)
      return compactUnaryEligible(op.inputs[0]);
    if (op.kind !== "join") return false;
    // Bag joins have no deduplication boundary. Each child still retains its own set boundary.
    if (op.semantics === "bag") return true;
    const other = neutralJoinInput(op);
    return other !== null && compactUnaryEligible(other);
  }
  function neutralJoinInput(op: Extract<Operator, { kind: "join" }>): Operator | null {
    if (op.left.kind === "unit" && op.left.columns.length === 0) return op.right;
    if (op.right.kind === "unit" && op.right.columns.length === 0) return op.left;
    return null;
  }
  function unaryChild(
    op: Extract<Operator, { kind: "project" | "select" }>,
    outer: Terms,
    current: string | null,
    flat: boolean,
  ): Fragment[] {
    // Set substitution requires injective projections and stops at explicit union boundaries.
    // Atomic references keep the completed CTE intact; only its SELECT wrapper is removed.
    // Both modes stop at correlation, recursion and computed-expression boundaries.
    // Comparison witnesses keep their original input relation and separate rendering path.
    if (
      !flat &&
      outer.size === 0 &&
      current === null &&
      ((unaryEligible(op) && unaryEligible(op.input)) ||
        (options.unaryFusion !== false &&
          compactUnaryEligible(op) &&
          compactUnaryEligible(op.input)))
    )
      return fragments(op.input, outer, current, false);
    return child(op.input, outer, current, flat);
  }
  /** Composes relational operators without rediscovering semantic goals or SCC membership. */
  function literalDomain(op: Operator): op is Extract<Operator, { kind: "union" }> {
    return (
      op.kind === "union" &&
      op.semantics === "bag" &&
      op.inputs.length > 1 &&
      op.columns.length > 0 &&
      op.inputs.every(
        (input) =>
          input.kind === "project" &&
          input.semantics === "bag" &&
          input.input.kind === "unit" &&
          input.input.semantics === "bag" &&
          input.input.columns.length === 0 &&
          input.columns.length === op.columns.length &&
          input.values.length === op.columns.length &&
          input.columns.every(
            (column, i) =>
              stringifyValues(column.type) === stringifyValues(op.columns[i].type) &&
              input.values[i].column.id === column.id &&
              stringifyValues(input.values[i].column.type) === stringifyValues(column.type) &&
              (input.values[i].value.kind === "policy-literal" ||
                input.values[i].value.kind === "query-slot" ||
                input.values[i].value.kind === "proof-route"),
          ),
      )
    );
  }
  function fragments(
    op: Operator,
    outer: Terms,
    current: string | null,
    flat: boolean,
  ): Fragment[] {
    if (current === null && op.kind !== "empty" && knownEmpty(op))
      return fragments({ ...op, kind: "empty" }, outer, current, flat);
    if (flat && outer.size === 0 && current === null && literalDomain(op))
      return child(op, outer, current, false);
    switch (op.kind) {
      case "reachability-check": {
        const name = reachabilityName(op);
        if (!renderedReachability.has(name)) {
          renderedReachability.add(name);
          renderReachability(op, name, {
            components,
            capabilities,
            query: (input) => query(input, new Map(), null, true),
            dependencies: (input) => operatorDependencies(input, null),
            physical,
            qualify,
            record: recordCte,
          });
        }
        const f = blank(),
          a = alias();
        f.from.push(`${quote(name)} AS ${quote(a)}`);
        op.columns.forEach((column, index) => f.terms.set(column.id, qualify(a, physical(index))));
        return [f];
      }
      case "unit":
        return [blank()];
      case "empty": {
        const f = blank();
        f.where.push("0");
        op.columns.forEach((c) => f.terms.set(c.id, nullTerm));
        return [f];
      }
      case "scan":
        return [relation(op, current)];
      case "reference": {
        const definition = definitions.get(op.definition);
        const source = semanticDefinitions.get(op.definition);
        // Inline stored-only wrappers and singly consumed helpers. Shared derived unions stay CTEs.
        if (
          options.unaryFusion !== false &&
          inlineHelpers &&
          !recoveryBindings &&
          current === null &&
          outer.size === 0 &&
          definition &&
          source &&
          !inlining.has(op.definition) &&
          definition.input.columns.every((column, i) => column.id === definition.columns[i]?.id) &&
          (source.clauses.length === 0 || inlineUses.get(op.definition) === 1)
        ) {
          inlining.add(op.definition);
          const inputs = child(definition.input, outer, current, false);
          inlining.delete(op.definition);
          return inputs.map((input) => ({
            ...input,
            terms: new Map(
              op.columns.map((column, i) => [
                column.id,
                input.terms.get(definition.columns[i].id)!,
              ]),
            ),
          }));
        }
        return [relation(op, current)];
      }
      case "union": {
        const live = op.inputs.filter((input) => current !== null || !knownEmpty(input));
        if (
          live.length > 1 &&
          current === null &&
          outer.size === 0 &&
          factorCheckExclusions &&
          !renderingWitness
        ) {
          const exclusions = live.map(projectedExclusion).filter((item) => item !== undefined);
          const first = exclusions[0];
          if (
            first &&
            exclusions.length === live.length &&
            exclusions.every((item) => item.signature === first.signature)
          ) {
            const rows = exclusions.flatMap(({ positive }) =>
              child(positive, outer, null, flat).map((row) => select(row, positive.columns)),
            );
            if (rows.length) {
              const f = blank();
              const label = alias();
              const sql = compounds.union(rows, op.semantics, capabilities.limits.maxCompoundTerms);
              f.from.push(`(${sql}) AS ${quote(label)}`);
              op.columns.forEach((column, i) =>
                f.terms.set(column.id, qualify(label, physical(i))),
              );
              const captured = new Map(
                [...first.correlation].map(([column, i]) => [
                  column,
                  f.terms.get(op.columns[i].id)!,
                ]),
              );
              f.where.push(`NOT EXISTS (${existenceQuery(first.inner, captured)})`);
              return [f];
            }
          }
        }
        return live.flatMap((input) =>
          child(input, outer, current, flat).map((f) => ({
            ...f,
            terms: new Map(op.columns.map((c, i) => [c.id, f.terms.get(input.columns[i].id)!])),
          })),
        );
      }
      case "join": {
        const neutralInput = neutralJoinInput(op);
        if (
          options.unaryFusion !== false &&
          !flat &&
          outer.size === 0 &&
          current === null &&
          neutralInput
        )
          return compactUnaryEligible(neutralInput)
            ? fragments(neutralInput, outer, current, false)
            : child(neutralInput, outer, current, false);
        const left = child(op.left, outer, current, flat),
          right = child(op.right, outer, current, flat);
        return left.flatMap((l) =>
          right.map((r) => ({
            from: [...l.from, ...r.from],
            where: [...l.where, ...r.where],
            terms: new Map([...l.terms, ...r.terms]),
            recursive: l.recursive + r.recursive,
            addresses: new Map([...(l.addresses ?? []), ...(r.addresses ?? [])]),
          })),
        );
      }
      case "select": {
        const guarantees =
          propagateGuards && !renderingWitness && !outer.size && current === null
            ? columnGuards(op.input)
            : undefined;
        return unaryChild(op, outer, current, flat).map((f) => {
          const filter = predicate(op.predicate, termsInScope(outer, f.terms), guarantees);
          return filter === null ? f : { ...f, where: [...f.where, filter] };
        });
      }
      case "project":
        return unaryChild(op, outer, current, flat).map((f) => {
          const scope = termsInScope(outer, f.terms);
          return {
            ...f,
            terms: new Map(op.values.map((v) => [v.column.id, expression(v.value, scope)])),
          };
        });
      case "anti":
        if (current === null && knownEmpty(op.inner))
          return fragments(op.input, outer, current, flat);
        return child(op.input, outer, current, flat).map((f) => {
          const scope = termsInScope(outer, f.terms);
          const probe =
            current === null && !renderingWitness
              ? existenceQuery(op.inner, scope)
              : query(op.inner, scope, null, true);
          return { ...f, where: [...f.where, `NOT EXISTS (${probe})`] };
        });
      case "exists": {
        const f = blank();
        const probe =
          current === null && !renderingWitness
            ? existenceQuery(op.input, outer)
            : query(op.input, outer, current, flat);
        f.where.push(`EXISTS (${probe})`);
        return [f];
      }
    }
  }

  function recoveryFragments(
    input: Operator,
    head: readonly Expression[],
    bound: readonly TermColumns[],
    deferredDefinitions: readonly string[],
  ): Fragment[] {
    const previous = recoveryBindings;
    const context = {
      aliases: new Map<string, string>(),
      resolved: new Map<string, TermColumns>(),
      deferred: new Set<string>(),
      stored: new Set<string>(),
    };
    recoveryBindings = context;
    try {
      const parents = new Map<string, string>();
      const find = (column: string): string => {
        const parent = parents.get(column);
        if (parent === undefined) {
          parents.set(column, column);
          return column;
        }
        if (parent === column) return column;
        const root = find(parent);
        parents.set(column, root);
        return root;
      };
      const equate = (left: Expression, right: Expression): void => {
        if (left.kind === "column" && right.kind === "column")
          parents.set(find(left.column), find(right.column));
      };
      const grounds: { column: string; value: Expression }[] = [];
      const sources: { column: string; value: TermColumns }[] = [];
      const candidates: Extract<Operator, { kind: "scan" | "reference" }>[] = [];
      const visit = (operator: Operator): void => {
        for (const column of operator.columns) find(column.id);
        if (operator.kind === "scan" || operator.kind === "reference") {
          const definition = semanticDefinitions.get(operator.definition)!;
          const directStored =
            operator.kind === "reference" &&
            definition.edb === "include" &&
            definition.clauses.length === 0 &&
            definition.region === null;
          if (operator.kind === "scan" || directStored) {
            context.aliases.set(operator.id, alias());
            if (directStored) context.stored.add(operator.id);
            const source = relation(operator, null);
            for (const [column, value] of source.terms) sources.push({ column, value });
          } else if (deferredDefinitions.includes(operator.definition)) candidates.push(operator);
          return;
        }
        if (operator.kind === "union") {
          if (literalDomain(operator)) {
            const name = alias();
            context.aliases.set(operator.id, name);
            operator.columns.forEach((column, position) =>
              sources.push({ column: column.id, value: qualify(name, physical(position)) }),
            );
          }
          return;
        }
        if (operator.kind === "exists") return;
        if (operator.kind === "project") {
          for (const value of operator.values) {
            equate({ kind: "column", column: value.column.id }, value.value);
            if (value.value.kind !== "column")
              grounds.push({ column: value.column.id, value: value.value });
          }
        }
        if (operator.kind === "select" && operator.predicate.kind === "equal") {
          const { left, right } = operator.predicate;
          equate(left, right);
          if (left.kind === "column" && right.kind !== "column")
            grounds.push({ column: left.column, value: right });
          if (right.kind === "column" && left.kind !== "column")
            grounds.push({ column: right.column, value: left });
        }
        if (operator.kind === "join") {
          visit(operator.left);
          visit(operator.right);
        } else if ("input" in operator) visit(operator.input);
      };
      visit(input);
      const anchors = new Map<string, TermColumns>();
      head.forEach((term, position) => {
        if (term.kind === "column") anchors.set(find(term.column), bound[position]);
      });
      for (const source of sources)
        if (!anchors.has(find(source.column))) anchors.set(find(source.column), source.value);
      const resolve = (): void => {
        for (const column of parents.keys()) {
          const anchor = anchors.get(find(column));
          if (anchor) context.resolved.set(column, anchor);
        }
      };
      resolve();
      const available = (value: Expression): boolean =>
        value.kind === "column"
          ? context.resolved.has(value.column)
          : value.kind === "term-type"
            ? available(value.value)
            : true;
      for (let remaining = grounds.length, changed = true; remaining && changed; ) {
        changed = false;
        for (const ground of grounds) {
          if (anchors.has(find(ground.column)) || !available(ground.value)) continue;
          anchors.set(find(ground.column), expression(ground.value, context.resolved));
          resolve();
          changed = true;
          remaining--;
        }
      }
      // A derived edge can supply the child tuple even when the recursive call occurs first.
      // Child permission probes wait until edge joins bind their complete tuple.
      for (const candidate of candidates) {
        if (candidate.columns.every((column) => context.resolved.has(column.id))) continue;
        if (recoveryReferences.has(candidate.id) || !names.has(candidate.definition)) continue;
        context.aliases.set(candidate.id, alias());
        const source = relation(candidate, null);
        for (const [column, value] of source.terms)
          if (!anchors.has(find(column))) anchors.set(find(column), value);
        resolve();
      }
      for (const candidate of candidates)
        if (
          !context.aliases.has(candidate.id) &&
          candidate.columns.every((column) => context.resolved.has(column.id))
        )
          context.deferred.add(candidate.id);
      return fragments(input, new Map(), null, true);
    } finally {
      recoveryBindings = previous;
    }
  }
  /** Converts compact SQLite integers to the exact text form expected by the row decoder. */
  function integerOutput(typeCode: string, value: string): string {
    return `CASE WHEN ${typeCode} = 3 THEN CAST(CAST(${value} AS INTEGER) AS TEXT) ELSE ${value} END`;
  }
  /** Converts result payloads after any compound, proof or validation boundary. */
  function integerBoundary(sql: string, columns: readonly string[]): string {
    return `SELECT ${columns
      .map((column) =>
        /^(parent_)?t[0-9]+_val$/.test(column)
          ? `${integerOutput(quote(column.replace(/_val$/, "_typeCode")), quote(column))} AS ${quote(column)}`
          : quote(column),
      )
      .join(", ")} FROM (${sql}) AS "integer_boundary"`;
  }
  /** Project only presence while preserving set boundaries inside the probe. */
  function existenceQuery(op: Operator, outer: Terms): string {
    const rows = fragments(op, outer, null, true);
    if (!rows.length) return 'SELECT 1 AS "unit" WHERE 0';
    return compounds.union(
      rows.map((row) => select(row, [])),
      "bag",
      capabilities.limits.maxCompoundTerms,
    );
  }

  /** Enforces compound limits and set semantics at explicit union boundaries. */
  function query(
    op: Operator,
    outer: Terms = new Map(),
    current: string | null = null,
    flat = false,
    normalizeIntegerOutput = false,
  ): string {
    if (!flat && outer.size === 0 && current === null && literalDomain(op)) {
      const rows = op.inputs.map((input) => {
        if (input.kind !== "project") throw new Error("Expected literal domain row");
        return `(${input.values
          .flatMap(({ value }) => {
            const term = expression(value, outer);
            return components.map((component) => term[component]!);
          })
          .join(", ")})`;
      });
      const f = blank(),
        a = alias();
      f.from.push(`(VALUES ${rows.join(", ")}) AS ${quote(a)}`);
      op.columns.forEach((column, i) =>
        f.terms.set(
          column.id,
          Object.fromEntries(
            components.map((component, j) => [
              component,
              `${quote(a)}.${quote(`column${i * components.length + j + 1}`)}`,
            ]),
          ) as unknown as TermColumns,
        ),
      );
      return select(f, op.columns, [], normalizeIntegerOutput);
    }
    const fs = fragments(op, outer, current, flat);
    if (!fs.length) {
      const f = blank();
      f.where.push("0");
      op.columns.forEach((c) => f.terms.set(c.id, nullTerm));
      return select(f, op.columns, [], normalizeIntegerOutput);
    }
    const compound = compounds.union(
      fs.map((f) => select(f, op.columns, [], normalizeIntegerOutput && fs.length === 1)),
      op.semantics,
      capabilities.limits.maxCompoundTerms,
    );
    return normalizeIntegerOutput && fs.length > 1
      ? integerBoundary(
          compound,
          op.columns.flatMap((_, i) => components.map((c) => physical(i)[c]!)),
        )
      : compound;
  }
  /** Prove that composition operands cannot contain identity values through their producers. */
  function mayBeIdentity(value: Expression, input: Operator, budget = 64): boolean {
    if (budget <= 0) return true;
    if (value.kind === "policy-literal")
      return literals.get(value.literal)?.value.kind !== "constant";
    if (value.kind === "query-slot") return slots.get(value.slot)?.type.kind !== "constant";
    if (value.kind !== "column") return false;
    const position = input.columns.findIndex((column) => column.id === value.column);
    if (position < 0) return true;
    const trace = (operator: Operator, id = value.column) =>
      mayBeIdentity({ kind: "column", column: id }, operator, budget - 1);
    switch (input.kind) {
      case "empty":
        return false;
      case "project":
        return mayBeIdentity(input.values[position].value, input.input, budget - 1);
      case "select":
        if (
          input.predicate.kind === "type" &&
          input.predicate.value.kind === "column" &&
          input.predicate.value.column === value.column
        )
          return input.predicate.type.kind === "identity";
        return trace(input.input);
      case "anti":
        return trace(input.input);
      case "join":
        return trace(
          input.right.columns.some((column) => column.id === value.column)
            ? input.right
            : input.left,
        );
      case "union":
        return input.inputs.some((branch) => trace(branch, branch.columns[position].id));
      case "reference": {
        const definition = definitions.get(input.definition);
        return (
          !definition ||
          definition.region !== null ||
          trace(definition.input, definition.input.columns[position].id)
        );
      }
      case "scan": {
        const definition = semanticDefinitions.get(input.definition);
        if (!definition || layout.kind !== "split-table") return true;
        const { name, arity } = definition.predicate;
        const key = sqlitePredicateKey(name, arity);
        const table = isRuntimePredicate(name) ? undefined : tablesByPredicate?.get(key);
        return (
          (table !== undefined && table.mappedIdentityPositions?.[position] !== false) ||
          (contextByPredicate
            ?.get(key)
            ?.some(({ fact }) => fact.terms[position].kind === "identity") ??
            false)
        );
      }
      default:
        return true;
    }
  }

  /** Detects invalid operands at their input relation, before later filters can discard evidence. */
  const comparisonWitnessDependencies = new Set<string>();
  function invalidComparisons(op: Operator, ambient: Fragment = blank()): string[] {
    switch (op.kind) {
      case "reachability-check":
        return reachabilityChildren(op).flatMap((input) => invalidComparisons(input, ambient));
      case "select": {
        const witnesses = invalidComparisons(op.input, ambient);
        if (
          op.predicate.kind !== "compare" ||
          op.predicate.operator === "eq" ||
          op.predicate.operator === "neq"
        )
          return witnesses;
        if (
          composition &&
          !mayBeIdentity(op.predicate.left, op.input) &&
          !mayBeIdentity(op.predicate.right, op.input)
        )
          return witnesses;
        for (const dependency of operatorDependencies(op.input, null))
          comparisonWitnessDependencies.add(dependency);
        for (const input of fragments(op.input, ambient.terms, null, true)) {
          const terms = new Map([...ambient.terms, ...input.terms]);
          const left = expression(op.predicate.left, terms),
            right = expression(op.predicate.right, terms);
          witnesses.push(
            select(
              {
                from: [...ambient.from, ...input.from],
                where: [
                  ...ambient.where,
                  ...input.where,
                  `(${identity(left)} OR ${identity(right)})`,
                ],
                terms: new Map(),
                recursive: 0,
              },
              [],
            ),
          );
        }
        return witnesses;
      }
      case "project":
      case "exists":
        return invalidComparisons(op.input, ambient);
      case "join":
        return [...invalidComparisons(op.left, ambient), ...invalidComparisons(op.right, ambient)];
      case "union":
        return op.inputs.flatMap((input) => invalidComparisons(input, ambient));
      case "anti": {
        const witnesses = invalidComparisons(op.input, ambient);
        for (const input of fragments(op.input, ambient.terms, null, true)) {
          const nested = invalidComparisons(op.inner, {
            from: [...ambient.from, ...input.from],
            where: [...ambient.where, ...input.where],
            terms: new Map([...ambient.terms, ...input.terms]),
            recursive: 0,
          });
          if (nested.length) {
            for (const dependency of operatorDependencies(op.input, null))
              comparisonWitnessDependencies.add(dependency);
          }
          witnesses.push(...nested);
        }
        return witnesses;
      }
      default:
        return [];
    }
  }
  const ctes: string[] = [];
  const cteNodes: RenderedCteGraph["nodes"][number][] = [];
  const cteEdges: RenderedCteGraph["edges"][number][] = [];
  const recordCte = (
    node: RenderedCteGraph["nodes"][number],
    dependencies: readonly string[],
    sql: string,
  ): void => {
    ctes.push(sql);
    cteNodes.push(node);
    for (const dependency of new Set(dependencies)) {
      if (!cteEdges.some((edge) => edge.from === node.name && edge.to === dependency)) {
        cteEdges.push({ from: node.name, to: dependency });
      }
    }
  };
  for (const region of plan.fixedpoints) {
    if (!capabilities.recursiveCte.supported)
      throw new RelationalFailure(
        "unsupported",
        "recursive-cte",
        "SQLite recursive CTEs are unavailable.",
      );
    const width = Math.max(
      ...region.members.map((m) => definitions.get(m.definition)!.columns.length),
    );
    const columns = [
      "member",
      ...Array.from({ length: width }, (_, i) => components.map((c) => physical(i)[c]!)).flat(),
    ];
    const seeds: string[] = [],
      steps: string[] = [];
    const fixedpointDependencies = new Set<string>();
    const seedDependencies = new Set<string>();
    const transitivity = transitiveClosures.get(region.id);
    if (transitivity) {
      const seedName = `${regionNames.get(region.id)}_seed`;
      recordCte(
        {
          name: seedName,
          kind: "transitive-seed",
          owner: { kind: "fixedpoint", id: region.id },
        },
        operatorDependencies(transitivity.seed, null),
        `${quote(seedName)} AS (${closureByDefinition.has(transitivity.definition) ? `SELECT * FROM (${query(transitivity.seed)}) WHERE NOT (${closureUsable(closureByDefinition.get(transitivity.definition)!)})` : query(transitivity.seed)})`,
      );
      fixedpointDependencies.add(seedName);
      seedDependencies.add(seedName);
      // Even an empty S must provide SQLite with a nonrecursive anchor.
      seeds.push(
        `SELECT ${literal(transitivity.definition)} AS "member", ${columns.slice(1).map(quote).join(", ")} FROM ${quote(seedName)}`,
      );
    }
    for (const member of region.members) {
      const d = definitions.get(member.definition)!;
      const inputs = transitivity
        ? [transitivity.step]
        : d.input.kind === "union"
          ? d.input.inputs
          : [d.input];
      for (const input of inputs) {
        for (const dependency of operatorDependencies(input, region.id)) {
          fixedpointDependencies.add(dependency);
        }
        const fs = fragments(input, new Map(), region.id, true);
        for (const f of fs) {
          const closure = closureByDefinition.get(d.id);
          if (closure && !f.recursive) f.where.push(`NOT (${closureUsable(closure)})`);
          if (f.recursive > Math.min(1, capabilities.recursiveCte.maxRecursiveReferences))
            throw new RelationalFailure(
              "unsupported",
              "nonlinear-recursion",
              "A recursive SELECT requires more than one reference to its fixedpoint table.",
            );
          const values = [
            `${literal(d.id)} AS "member"`,
            ...Array.from({ length: width }, (_, index) =>
              components.map(
                (component) =>
                  `${index < d.columns.length ? f.terms.get(d.columns[index].id)![component]! : "NULL"} AS ${quote(physical(index)[component]!)}`,
              ),
            ).flat(),
          ];
          const sql = `SELECT ${values.join(", ")}${f.from.length ? ` FROM ${f.from.join(", ")}` : ""}${renderWhere(f.where)}`;
          (f.recursive ? steps : seeds).push(sql);
          if (!f.recursive)
            for (const dependency of operatorDependencies(input, region.id))
              if (dependency !== regionNames.get(region.id)) seedDependencies.add(dependency);
        }
      }
    }
    if (steps.length > 1 && !capabilities.recursiveCte.compoundRecursiveTerms)
      throw new RelationalFailure(
        "unsupported",
        "compound-recursion",
        "The store does not support multiple recursive SELECT terms.",
      );
    const fixedpointName = regionNames.get(region.id)!;
    const selectedSeeds = compounds.recursiveSeeds({
      seeds,
      recursiveTerms: steps.length,
      limit: capabilities.limits.maxCompoundTerms,
      name: `${fixedpointName}_anchors`,
      columns,
    });
    if (selectedSeeds.pool) {
      recordCte(
        {
          name: selectedSeeds.pool.name,
          kind: "fixedpoint-seed",
          owner: { kind: "fixedpoint", id: region.id },
        },
        [...seedDependencies],
        `${quote(selectedSeeds.pool.name)} AS (${selectedSeeds.pool.sql})`,
      );
      fixedpointDependencies.add(selectedSeeds.pool.name);
    }
    recordCte(
      {
        name: fixedpointName,
        kind: transitivity ? "transitive-closure" : "fixedpoint",
        owner: { kind: "fixedpoint", id: region.id },
      },
      [...fixedpointDependencies],
      `${quote(fixedpointName)} (${columns.map(quote).join(", ")}) AS (${[...selectedSeeds.seeds, ...steps].join(" UNION ")})`,
    );
  }
  for (const definition of plan.definitions) {
    if (definition === rootInlineDefinition) continue;
    const name = names.get(definition.id)!;
    const dependencies = definition.region
      ? [regionNames.get(definition.region)!]
      : operatorDependencies(definition.input, null);
    let body = definition.region
      ? `SELECT ${definition.columns.flatMap((_, i) => components.map((c) => quote(physical(i)[c]!))).join(", ") || '1 AS "unit"'} FROM ${quote(regionNames.get(definition.region)!)} WHERE "member" = ${literal(definition.id)}`
      : query(definition.input);
    const closure = closureByDefinition.get(definition.id);
    if (closure)
      body = `SELECT * FROM (${closureMembership(
        closure,
        closureSeeds(closure),
        closure.sources?.map((source) => expression(source, new Map())),
      )}) WHERE ${closureUsable(closure)} UNION ${body}`;
    recordCte(
      { name, kind: "definition", owner: { kind: "definition", id: definition.id } },
      dependencies,
      `${quote(name)} AS ${physicalPlan.materializedDefinitions.has(definition.id) && (sqliteMajor > 3 || (sqliteMajor === 3 && sqliteMinor >= 35)) ? "MATERIALIZED " : ""}(${body})`,
    );
  }
  for (const source of plan.proofSource?.definitions ?? []) {
    const targets = new Set(
      plan.semantic.demandProgram?.adornments
        .filter((adornment) => adornment.sourceDefinition === source.id)
        .map((adornment) => adornment.definition) ?? [],
    );
    for (const normalized of plan.semantic.normalization?.definitions ?? []) {
      if (normalized.sourceDefinition !== source.id) continue;
      if (plan.definitions.some((definition) => definition.id === normalized.definition))
        targets.add(normalized.definition);
      for (const adornment of plan.semantic.demandProgram?.adornments ?? [])
        if (adornment.sourceDefinition === normalized.definition) targets.add(adornment.definition);
    }
    if (!targets.size)
      for (const prefix of ["edb:", "seed:"])
        if (plan.definitions.some((definition) => definition.id === prefix + source.id))
          targets.add(prefix + source.id);
    const projection =
      source.columns
        .flatMap((_, position) =>
          components.map((component) => quote(physical(position)[component]!)),
        )
        .join(", ") || '1 AS "unit"';
    const rows = [...targets].map(
      (target) => `SELECT ${projection} FROM ${quote(names.get(target)!)}`,
    );
    const body = rows.length
      ? rows.join(" UNION ")
      : `SELECT ${
          source.columns
            .flatMap((_, position) =>
              components.map((component) => `NULL AS ${quote(physical(position)[component]!)}`),
            )
            .join(", ") || '1 AS "unit"'
        } WHERE 0`;
    recordCte(
      {
        name: names.get(source.id)!,
        kind: "definition",
        owner: { kind: "definition", id: source.id },
      },
      [...targets].map((target) => names.get(target)!),
      `${quote(names.get(source.id)!)} AS (${body})`,
    );
  }
  renderingWitness = true;
  const witnesses = [
    ...plan.definitions.flatMap((definition) => invalidComparisons(definition.input)),
    ...invalidComparisons(plan.root),
  ];
  renderingWitness = false;
  const renderedRoot = physicalPlan.root;
  const normalizeRootOutput =
    !composition &&
    !witnesses.length &&
    !plan.checkWithProof &&
    renderedRoot.semantics === "bag" &&
    renderedRoot.columns.length > 0;
  const emptyProof = plan.checkWithProof && !witnesses.length && knownEmpty(renderedRoot);
  const storedCheck =
    !composition &&
    !witnesses.length &&
    tablesByPredicate &&
    !contextByPredicate &&
    !knownEmpty(renderedRoot)
      ? renderStoredCheck(
          plan.semantic,
          tablesByPredicate,
          (slot) => expression(slot, new Map()),
          quote,
        )
      : undefined;
  const directWalk =
    !composition &&
    !witnesses.length &&
    plan.reachabilitySource?.strategy === "resource-first-v1" &&
    !closureSelections.length &&
    tablesByPredicate &&
    !contextByPredicate &&
    capabilities.recursiveCte.supported &&
    capabilities.recursiveCte.maxRecursiveReferences > 0 &&
    capabilities.limits.maxCompoundTerms >= 2
      ? renderDirectWalkCheck(
          plan.semantic,
          tablesByPredicate,
          (term) => expression(term, new Map()),
          quote,
          capabilities.limits.maxCompoundTerms,
        )
      : undefined;
  if (directWalk) {
    const { name, owner, walk } = directWalk;
    recordCte({ name, kind: "reachability-walk", owner }, [name], walk);
  }
  const acyclicBranches =
    !storedCheck &&
    !directWalk &&
    !composition &&
    !witnesses.length &&
    !closureSelections.length &&
    tablesByPredicate &&
    !contextByPredicate &&
    compounds === flatCompounds &&
    !knownEmpty(renderedRoot)
      ? planAcyclicCheck(plan.semantic, tablesByPredicate, capabilities.limits.maxCompoundTerms)
      : undefined;
  let acyclicCheck: string | undefined;
  if (acyclicBranches) {
    const candidate = renderAcyclicCheck(
      acyclicBranches,
      (term) => {
        const rendered = expression(term, noTerms);
        return { typeCode: canonical(rendered.typeCode), val: canonical(rendered.val) };
      },
      typeCode,
      quote,
    );
    const parameters = new Set<string>();
    const checked = candidate.replace(parameterTokens, (token, index: string | undefined) => {
      if (index === undefined) return token;
      parameters.add(token);
      return "?" + capabilities.limits.maxParameters;
    });
    if (
      parameters.size <= capabilities.limits.maxParameters &&
      new TextEncoder().encode(checked).length <= capabilities.limits.maxSqlBytes
    )
      acyclicCheck = candidate;
  }
  let result = emptyProof
    ? 'SELECT NULL AS "proof_steps", 0 AS "proof_incomplete" WHERE 0'
    : (storedCheck ??
      directWalk?.sql ??
      acyclicCheck ??
      query(renderedRoot, new Map(), null, false, normalizeRootOutput));
  let resultColumns = emptyProof
    ? ["proof_steps", "proof_incomplete"]
    : plan.root.columns.flatMap((_, index) => components.map((c) => physical(index)[c]!));
  if (plan.checkWithProof && !emptyProof) {
    try {
      const rendered = renderCheckWithProof(plan.checkWithProof, {
        components,
        integer,
        fragments: (input) => fragments(input, new Map(), null, true),
        membership: plan.reachabilitySource || plan.maintainedClosures ? renderedRoot : undefined,
        maintainedClosures: closureSelections,
        binaryJson: binaryProofJson,
        closureGuard: closureUsable,
        closurePath: (selection, source, target) =>
          closurePredecessors(
            selection,
            source,
            target,
            closureSeeds(selection),
            binaryProofJson ? "jsonb" : "json",
          ),
        singleTableFacts: capabilities.layout.kind === "single-table",
        recoveryFragments,
        expression,
        ctes,
        maxCompoundTerms: capabilities.limits.maxCompoundTerms,
        boundedUnion: (selects) =>
          compounds.union(selects, "bag", capabilities.limits.maxCompoundTerms),
        stored: (id, terms, available) => {
          const definition =
            definitions.get(id) ??
            plan.reachabilitySource?.definitions.find((definition) => definition.id === id);
          if (!definition) throw Error(`Missing stored proof descriptor ${id}`);
          const stored = relation(
            {
              ...definition.input,
              kind: "scan",
              definition: id,
              demand: null,
              specialization: null,
              columns: definition.columns,
            },
            null,
          );
          terms.forEach((term, i) => {
            const left = expression(term, available),
              right = stored.terms.get(definition.columns[i].id)!;
            stored.where.push(components.map((c) => `${left[c]!} IS ${right[c]!}`).join(" AND "));
          });
          return `EXISTS (${select(stored, definition.columns)})`;
        },
      });
      result = rendered.sql;
      resultColumns = rendered.columns;
    } catch (error) {
      if (error instanceof Error && error.message.includes("compound SELECT limit"))
        throw new RelationalFailure("unsupported", "checkWithProof-compound-limit", error.message);
      throw error;
    }
  }
  if (witnesses.length && composition)
    throw new RelationalFailure(
      "unsupported",
      "unsupported-subquery-comparison",
      "SQL composition requires statically valid comparison operands.",
    );
  if (witnesses.length) {
    // Validation stays outside fixedpoint row identity and produces at most one error row.
    recordCte(
      {
        name: "invalid_comparison",
        kind: "validation",
        owner: { kind: "validation", id: "invalid-comparison" },
      },
      [...comparisonWitnessDependencies],
      `"invalid_comparison" AS (SELECT 1 WHERE ${witnesses.map((sql) => `EXISTS (${sql})`).join(" OR ")})`,
    );
    const errorValues = resultColumns.length
      ? resultColumns.map((column) => `NULL AS ${quote(column)}`).join(", ")
      : 'NULL AS "unit"';
    result = `SELECT 1 AS "invalid_identity_operand", ${errorValues} WHERE EXISTS (SELECT 1 FROM "invalid_comparison") UNION ALL SELECT 0 AS "invalid_identity_operand", "result".* FROM (${result}) AS "result" WHERE NOT EXISTS (SELECT 1 FROM "invalid_comparison")`;
  }
  if (
    !normalizeRootOutput &&
    resultColumns.some((column) => /^(parent_)?t[0-9]+_val$/.test(column))
  ) {
    const columns = [...(witnesses.length ? ["invalid_identity_operand"] : []), ...resultColumns];
    result = integerBoundary(result, columns);
  }
  let renderedCtes = storedCheck ? [] : ctes;
  let renderedNodes = storedCheck ? [] : cteNodes;
  let renderedEdges = storedCheck ? [] : cteEdges;
  if (!storedCheck) {
    const definitionsByName = new Map(
      ctes.map((sql) => [sql.match(/^"((?:""|[^"])*)"/)![1].replaceAll('""', '"'), sql]),
    );
    const referenced = (sql: string): string[] => {
      const names: string[] = [];
      for (const token of sql.matchAll(/'(?:''|[^'])*'|"((?:""|[^"])*)"/g)) {
        if (token[1] === undefined) continue;
        const name = token[1].replaceAll('""', '"');
        if (definitionsByName.has(name)) names.push(name);
      }
      return names;
    };
    // Simplification or proof inlining can remove the final use of a generated relation.
    const used = new Set(referenced(result));
    for (const name of used)
      for (const dependency of referenced(definitionsByName.get(name)!)) used.add(dependency);
    renderedCtes = [...definitionsByName].filter(([name]) => used.has(name)).map(([, sql]) => sql);
    renderedNodes = cteNodes.filter((node) => used.has(node.name));
    renderedEdges = cteEdges.filter((edge) => used.has(edge.from) && used.has(edge.to));
  }
  const withKeyword = renderedNodes.some(
    (node) => node.owner.kind === "fixedpoint" || node.owner.kind === "reachability",
  )
    ? "WITH RECURSIVE"
    : "WITH";
  let raw = `${renderedCtes.length ? `${withKeyword} ${renderedCtes.join(",\n")}\n` : ""}${result}`;
  if (composition?.kind === "enumerate") {
    const cast = composition.physicalType === "text" ? "TEXT" : "INTEGER";
    raw =
      renderedRoot.kind === "empty"
        ? `SELECT CAST(NULL AS ${cast}) AS "value" WHERE 0`
        : `SELECT DISTINCT CAST("t0_val" AS ${cast}) AS "value" FROM (${raw}) AS verdict_values`;
  } else if (composition?.kind === "exists") {
    const column = sqlOuterColumn();
    const actor = composition.actorColumn ? `, ${composition.actorColumn} AS "actor"` : "";
    const ctes = [
      `"verdict_outer_column" AS (SELECT ${composition.column} AS "value"${actor})`,
      ...renderedCtes,
    ];
    const storageType = composition.physicalType === "text" ? "text" : "integer";
    const actorStorage = composition.actorPhysicalType === "text" ? "text" : "integer";
    const actorCheck = composition.actorColumn
      ? ` AND typeof((SELECT "actor" FROM "verdict_outer_column")) = '${actorStorage}'`
      : "";
    raw =
      renderedRoot.kind === "empty"
        ? "FALSE"
        : `EXISTS (${withKeyword} ${ctes.join(", ")} SELECT 1 WHERE typeof(${column}) = '${storageType}'${actorCheck} AND EXISTS (${result}))`;
  }
  const parameters: ParameterReference[] = [];
  const parameterIndexes = new Map<string, number>();
  // Quoted metadata is opaque; only unquoted generated tokens carry parameter origins.
  const sql = raw.replace(parameterTokens, (token, index: string | undefined) => {
    if (index === undefined) return token;
    const reference = pending[Number(index)];
    const key = parameterKey(reference);
    const existing = parameterIndexes.get(key);
    if (existing !== undefined) return "?" + existing;
    parameters.push(reference);
    const position = parameters.length;
    parameterIndexes.set(key, position);
    return "?" + position;
  });
  if (parameters.length > capabilities.limits.maxParameters)
    throw new RelationalFailure(
      "unsupported",
      composition ? "parameter-limit-exceeded" : "parameter-limit",
      "SQL exceeds the declared SQLite parameter limit.",
    );
  return {
    sql,
    parameters,
    outputs: plan.root.columns.map((_, i) => physical(i)),
    cteGraph: { nodes: renderedNodes, edges: renderedEdges },
    ...(observeDiagnostics
      ? {
          diagnostic: {
            codecAssignments: evaluationIdentityAssignments(codec!),
            embeddedIdentityAssignments: [...embeddedIdentityAssignments!].flatMap(
              ([type, codes]) => [...codes].map((code) => ({ type, code })),
            ),
            payloadColumns: resultColumns.length ? [...resultColumns] : ["unit"],
            physicalColumns: [
              ...(witnesses.length ? ["invalid_identity_operand"] : []),
              ...(resultColumns.length ? resultColumns : ["unit"]),
            ],
            validation: witnesses.length
              ? {
                  kind: "identity-ordering" as const,
                  markerColumn: "invalid_identity_operand" as const,
                  markerIndex: 0 as const,
                  normalMarker: 0 as const,
                  invalidMarker: 1 as const,
                  invalidPayload: "nulls" as const,
                  payloadIndices: (resultColumns.length ? resultColumns : ["unit"]).map(
                    (_, index) => index + 1,
                  ),
                  rowWidth: Math.max(1, resultColumns.length) + 1,
                  beforePayload: true as const,
                  independentOfMembership: true as const,
                  outsideRecursiveIdentity: true as const,
                }
              : { kind: "none" as const },
          },
        }
      : {}),
  };
}

const parameterTokens = /'(?:''|[^'])*'|"(?:""|[^"])*"|__relational_parameter_(\d+)__/g;

// Presence identifies a component whose affinity permits carrying guards across a SELECT.
type ColumnGuards = ReadonlyMap<string, ReadonlySet<string>>;
const noGuards: ColumnGuards = new Map();
const eligibleComponent: ReadonlySet<string> = new Set();
const noTerms: Terms = new Map();
const columnComponent = (column: string, component: EncodedComponent): string =>
  `${column}:${component}`;

/**
 * Index stored alternatives once per render, retaining the first match.
 * @param layout Statement's split-table source catalog.
 * @returns One table per predicate signature.
 */
function indexSplitTables(layout: SplitLayout): Map<string, SplitLayout["tables"][number]> {
  const tables = new Map<string, SplitLayout["tables"][number]>();
  for (const table of layout.tables) {
    const key = sqlitePredicateKey(table.predicate.name, table.predicate.arity);
    if (!tables.has(key)) tables.set(key, table);
  }
  return tables;
}

/**
 * Group context rows without changing their original parameter indexes.
 * @param facts Context facts in capability order.
 * @returns Rows in their original order for each predicate signature.
 */
function indexContextRows(facts: ContextFacts): Map<string, ContextRow[]> {
  const rows = new Map<string, ContextRow[]>();
  facts.forEach((fact, index) => {
    const key = sqlitePredicateKey(fact.name, fact.terms.length);
    const row = { fact, index };
    const group = rows.get(key);
    if (group) group.push(row);
    else rows.set(key, [row]);
  });
  return rows;
}

/**
 * Resolve the columns available to a fragment. Local columns shadow outer ones.
 * @param outer Available columns from the enclosing query.
 * @param local Available columns from the fragment.
 * @returns A term lookup for expressions in the fragment.
 */
function termsInScope(outer: Terms, local: Terms): Terms {
  if (!outer.size) return local;
  if (!local.size) return outer;
  const combined = new Map(outer);
  for (const [column, term] of local) combined.set(column, term);
  return combined;
}

function isGround(value: Expression): boolean {
  return value.kind === "query-slot" || value.kind === "policy-literal";
}

/** Identifies a column tested against one statement-wide bound term. */
function groundEquality(p: Extract<Predicate, { kind: "equal" | "compare" }>) {
  if (p.left.kind === "column" && isGround(p.right))
    return { column: p.left, value: p.right, reversed: false };
  if (p.right.kind === "column" && isGround(p.left))
    return { column: p.right, value: p.left, reversed: true };
  return null;
}

/** Quotes capability-provided SQLite identifiers, never treating them as SQL fragments. */
function quote(value: string): string {
  return `"${value.replaceAll('"', '""')}"`;
}
function literal(value: string): string {
  return `'${value.replaceAll("'", "''")}'`;
}
