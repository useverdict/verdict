import { arrayPhysicalType, declaredContextTags } from "./context-array.js";
import type { ContextArray } from "./context-array.js";
import type {
  Column,
  GroundType,
  Expression,
  FixedpointRegion,
  Operator,
  PostgresPhysicalType,
  RelationalPlan,
  RelationalPredicate,
  SemanticPlan,
  SqlCompositionShape,
} from "@useverdict/engine/internal";
import {
  renderWhere,
  isRuntimePredicate,
  RUNTIME_PREDICATE_PREFIX,
} from "@useverdict/engine/internal";
import type { ContextDeclaration, GroundTerm } from "@useverdict/engine";
import type { ParameterReference } from "@useverdict/engine/internal";
import { renderPostgresReachability } from "./reachability.js";
import { normalizeInteger, parseInt64 } from "@useverdict/values";
import { sourceRelation, identifier, literal, PostgresBackendError, typeTag } from "./config.js";
import type { PostgresFactSource } from "./config.js";
import { groundTag, mappedSources, matchesContextFact } from "./fact-sources.js";
import type { ContextFact } from "./fact-sources.js";

import {
  literalSet,
  equality,
  mergeStorage,
  nativeComparison,
  nativeTerm,
  physicalTerm,
  physicalValue,
  projection,
} from "./columns.js";
import type { Storage, TermSql } from "./columns.js";
import { isTimestampStorage, timestampBound } from "./timestamptz.js";
import type { PostgresOuterRow } from "./static.js";
export type { TermSql } from "./columns.js";

const outerKeyColumn = "verdict:outer-resource-key";

type Terms = Map<string, TermSql>;
type RecursiveRow = {
  members: ReadonlySet<string>;
  alias: string;
  seedReference?: string;
  seedName?: string;
  layout: readonly Storage[];
  seedLayout?: readonly Storage[];
};

/** PostgreSQL physical lowering for the initial relational operator subset. */
export class PostgresRenderer {
  readonly disjunctions: ReturnType<typeof foldedHelpers>;
  readonly ctes: string[] = [];
  readonly proofSourceFilters = new Map<PostgresFactSource, readonly string[]>();
  private readonly definitions: Map<string, RelationalPlan["definitions"][number]>;
  private readonly semantics: Map<string, SemanticPlan["definitions"][number]>;
  private readonly regions: Map<string, FixedpointRegion>;
  private readonly layouts = new WeakMap<Operator, readonly Storage[]>();
  private readonly emptyOperators = new WeakMap<Operator, boolean>();
  private readonly definitionLayouts = new Map<string, readonly Storage[]>();
  private readonly membershipNames = new Map<string, string>();
  private readonly names = new Map<string, string>();
  private readonly building = new Set<string>();
  readonly parameters: ParameterReference<"text" | "uuid">[] = [];
  private readonly parameterIndexes = new Map<string, number>();
  private sequence = 0;
  private readonly inlineMembership: boolean;
  readonly defensiveCollation: boolean;
  readonly contextUuidTags: ReadonlySet<string>;
  private readonly outerRow?: PostgresOuterRow;
  private readonly outerQualifiers: ReadonlySet<string>;
  private readonly staticInputs?: Readonly<
    Record<
      string,
      {
        readonly sql: string;
        readonly physical: PostgresPhysicalType;
        readonly qualifier?: string;
      }
    >
  >;
  private readonly staticPolicyLiterals?: Readonly<Record<number, GroundTerm>>;

  constructor(
    readonly plan: RelationalPlan,
    readonly sources: readonly PostgresFactSource[],
    readonly contextFacts: readonly ContextFact[] = [],
    readonly composition?: SqlCompositionShape,
    readonly contextDeclarations: readonly ContextDeclaration[] = [],
    options?: {
      readonly outerRow?: PostgresOuterRow;
      readonly defensiveCollation?: boolean;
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
    },
  ) {
    this.disjunctions = foldedHelpers(plan);
    this.defensiveCollation = Boolean(options?.defensiveCollation);
    this.contextUuidTags = new Set(options?.contextUuidTags ?? []);
    this.staticInputs = options?.staticInputs;
    this.outerRow = options?.outerRow;
    this.staticPolicyLiterals = options?.staticPolicyLiterals;
    const qualifiers = new Set<string>();
    if (composition?.kind === "exists") {
      for (const ref of [composition.column, composition.actorColumn]) {
        if (!ref) continue;
        const parts = ref.split(".");
        if (parts.length >= 2) qualifiers.add(parts[parts.length - 2].replaceAll('"', ""));
      }
    }
    if (this.staticInputs) {
      for (const input of Object.values(this.staticInputs)) {
        if (input.qualifier) qualifiers.add(input.qualifier);
      }
    }
    if (this.outerRow) qualifiers.add(this.outerRow.qualifier);
    this.outerQualifiers = qualifiers;
    this.definitions = new Map(
      [
        ...plan.definitions,
        ...(plan.proofSource?.definitions ?? []),
        ...(plan.reachabilitySource?.definitions ?? []),
      ].map((d) => [d.id, d]),
    );
    this.semantics = new Map(
      [
        ...plan.semantic.definitions,
        ...(plan.proofSource?.semantic.definitions ?? []),
        ...(plan.reachabilitySource?.semantic.definitions ?? []),
      ].map((d) => [d.id, d]),
    );
    this.regions = new Map(
      [
        ...plan.fixedpoints,
        ...(plan.proofSource?.semantic.regions ?? []),
        ...(plan.reachabilitySource?.semantic.regions ?? []),
      ].map((r) => [r.id, r]),
    );
    this.inlineMembership =
      composition?.kind === "exists" &&
      composition.strategy === "semi-join" &&
      this.fitsInlineBudget(plan.root);
  }

  /** Render validation from the original relational plan, whose columns and definitions may
   * have been pruned from the execution plan. Keep bind and CTE identities unique in the statement. */
  renderSourceValidation(
    source: RelationalPlan,
    render: (renderer: PostgresRenderer) => string | null,
  ): string | null {
    if (source === this.plan) return render(this);
    const validation = new PostgresRenderer(
      source,
      this.sources,
      this.contextFacts,
      this.composition,
      this.contextDeclarations,
      {
        defensiveCollation: this.defensiveCollation,
        contextUuidTags: [...this.contextUuidTags],
        staticInputs: this.staticInputs,
        staticPolicyLiterals: this.staticPolicyLiterals,
      },
    );
    validation.sequence = this.sequence;
    validation.parameters.push(...this.parameters);
    for (const [key, index] of this.parameterIndexes) validation.parameterIndexes.set(key, index);
    const result = render(validation);
    if (result !== null) {
      this.sequence = validation.sequence;
      this.ctes.push(...validation.ctes);
      this.parameters.push(...validation.parameters.slice(this.parameters.length));
      for (const [key, index] of validation.parameterIndexes) this.parameterIndexes.set(key, index);
    }
    return result;
  }

  /** Returns a local SQL alias that cannot shadow any qualified outer correlation alias. */
  safeAlias(base: string): string {
    if (!this.outerQualifiers.has(base)) return base;
    let candidate = `verdict_${base}`;
    let suffix = 2;
    while (this.outerQualifiers.has(candidate)) candidate = `verdict_${base}_${suffix++}`;
    return candidate;
  }

