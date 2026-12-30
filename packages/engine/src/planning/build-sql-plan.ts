import { foldLiteralJoins } from "./clause-ir/fold.js";
import {
  linearStep,
  strictClosure,
  walkSeeds,
  type LinearStep,
  type SeedJoin,
} from "./clause-ir/walk.js";
import type { FactSource, WhereExpr } from "../fact-source.js";
import type { GroundTerm, Term } from "../types.js";
import { isComparisonPredicate } from "./comparisons.js";
import { relationUses, type Definition } from "./clause-ir/definitions.js";
import type { Clause } from "./clause-ir/normalize.js";
import type { ClausePlan, Demand } from "./clause-ir/specialize.js";
import { deadColumns } from "./projection-pruning.js";
import { splitStorage } from "./storage-variants.js";
import { literalStorage, logicalTag, planStorage } from "./storage.js";
import type {
  CompoundArm,
  CTE,
  DialectProfile,
  Expr,
  PhysicalType,
  ProofTerm,
  SelectBlock,
  SqlPlan,
} from "./sql-plan.js";

type Scan = {
  table: string;
  terms: readonly { typeCode: string; val: string }[];
  predicateColumn?: string;
  arityColumn?: string;
  derived?: boolean;
};
type Argument = Demand & { variable?: string };
export type PlanRequest = {
  profile: DialectProfile;
  maxStorageVariants?: number;
  contextUuidTags?: readonly string[];
  scalarInputs?: ReadonlyMap<string, PhysicalType>;
  reservedAliases?: readonly string[];
  projectionType?: PhysicalType;
  comments?: boolean;
  mode: "check" | "bindings" | "proof";
  scans: ReadonlyMap<string, Scan>;
  context: readonly { name: string; tags: readonly string[] }[];
  arguments: readonly Argument[];
  projection?: boolean;
  fragment?: boolean;
  membership?: Expr;
  distinct?: boolean;
  setOutput?: boolean;
  rootTable?: { schema: string; table: string; key: string; path: readonly string[] };
};
type Row = {
  from: SelectBlock["from"][number][];
  tests: Expr[];
  terms: ProofTerm[];
  witness?: Expr;
};
type Comparison = Extract<Expr, { op: "compare" }>["comparison"];
const literal = (value: string | number | boolean | bigint | null): Expr => ({
  op: "literal",
  value,
});
const tag = (tag: string): Expr => ({ op: "tag", tag });
const column = (qualifier: string, name: string): Expr => ({ op: "column", qualifier, name });
const alias = (input: Expr, name: string): Expr => ({ op: "alias", name, input });
const compare = (left: Expr, right: Expr, comparison: Comparison = "eq"): Expr => ({
  op: "compare",
  left,
  right,
  comparison,
});
const select = (row: Row, projection: Expr[], distinct = false): Expr => ({
  op: "select",
  block: { projection, from: row.from, tests: row.tests, distinct, barrier: false },
});
const empty = (): Row => ({ from: [], tests: [], terms: [] });
const same = (a: Expr, b: Expr) => a.op === "tag" && b.op === "tag" && a.tag === b.tag;
const key = (def: Definition) => `${def.name}/${def.arity}`;

/** Build reusable select blocks. The only request-specific references are
 * positional origins, resolved by the runtime after template selection. */