  /** Charge each occurrence of a shared helper, stopping before a DAG can expand exponentially. */
  private fitsInlineBudget(root: Operator): boolean {
    let remaining = 48;
    const visit = (op: Operator): boolean => {
      switch (op.kind) {
        case "reachability-check":
          return false;
        case "reference": {
          const definition = this.definitions.get(op.definition);
          return definition?.region === null && visit(definition.input);
        }
        case "join":
          if (op.left.kind === "unit") return visit(op.right);
          if (op.right.kind === "unit") return visit(op.left);
          return visit(op.left) && visit(op.right);
        case "anti":
          return visit(op.input) && visit(op.inner);
        case "union":
          return op.inputs.every(visit);
        case "select":
        case "project":
        case "exists":
          return visit(op.input);
        case "scan": {
          const { sources, context } = this.scanRows(op.definition);
          remaining -= sources.length + context.length;
          return remaining >= 0;
        }
        default:
          return --remaining >= 0;
      }
    };
    return visit(root);
  }

  /** Enumeration deduplicates the final value after conversion to the requested SQL type. */
  private distinct(membership: boolean): string {
    return membership || this.composition?.kind === "enumerate" ? "" : "DISTINCT ";
  }

  /** Render a relation whose caller only observes membership. */
  renderMembership(op: Operator): string {
    while (op.kind === "exists") op = op.input;
    return this.render(op, new Map(), undefined, true);
  }

  /** Renders an operator with positional transport aliases. Captures are SQL correlations. */
  render(
    op: Operator,
    captures: Terms = new Map(),
    recursive?: RecursiveRow,
    membership = false,
  ): string {
    const child = (input: Operator, alias: string) => ({
      sql: this.render(input, captures, recursive, membership),
      terms: new Map([...captures, ...this.bind(input, alias)]),
    });
    const alias = () => this.safeAlias(`p${this.sequence++}`);
    const select = (terms: TermSql[], from = "", where = "", layout?: readonly Storage[]) =>
      `SELECT ${op.semantics === "set" ? this.distinct(membership) : ""}${this.project(op, terms, layout)}${from ? ` FROM ${from}` : ""}${where ? ` WHERE ${where}` : ""}`;
    const fused = this.fuseScan(op, captures, recursive, membership);
    if (fused !== undefined) return fused;
    if (
      this.composition?.kind === "exists" &&
      op.kind === "select" &&
      op.predicate.kind === "equal" &&
      !recursive &&
      !captures.size
    ) {
      const { left, right } = op.predicate;
      const [column, slot] = left.kind === "column" ? [left, right] : [right, left];
      if (
        column.kind === "column" &&
        slot.kind === "query-slot" &&
        this.plan.semantic.parameters.find(({ id }) => id === slot.slot)?.argumentPosition ===
          this.composition.position
      ) {
        const pushed = this.mappedProbe(
          op.input,
          column.column,
          this.expression(slot, captures),
          !!this.outerRow,
        );
        if (pushed !== undefined) {
          this.layouts.set(op, this.layout(op.input));
          return pushed;
        }
      }
    }
    const unary = this.fuseUnary(op, captures, recursive, membership);
    if (unary !== undefined) return unary;
    switch (op.kind) {
      case "reachability-check":
        return renderPostgresReachability(op, this, `pg_reach_${this.sequence++}`);
      case "unit":
        return "SELECT 1 AS unit";
      case "empty":
        return select(
          op.columns.map(emptyTerm),
          "",
          "FALSE",
          op.columns.map(() => undefined),
        );
      case "scan":
        return this.scan(op.definition, op.columns, op, membership);
      case "reference": {
        if (recursive?.seedReference === op.id) {
          const refAlias = this.safeAlias("d");
          return select(
            op.columns.map((_, i) => physicalTerm(refAlias, i, recursive.seedLayout?.[i])),
            `${recursive.seedName} AS ${refAlias}`,
            "",
            recursive.seedLayout,
          );
        }
        if (recursive?.members.has(op.definition)) {
          const layout = recursive.layout.slice(0, op.columns.length);
          return select(
            op.columns.map((_, i) => physicalTerm(recursive.alias, i, layout[i])),
            "",
            `${recursive.alias}.member = ${literal(op.definition)}`,
            layout,
          );
        }
        if (this.inlineMembership || this.disjunctions.inline.has(op.definition)) {
          const input = this.definitions.get(op.definition)!.input;
          const sql = this.render(input, new Map(), undefined, membership);
          this.layouts.set(op, this.layout(input));
          return sql;
        }
        const name = this.ensure(op.definition, membership && !recursive);
        const layout = this.definitionLayouts.get(op.definition)!;
        const refAlias = this.safeAlias("d");
        return select(
          op.columns.map((_, i) => physicalTerm(refAlias, i, layout[i])),
          `${name} AS ${refAlias}`,
          "",
          layout,
        );
      }
      case "project": {
        const a = alias(),
          input = child(op.input, a);
        return select(
          op.values.map((v) => this.expression(v.value, input.terms)),
          `(${input.sql}) AS ${a}`,
        );
      }
      case "select": {
        const a = alias(),
          input = child(op.input, a);
        return select(
          op.columns.map((c) => required(input.terms, c.id)),
          `(${input.sql}) AS ${a}`,
          this.predicate(op.predicate, input.terms),
        );
      }
      case "join": {
        const nonUnit =
          op.left.kind === "unit" ? op.right : op.right.kind === "unit" ? op.left : null;
        if (nonUnit) {
          const sql = this.render(nonUnit, captures, recursive, membership);
          this.layouts.set(op, this.layout(nonUnit));
          return sql;
        }
        const a = alias(),
          b = alias(),
          left = child(op.left, a);
        const rightSql = this.render(op.right, left.terms, recursive, membership);
        const terms = new Map([...left.terms, ...this.bind(op.right, b)]);
        return select(
          op.columns.map((c) => required(terms, c.id)),
          `(${left.sql}) AS ${a} CROSS JOIN LATERAL (${rightSql}) AS ${b}`,
        );
      }
      case "union": {
        const inputs = op.inputs;
        if (!inputs.length)
          return select(
            op.columns.map(emptyTerm),
            "",
            "FALSE",
            op.columns.map(() => undefined),
          );
        const chunks: { sql: string; layout: readonly Storage[] }[] = [];
        for (let i = 0; i < inputs.length; ) {
          let end = i;
          while (end < inputs.length) {
            const input = inputs[end];
            if (
              input.kind !== "project" ||
              input.input.kind !== "unit" ||
              input.values.some((v) => v.value.kind !== "policy-literal")
            )
              break;
            end++;
          }
          const group = { ...op, inputs: inputs.slice(i, end) };
          const values = end - i > 1 ? this.literalValues(group, captures, membership) : undefined;
          const input = values === undefined ? inputs[i] : group;
          const sql = values ?? this.render(input, captures, recursive, membership);
          chunks.push({ sql, layout: this.layout(input) });
          i = values === undefined ? i + 1 : end;
        }
        const layout = op.columns.map((_, i) =>
          chunks.reduce<Storage>((type, chunk) => mergeStorage(type, chunk.layout[i]), undefined),
        );
        this.layouts.set(op, layout);
        if (chunks.length === 1) return chunks[0].sql;
        return chunks
          .map((chunk) => `(${this.align(chunk.sql, chunk.layout, layout)})`)
          .join(op.semantics === "set" && !membership ? " UNION " : " UNION ALL ");
      }
      case "anti": {
        const a = alias(),
          input = child(op.input, a);
        const positive =
          op.inner.kind === "anti" && op.inner.input.kind === "unit" ? op.inner.inner : undefined;
        const inner = this.render(positive ?? op.inner, input.terms, recursive, true);
        return select(
          op.columns.map((c) => required(input.terms, c.id)),
          `(${input.sql}) AS ${a}`,
          `${positive ? "" : "NOT "}EXISTS (${inner})`,
        );
      }
      case "exists":
        return `SELECT 1 AS unit WHERE EXISTS (${this.render(op.input, captures, recursive, true)})`;
      default:
        throw new PostgresBackendError(
          "unsupported-operator",
          "PostgreSQL received an unsupported relational operator.",
        );
    }
  }