export function buildSqlPlan(plan: ClausePlan, request: PlanRequest): SqlPlan {
  // Layout expansion repeats a call across mutually exclusive arms. Count the
  // original occurrences so that expansion alone cannot force a shared CTE.
  const native = !request.profile.checkStorage && request.profile.useNativeLayouts;
  if (request.mode !== "proof" && request.profile.arrayUnnest)
    foldLiteralJoins(plan, request.context);
  const uses = relationUses(plan.order);
  if (request.profile.useNativeLayouts && request.maxStorageVariants !== 0)
    plan = splitStorage(plan, request.maxStorageVariants ?? 256, native ? request.context : []);
  const seedsByWalk = walkSeeds(plan);
  const layouts = planStorage(plan.definitions);
  if (native) {
    const widened = new Set<string>();
    for (const def of plan.order) {
      if (!def.sources.length) continue;
      const supplied = request.context.filter(
        (f) => f.name === def.name && f.tags.length === def.arity,
      );
      for (const fact of supplied)
        for (const type of fact.tags) {
          if (
            !request.contextUuidTags?.includes(type) &&
            def.sources.some((source) =>
              source.terms.some((t) => logicalTag(t.type) === type && t.physicalType === "uuid"),
            )
          )
            widened.add(type);
        }
    }
    for (const def of plan.order) {
      for (const col of layouts.get(def.id!)!) {
        if (col.tag && widened.has(col.tag) && col.physical === "uuid") col.physical = "text";
        if (!col.physical && col.tag && request.contextUuidTags?.includes(col.tag))
          col.physical = "uuid";
      }
    }
  }
  const ctes: CTE[] = [];
  const validations: Expr[] = [];
  const origins: string[] = [];
  const materialized = new Map<string, string>();
  const reversedRows = new Map<string, Expr>();
  const proof = request.mode === "proof";
  const dead = proof ? new Map<string, Set<number>>() : deadColumns(plan);
  const bindings: string[] = [];
  const root = plan.definitions.get(plan.root)!;
  const emptyRelations = new Set<string>();
  const scanKeys = new Map<string, number>();
  for (const def of plan.order) {
    for (const clause of def.clauses) {
      for (const join of clause.joins) {
        const args = join.predicate.terms;
        const pos = args.findIndex(
          (t) =>
            t.kind === "variable" &&
            clause.joins.some(
              (other) =>
                other !== join &&
                other.predicate.terms.some((v) => v.kind === "variable" && v.name === t.name),
            ),
        );
        if (pos >= 0 && !scanKeys.has(join.relation!)) scanKeys.set(join.relation!, pos);
      }
    }
  }
  for (const def of plan.order) {
    if (
      def.sources.length ||
      def.facts.length ||
      request.scans.has(key(def)) ||
      (request.profile.arrayUnnest && def.context.length) ||
      request.context.some((f) => f.name === def.name && f.tags.length === def.arity)
    )
      continue;
    if (
      def.clauses.every((c) => c.joins.some((j) => emptyRelations.has(j.relation!))) &&
      !plan.recursive.has(def.id!)
    )
      emptyRelations.add(def.id!);
  }
  if (
    emptyRelations.has(plan.root) &&
    !isComparisonPredicate(root.name) &&
    !(request.projection && plan.recursive.size)
  ) {
    const body = select({ ...empty(), tests: [literal(false)] }, [
      alias(
        request.projectionType
          ? { op: "cast", physical: request.projectionType, input: literal(null) }
          : literal(null),
        "value",
      ),
    ]);
    return {
      body,
      membership: request.membership,
      ctes: [],
      recursive: false,
      gates: [],
      wrapExists: !!request.fragment,
      offset: 0,
      origins: [],
      bindings: [],
      maxCompoundTerms: request.profile.maxCompoundTerms,
    };
  }
  const reserved = new Set(request.reservedAliases ?? []);
  for (const arg of request.arguments) if (arg.outer) reserved.add(arg.outer.at(-2)!);
  if (request.membership?.op === "external") reserved.add(request.membership.path.at(-2)!);
  let nextAlias = 0;
  function freshAlias(prefix: string): string {
    let name = prefix + ++nextAlias;
    while (reserved.has(name)) name = prefix + ++nextAlias;
    return name;
  }
  function bind(origin: string): Expr {
    let index = origins.indexOf(origin);
    if (index === -1) index = origins.push(origin) - 1;
    return { op: "bind", index: index + 1 };
  }
  function physicalFor(type: string | undefined): PhysicalType {
    if (type === "integer") return "bigint";
    if (type === "boolean") return "boolean";
    if (type && request.contextUuidTags?.includes(type)) return "uuid";
    return "text";
  }
  function parameter(origin: string, type: string): Expr {
    const input = bind(origin);
    if (native) return { ...input, physical: physicalFor(type) } as Expr;
    return type === "integer" ? { op: "nativeBound", physical: "integer", input } : input;
  }
  function ground(term: GroundTerm): ProofTerm {
    return {
      physical: native ? (literalStorage(term).physical as PhysicalType) : undefined,
      tag: tag(literalStorage(term).tag!),
      value: literal(term.kind === "identity" ? term.id : term.value),
    };
  }
  function argument(arg: Argument): ProofTerm | undefined {
    if (arg.literal) return ground(arg.literal);
    if (arg.outer)
      return {
        tag: tag(arg.tag!),
        value: { op: "external", path: arg.outer },
        physical: arg.physical,
      };
    if (arg.slot !== undefined)
      return {
        tag: tag(arg.tag!),
        value: arg.physical
          ? ({ ...bind(`query:${arg.slot}`), physical: arg.physical } as Expr)
          : parameter(`query:${arg.slot}`, arg.tag!),
        physical: native ? (arg.physical ?? physicalFor(arg.tag)) : undefined,
      };
    return;
  }
  function layout(id: string, i: number): string | null {
    const def = plan.definitions.get(id)!;
    if (request.scans.has(key(def)) || !request.profile.useNativeLayouts || plan.components.has(id))
      return null;
    const tags = new Set(
      request.context
        .filter((f) => f.name === def.name && f.tags.length === def.arity)
        .map((f) => f.tags[i]),
    );
    const known = layouts.get(id)?.[i]?.tag;
    if (def.sources.length && !def.clauses.length) {
      for (const source of def.sources) tags.add(logicalTag(source.terms[i].type));
      if (tags.size === 1) return [...tags][0];
    }
    if (known) tags.add(known);
    if (tags.size === 1 && (known || (!def.clauses.length && !def.sources.length)))
      return [...tags][0];
    if (tags.size > 1) return null;
    return layouts.get(id)?.[i]?.tag ?? null;
  }
  function storage(id: string, i: number): PhysicalType | undefined {
    if (!native) return;
    const type = layouts.get(id)?.[i]?.physical;

    return type ? (type as PhysicalType) : physicalFor(layout(id, i) ?? undefined);
  }
  function asPhysical(term: ProofTerm, target: PhysicalType | undefined): Expr {
    if (!target || target === term.physical) return term.value;
    if (term.physical?.startsWith("timestamptz:") && !target.startsWith("timestamptz:")) {
      const epoch: Expr = { op: "epoch", input: term.value, physical: term.physical };
      return target === "bigint" ? epoch : { op: "cast", input: epoch, physical: target };
    }
    if (target === "uuid" || target.startsWith("timestamptz:"))
      return { op: "nativeBound", input: term.value, physical: target };
    if (term.value.op === "bind") return { ...term.value, physical: target };
    return { op: "cast", input: term.value, physical: target };
  }
  function columns(id: string): string[] {
    const def = plan.definitions.get(id)!;
    const names: string[] = [];
    if (plan.components.has(id)) names.push("member");
    for (let i = 0; i < def.arity; i++) {
      if (dead.get(id)?.has(i)) continue;
      if (!layout(id, i)) names.push(`t${i}_typeCode`);
      names.push(`t${i}_value`);
    }
    if (proof) names.push("witness");
    return names.length ? names : ["unit"];
  }
  function projection(id: string, row: Row): Expr[] {
    const list: Expr[] = [];
    if (plan.components.has(id))
      list.push(alias(native ? { op: "collate", input: literal(id) } : literal(id), "member"));
    for (const [i, term] of row.terms.entries()) {
      if (dead.get(id)?.has(i)) continue;
      if (!layout(id, i))
        list.push(
          alias(
            native && plan.recursive.has(id) ? { op: "collate", input: term.tag } : term.tag,
            `t${i}_typeCode`,
          ),
        );
      const value = asPhysical(term, storage(id, i));
      list.push(
        alias(
          native && storage(id, i) === "text" && plan.recursive.has(id)
            ? { op: "collate", input: value }
            : value,
          `t${i}_value`,
        ),
      );
    }
    if (proof && row.witness) list.push(alias(row.witness, "witness"));
    return list.length ? list : [alias(literal(1), "unit")];
  }
  function reference(id: string, body?: Expr): Row {
    const name = freshAlias("r");
    const source: Expr = body
      ? { op: "derived", body, alias: name, columns: columns(id) }
      : { op: "table", name: materialized.get(id)!, alias: name };
    const row = empty();
    row.from.push({ source, on: [] });
    if (plan.components.has(id)) row.tests.push(compare(column(name, "member"), literal(id)));
    row.terms = layouts.get(id)!.map((_, i) =>
      dead.get(id)?.has(i)
        ? { tag: literal(null), value: literal(null) }
        : {
            tag: layout(id, i) ? tag(layout(id, i)!) : column(name, `t${i}_typeCode`),
            value: column(name, `t${i}_value`),
            physical: storage(id, i),
          },
    );
    if (proof) row.witness = column(name, "witness");
    return row;
  }
  function mapped(source: FactSource, keyPosition: number, demand: Demand[]): Row {
    const name = freshAlias("s");
    const row = empty();
    // Recursive working rows can refer to ancestors rather than the caller's row.
    const rootTable = plan.recursive.size ? undefined : request.rootTable;
    const outer =
      rootTable &&
      source.table === rootTable.table &&
      (source.schema || (native ? "public" : "main")) === rootTable.schema &&
      source.primaryKey === rootTable.key &&
      source.terms.some((t, i) => t.column === rootTable.key && demand[i]?.outer === rootTable.path)
        ? rootTable.path.slice(0, -1)
        : undefined;
    if (!outer)
      row.from.push({
        source: { op: "table", schema: source.schema, name: source.table, alias: name },
        on: [],
      });
    if (source.where)
      row.tests.push(where(source.where, name, outer, request.profile.preserveTextCollation));
    for (const [position, term] of source.terms.entries()) {
      const value: Expr = outer
        ? { op: "external", path: [...outer, term.column] }
        : { op: "mappedColumn", qualifier: name, name: term.column };
      row.terms.push({
        tag: tag(logicalTag(term.type)),
        value,
        physical: native ? (term.physicalType as PhysicalType) : undefined,
      });
      const logical = logicalTag(term.type);
      if (
        !outer &&
        request.profile.nativeRangeScans &&
        position === keyPosition &&
        !source.terms.some((t) => t.type.literal !== undefined) &&
        !(source.predicate === root.name && request.arguments.every((arg) => arg.variable))
      )
        row.tests.push(
          compare(
            value,
            literal(logical === "integer" || logical === "boolean" ? -9223372036854775808n : ""),
            "gte",
          ),
        );
      else row.tests.push({ op: "notNull", input: value });
      if (term.type.literal !== undefined) {
        const fixed = term.type.literal;
        row.tests.push(
          compare(value, literal(typeof fixed === "object" ? BigInt(fixed.integer) : fixed)),
        );
      }
      if (request.profile.checkStorage)
        row.tests.push({
          op: "storageGuard",
          input: value,
          physical: (term.physicalType ??
            (term.type.kind === "identity" || term.type.valueType === "string"
              ? "text"
              : term.type.valueType === "number"
                ? "integer"
                : "boolean")) as PhysicalType,
        });
    }
    return row;
  }
  function producers(def: Definition): Row[] {
    const demand = plan.demands.get(def.id!)!;
    const fixed = demand.findIndex((d) => d.slot !== undefined || d.literal || d.outer);
    const keyPosition = fixed === 0 ? 0 : (scanKeys.get(def.id!) ?? (fixed >= 0 ? fixed : 0));
    const rows = def.sources.map((source) => mapped(source, keyPosition, demand));
    // A compound input can inherit a second equality from its enclosing probe.
    // Preserve the join key when SQLite pushes that equality into each arm.
    const projected = request.mode === "bindings" && fixed <= 0;
    if (
      rows.length > 1 &&
      def.arity > 1 &&
      keyPosition === 0 &&
      (projected || (request.fragment && demand[1]?.outer))
    ) {
      for (const row of rows)
        row.terms[1] = { ...row.terms[1], value: { op: "residual", input: row.terms[1].value } };
    }
    const scan = request.scans.get(key(def));
    if (scan) {
      const name = freshAlias("s");
      const row = empty();
      row.from.push({
        source: scan.derived
          ? { op: "source", id: key(def), alias: name }
          : { op: "table", name: scan.table, alias: name },
        on: [],
      });
      if (scan.predicateColumn)
        row.tests.push(compare(column(name, scan.predicateColumn), literal(def.name)));
      if (scan.arityColumn)
        row.tests.push(compare(column(name, scan.arityColumn), literal(def.arity)));
      row.terms = scan.terms
        .slice(0, def.arity)
        .map((t) => ({ tag: column(name, t.typeCode), value: column(name, t.val) }));
      rows.push(row);
    }
    for (const fact of def.facts) rows.push({ ...empty(), terms: fact.terms.map(ground) });
    const contextRows =
      def.id!.includes(":storage:") && !def.context.length
        ? []
        : request.context.filter((f) => f.name === def.name && f.tags.length === def.arity);
    const runtime = def.name.startsWith("verdict_runtime_")
      ? `runtime:${def.name.slice("verdict_runtime_".length)}`
      : undefined;
    if (runtime && request.scalarInputs?.has(runtime) && contextRows.length) {
      const type = contextRows[0].tags[0];
      rows.push({
        ...empty(),
        terms: [
          { tag: tag(type), value: bind(runtime), physical: request.scalarInputs.get(runtime) },
        ],
      });
    } else if (request.profile.arrayUnnest && (contextRows.length || def.context.length)) {
      const name = freshAlias("a");
      const row = empty();
      const fields: Extract<Expr, { op: "arrayUnnest" }>["columns"][number][] = [];
      for (let i = 0; i < def.arity; i++) {
        const type = layout(def.id!, i);
        const origin = `context-array:${key(def)}:${i}`;
        const physical = physicalFor(type ?? undefined);
        if (!type) fields.push({ name: `t${i}`, physical: "text", input: bind(`${origin}:tag`) });
        fields.push({ name: `v${i}`, physical, input: bind(`${origin}:value`) });
        row.terms.push({
          tag: type ? tag(type) : column(name, `t${i}`),
          value: column(name, `v${i}`),
          physical,
        });
      }
      row.from.push({ source: { op: "arrayUnnest", alias: name, columns: fields }, on: [] });
      rows.push(row);
    } else if (contextRows.length && !request.profile.useNativeLayouts) {
      const name = freshAlias("a");
      const from: Expr = { op: "arrayScan", input: bind(`array:${key(def)}`), alias: name };
      const row = empty();
      const fields = contextRows[0].tags.map(
        (_, i): ProofTerm => ({
          tag: { op: "arrayField", qualifier: name, position: 2 * i },
          value: { op: "arrayField", qualifier: name, position: 2 * i + 1 },
        }),
      );
      const projected = select(
        { ...empty(), from: [{ source: from, on: [] }] },
        fields.flatMap((t, i) => [alias(t.tag, `t${i}_typeCode`), alias(t.value, `t${i}_value`)]),
      );
      row.from.push({
        source: { op: "derived", body: projected, alias: name, columns: columns(def.id!) },
        on: [],
      });
      row.terms = fields.map((_, i) => ({
        tag: column(name, `t${i}_typeCode`),
        value: column(name, `t${i}_value`),
      }));
      rows.push(row);
    } else if (contextRows.length)
      for (const [index, fact] of request.context.entries()) {
        if (
          fact.name !== def.name ||
          fact.tags.length !== def.arity ||
          fact.tags.some((t, i) => demand[i]?.tag && demand[i].tag !== t)
        )
          continue;
        rows.push({
          ...empty(),
          terms: fact.tags.map((type, i) => ({
            tag: tag(type),
            value: parameter(`context:${index}:${i}`, type),
          })),
        });
      }
    if (proof)
      for (const row of rows) row.witness = witness(def.name, -1, row.terms, new Map(), []);
    return rows;
  }
  function equal(row: Row, left: ProofTerm, right: ProofTerm): void {
    if (!same(left.tag, right.tag)) row.tests.push(compare(left.tag, right.tag));
    if (native) {
      if (left.tag.op === "tag" && right.tag.op === "tag" && !same(left.tag, right.tag)) return;
      if (left.value === right.value) return;
      const target =
        left.value.op === "bind" || left.value.op === "literal"
          ? (right.physical ?? left.physical)
          : (left.physical ?? right.physical);
      const mixed = left.physical && right.physical && left.physical !== right.physical;
      const physical =
        mixed &&
        right.value.op !== "bind" &&
        right.value.op !== "literal" &&
        left.value.op !== "bind" &&
        left.value.op !== "literal"
          ? "text"
          : target;
      const a = asPhysical(left, physical);
      const b = asPhysical(right, physical);
      row.tests.push(
        compare(
          physical === "text" && request.profile.preserveTextCollation
            ? { op: "collate", input: a }
            : a,
          b,
        ),
      );
      return;
    }
    if (left.value !== right.value) {
      const input =
        left.value.op === "mappedColumn" &&
        left.tag.op === "tag" &&
        (left.tag.tag === "string" || left.tag.tag.startsWith("identity:"))
          ? { op: "collate" as const, input: left.value }
          : left.value;
      row.tests.push(compare(input, right.value));
    }
  }
  function comparison(
    row: Row,
    a: ProofTerm,
    b: ProofTerm,
    op: Comparison,
    negated: boolean,
    validate: boolean,
  ): void {
    if (
      validate &&
      op !== "eq" &&
      op !== "neq" &&
      [a, b].some((t) => t.tag.op !== "tag" || t.tag.tag.startsWith("identity:"))
    ) {
      const identity: Expr = {
        op: "or",
        args: [
          { op: "identity", input: a.tag },
          { op: "identity", input: b.tag },
        ],
      };
      validations.push({
        op: "exists",
        input: select({ ...row, tests: [...row.tests, identity] }, [literal(1)]),
      });
    }
    if (a.tag.op === "tag" && b.tag.op === "tag" && !same(a.tag, b.tag)) {
      row.tests.push(literal(negated !== (op === "neq")));
      return;
    }
    let left = a.value,
      right = b.value;
    if (native && a.physical !== b.physical) {
      if (a.physical?.startsWith("timestamptz:") && b.physical === "bigint")
        right = { op: "orderedTimestamp", input: right, physical: a.physical };
      else if (b.physical?.startsWith("timestamptz:") && a.physical === "bigint")
        left = { op: "orderedTimestamp", input: left, physical: b.physical };
      else if (a.physical === "text" || b.physical === "text") {
        left = asPhysical(a, "text");
        right = asPhysical(b, "text");
      } else if (a.physical?.startsWith("timestamptz:") || b.physical?.startsWith("timestamptz:")) {
        left = asPhysical(a, "bigint");
        right = asPhysical(b, "bigint");
      }
    }
    const condition: Expr = {
      op: "and",
      args: [compare(a.tag, b.tag), compare(left, right, op === "neq" ? "eq" : op)],
    };
    row.tests.push(negated !== (op === "neq") ? { op: "not", input: condition } : condition);
  }
  function match(
    row: Row,
    terms: Term[],
    values: ProofTerm[],
    bound: Map<string, ProofTerm>,
    relation?: string,
  ): void {
    const lookup = terms.findIndex((t) => t.kind === "variable" && bound.has(t.name));
    const preferred =
      relation &&
      plan.demands.get(relation)?.findIndex((d) => d.slot !== undefined || d.literal || d.outer);
    const keyPosition = lookup >= 0 ? lookup : typeof preferred === "number" ? preferred : -1;
    for (const [i, term] of terms.entries()) {
      const value = values[i];
      if (term.kind === "variable") {
        const prior = bound.get(term.name);
        if (prior) {
          if (
            request.profile.nativeRangeScans &&
            value.value.op === "mappedColumn" &&
            i !== keyPosition &&
            keyPosition >= 0 &&
            values[keyPosition].value.op === "mappedColumn"
          )
            equal(row, { ...value, value: { op: "residual", input: value.value } }, prior);
          else equal(row, value, prior);
        } else bound.set(term.name, value);
        if (term.qualifier && term.qualifier !== "any" && term.qualifier !== "primitive") {
          const type = tag(
            term.qualifier === "int"
              ? "integer"
              : term.qualifier === "string" || term.qualifier === "boolean"
                ? term.qualifier
                : `identity:${term.qualifier}`,
          );
          if (!same(value.tag, type)) row.tests.push(compare(value.tag, type));
        }
      } else if (term.kind !== "runtime") equal(row, value, ground(term));
    }
  }
  function clauseRow(def: Definition, clause: Clause, captures?: Map<string, ProofTerm>): Row {
    const row = empty();
    const bound = new Map<string, ProofTerm>();
    const children: Expr[] = [];
    if (captures)
      for (const t of clause.head.terms) {
        if (t.kind === "variable" && captures.has(t.name)) bound.set(t.name, captures.get(t.name)!);
      }
    const resolve = (t: Term): ProofTerm => {
      if (t.kind === "variable") {
        const value = bound.get(t.name);
        if (!value) throw new Error(`Unbound variable ${t.name}`);
        return value;
      }
      if (t.kind === "runtime") throw new Error("Unexpanded runtime input");
      return ground(t);
    };
    const orderedJoins = clause.joins.slice();
    for (const assignment of clause.equalities)
      if (assignment.term.kind !== "variable") bound.set(assignment.name, resolve(assignment.term));
    for (const test of clause.tests) {
      if (test.negated || test.predicate.name !== "eq") continue;
      const [a, b] = test.predicate.terms;
      if (
        a.kind === "variable" &&
        b.kind !== "variable" &&
        clause.joins.some(
          (j) => j.index > test.index && equalityOnly(plan.definitions.get(j.relation!)!),
        )
      )
        bound.set(a.name, resolve(b));
    }
    const existential = new Map<string, string>();
    function group(name: string): string {
      let current = name;
      while (existential.has(current)) current = existential.get(current)!;
      return current;
    }
    const types = new Map<string, string>();
    for (const test of clause.tests) {
      if (test.negated || test.predicate.name !== "eq") continue;
      const [a, b] = test.predicate.terms;
      if (a.kind !== "variable" || b.kind !== "variable") continue;
      const first = group(a.name),
        second = group(b.name);
      if (first !== second) existential.set(second, first);
    }
    for (const test of clause.tests)
      for (const t of test.predicate.terms) {
        if (t.kind !== "variable" || !t.qualifier) continue;
        const key = group(t.name);
        const prior = types.get(key);
        if (prior && prior !== t.qualifier) row.tests.push(literal(false));
        types.set(key, t.qualifier);
      }
    if (request.projection && orderedJoins.length === 2) {
      const [left, right] = orderedJoins;
      const leftDemand = plan.demands.get(left.relation!)!;
      const rightDemand = plan.demands.get(right.relation!)!;
      if (
        !leftDemand.some((d) => d.slot !== undefined) &&
        rightDemand.some((d) => d.slot !== undefined) &&
        !plan.recursive.has(def.id!)
      )
        orderedJoins.reverse();
    }
    for (const join of orderedJoins) {
      const target = plan.definitions.get(join.relation!)!;
      if (
        !proof &&
        target.clauses.length === 1 &&
        !target.sources.length &&
        !target.facts.length &&
        !target.context.length &&
        (!request.scans.has(key(target)) || request.scans.get(key(target))?.predicateColumn) &&
        equalityOnly(target)
      ) {
        const terms = join.predicate.terms;
        const known = terms.find((t) => t.kind !== "variable" || bound.has(t.name));
        if (!known) throw new Error("Unbound equality helper");
        const value = resolve(known);
        for (const term of terms) {
          if (term.kind === "variable" && !bound.has(term.name)) bound.set(term.name, value);
          else equal(row, value, resolve(term));
        }
        continue;
      }
      if (
        (request.mode === "check" || request.membership) &&
        !materialized.has(join.relation!) &&
        !target.clauses.length &&
        join.predicate.terms.every((t) => t.kind !== "variable" || bound.has(t.name))
      ) {
        const probes = producers(target).map((input) => {
          match(input, join.predicate.terms, input.terms, new Map(bound), join.relation);
          return { op: "exists" as const, input: select(input, [literal(1)]) };
        });
        row.tests.push(
          probes.length === 1
            ? probes[0]
            : probes.length
              ? { op: "or", args: probes }
              : literal(false),
        );
        continue;
      }
      const input = read(join.relation!);
      row.from.push(...input.from);
      row.tests.push(...input.tests);
      match(row, join.predicate.terms, input.terms, bound, join.relation);
      if (input.witness && join.proofSeed) {
        const seed = join.proofSeed;
        const bindings = new Map<string, ProofTerm>();
        for (const [i, term] of seed.terms.entries())
          if (term.kind === "variable") bindings.set(term.name, input.terms[i]);
        children.push(witness(seed.name, seed.index, input.terms, bindings, [input.witness]));
      } else if (input.witness) children.push(input.witness);
    }
    for (const i of clause.unbound) {
      const term = clause.head.terms[i];
      const d = plan.demands.get(def.id!)?.[i];
      const fixed = d && argument(d);
      if (term.kind === "variable" && bound.has(term.name)) continue;
      if (term.kind === "variable" && fixed) bound.set(term.name, fixed);
      else if (term.kind === "variable" && term.name.startsWith("#"))
        bound.set(term.name, { tag: tag("string"), value: literal("") });
    }
    for (const assignment of clause.equalities)
      bound.set(assignment.name, resolve(assignment.term));
    for (const filter of clause.literalFilters) {
      const value = resolve(filter.term);
      const values = filter.values.map(ground);
      if (!same(value.tag, values[0].tag)) row.tests.push(compare(value.tag, values[0].tag));
      const input: Expr =
        value.physical === "text" && request.profile.preserveTextCollation
          ? { op: "collate", input: value.value }
          : value.value;
      row.tests.push({
        op: "in",
        input,
        values: values.map((v) =>
          native && v.physical ? { op: "cast", physical: v.physical, input: v.value } : v.value,
        ),
      });
    }
    for (const test of clause.tests) {
      const pred = test.predicate;
      if (!isComparisonPredicate(pred.name)) {
        const target = plan.definitions.get(test.relation!)!;
        if (proof) {
          const grounded = pred.terms.every((t) => t.kind !== "variable" || bound.has(t.name));
          const direct = grounded && !target.clauses.length;
          children.push(
            witness(pred.name, direct ? -2 : -3, direct ? pred.terms.map(resolve) : [], bound, []),
          );
        }
        if (
          !target.clauses.length &&
          !target.sources.length &&
          !target.facts.length &&
          !request.scans.has(key(target)) &&
          !request.context.some((f) => f.name === target.name) &&
          !(request.profile.arrayUnnest && target.context.length)
        )
          continue;
        if (
          target.clauses.some((c) => c.synthetic || c.unbound.length) &&
          !materialized.has(test.relation!)
        ) {
          const probes: Expr[] = producers(target).map((input) => {
            match(input, pred.terms, input.terms, new Map(bound), test.relation);
            return { op: "exists", input: select(input, [literal(1)]) };
          });
          for (const c of target.clauses) {
            if (c.joins.some((j) => emptyRelations.has(j.relation!))) continue;
            const captures = new Map(bound);
            const probeBindings = new Map(bound);
            for (const [pos, t] of clause.head.terms.entries()) {
              if (t.kind !== "variable") continue;
              const demand = plan.demands.get(def.id!)?.[pos];
              const fixed = demand && argument(demand);
              if (fixed) probeBindings.set(t.name, fixed);
            }
            for (const i of c.unbound) {
              const t = c.head.terms[i];
              const arg = pred.terms[i];
              if (t.kind === "variable" && (arg.kind !== "variable" || probeBindings.has(arg.name)))
                captures.set(
                  t.name,
                  arg.kind === "variable" ? probeBindings.get(arg.name)! : resolve(arg),
                );
            }
            const inner = clauseRow(target, c, captures);
            match(inner, pred.terms, inner.terms, probeBindings, test.relation);
            probes.push({ op: "exists", input: select(inner, [literal(1)]) });
          }
          if (probes.length)
            row.tests.push({
              op: "not",
              input: probes.length === 1 ? probes[0] : { op: "or", args: probes },
            });
          continue;
        }
        const inner = read(test.relation!);
        match(inner, pred.terms, inner.terms, new Map(bound), test.relation);
        row.tests.push({ op: "not", input: { op: "exists", input: select(inner, [literal(1)]) } });
        continue;
      }
      if (
        test.negated &&
        pred.name === "eq" &&
        pred.terms.some((t) => t.kind === "variable" && !bound.has(t.name))
      ) {
        row.tests.push(literal(false));
        continue;
      }
      if (
        pred.name === "eq" &&
        !test.negated &&
        pred.terms.every((t) => t.kind === "variable" && !bound.has(t.name))
      )
        continue;
      const a = resolve(pred.terms[0]),
        b = resolve(pred.terms[1]);
      const op = pred.name as Comparison;
      if (proof)
        children.push(
          witness(op, test.negated ? -3 : -4, [a, b], test.negated ? bound : new Map(), []),
        );
      comparison(row, a, b, op, test.negated, !captures);
    }
    row.terms = clause.head.terms.map(resolve);
    for (const [i, term] of clause.head.terms.entries()) {
      if (
        term.kind !== "variable" ||
        !term.qualifier ||
        ["any", "primitive"].includes(term.qualifier)
      )
        continue;
      const expected = tag(
        term.qualifier === "int"
          ? "integer"
          : term.qualifier === "boolean" || term.qualifier === "string"
            ? term.qualifier
            : `identity:${term.qualifier}`,
      );
      if (!same(row.terms[i].tag, expected)) row.tests.push(compare(row.terms[i].tag, expected));
    }
    if (request.profile.nativeRangeScans && !plan.recursive.has(def.id!)) {
      const joined = new Set<string>();
      for (const test of row.tests) {
        if (test.op !== "compare" || test.comparison !== "eq") continue;
        const left = test.left.op === "collate" ? test.left.input : test.left;
        if (
          left.op === "mappedColumn" &&
          (test.right.op === "mappedColumn" || test.right.op === "column")
        )
          joined.add(left.qualifier);
      }
      row.terms = row.terms.map((t) =>
        t.value.op === "mappedColumn" && joined.has(t.value.qualifier)
          ? { ...t, value: { op: "residual", input: t.value } }
          : t,
      );
    }
    if (proof) {
      if (plan.recursive.has(def.id!))
        for (const child of children)
          row.tests.push({ op: "proofCycle", witness: child, name: def.name, terms: row.terms });
      row.witness = witness(def.name, clause.index, row.terms, bound, children);
    }
    return row;
  }
  function hasRequestProducer(def: Definition): boolean {
    return (
      request.scans.has(key(def)) ||
      request.context.some((f) => f.name === def.name && f.tags.length === def.arity)
    );
  }
  function equalityOnly(def: Definition): boolean {
    const clause = def.clauses[0];
    if (
      def.arity !== 2 ||
      def.clauses.length !== 1 ||
      !clause ||
      plan.recursive.has(def.id!) ||
      def.sources.length ||
      def.facts.length ||
      def.context.length ||
      clause.literalFilters.length ||
      request.context.some((f) => f.name === def.name && f.tags.length === def.arity) ||
      (request.scans.has(key(def)) && !request.scans.get(key(def))?.predicateColumn)
    )
      return false;
    const [left, right] = clause.head.terms;
    if (
      left.kind !== "variable" ||
      right.kind !== "variable" ||
      left.qualifier ||
      right.qualifier ||
      left.name === right.name
    )
      return false;
    const input = clause.joins[0] ?? clause.tests[0];
    if (!input || clause.joins.length + clause.tests.length !== 1) return false;
    const [a, b] = input.predicate.terms;
    if (
      a?.kind !== "variable" ||
      b?.kind !== "variable" ||
      a.qualifier ||
      b.qualifier ||
      !(
        (a.name === left.name && b.name === right.name) ||
        (b.name === left.name && a.name === right.name)
      )
    )
      return false;
    if (!clause.joins.length) return !clause.tests[0].negated && input.predicate.name === "eq";
    return equalityOnly(plan.definitions.get(input.relation!)!);
  }
  function notes(clause?: Clause): string[] {
    if (!request.comments || !clause?.provenance) return [];
    const { summary, doc } = clause.provenance;
    const filters = clause.literalFilters.map(
      (filter) =>
        `[${filter.term.name}: ${filter.values.map((v) => (v.kind === "identity" ? v.id : JSON.stringify(typeof v.value === "bigint" ? String(v.value) : v.value))).join(" | ")}]`,
    );
    return doc ? [summary, doc, ...filters] : [summary, ...filters];
  }
  function arms(def: Definition): Row[] {
    const base = producers(def);
    const setSource =
      request.mode === "bindings" &&
      !request.setOutput &&
      !request.distinct &&
      !request.fragment &&
      !request.projection &&
      !request.membership &&
      !plan.recursive.has(plan.root);
    if (setSource && def.clauses.length && def.sources.length && base.length) {
      const arms = base.map((row) => ({ body: select(row, projection(def.id!, row)), notes: [] }));
      base.splice(
        0,
        base.length,
        reference(
          def.id!,
          arms.length === 1
            ? select(base[0], projection(def.id!, base[0]), true)
            : { op: "compound", arms, distinct: true },
        ),
      );
    }
    return [
      ...base,
      ...def.clauses
        .filter((c) => !c.joins.some((j) => emptyRelations.has(j.relation!)))
        .map((c) => clauseRow(def, c)),
    ];
  }
  function read(id: string): Row {
    if (materialized.has(id)) return reference(id, reversedRows.get(id));
    const def = plan.definitions.get(id)!;
    const rows = arms(def);
    if (rows.length === 1) {
      if (
        request.mode === "bindings" &&
        !request.distinct &&
        !request.setOutput &&
        !request.membership &&
        !request.projection &&
        !request.fragment &&
        !plan.recursive.has(plan.root) &&
        !def.clauses.length &&
        def.sources.length &&
        !def.sources[0].primaryKey
      )
        return reference(id, select(rows[0], projection(id, rows[0]), true));
      return rows[0];
    }
    const compound = rows.map((row, i) => ({
      body: select(row, projection(id, row)),
      notes: notes(def.clauses[i]),
    }));
    if (!compound.length) compound.push({ body: emptySelect(id), notes: [] });
    return reference(id, {
      op: "compound",
      arms: compound,
      distinct: !def.clauses.length && request.mode === "bindings",
    });
  }
  function emptySelect(id: string): Expr {
    return select(
      { ...empty(), tests: [literal(false)] },
      columns(id).map((name) => {
        if (!native) return alias(literal(null), name);
        const physical =
          name === "witness"
            ? "proof"
            : name.endsWith("_value")
              ? storage(id, Number(name.slice(1, name.indexOf("_"))))!
              : "text";
        const value: Expr = { op: "cast", physical, input: literal(null) };
        return alias(physical === "text" ? { op: "collate", input: value } : value, name);
      }),
    );
  }
  /** Seed only invariant keys supplied by every external caller. A probe
   * preserves the walk's multiplicity when several callers supply a key. */
  function restrictSeeds(row: Row, inputs: SeedJoin[]): void {
    const probes: Expr[] = inputs.map(({ joins, keys }) => {
      const probe = empty();
      const bound = new Map<string, ProofTerm>();
      for (const join of joins) {
        const source = read(join.relation!);
        probe.from.push(...source.from);
        probe.tests.push(...source.tests);
        match(probe, join.predicate.terms, source.terms, bound, join.relation);
      }
      for (const key of keys) equal(probe, bound.get(key.name)!, row.terms[key.position]);
      return { op: "exists", input: select(probe, [literal(1)]) };
    });
    row.tests.push(probes.length === 1 ? probes[0] : { op: "or", args: probes });
  }

  /** For strict closure the first hop, rather than the candidate itself,
   * is the seed. A cycle can still reach the candidate on a later hop. */
  function reverseClosure(id: string, step: LinearStep): Expr | undefined {
    const demand = plan.demands.get(id)![step.moving];
    if (!demand?.tag || demand.slot === undefined || proof || request.fragment) return;
    if (
      layout(id, step.moving) !== demand.tag ||
      layout(id, 1 - step.moving) !== demand.tag ||
      layout(step.edge, 0) !== demand.tag ||
      layout(step.edge, 1) !== demand.tag
    )
      return;
    if (
      step.rule.joins.some((j) =>
        j.predicate.terms.some((t) => t.kind !== "variable" || t.qualifier),
      )
    )
      return;
    function hop(previous?: Row): CompoundArm {
      const edge = read(step.edge);
      const candidate = previous?.terms[step.moving] ?? argument(demand)!;
      equal(edge, edge.terms[step.from], previous?.terms[1 - step.moving] ?? candidate);
      const next = edge.terms[1 - step.from];
      if (previous && request.profile.lateralInRecursiveStep) {
        const name = freshAlias("hop");
        const body = select(edge, [alias(next.value, "node")]);
        previous.from.push({ source: { op: "lateral", body, alias: name }, on: [] });
        previous.terms[1 - step.moving] = {
          tag: next.tag,
          value: column(name, "node"),
          physical: next.physical,
        };
        return { body: select(previous, projection(id, previous)), notes: [] };
      }
      if (previous) edge.from.unshift(...previous.from);
      edge.terms = [candidate, candidate];
      edge.terms[1 - step.moving] = next;
      return { body: select(edge, projection(id, edge)), notes: [] };
    }
    return { op: "recursive", seeds: [hop()], steps: [hop(reference(id))], distinct: true };
  }

  /** Start at a bound candidate, follow its parent edges and probe the
   * original seeds. A zero-hop match still needs a seed. */
  function reverseWalk(def: Definition, step: LinearStep, name: string): boolean {
    const id = def.id!;
    const demand = plan.demands.get(id)![step.moving];
    if (
      !native ||
      !request.profile.lateralInRecursiveStep ||
      proof ||
      request.mode !== "check" ||
      !demand?.tag ||
      (demand.slot === undefined && !demand.outer) ||
      def.sources.length ||
      def.facts.length ||
      def.context.length ||
      hasRequestProducer(def)
    )
      return false;
    const physical = storage(step.edge, step.from);
    if (
      !physical ||
      storage(step.edge, 1 - step.from) !== physical ||
      layout(step.edge, 0) !== demand.tag ||
      layout(step.edge, 1) !== demand.tag ||
      storage(id, step.moving) !== physical
    )
      return false;
    const input = argument(demand)!;
    const value = asPhysical(input, physical);
    const seed = empty();
    seed.tests.push({ op: "notNull", input: value });
    const first = select(seed, [
      alias(physical === "text" ? { op: "collate", input: value } : value, "node"),
    ]);
    const work = empty();
    const w = freshAlias("w");
    work.from.push({ source: { op: "table", name, alias: w }, on: [] });
    const edge = read(step.edge);
    equal(edge, edge.terms[step.from], {
      tag: tag(demand.tag),
      value: column(w, "node"),
      physical,
    });
    const next = asPhysical(edge.terms[1 - step.from], physical);
    const hop = freshAlias("hop");
    work.from.push({
      source: { op: "lateral", alias: hop, body: select(edge, [alias(next, "node")]) },
      on: [],
    });
    const body: Expr = {
      op: "recursive",
      distinct: true,
      seeds: [{ body: first, notes: [] }],
      steps: [{ body: select(work, [column(hop, "node")]), notes: [] }],
    };
    ctes.push({ name, columns: ["node"], body, label: "Reverse predicate: " + key(def) });
    const arms = def.clauses
      .filter((c) => c !== step.rule)
      .map((c) => {
        const row = clauseRow(def, c);
        const aliasName = freshAlias("w");
        const probe = empty();
        probe.from.push({ source: { op: "table", name, alias: aliasName }, on: [] });
        equal(row, row.terms[step.moving], {
          tag: tag(demand.tag!),
          value: column(aliasName, "node"),
          physical,
        });
        row.terms[step.moving] = { ...input, value, physical };
        const match = freshAlias("seed");
        probe.from.push({
          source: { op: "lateral", alias: match, body: select(row, projection(id, row)) },
          on: [],
        });
        return {
          body: select(
            probe,
            columns(id).map((name) => column(match, name)),
          ),
          notes: notes(c),
        };
      });
    reversedRows.set(id, { op: "compound", arms, distinct: true });
    return true;
  }

  /** PostgreSQL permits a single work-table reference in the recursive term.
   * Factor that reference out of the step arms and correlate each arm to it. */
  function lateralSteps(name: string, steps: CompoundArm[]): CompoundArm[] {
    const work = freshAlias("w");
    const hop = freshAlias("hop");
    const arms = steps.map((arm) => {
      if (arm.body.op !== "select") throw new Error("Expected a recursive select block");
      const block = arm.body.block;
      const source = block.from.find((j) => j.source.op === "table" && j.source.name === name);
      if (!source || source.source.op !== "table") throw new Error("Missing recursive input");
      const old = source.source.alias;
      const body = structuredClone({
        ...arm.body,
        block: {
          ...block,
          from: block.from.filter((j) => j.source.op !== "table" || j.source.name !== name),
        },
      });
      function rename(input: unknown): void {
        if (!input || typeof input !== "object") return;
        if ("qualifier" in input && input.qualifier === old) input.qualifier = work;
        for (const v of Object.values(input)) rename(v);
      }
      rename(body);
      return { ...arm, body };
    });
    const row = empty();
    row.from.push(
      { source: { op: "table", name, alias: work }, on: [] },
      {
        source: { op: "lateral", alias: hop, body: { op: "compound", arms, distinct: false } },
        on: [],
      },
    );
    const first = arms[0].body;
    return [
      {
        body: select(
          row,
          first.block.projection.map((t) => (t.op === "alias" ? column(hop, t.name) : t)),
        ),
        notes: [],
      },
    ];
  }
  for (const def of plan.order) {
    const id = def.id!;
    const recursive = plan.recursive.has(id);
    const group = plan.components.get(id);
    const step = recursive ? linearStep(def) : undefined;
    const closure = step && strictClosure(def, step);
    const walkInputs = seedsByWalk.get(id);
    if (group && materialized.has(id)) continue;
    if (emptyRelations.has(id) || (!recursive && ((uses.get(id) ?? 0) <= 1 || !def.clauses.length)))
      continue;
    const name = recursive ? `verdict_walk_${ctes.length}` : `verdict_shared_${ctes.length}`;
    const members = group ?? [id];
    for (const member of members) materialized.set(member, name);
    const reversed = closure && step && !hasRequestProducer(def) && reverseClosure(id, step);
    if (reversed) {
      ctes.push({
        name,
        columns: columns(id),
        body: reversed,
        label: `Reverse predicate: ${key(def)}`,
      });
      continue;
    }
    if (step && !closure && reverseWalk(def, step, name)) continue;
    const seeds: CompoundArm[] = [];
    const steps: CompoundArm[] = [];
    for (const member of members) {
      const producer = plan.definitions.get(member)!;
      if (producer.arity !== def.arity) throw new Error("Recursive members require equal arity");
      for (const row of producers(producer))
        seeds.push({ body: select(row, projection(member, row)), notes: [] });
      for (const clause of producer.clauses) {
        if (clause.joins.some((j) => emptyRelations.has(j.relation!)) && !recursive) continue;
        const row = clauseRow(producer, clause);
        if (step && clause !== step.rule && !proof && !request.fragment && !walkInputs) {
          const demand = plan.demands.get(id)!;
          for (const [i, d] of demand.entries()) {
            if (i === step.moving || d.slot === undefined || !d.tag) continue;
            const input = argument(d);
            if (input) equal(row, row.terms[i], input);
          }
        }
        const recursiveArm = clause.joins.some((j) => members.includes(j.relation!));
        if (!recursiveArm && walkInputs && !proof && !request.fragment)
          restrictSeeds(row, walkInputs);
        const arm = {
          body: select(row, projection(member, row)),
          notes: notes(clause),
        };
        if (recursiveArm) steps.push(arm);
        else seeds.push(arm);
      }
    }
    if (!seeds.length) seeds.push({ body: emptySelect(id), notes: [] });
    const recursiveSteps =
      request.profile.lateralInRecursiveStep && steps.length > 0
        ? lateralSteps(name, steps)
        : steps;
    const body: Expr = recursive
      ? { op: "recursive", seeds, steps: recursiveSteps, distinct: true }
      : { op: "compound", arms: seeds, distinct: false };
    ctes.push({
      name,
      columns: columns(id),
      body,
      label: `${recursive ? "Recursive" : "Shared"} predicate: ${key(def)}`,
      ...(closure && request.profile.materializationHints ? { inlineHint: true } : {}),
    });
  }
  const rows = materialized.has(plan.root) ? [read(plan.root)] : arms(root);
  // An empty allow relation still has a typed projection. Preserve the
  // authorization anti-join when its dependencies include a recursive deny.
  if (!rows.length && request.projection && plan.recursive.size && root.clauses.length)
    for (const clause of root.clauses) rows.push(clauseRow(root, clause));
  const gates: Expr[] = [];
  for (const arg of request.arguments)
    if (arg.outer) gates.push({ op: "notNull", input: argument(arg)!.value });
  if (isComparisonPredicate(root.name) && root.arity === 2) {
    const left = argument(request.arguments[0]),
      right = argument(request.arguments[1]);
    const row = empty();
    if (left && right) comparison(row, left, right, root.name as Comparison, false, true);
    const value = left ?? right;
    if (value) {
      row.terms = [left ?? value, right ?? value];
      if (proof) row.witness = witness(root.name, -4, row.terms, new Map(), []);
      rows.push(row);
    }
  }
  const result: CompoundArm[] = [];
  const inlineNotes = plan.order.flatMap((def) =>
    def === root || materialized.has(def.id!) ? [] : def.clauses.flatMap((c) => notes(c)),
  );
  for (const row of rows) {
    const projected: Expr[] = [];
    if (request.fragment && rows.length === 1) {
      row.tests = row.tests.filter((test) => {
        if (
          test.op !== "exists" ||
          test.input.op !== "select" ||
          !test.input.block.tests.some((t) => t.op === "compare" && t.right.op === "bind")
        )
          return true;
        const locals = new Set(
          test.input.block.from.map(({ source }) => ("alias" in source ? source.alias : undefined)),
        );
        if (!independent(test.input, locals)) return true;
        gates.push(test);
        return false;
      });
    }
    const variables = new Map<string, ProofTerm>();
    for (const [i, arg] of request.arguments.entries()) {
      const term = row.terms[i];
      const fixed = argument(arg);
      if (fixed) {
        equal(row, term, fixed);
      } else if (arg.variable) {
        const prior = variables.get(arg.variable);
        if (prior) equal(row, term, prior);
        else variables.set(arg.variable, term);
        if (arg.tag && !same(term.tag, tag(arg.tag)))
          row.tests.push(compare(term.tag, tag(arg.tag)));
      }
    }
    if (proof) projected.push(alias(row.witness!, "proof_steps"));
    else if (request.mode === "bindings") {
      for (const [name, term] of variables) {
        const i = projected.length / 2;
        if (!result.length) bindings.push(name);
        if (request.projection) {
          if (native && request.projectionType === "integer" && term.physical === "bigint") {
            row.tests.push(
              compare(term.value, literal(-2147483648), "gte"),
              compare(term.value, literal(2147483647), "lte"),
            );
          }
          projected.push(alias(asPhysical(term, request.projectionType), "value"));
        } else if (native) {
          const physical = storage(
            plan.root,
            request.arguments.findIndex((a) => a.variable === name),
          );
          projected.push(
            alias(
              request.arguments.find((a) => a.variable === name)?.tag
                ? tag(request.arguments.find((a) => a.variable === name)!.tag!)
                : term.tag,
              `t${i}_tag`,
            ),
            alias(
              asPhysical(term, physical?.startsWith("timestamptz:") ? "bigint" : physical),
              `t${i}_value`,
            ),
          );
        } else
          projected.push(
            alias(term.tag, `t${i}_typeCode`),
            alias(
              {
                op: "payload",
                input: native ? asPhysical(term, "text") : term.value,
                tag: term.tag,
              },
              `t${i}_val`,
            ),
          );
      }
    }
    if (!projected.length) projected.push(literal(1));
    const setScan =
      ((!root.clauses.length && root.sources.length > 0) || plan.recursive.has(plan.root)) &&
      request.mode === "bindings";
    result.push({
      body: select(row, projected, (request.distinct || setScan) && row.from.length > 0),
      notes: [...notes(root.clauses[result.length]), ...(!result.length ? inlineNotes : [])],
    });
  }
  let body: Expr =
    result.length === 1
      ? result[0].body
      : result.length
        ? {
            op: "compound",
            arms: result,
            distinct:
              !!request.distinct ||
              !root.clauses.length ||
              root.clauses.some((c) => c.joins.some((j) => j.predicate.name === root.name)),
          }
        : select({ ...empty(), tests: [literal(false)] }, [alias(literal(null), "value")]);
  if (request.comments && result.length === 1 && result[0].notes.length)
    body = { op: "compound", arms: result, distinct: false };
  let validation: SqlPlan["validation"];
  if (validations.length && !request.fragment && !request.projection) {
    const markerColumn = "invalid_identity_operand";
    const payload = proof
      ? ["proof_steps"]
      : request.mode === "bindings" && bindings.length
        ? bindings.flatMap((_, i) => [`t${i}_typeCode`, `t${i}_val`])
        : ["unit"];
    const projected = payload.map((name) => alias(literal(null), name));
    const invalid = select({ ...empty(), tests: [{ op: "or", args: validations }] }, [
      alias(literal(1), markerColumn),
      ...projected,
    ]);
    const valid = result.map((arm) => {
      const block = (arm.body as Extract<Expr, { op: "select" }>).block;
      return {
        ...arm,
        body: {
          op: "select" as const,
          block: { ...block, projection: [alias(literal(0), markerColumn), ...block.projection] },
        },
      };
    });
    body = { op: "compound", arms: [{ body: invalid, notes: [] }, ...valid], distinct: false };
    validation = {
      markerColumn,
      markerIndex: 0,
      payloadIndices: payload.map((_, i) => i + 1),
      rowWidth: payload.length + 1,
    };
  }
  return {
    validation,
    membership: request.membership,
    body,
    ctes,
    recursive: plan.recursive.size > 0,
    gates,
    wrapExists: !!request.fragment,
    offset: 0,
    origins,
    bindings,
    maxCompoundTerms: request.profile.maxCompoundTerms,
  };
}