  /** Maps the aliases produced by render to the operator's logical column IDs. */
  bind(op: Operator, alias: string): Terms {
    const layout = this.layout(op);
    return new Map(op.columns.map((column, i) => [column.id, physicalTerm(alias, i, layout[i])]));
  }

  /** Returns the physical storage of the most recent rendering of this operator. */
  layout(op: Operator): readonly Storage[] {
    return this.layouts.get(op) ?? op.columns.map(() => null);
  }

  /** Records the positional layout consumed by later SQL bindings. */
  project(
    op: Operator,
    terms: readonly TermSql[],
    layout: readonly Storage[] = terms.map(termStorage),
  ): string {
    this.layouts.set(op, layout);
    return projection(terms, layout, this.defensiveCollation);
  }

  /** Aligns one UNION arm at its boundary, preserving the original term transport. */
  private align(sql: string, from: readonly Storage[], to: readonly Storage[]): string {
    if (to.every((type, i) => type === from[i])) return sql;
    const armAlias = this.safeAlias("arm");
    const terms = to.map((_, i) => physicalTerm(armAlias, i, from[i]));
    return `SELECT ${projection(terms, to, this.defensiveCollation)} FROM (${sql}) AS ${armAlias}`;
  }

  /** Resolves compiler expressions and records parameter origins without capturing request values. */
  expression(expression: Expression, terms: Terms): TermSql {
    switch (expression.kind) {
      case "column":
        return required(terms, expression.column);
      case "query-slot": {
        const slot = this.querySlot(expression.slot);
        if (this.composition?.kind === "exists") {
          if (this.composition.actorColumn && slot.argumentPosition === 0) {
            const actorType = (this.composition.actorPhysicalType ??
              "text") as PostgresFactSource["terms"][number]["physicalType"];
            const sql = this.composition.actorColumn + (actorType === "text" ? "::text" : "");
            return nativeTerm(literal(typeTag(slot.type)), sql, actorType);
          }
          if (slot.argumentPosition === this.composition.position) {
            const base =
              this.composition.actorColumn || this.staticInputs || this.outerRow
                ? this.composition.column
                : '"verdict_outer_column"."value"';
            const sql = base + (this.composition.physicalType === "text" ? "::text" : "");
            return nativeTerm(
              literal(typeTag(slot.type)),
              sql,
              this.composition.physicalType as PostgresFactSource["terms"][number]["physicalType"],
            );
          }
        }
        if (this.staticPolicyLiterals && slot.argumentPosition in this.staticPolicyLiterals) {
          return policyLiteralTerm(this.staticPolicyLiterals[slot.argumentPosition], true);
        }
        const staticInput = this.staticInputs?.[`query:${slot.argumentPosition}`];
        if (staticInput) {
          return nativeTerm(
            `${literal(typeTag(slot.type))}::text`,
            staticInput.sql,
            staticInput.physical,
          );
        }
        const parameter = this.parameter(`query:${slot.id}`, {
          kind: "query-slot",
          querySlot: slot.id,
          type: slot.type,
          encodedComponent: "text",
        });
        return parameterTerm(typeTag(slot.type), parameter, postgresType(slot.type));
      }
      case "policy-literal": {
        const policyLiteral = this.policyLiteral(expression.literal);
        return policyLiteralTerm(policyLiteral.value, Boolean(this.staticInputs));
      }
      case "proof-route":
        return nativeTerm("'integer'::text", `${expression.index}::bigint`, "bigint");
      case "ground-type":
        return nativeTerm(
          "'string'::text",
          `${literal(logicalTypeToken(expression.type))}::text`,
          "text",
        );
      case "term-type":
        return nativeTerm(
          "'string'::text",
          logicalTypeExpression(this.expression(expression.value, terms).tag),
          "text",
        );
    }
  }

  /** Tests original stored facts for proof precedence using the same catalog and snapshot. */
  stored(definition: string, expressions: readonly Expression[], available: Terms): string {
    const columns = expressions.map((_, i) => ({
      id: `stored:${i}`,
      type: { kind: "any" as const },
    }));
    const scan: Operator = {
      kind: "scan",
      definition,
      columns,
      id: "pg:stored",
      origins: [],
      semantics: "set",
      specialization: null,
      demand: null,
    };
    const sql = this.render(scan);
    const terms = this.bind(scan, "stored");
    const equal =
      expressions
        .map((e, i) => equality(required(terms, columns[i].id), this.expression(e, available)))
        .join(" AND ") || "TRUE";
    return `EXISTS (SELECT 1 FROM (${sql}) AS stored WHERE ${equal})`;
  }

  /** Allocates a positional placeholder by immutable component identity or dynamic origin. */
  parameter(key: string, value: ParameterReference<"text" | "uuid">): number {
    let index = this.parameterIndexes.get(key);
    if (index === undefined) {
      this.parameters.push(value);
      index = this.parameters.length;
      this.parameterIndexes.set(key, index);
    }
    return index;
  }

  /** Applies logical type equality and native scalar ordering without cross-type coercion. */
  predicate(predicate: RelationalPredicate, terms: Terms): string {
    const left = this.expression(
      predicate.kind === "type" || predicate.kind === "literal-set"
        ? predicate.value
        : predicate.left,
      terms,
    );
    if (predicate.kind === "type") return `${left.tag} = ${literal(typeTag(predicate.type))}`;
    if (predicate.kind === "literal-set") {
      return literalSet(
        left,
        predicate.literals.map((l) => this.expression(l, terms)),
        this.defensiveCollation,
      );
    }
    const right = this.expression(predicate.right, terms);
    if (predicate.kind === "equal" || predicate.operator === "eq")
      return equality(left, right, false, this.defensiveCollation);
    if (predicate.operator === "neq") return equality(left, right, true, this.defensiveCollation);
    const operator = { lt: "<", lte: "<=", gt: ">", gte: ">=" }[predicate.operator];
    const native = nativeComparison(left, right, operator, this.defensiveCollation);
    if (native) return `(${left.tag} = ${right.tag} AND ${native})`;
    const lhs = `(${left.value} #>> '{}')`,
      rhs = `(${right.value} #>> '{}')`;
    // CASE protects native casts from heterogeneous tuple values and prevents coercion.
    return `(CASE WHEN ${left.tag} <> ${right.tag} THEN FALSE WHEN ${left.tag} = 'integer' THEN ${lhs}::bigint ${operator} ${rhs}::bigint WHEN ${left.tag} = 'string' THEN ${lhs} COLLATE "C" ${operator} ${rhs} WHEN ${left.tag} = 'boolean' THEN ${lhs}::boolean ${operator} ${rhs}::boolean ELSE FALSE END)`;
  }

  /** Proves a reachability input empty without changing its verified descriptor. */
  isEmpty(op: Operator): boolean {
    const cached = this.emptyOperators.get(op);
    if (cached !== undefined) return cached;
    const empty = this.computeEmpty(op);
    this.emptyOperators.set(op, empty);
    return empty;
  }