function witness(
  name: string,
  rule: number,
  terms: ProofTerm[],
  bound: Map<string, ProofTerm>,
  children: Expr[],
): Expr {
  const bindings = [...bound].map(([name, term]) => ({ name: literal(name), term }));
  return {
    op: "proofWitness",
    terms,
    children,
    step: { name: literal(name), terms, rule, bindings, children: children.length },
  };
}

function where(
  filter: WhereExpr,
  qualifier: string,
  outer?: readonly string[],
  collate = true,
): Expr {
  if (filter.kind !== "cmp")
    return {
      op: filter.kind,
      args: [
        where(filter.left, qualifier, outer, collate),
        where(filter.right, qualifier, outer, collate),
      ],
    };
  const input: Expr = {
    op: "residual",
    input: outer
      ? { op: "external", path: [...outer, filter.column] }
      : column(qualifier, filter.column),
  };
  if (filter.null) return { op: filter.op === "==" ? "isNull" : "notNull", input };
  const value = typeof filter.value === "object" ? BigInt(filter.value.integer) : filter.value;
  return compare(
    typeof value === "string" && collate ? { op: "collate", input } : input,
    literal(value),
    filter.op === "==" ? "eq" : "neq",
  );
}

/** A gate must be independent of every outer column, including references
 * hidden in its predicates or derived inputs. */
function independent(value: unknown, locals: Set<string | undefined>): boolean {
  if (!value || typeof value !== "object") return true;
  if ("op" in value && value.op === "external") return false;
  if ("qualifier" in value && typeof value.qualifier === "string" && !locals.has(value.qualifier))
    return false;
  return Object.values(value).every((child) => independent(child, locals));
}