  /** Check descendants through the cache so shared definitions are visited once. */
  private computeEmpty(op: Operator): boolean {
    switch (op.kind) {
      case "empty":
        return true;
      case "scan": {
        const { sources, context } = this.scanRows(op.definition);
        return !sources.length && !context.length;
      }
      case "reference": {
        const definition = this.definitions.get(op.definition);
        return !!definition && definition.region === null && this.isEmpty(definition.input);
      }
      case "select":
      case "project":
      case "exists":
      case "anti":
        return this.isEmpty(op.input);
      case "join":
        return this.isEmpty(op.left) || this.isEmpty(op.right);
      case "union":
        return op.inputs.every((input) => this.isEmpty(input));
      default:
        return false;
    }
  }

  /** Selects mapped and request rows using the semantic definition's type restrictions. */
  private scanRows(id: string) {
    const definition = this.semantics.get(id);
    if (!definition || definition.edb === "unresolved")
      throw new PostgresBackendError("invalid-plan", `Unresolved source definition ${id}.`);
    const sources = mappedSources(definition, this.sources);
    const declared = declaredContextTags(definition, this.contextDeclarations);
    const groups = new Map<string, readonly (string | null)[]>();
    if (declared) groups.set(JSON.stringify(declared), declared);
    else
      for (const fact of this.contextFacts) {
        if (matchesContextFact(definition, fact)) {
          const tags = fact.terms.map(groundTag);
          groups.set(JSON.stringify(tags), tags);
        }
      }
    const context = [...groups]
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
      .map(([, tags]) => ({ predicate: definition.predicate.name, tags }));
    return { sources, context };
  }

  /** Retains the mapped scan guards and applies any selected Proof domain. */
  private sourceConditions(source: PostgresFactSource, alias = "s", outer = false): string[] {
    const conditions = [
      sourceConditions(source, alias),
      ...(this.proofSourceFilters.get(source) ?? []),
    ];
    if (outer && source.where) {
      conditions.push(renderWhere(source.where, "postgres", alias, this.defensiveCollation));
    }
    return conditions;
  }

  /** Unions configured and captured facts with the same positional transport. */
  private scan(id: string, columns: readonly Column[], op: Operator, membership: boolean): string {
    const { sources, context } = this.scanRows(id);
    const definition = this.semantics.get(id);
    if (this.staticInputs && definition && isRuntimePredicate(definition.predicate.name)) {
      const runtimeName = definition.predicate.name.slice(RUNTIME_PREDICATE_PREFIX.length);
      const staticInput = this.staticInputs[`runtime:${runtimeName}`];
      const tag = context[0]?.tags[0];
      if (staticInput && tag) {
        const layout: Storage[] = [staticInput.physical];
        this.layouts.set(op, layout);
        const term = nativeTerm(`${literal(tag)}::text`, staticInput.sql, staticInput.physical);
        return `SELECT ${projection([term], layout, this.defensiveCollation)} WHERE ${staticInput.sql} IS NOT NULL`;
      }
    }
    const layout = scanLayout(columns, sources, context, this.contextUuidTags);
    this.layouts.set(op, layout);
    if (!sources.length && !context.length)
      return `SELECT ${projection(columns.map(emptyTerm), layout, this.defensiveCollation)} WHERE FALSE`;
    const scanAlias = this.safeAlias("s");
    return [
      ...sources.map((source) => {
        const terms = source.terms.map((term) => mappedTerm(term, scanAlias));
        return `SELECT ${this.distinct(membership)}${projection(terms, layout, this.defensiveCollation)} FROM ${sourceRelation(source, this.defensiveCollation, scanAlias)} AS ${scanAlias} WHERE ${this.sourceConditions(source, scanAlias).join(" AND ")}`;
      }),
      ...context.map(({ predicate, tags }) => {
        const columns: string[] = [];
        const parameters: string[] = [];
        const incomingAlias = this.safeAlias("incoming");
        const add = (
          position: number,
          column: string,
          type: string,
          component: ContextArray["arrayComponent"],
        ) => {
          const reference = {
            kind: "context-array" as const,
            predicate,
            tags,
            argumentPosition: position,
            arrayComponent: component,
          };
          columns.push(column);
          const cast = type === "uuid" ? "::uuid[]" : `::text::${type}[]`;
          parameters.push(`$${this.parameter(JSON.stringify(reference), reference)}${cast}`);
        };
        const terms = tags.map((tag, position) => {
          const value = `v${position}`;
          const type = arrayPhysicalType(tag, this.contextUuidTags);
          add(position, value, type, "value");
          const tagColumn = `t${position}`;
          if (tag === null) add(position, tagColumn, "text", "tag");
          return nativeTerm(
            tag === null ? `${incomingAlias}.${tagColumn}` : `${literal(tag)}::text`,
            `${incomingAlias}.${value}`,
            type,
          );
        });
        if (!tags.length) add(0, "unit", "boolean", "unit");
        return `SELECT ${this.distinct(membership)}${projection(terms, layout, this.defensiveCollation)} FROM unnest(${parameters.join(", ")}) AS ${incomingAlias}(${columns.join(", ")})`;
      }),
    ].join(membership ? " UNION ALL " : " UNION ");
  }

  /**
   * Restrict a mapped input at its native leaf. A projection can trace a column
   * through joins and selections without distributing the predicate over unions.
   */
  mappedProbe(
    input: Operator,
    column: string,
    value: TermSql,
    outerKey = false,
  ): string | undefined {
    // Recursive traversal probes bind the current walk node, which can differ
    // from the original resource even when the mapping and column are identical.
    const captured = outerKey ? outerKeyColumn : "verdict:correlated-probe";
    let remaining = 64;
    const restrict = (op: Operator, id: string): Operator | undefined => {
      if (--remaining < 0) return undefined;
      if (op.kind === "empty") return op;
      if (op.kind === "union") {
        const position = op.columns.findIndex((column) => column.id === id);
        if (position < 0) return undefined;
        const inputs = op.inputs.map((branch) => restrict(branch, branch.columns[position].id));
        if (inputs.some((branch) => branch === undefined)) return undefined;
        return { ...op, inputs: inputs.filter((branch) => branch !== undefined) };
      }
      if (op.kind === "project") {
        const expression = op.values.find(({ column }) => column.id === id)?.value;
        if (expression?.kind !== "column") return undefined;
        const inner = restrict(op.input, expression.column);
        return inner && { ...op, input: inner };
      }
      if (op.kind === "select" || (outerKey && op.kind === "anti")) {
        const inner = restrict(op.input, id);
        return inner && { ...op, input: inner };
      }
      if (op.kind === "join") {
        if (op.left.columns.some((column) => column.id === id)) {
          const left = restrict(op.left, id);
          return left && { ...op, left };
        }
        const right = restrict(op.right, id);
        return right && { ...op, right };
      }
      if (op.kind === "scan" || op.kind === "reference") {
        const position = op.columns.findIndex((column) => column.id === id);
        if (position < 0) return undefined;
        const definition = this.semantics.get(op.definition);
        if (op.kind === "reference" && definition?.region === null && definition.clauses.length) {
          const relation = this.definitions.get(op.definition);
          if (!relation || relation.region !== null) return undefined;
          const inner = restrict(relation.input, relation.input.columns[position].id);
          return (
            inner && {
              ...op,
              kind: "project",
              input: inner,
              values: op.columns.map((column, i) => ({
                column,
                value: { kind: "column", column: inner.columns[i].id },
              })),
            }
          );
        }
        if (
          !definition ||
          definition.region !== null ||
          definition.edb === "exclude" ||
          isRuntimePredicate(definition.predicate.name) ||
          (op.kind === "reference" && definition.clauses.length) ||
          declaredContextTags(definition, this.contextDeclarations) !== undefined ||
          this.contextFacts.some((fact) => fact.name === definition.predicate.name) ||
          !this.sources.some(
            (source) =>
              source.predicate === definition.predicate.name &&
              source.terms.length === op.columns.length,
          )
        )
          return undefined;
        return {
          ...op,
          kind: "select",
          input: op,
          predicate: {
            kind: "equal",
            left: { kind: "column", column: id },
            right: { kind: "column", column: captured },
          },
        };
      }
    };
    const restricted = restrict(input, column);
    if (!restricted) return undefined;
    const captures = new Map([[captured, value]]);
    const sql =
      (outerKey ? this.fuseOuterProbe(restricted, captures) : undefined) ??
      this.render(restricted, captures, undefined, true);
    this.layouts.set(input, this.layout(restricted));
    return sql;
  }

  /** Propagate only equalities with the resource slot. A walk-node probe
   * has a different capture, even when it uses the same mapped column. */
  private boundKeys(op: Operator, keys: ReadonlySet<string>): ReadonlySet<string> {
    if (op.kind === "project") {
      return new Set(
        op.values.flatMap(({ column, value }) =>
          keys.has(column.id) && value.kind === "column" ? [value.column] : [],
        ),
      );
    }
    if (op.kind !== "select" || op.predicate.kind !== "equal") return keys;
    const { left, right } = op.predicate;
    const bound = (expr: Expression) =>
      (expr.kind === "column" && (expr.column === outerKeyColumn || keys.has(expr.column))) ||
      (expr.kind === "query-slot" &&
        this.composition?.kind === "exists" &&
        this.querySlot(expr.slot).argumentPosition === this.composition.position);
    if (left.kind === "column" && bound(right)) return new Set([...keys, left.column]);
    if (right.kind === "column" && bound(left)) return new Set([...keys, right.column]);
    return keys;
  }

  private outerQualifier(
    leaf: Operator,
    source: PostgresFactSource,
    keys: ReadonlySet<string>,
  ): string | undefined {
    const row = this.outerRow;
    const composition = this.composition;
    if (
      !row ||
      composition?.kind !== "exists" ||
      source.schema !== row.schema ||
      source.table !== row.table ||
      source.primaryKey !== row.key
    )
      return;
    if (
      source.terms.some(
        (key, i) =>
          keys.has(leaf.columns[i]?.id) &&
          key.column === row.key &&
          typeTag(key.type) === row.type &&
          key.physicalType === composition.physicalType,
      )
    ) {
      return row.qualifierSchema
        ? `${identifier(row.qualifierSchema)}.${identifier(row.qualifier)}`
        : identifier(row.qualifier);
    }
  }

  /** Keep simple membership joins in one SELECT so the outer FK is available
   * directly to the other scan. Fall back to positional rendering at set,
   * recursion, or correlation boundaries. */
  private fuseOuterProbe(op: Operator, captures: Terms): string | undefined {
    const from: string[] = [];
    const where: string[] = [];
    let matched = false;
    let remaining = 64;
    const collect = (input: Operator, keys: ReadonlySet<string>): Terms | undefined => {
      if (--remaining < 0) return;
      if (input.kind === "select") {
        const terms = collect(input.input, this.boundKeys(input, keys));
        if (terms) where.push(this.predicate(input.predicate, terms));
        return terms;
      }
      if (input.kind === "project") {
        const terms = collect(input.input, this.boundKeys(input, keys));
        if (!terms) return;
        return new Map([
          ...captures,
          ...input.values.map((v) => [v.column.id, this.expression(v.value, terms)] as const),
        ]);
      }
      if (input.kind === "join") {
        const left = collect(input.left, keys);
        if (!left) return;
        const right = collect(input.right, keys);
        if (right) return new Map([...left, ...right]);
        return;
      }
      if (input.kind !== "reference" && input.kind !== "scan") return;
      const definition = this.semantics.get(input.definition);
      if (
        !definition ||
        definition.region !== null ||
        definition.clauses.length ||
        isRuntimePredicate(definition.predicate.name)
      )
        return;
      const { sources, context } = this.scanRows(input.definition);
      if (sources.length !== 1 || context.length) return;
      const source = sources[0];
      const outer = this.outerQualifier(input, source, keys);
      const alias = outer ?? this.safeAlias(`g${from.length}`);
      if (outer) {
        matched = true;
      } else {
        from.push(`${sourceRelation(source, this.defensiveCollation, alias)} AS ${alias}`);
      }
      where.push(...this.sourceConditions(source, alias, !!outer));
      return new Map([
        ...captures,
        ...input.columns.map(
          (column, i) => [column.id, mappedTerm(source.terms[i], alias)] as const,
        ),
      ]);
    };
    const terms = collect(op, new Set());
    if (!terms || !matched) return;
    const columns = this.project(
      op,
      op.columns.map((c) => required(terms, c.id)),
    );
    return `SELECT ${columns}${from.length ? " FROM " + from.join(" CROSS JOIN ") : ""} WHERE ${[...new Set(where)].join(" AND ")}`;
  }

  /** Fuse set-preserving unary paths over mapped sources without bypassing a recursive reference. */
  private fuseScan(
    op: Operator,
    captures: Terms,
    recursive: RecursiveRow | undefined,
    membership: boolean,
  ): string | undefined {
    if (op.kind !== "project" && op.kind !== "select") return undefined;
    if (op.semantics !== "set") return undefined;
    const path: Operator[] = [];
    let leaf: Operator = op;
    while (leaf.kind === "project" || leaf.kind === "select") {
      if (leaf.semantics !== "set") return undefined;
      path.push(leaf);
      leaf = leaf.input;
    }
    if (leaf.kind !== "scan" && leaf.kind !== "reference") return undefined;
    if (
      leaf.kind === "reference" &&
      (recursive?.members.has(leaf.definition) || recursive?.seedReference === leaf.id)
    )
      return undefined;
    const definition = this.semantics.get(leaf.definition);
    if (
      leaf.kind === "reference" &&
      (!definition || definition.region !== null || definition.clauses.length)
    )
      return undefined;
    if (!definition || definition.edb === "unresolved") return undefined;
    const { sources, context } = this.scanRows(leaf.definition);
    // Request rows must deduplicate against stored rows before any bag projection.
    if (!sources.length || context.length) return undefined;
    let keys: ReadonlySet<string> = new Set();
    if (this.outerRow) {
      for (const step of path) keys = this.boundKeys(step, keys);
    }
    const branches = sources.map((source) => {
      const outer = this.outerQualifier(leaf, source, keys);
      const scanAlias = outer ?? this.safeAlias("s");
      let terms: Terms = new Map([
        ...captures,
        ...leaf.columns.map(
          (column, i) => [column.id, mappedTerm(source.terms[i], scanAlias)] as const,
        ),
      ]);
      const where = this.sourceConditions(source, scanAlias, !!outer);
      for (let i = path.length - 1; i >= 0; i--) {
        const operator = path[i];
        if (operator.kind === "select") where.push(this.predicate(operator.predicate, terms));
        else if (operator.kind === "project")
          terms = new Map([
            ...captures,
            ...operator.values.map((v) => [v.column.id, this.expression(v.value, terms)] as const),
          ]);
      }
      const from = outer
        ? ""
        : ` FROM ${sourceRelation(source, this.defensiveCollation, scanAlias)} AS ${scanAlias}`;
      return { from, terms: op.columns.map((c) => required(terms, c.id)), where };
    });
    const layout = op.columns.map((_, i) =>
      branches.reduce<Storage>(
        (type, branch) => mergeStorage(type, termStorage(branch.terms[i])),
        undefined,
      ),
    );
    this.layouts.set(op, layout);
    return branches
      .map(
        ({ from, terms, where }) =>
          `SELECT ${this.distinct(membership)}${projection(terms, layout, this.defensiveCollation)}${from} WHERE ${where.join(" AND ")}`,
      )
      .join(membership ? " UNION ALL " : " UNION ");
  }

  /** Fuses compatible unary wrappers over a complete relation without crossing its set boundary. */
  private fuseUnary(
    op: Operator,
    captures: Terms,
    recursive: RecursiveRow | undefined,
    membership: boolean,
  ): string | undefined {
    if ((op.kind !== "select" && op.kind !== "project") || recursive || captures.size)
      return undefined;
    const path: Operator[] = [];
    let leaf: Operator = op;
    while (leaf.kind === "select" || leaf.kind === "project") {
      if (leaf.semantics !== op.semantics) return undefined;
      path.push(leaf);
      leaf = leaf.input;
    }
    if (path.length < 2) return undefined;
    const name = this.safeAlias(`fused_${this.sequence++}`);
    const from = `(${this.render(leaf, captures, undefined, membership)}) AS ${name}`;
    let terms = this.bind(leaf, name);
    const where: string[] = [];
    for (let i = path.length - 1; i >= 0; i--) {
      const operator = path[i];
      if (operator.kind === "select") where.push(this.predicate(operator.predicate, terms));
      else if (operator.kind === "project")
        terms = new Map(operator.values.map((v) => [v.column.id, this.expression(v.value, terms)]));
    }
    return `SELECT ${op.semantics === "set" ? this.distinct(membership) : ""}${this.project(
      op,
      op.columns.map((c) => required(terms, c.id)),
    )} FROM ${from}${where.length ? ` WHERE ${where.join(" AND ")}` : ""}`;
  }

  /** Native VALUES preserves duplicate literal rows only when positional logical types agree. */
  private literalValues(op: Operator, captures: Terms, membership: boolean): string | undefined {
    if (
      op.kind !== "union" ||
      (!membership && op.semantics !== "bag") ||
      op.inputs.length < 2 ||
      !op.columns.length
    )
      return undefined;
    const rows: TermSql[][] = [];
    for (const input of op.inputs) {
      if (
        input.kind !== "project" ||
        input.input.kind !== "unit" ||
        input.semantics !== "bag" ||
        input.values.length !== op.columns.length ||
        input.values.some((v) => v.value.kind !== "policy-literal")
      )
        return undefined;
      rows.push(input.values.map((v) => this.expression(v.value, captures)));
    }
    if (rows.some((row) => row.some((term, i) => term.tag !== rows[0][i].tag))) return undefined;
    const layout = rows[0].map(termStorage);
    this.layouts.set(op, layout);
    const columns = op.columns.flatMap((_, i) => [`t${i}_tag`, `t${i}_value`]);
    const litAlias = this.safeAlias("literals");
    return `SELECT ${columns.join(",")} FROM (VALUES ${rows.map((row, rowIndex) => `(${row.flatMap((t, i) => [t.tag, rowIndex === 0 ? physicalValue(t, layout[i]) : (t.native?.sql ?? t.value)]).join(",")})`).join(",")}) AS ${litAlias}(${columns.join(",")})`;
  }

  /** Builds dependencies before consumers, grouping each recursive SCC into one PostgreSQL CTE. */
  private ensure(id: string, membership = false): string {
    const definition = this.definitions.get(id);
    const names = membership && definition?.region === null ? this.membershipNames : this.names;
    const known = names.get(id);
    if (known) return known;
    if (!definition) throw new PostgresBackendError("invalid-plan", `Missing relation ${id}.`);
    if (definition.region !== null) {
      this.region(definition.region);
      return this.names.get(id)!;
    }
    if (this.building.has(id))
      throw new PostgresBackendError("invalid-plan", "Unclassified recursive relation.");
    this.building.add(id);
    const name = `pg_def_${this.sequence++}`;
    const sql = this.render(definition.input, new Map(), undefined, membership);
    this.definitionLayouts.set(id, this.layout(definition.input));
    this.ctes.push(`${name} AS (${sql})`);
    names.set(id, name);
    this.building.delete(id);
    return name;
  }

  private region(id: string): void {
    const region = this.regions.get(id);
    if (!region) throw new PostgresBackendError("invalid-plan", `Missing fixedpoint ${id}.`);
    const members = new Set(region.members.map((m) => m.definition));
    const width = Math.max(
      ...region.members.map((m) => this.definitions.get(m.definition)!.columns.length),
    );
    const name = `pg_fix_${this.sequence++}`;
    for (const member of region.members)
      this.names.set(member.definition, `pg_member_${this.sequence++}`);
    const transitivity = this.plan.transitiveClosures.find((strategy) => strategy.region === id);
    const seedName = transitivity ? `${name}_seed` : undefined;
    const arms: { member: string; input: Operator; step: boolean }[] = [];
    for (const member of region.members) {
      if (transitivity) {
        arms.push(
          { member: member.definition, input: transitivity.seed, step: false },
          { member: member.definition, input: transitivity.step, step: true },
        );
        continue;
      }
      const definition = this.definitions.get(member.definition)!;
      arms.push({
        member: member.definition,
        step: false,
        input: {
          kind: "scan",
          id: "pg:seed",
          origins: [],
          columns: definition.columns,
          semantics: "set",
          definition: member.definition,
          specialization: null,
          demand: null,
        },
      });
      for (const clause of definition.clauses) {
        if (member.seedClauses.includes(clause.id)) {
          arms.push({ member: member.definition, input: clause.input, step: false });
          continue;
        }
        if (!member.stepClauses.includes(clause.id))
          throw new PostgresBackendError("invalid-plan", "Unclassified fixedpoint clause.");
        for (const arm of recursiveArms(clause.input)) {
          const count = countReferences(arm, members);
          if (count > 1)
            throw new PostgresBackendError(
              "nonlinear-recursion",
              "A recursive SELECT requires more than one working relation reference.",
            );
          arms.push({ member: member.definition, input: arm, step: count > 0 });
        }
      }
    }

    const seedSql = transitivity ? this.render(transitivity.seed) : undefined;
    const seedLayout = transitivity ? this.layout(transitivity.seed) : undefined;
    if (seedSql !== undefined) this.ctes.push(`${seedName} AS (${seedSql})`);
    const wAlias = this.safeAlias("w");
    const rAlias = this.safeAlias("r");
    const fAlias = this.safeAlias("f");
    const nextAlias = this.safeAlias("next");
    const working: RecursiveRow = {
      members,
      alias: wAlias,
      seedName,
      seedLayout,
      seedReference: transitivity?.seedReference,
      layout: Array.from({ length: width }),
    };
    working.layout = this.recursiveLayout(
      arms.map((arm) => arm.input),
      working,
    );
    const seeds: string[] = [],
      steps: string[] = [];
    for (const { member, input, step } of arms) {
      const from =
        transitivity && !step
          ? seedName!
          : `(${this.render(input, new Map(), step ? working : undefined)})`;
      const layout = this.layout(input);
      const terms = working.layout.map((_, i) =>
        i < input.columns.length ? physicalTerm(rAlias, i, layout[i]) : emptyTerm(),
      );
      const sql = `SELECT ${literal(member)}::text AS member, ${projection(terms, working.layout)} FROM ${from} AS ${rAlias}`;
      (step ? steps : seeds).push(sql);
    }
    const seed = seeds.map((s) => `(${s})`).join(" UNION ");
    const step = steps.length
      ? ` UNION SELECT ${nextAlias}.* FROM ${name} AS ${wAlias} CROSS JOIN LATERAL (${steps.map((s) => `(${s})`).join(" UNION ALL ")}) AS ${nextAlias}`
      : "";
    this.ctes.push(`${name} AS ((${seed})${step})`);
    for (const member of region.members) {
      const definition = this.definitions.get(member.definition)!;
      const layout = working.layout.slice(0, definition.columns.length);
      this.definitionLayouts.set(member.definition, layout);
      const terms = layout.map((type, i) => physicalTerm(fAlias, i, type));
      this.ctes.push(
        `${this.names.get(member.definition)} AS (SELECT ${projection(terms, layout)} FROM ${name} AS ${fAlias} WHERE ${fAlias}.member = ${literal(member.definition)})`,
      );
    }
  }

  /** Infer the shared row type before PostgreSQL fixes recursive columns from the seed SELECT. */
  private recursiveLayout(arms: readonly Operator[], working: RecursiveRow): readonly Storage[] {
    const infer = (op: Operator, captures: ReadonlyMap<string, Storage>): readonly Storage[] => {
      const scope = (input: Operator, inherited = captures) => {
        const layout = infer(input, inherited);
        return new Map([...inherited, ...input.columns.map((c, i) => [c.id, layout[i]] as const)]);
      };
      switch (op.kind) {
        case "scan": {
          const definition = this.semantics.get(op.definition);
          if (this.staticInputs && definition && isRuntimePredicate(definition.predicate.name)) {
            const runtimeName = definition.predicate.name.slice(RUNTIME_PREDICATE_PREFIX.length);
            const staticInput = this.staticInputs[`runtime:${runtimeName}`];
            if (staticInput) return [staticInput.physical];
          }
          const { sources, context } = this.scanRows(op.definition);
          return scanLayout(op.columns, sources, context, this.contextUuidTags);
        }
        case "reference":
          if (op.id === working.seedReference) return working.seedLayout!;
          if (working.members.has(op.definition)) return working.layout;
          this.ensure(op.definition);
          return this.definitionLayouts.get(op.definition)!;
        case "select":
        case "anti": {
          const input = scope(op.input);
          return op.columns.map((column) => input.get(column.id));
        }
        case "join": {
          const left = scope(op.left);
          const all = scope(op.right, left);
          return op.columns.map((column) => all.get(column.id));
        }
        case "project": {
          const values = scope(op.input);
          return op.values.map(({ value }) =>
            value.kind === "column" ? values.get(value.column) : this.expressionStorage(value),
          );
        }
        case "union": {
          const inputs = op.inputs.map((input) => infer(input, captures));
          return op.columns.map((_, i) =>
            inputs.reduce<Storage>((type, input) => mergeStorage(type, input[i]), undefined),
          );
        }
        case "reachability-check": {
          const invocation = scope(op.invocation.input);
          return op.outputs.map(({ key }) => invocation.get(key.id));
        }
        case "empty":
        case "exists":
        case "unit":
          return op.columns.map(() => undefined);
      }
    };
    // Each position can progress from empty to native, widen integer to bigint,
    // or settle on boxed transport. The step cannot narrow a prior iteration.
    const blank = new Map<string, Storage>();
    for (;;) {
      const layouts = arms.map((arm) => infer(arm, blank));
      const next = working.layout.map((prior, i) =>
        layouts.reduce<Storage>((type, layout) => mergeStorage(type, layout[i]), prior),
      );
      if (next.every((type, i) => type === working.layout[i])) return next;
      working.layout = next;
    }
  }

  /** Infer scalar storage without allocating a parameter or consulting request values. */
  private expressionStorage(expression: Exclude<Expression, { kind: "column" }>): Storage {
    if (expression.kind === "proof-route") return "bigint";
    if (expression.kind === "ground-type" || expression.kind === "term-type") return "text";
    if (expression.kind === "query-slot") {
      const slot = this.querySlot(expression.slot);
      const staticInput = this.staticInputs?.[`query:${slot.argumentPosition}`];
      if (staticInput) return staticInput.physical;
      return postgresType(slot.type);
    }
    return postgresTypeFromTerm(this.policyLiteral(expression.literal).value);
  }

  private querySlot(id: string) {
    const slot =
      this.plan.semantic.parameters.find((p) => p.id === id) ??
      this.plan.proofSource?.semantic.parameters.find((p) => p.id === id);
    if (!slot) throw new PostgresBackendError("invalid-plan", "Missing query slot.");
    return slot;
  }

  private policyLiteral(id: string) {
    const value =
      this.plan.semantic.literals.find((v) => v.id === id) ??
      this.plan.proofSource?.semantic.literals.find((v) => v.id === id);
    if (!value) throw new PostgresBackendError("invalid-plan", "Missing policy literal.");
    return value;
  }
}

/** Converts the transport supplied by PostgreSQL into a public ground term. */
export function decodeTerm([tag, value]: readonly [unknown, unknown]): GroundTerm {
  if (typeof tag !== "string" || typeof value !== "string")
    throw new PostgresBackendError("invalid-row", "Invalid PostgreSQL term transport.");
  if (tag.startsWith("identity:")) return { kind: "identity", type: tag.slice(9), id: value };
  if (tag === "integer") return { kind: "constant", value: parseInt64(value) };
  if (tag === "string") return { kind: "constant", value };
  if (tag === "boolean" && (value === "true" || value === "false"))
    return { kind: "constant", value: value === "true" };
  throw new PostgresBackendError("invalid-row", `Unknown PostgreSQL term tag ${tag}.`);
}
function required(terms: Terms, column: string): TermSql {
  const value = terms.get(column);
  if (!value) throw new PostgresBackendError("invalid-plan", `Unavailable column ${column}.`);
  return value;
}
/** Preserve the canonical text parameter protocol even when a use requires a native scalar. */
function parameterTerm(
  tag: string,
  parameter: number,
  type: "text" | "bigint" | "boolean",
): TermSql {
  const cast = type === "boolean" ? "text::boolean" : type;
  return nativeTerm(`${literal(tag)}::text`, `$${parameter}::${cast}`, type, `$${parameter}`);
}

/** Inline compile-time policy literals directly into SQL without allocating a bind slot. */
function policyLiteralTerm(value: GroundTerm, escapeBackslash = false): TermSql {
  const tag = `${literal(groundTag(value))}::text`;
  const encoded = encodeTermValue(value);
  if (
    value.kind === "constant" &&
    (typeof value.value === "number" || typeof value.value === "bigint")
  ) {
    // Quote integer literals so INT64_MIN (-9223372036854775808) does not overflow unary minus.
    return nativeTerm(tag, `'${encoded}'::bigint`, "bigint");
  }
  if (value.kind === "constant" && typeof value.value === "boolean") {
    return nativeTerm(tag, `${encoded}::boolean`, "boolean");
  }
  const sqlText =
    escapeBackslash && encoded.includes("\\")
      ? `E'${encoded.replaceAll("\\", "\\\\").replaceAll("'", "''")}'`
      : literal(encoded);
  return {
    ...nativeTerm(tag, `${sqlText}::text`, "text"),
    constantText: encoded,
  };
}

function termStorage(term: TermSql): Storage {
  return term.empty ? undefined : (term.native?.type ?? null);
}

function emptyTerm(): TermSql {
  return { tag: "NULL::text", value: "NULL::jsonb", empty: true };
}

function mappedTerm(term: PostgresFactSource["terms"][number], alias = "s"): TermSql {
  return nativeTerm(
    `${literal(typeTag(term.type))}::text`,
    `${alias}.${identifier(term.column)}${term.physicalType === "text" ? "::text" : ""}`,
    term.physicalType,
  );
}

/** Mapped rows must satisfy every source column, including columns projected away later. */
function sourceConditions(source: PostgresFactSource, alias = "s"): string {
  return (
    source.terms
      .map((term) => {
        const column = `${alias}.${identifier(term.column)}`;
        const present = column + " IS NOT NULL";
        const value = term.type.literal;
        if (value === undefined) return present;
        if (typeof value === "object" && isTimestampStorage(term.physicalType)) {
          return (
            present +
            " AND " +
            column +
            " = " +
            timestampBound(String(BigInt(value.integer)), term.physicalType, false)
          );
        }
        const sqlValue =
          typeof value === "object"
            ? String(BigInt(value.integer))
            : typeof value === "boolean"
              ? String(value)
              : literal(value);
        return present + " AND " + column + " = " + sqlValue;
      })
      .join(" AND ") || "TRUE"
  );
}

function scanLayout(
  columns: readonly Column[],
  sources: readonly PostgresFactSource[],
  context: readonly { tags: readonly (string | null)[] }[],
  contextUuidTags?: ReadonlySet<string>,
): Storage[] {
  return columns.map((_, i) =>
    [
      ...sources.map((source) => source.terms[i].physicalType),
      ...context.map(({ tags }) => arrayPhysicalType(tags[i], contextUuidTags)),
    ].reduce<Storage>(mergeStorage, undefined),
  );
}

/** Encode one captured ground term as PostgreSQL text without changing its logical type. */
export function encodeTermValue(term: GroundTerm): string {
  return term.kind === "identity"
    ? term.id
    : typeof term.value === "number" || typeof term.value === "bigint"
      ? String(normalizeInteger(term.value))
      : String(term.value);
}
/** Rejects nonlinear recursive steps before PostgreSQL sees an invalid self-reference graph. */
function countReferences(op: Operator, members: ReadonlySet<string>): number {
  if (op.kind === "reference") return members.has(op.definition) ? 1 : 0;
  if (op.kind === "anti") {
    if (countReferences(op.inner, members))
      throw new PostgresBackendError(
        "recursive-negation",
        "A recursive step cannot negate its working relation.",
      );
    return countReferences(op.input, members);
  }
  if (op.kind === "join")
    return countReferences(op.left, members) + countReferences(op.right, members);
  if (op.kind === "union")
    return Math.max(0, ...op.inputs.map((input) => countReferences(input, members)));
  if (op.kind === "select" || op.kind === "project") return countReferences(op.input, members);
  if (op.kind === "exists") return countReferences(op.input, members);
  return 0;
}

/** Selects native casts only for concrete logical scalar types. */
function postgresType(type: GroundType): "text" | "bigint" | "boolean" {
  return type.kind === "constant" && type.valueType === "number"
    ? "bigint"
    : type.kind === "constant" && type.valueType === "boolean"
      ? "boolean"
      : "text";
}
function postgresTypeFromTerm(term: GroundTerm): "text" | "bigint" | "boolean" {
  const tag = groundTag(term);
  return tag === "integer" ? "bigint" : tag === "boolean" ? "boolean" : "text";
}

/** Splits alternatives before recursive legality checks, preserving union positional bindings. */
function recursiveArms(op: Operator): Operator[] {
  if (op.kind === "union")
    return op.inputs.flatMap((input) =>
      recursiveArms(input).map((branch) => ({
        ...op,
        kind: "project" as const,
        input: branch,
        values: op.columns.map((column, i) => ({
          column,
          value: { kind: "column" as const, column: branch.columns[i].id },
        })),
      })),
    );
  if (op.kind === "join")
    return recursiveArms(op.left).flatMap((left) =>
      recursiveArms(op.right).map((right) => ({ ...op, left, right })),
    );
  if (op.kind === "select" || op.kind === "project" || op.kind === "exists" || op.kind === "anti")
    return recursiveArms(op.input).map((input) => ({ ...op, input }));
  return [op];
}

/** Public context certificates transport logical type tokens, independently of scalar storage tags. */
function logicalTypeToken(type: GroundType): string {
  return JSON.stringify(
    type.kind === "identity"
      ? ["identity", type.type]
      : [
          "constant",
          type.valueType === "number" ? "int" : type.valueType === "boolean" ? "bool" : "str",
        ],
  );
}
function logicalTypeExpression(tag: string): string {
  return `(CASE WHEN ${tag} = 'integer' THEN '["constant","int"]' WHEN ${tag} = 'boolean' THEN '["constant","bool"]' WHEN ${tag} = 'string' THEN '["constant","str"]' WHEN ${tag} LIKE 'identity:%' THEN '["identity",' || to_json(substring(${tag}::text from 10))::text || ']' END)::text`;
}

function foldedHelpers(plan: RelationalPlan) {
  const inline = new Set<string>();
  const uses = new Map<string, number>();
  const dependencies = new Map<string, Set<string>>();
  const folded = new Set<string>();
  let annotated = false;
  let owner = "";
  function walk(op: Operator) {
    switch (op.kind) {
      case "reference":
        dependencies.get(owner)?.add(op.definition);
        uses.set(op.definition, (uses.get(op.definition) ?? 0) + 1);
        break;
      case "union":
        op.inputs.forEach(walk);
        break;
      case "select":
        if (op.predicate.kind === "literal-set") {
          folded.add(owner);
          if (op.predicate.variable) annotated = true;
        }
        walk(op.input);
        break;
      case "project":
      case "exists":
        walk(op.input);
        break;
      case "anti":
        walk(op.input);
        walk(op.inner);
        break;
      case "join":
        walk(op.left);
        walk(op.right);
        break;
    }
  }
  walk(plan.root);
  for (const def of plan.definitions) {
    if (def.region !== null) continue;
    owner = def.id;
    dependencies.set(owner, new Set());
    walk(def.input);
  }
  // Inline only single-use definitions on paths to or from a folded rule.
  const parents = new Map<string, string[]>();
  for (const [id, children] of dependencies) {
    for (const child of children) {
      const list = parents.get(child) ?? [];
      list.push(id);
      parents.set(child, list);
    }
  }
  const related = new Set(folded);
  for (const id of related) for (const parent of parents.get(id) ?? []) related.add(parent);
  for (const id of folded) for (const child of dependencies.get(id) ?? []) folded.add(child);
  if (!plan.fixedpoints.length) {
    for (const id of [...related, ...folded]) if (uses.get(id) === 1) inline.add(id);
  }
  return { inline, annotated, hasFilters: folded.size > 0 };
}
