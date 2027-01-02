import { stringifyValues } from "@useverdict/values";
import {
  deadColumns,
  existence,
  renameColumns,
  type Row,
  factorGroundOutputs,
  factorJoins,
  simplifyTests,
  selectBlock,
  scanKey,
} from "./branches.js";
import {
  contractStep,
  findLinearStep,
  strictClosure,
  walkSeeds,
  type LinearStep,
  type SeedJoin,
} from "./clause-ir/walk.js";
import type { FactSource, WhereExpr } from "../fact-source.js";
import { whereColumns } from "../where.js";
import type { GroundTerm, Term } from "../types.js";
import { isComparisonPredicate } from "./clause-ir/normalize.js";
import { relationUses, type Definition } from "./clause-ir/definitions.js";
import type { Clause } from "./clause-ir/normalize.js";
import type { ClausePlan, Demand } from "./clause-ir/specialize.js";

import { literalStorage, logicalTag, planStorage, qualifierTag } from "./storage.js";
import type {
  CompoundArm,
  CTE,
  DialectProfile,
  Expr,
  PhysicalType,
  ProofTerm,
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
const select = (
  row: Row,
  projection: Expr[],
  distinct = false,
): Extract<Expr, { op: "select" }> => ({
  op: "select",
  block: selectBlock(row, projection, distinct),
});
const empty = (): Row => ({ from: [], tests: [], terms: [] });
const same = (a: Expr, b: Expr) => a.op === "tag" && b.op === "tag" && a.tag === b.tag;
const key = (def: Definition) => `${def.name}/${def.arity}`;

/** Build reusable select blocks. The only request-specific references are
 * positional origins, resolved by the runtime after template selection. */
export function buildSqlPlan(plan: ClausePlan, request: PlanRequest): SqlPlan {
  const native = !request.profile.checkStorage && request.profile.useNativeLayouts;
  if (request.maxStorageVariants !== undefined && request.maxStorageVariants > 0) {
    for (const def of plan.order) {
      if (
        def.sources.length > request.maxStorageVariants ||
        (def.clauses.length > request.maxStorageVariants &&
          def.clauses.every((c) => c.joins.length === 1) &&
          new Set(
            def.clauses.map((c) =>
              stringifyValues(
                plan.definitions
                  .get(c.joins[0].relation!)
                  ?.sources.map((s) => s.terms.map((t) => t.physicalType)),
              ),
            ),
          ).size > request.maxStorageVariants)
      )
        throw new Error(
          `Predicate ${def.id} exceeds storage variant limit (${request.maxStorageVariants})`,
        );
    }
  }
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
  const validationKeys = new Set<string>();
  const origins: string[] = [];
  const materialized = new Map<string, string>();
  const mappedInputs = new Map<string, string>();
  const seedInputs = new Map<string, string>();
  const sharedGuards = new Set<Expr>();
  const closedGuards = new Map<string, Expr>();
  const reversedRows = new Map<string, Expr>();
  const proof = request.mode === "proof";
  const root = plan.definitions.get(plan.root)!;
  const boundQuery = request.mode === "bindings" && !request.arguments.some((arg) => arg.variable);
  const decision =
    request.mode === "check" ||
    boundQuery ||
    request.membership ||
    (request.mode === "bindings" &&
      (plan.definitions.get(plan.root)!.name === "authorize" ||
        (request.projection && plan.definitions.get(plan.root)!.name === "allow")));
  const mappedPolicy =
    request.profile.useNativeLayouts &&
    !proof &&
    !request.scans.size &&
    !request.comments &&
    !root.name.startsWith("__verdict_filter_result") &&
    !root.name.startsWith("verdict_aot_filter");
  const setOutput =
    request.mode === "check" ||
    decision ||
    request.distinct ||
    request.setOutput ||
    request.projection;
  const publicBag = request.mode === "bindings" && !setOutput && !request.fragment;
  const dead = proof ? new Map<string, Set<number>>() : deadColumns(plan);
  const bindings: string[] = [];
  const emptyRelations = new Set<string>();
  const coveredGrants = new Set<Clause>();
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
      (!mappedPolicy || (!def.clauses.length && !def.context.length)) &&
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
    const body = select(
      { ...empty(), tests: [literal(false)] },
      request.fragment
        ? [literal(1)]
        : [
            alias(
              request.projectionType
                ? { op: "cast", physical: request.projectionType, input: literal(null) }
                : literal(null),
              "value",
            ),
          ],
    );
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
  for (const def of plan.original?.values() ?? plan.order) {
    for (const { schema, table } of def.sources) {
      reserved.add(table);
      reserved.add(table.split(".").at(-1)!);
      if (schema) reserved.add(schema + "." + table);
    }
  }
  for (const scan of request.scans.values()) reserved.add(scan.table);
  for (const arg of request.arguments)
    if (arg.outer && arg.outer.length > 1) reserved.add(arg.outer.at(-2)!);
  if (request.membership?.op === "external" && request.membership.path.length > 1)
    reserved.add(request.membership.path.at(-2)!);
  const names = new Set([...reserved].map((name) => name.toLowerCase()));
  /** Allocate in one namespace so a CTE cannot capture an unqualified table. */
  function reserve(base: string): string {
    let name = base;
    let suffix = 0;
    while (names.has(name.toLowerCase())) name = base + "_" + ++suffix;
    names.add(name.toLowerCase());
    return name;
  }
  const compactAliases =
    request.comments ||
    request.profile.checkStorage ||
    [...names].some((alias) => /^s\d+$/.test(alias));
  let nextAlias = 0;
  function freshAlias(prefix: string): string {
    let name = prefix + ++nextAlias;
    while (names.has(name.toLowerCase())) name = prefix + ++nextAlias;
    return reserve(name);
  }
  function bind(origin: string): Extract<Expr, { op: "bind" }> {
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
    if (native) return { ...input, physical: physicalFor(type) };
    return type === "integer" ? { op: "nativeBound", physical: "integer", input } : input;
  }
  function ground(term: GroundTerm): ProofTerm {
    const storage = literalStorage(term);
    return {
      physical: native ? (storage.physical as PhysicalType) : undefined,
      tag: tag(storage.tag!),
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
          ? { ...bind(`query:${arg.slot}`), physical: arg.physical }
          : parameter(`query:${arg.slot}`, arg.tag!),
        physical: native ? (arg.physical ?? physicalFor(arg.tag)) : undefined,
      };
    return;
  }
  function layout(id: string, i: number): string | null {
    const def = plan.definitions.get(id)!;
    if (request.scans.has(key(def)) || !request.profile.useNativeLayouts || plan.components.has(id))
      return null;
    const declared = layouts.get(id)?.[i]?.tag;
    if (def.id!.includes("#") && declared) return declared;
    const tags = new Set(
      request.context
        .filter((f) => f.name === def.name && f.tags.length === def.arity)
        .map((f) => f.tags[i]),
    );
    // An empty alternative still has the caller's declared column types.
    // Keep its typed NULLs compatible with the remaining correlated probes.
    const known =
      layouts.get(id)?.[i]?.tag ??
      (emptyRelations.has(id) ? plan.demands.get(id)?.[i]?.tag : undefined);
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
    if (plan.components.has(id)) names.push("branch");
    for (let i = 0; i < def.arity; i++) {
      if (dead.get(id)?.has(i)) continue;
      if (!layout(id, i)) names.push(`k${i}`);
      names.push(`v${i}`);
    }
    if (proof && !plan.recursive.has(id)) names.push("witness");
    if (plan.components.has(id)) {
      const width = Math.max(
        ...plan.components.get(id)!.map((member) => plan.definitions.get(member)!.arity),
      );
      for (let i = def.arity; i < width; i++) names.push(`k${i}`, `v${i}`);
    }
    return names.length ? names : ["unit"];
  }
  function projection(id: string, row: Row): Expr[] {
    const list: Expr[] = [];
    if (plan.components.has(id))
      list.push(alias(literal(plan.components.get(id)!.indexOf(id)), "branch"));
    for (const [i, term] of row.terms.entries()) {
      if (dead.get(id)?.has(i)) continue;
      if (!layout(id, i))
        list.push(
          alias(
            native && plan.recursive.has(id) ? { op: "collate", input: term.tag } : term.tag,
            `k${i}`,
          ),
        );
      const value = asPhysical(term, storage(id, i));
      list.push(
        alias(
          native && storage(id, i) === "text" && plan.recursive.has(id)
            ? { op: "collate", input: value }
            : value,
          `v${i}`,
        ),
      );
    }
    if (plan.components.has(id)) {
      for (const name of columns(id).slice(list.length)) list.push(alias(literal(null), name));
    }
    if (proof && !plan.recursive.has(id) && row.witness) list.push(alias(row.witness, "witness"));
    return list.length ? list : [alias(literal(1), "unit")];
  }
  /** Scope a recursive key to its walk and member, retaining logical tags for dynamic stores. */
  function proofReference(id: string, terms: ProofTerm[]): Expr {
    return {
      op: "proofReference",
      walk: materialized.get(id)!,
      member: plan.components.get(id)?.indexOf(id),
      terms,
    };
  }
  function reference(id: string, body?: Expr): Row {
    const name = freshAlias("r");
    const source: Expr = body
      ? { op: "derived", body, alias: name, columns: columns(id) }
      : { op: "table", name: seedInputs.get(id) ?? materialized.get(id)!, alias: name };
    const row = empty();
    row.from.push({ source, on: [] });
    if (plan.components.has(id))
      row.tests.push(
        compare(column(name, "branch"), literal(plan.components.get(id)!.indexOf(id))),
      );
    row.terms = layouts.get(id)!.map((_, i) =>
      dead.get(id)?.has(i)
        ? { tag: literal(null), value: literal(null) }
        : {
            tag: layout(id, i) ? tag(layout(id, i)!) : column(name, `k${i}`),
            value: column(name, `v${i}`),
            physical: storage(id, i),
          },
    );
    if (proof)
      row.witness = plan.recursive.has(id)
        ? proofReference(id, row.terms)
        : column(name, "witness");
    return row;
  }
  function mapped(source: FactSource, keyPosition: number, demand: Demand[]): Row {
    const name = freshAlias(compactAliases ? "s" : `rel_${source.predicate}_`);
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
      const logical = logicalTag(term.type);
      row.terms.push({
        tag: tag(logical),
        value,
        physical: native ? (term.physicalType as PhysicalType) : undefined,
      });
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
      // SQLite storage guards already reject NULL and validate non-null values.
      else if (!request.profile.checkStorage) row.tests.push({ op: "notNull", input: value });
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
    // For a single unbound projection, drive the range from the returned
    // identity. Compound inputs keep the common join key across their arms.
    const projectedKey =
      mappedPolicy && request.projection && fixed < 0 && def.sources.length === 1
        ? def.sources[0].terms.findIndex((t) => t.type.kind === "identity")
        : -1;
    const keyPosition =
      projectedKey >= 0
        ? projectedKey
        : fixed === 0
          ? 0
          : (scanKeys.get(def.id!) ?? (fixed >= 0 ? fixed : 0));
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
    const typed = def.id!.includes("#") && def.context.length > 0;
    const tags = Array.from({ length: def.arity }, (_, i) => layout(def.id!, i));
    const contextRows =
      def.id!.includes("#") && !def.context.length
        ? []
        : request.context.filter(
            (f) =>
              f.name === def.name &&
              f.tags.length === def.arity &&
              (!typed || tags.every((t, i) => !t || t === f.tags[i])),
          );
    const runtime = def.name.startsWith("verdict_runtime_")
      ? `runtime:${def.name.slice("verdict_runtime_".length)}`
      : undefined;
    if (mappedPolicy && runtime && contextRows.length === 1) {
      const type = contextRows[0].tags[0];
      const index = request.context.indexOf(contextRows[0]);
      const value: Expr = request.scalarInputs?.has(runtime)
        ? bind(runtime)
        : request.profile.arrayUnnest
          ? {
              op: "arrayItem",
              input: bind("context-array:" + key(def) + ":0:value"),
              physical: physicalFor(type),
            }
          : parameter("context:" + index + ":0", type);
      rows.push({
        ...empty(),
        terms: [
          {
            tag: tag(type),
            value,
            physical: request.scalarInputs?.get(runtime) ?? physicalFor(type),
          },
        ],
      });
    } else if (runtime && request.scalarInputs?.has(runtime) && contextRows.length) {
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
        fields.push({
          name: `v${i}`,
          physical,
          input: bind(
            typed
              ? "typed-context:" + JSON.stringify([def.name, tags, i, "value"])
              : `${origin}:value`,
          ),
        });
        row.terms.push({
          tag: type ? tag(type) : column(name, `t${i}`),
          value: column(name, `v${i}`),
          physical,
        });
      }
      row.from.push({ source: { op: "arrayUnnest", alias: name, columns: fields }, on: [] });
      rows.push(row);
    } else if (mappedPolicy && def.context.length && !runtime) {
      // One JSON row per context tuple keeps related columns together even
      // when the current request supplies no facts for this declaration.
      const name = freshAlias("a");
      const row = empty();
      row.from.push({
        source: {
          op: "arrayScan",
          input: bind(
            typed ? "typed-array:" + JSON.stringify([def.name, tags]) : "array:" + key(def),
          ),
          alias: name,
        },
        on: [],
      });
      row.terms = Array.from({ length: def.arity }, (_, i) => ({
        tag: layout(def.id!, i)
          ? tag(layout(def.id!, i)!)
          : { op: "arrayField", qualifier: name, position: 2 * i },
        value: { op: "arrayField", qualifier: name, position: 2 * i + 1 },
      }));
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
        fields.flatMap((t, i) => [alias(t.tag, `k${i}`), alias(t.value, `v${i}`)]),
      );
      row.from.push({
        source: { op: "derived", body: projected, alias: name, columns: columns(def.id!) },
        on: [],
      });
      row.terms = fields.map((_, i) => ({
        tag: column(name, `k${i}`),
        value: column(name, `v${i}`),
      }));
      rows.push(row);
    } else if (contextRows.length)
      for (const [index, fact] of request.context.entries()) {
        if (
          fact.name !== def.name ||
          fact.tags.length !== def.arity ||
          (typed && !contextRows.includes(fact)) ||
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
    return batchLiterals(def, rows);
  }
  /** Combine literal producers before constructing a compound of tables,
   * rules and request inputs. Preserve the column types for mixed inputs. */
  function literalRows(id: string, rows: Row[]): Row {
    const name = freshAlias("v");
    const output = columns(id);
    const values = rows.map((row) =>
      projection(id, row).map((expr) => (expr.op === "alias" ? expr.input : expr)),
    );
    const relation = empty();
    relation.from.push({
      source: { op: "values", alias: name, columns: output, rows: values },
      on: [],
    });
    return reference(
      id,
      select(
        relation,
        output.map((field) => column(name, field)),
        request.mode === "bindings",
      ),
    );
  }
  function batchLiterals(def: Definition, rows: Row[]): Row[] {
    if (
      !mappedPolicy &&
      !proof &&
      !request.comments &&
      (request.profile.checkStorage || request.distinct || request.setOutput || request.projection)
    ) {
      const constants = rows.filter((row) => !row.from.length && !row.tests.length);
      if (constants.length > 1) {
        return [
          ...rows.filter((row) => row.from.length || row.tests.length),
          literalRows(def.id!, constants),
        ];
      }
    }
    return rows;
  }
  function restrictLiterals(row: Row, term: ProofTerm, values: ProofTerm[]): void {
    if (!same(term.tag, values[0].tag)) row.tests.push(compare(term.tag, values[0].tag));
    if (term.value.op === "literal" && values.every((v) => v.value.op === "literal")) {
      if (!values.some((v) => stringifyValues(term.value) === stringifyValues(v.value)))
        row.tests.push(literal(false));
      return;
    }
    row.tests.push({
      op: "in",
      input:
        term.physical === "text" && request.profile.preserveTextCollation
          ? { op: "collate", input: term.value }
          : term.value,
      values: values.map((v) =>
        native && v.physical ? { op: "cast", physical: v.physical, input: v.value } : v.value,
      ),
    });
  }
  function equal(row: Row, left: ProofTerm, right: ProofTerm): void {
    if (left.value.op === "literal" && right.value.op === "literal" && same(left.tag, right.tag)) {
      if (left.value.value !== right.value.value) row.tests.push(literal(false));
      return;
    }
    if (!same(left.tag, right.tag)) {
      if (left.tag.op === "tag" && right.tag.op === "tag") {
        row.tests.push(literal(false));
        return;
      }
      row.tests.push(compare(left.tag, right.tag));
    }
    if (left.value === right.value) return;
    // Native bind slots represent non-null ground terms. The PostgreSQL
    // backend compacts unused parameters after rendering.
    if (
      left.value.op === "bind" &&
      right.value.op === "bind" &&
      left.value.index === right.value.index &&
      left.value.physical === right.value.physical
    )
      return;
    if (native) {
      // A mapped UUID key can use its index when the other side is text.
      // The safe conversion rejects noncanonical strings without raising a cast error.
      if (
        left.physical === "uuid" &&
        right.physical === "text" &&
        left.value.op === "mappedColumn" &&
        right.value.op !== "bind" &&
        right.value.op !== "literal"
      ) {
        row.tests.push(compare(left.value, asPhysical(right, "uuid")));
        return;
      }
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
  /** Bag reads deduplicate a mapped leaf before composing it with other
   * premises. PostgreSQL can push a range on its projected column through DISTINCT. */
  function mappedScalar(row: Row, value: Expr): boolean {
    if (value.op === "mappedColumn") return true;
    if (!publicBag || value.op !== "column") return false;
    const source = row.from.find(
      ({ source }) => source.op === "derived" && source.alias === value.qualifier,
    )?.source;
    if (source?.op !== "derived" || source.body.op !== "select" || !source.body.block.distinct)
      return false;
    return source.body.block.projection.some(
      (item) => item.op === "alias" && item.name === value.name && item.input.op === "mappedColumn",
    );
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
      const check: Expr = {
        op: "exists",
        input: select({ ...row, tests: [...row.tests, identity] }, [literal(1)]),
      };
      const signature = stringifyValues(scanKey(check));
      if (!validationKeys.has(signature)) {
        validations.push(check);
        validationKeys.add(signature);
      }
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
      else if (a.physical === "uuid" && b.physical === "text" && (op === "eq") !== negated) {
        right = asPhysical(b, "uuid");
      } else if (a.physical === "text" || b.physical === "text") {
        left = asPhysical(a, "text");
        right = asPhysical(b, "text");
      } else if (a.physical?.startsWith("timestamptz:") || b.physical?.startsWith("timestamptz:")) {
        left = asPhysical(a, "bigint");
        right = asPhysical(b, "bigint");
      }
    }
    if (
      left.op === "literal" &&
      right.op === "literal" &&
      same(a.tag, b.tag) &&
      (op === "eq" || op === "neq")
    ) {
      if ((left.value === right.value) !== (negated !== (op === "eq")))
        row.tests.push(literal(false));
      return;
    }
    if (native && a.tag.op === "tag" && a.tag.tag === "string" && op !== "eq" && op !== "neq")
      left = { op: "collate", input: left };
    if (
      native &&
      (op === "neq") !== negated &&
      same(a.tag, b.tag) &&
      a.tag.op === "tag" &&
      (a.tag.tag === "integer" || a.tag.tag === "string")
    ) {
      if (mappedScalar(row, right)) [left, right] = [right, left];
      if (mappedScalar(row, left) && right.op !== "mappedColumn" && right.op !== "column") {
        if (a.tag.tag === "string") left = { op: "collate", input: left };
        row.tests.push({
          op: "or",
          args: [compare(left, right, "lt"), compare(left, right, "gt")],
        });
        return;
      }
    }
    const test = compare(left, right, op === "neq" ? "eq" : op);
    const condition: Expr = same(a.tag, b.tag)
      ? test
      : {
          op: "and",
          args: [compare(a.tag, b.tag), test],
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
        const qualifier = qualifierTag(term.qualifier);
        if (qualifier) {
          const type = tag(qualifier);
          if (!same(value.tag, type)) row.tests.push(compare(value.tag, type));
        }
      } else if (term.kind !== "runtime") equal(row, value, ground(term));
    }
  }
  /** Keep the prefix of a rule when its final value-producing call splits.
   * Each arm finishes against its own bindings and residual predicates. */
  function clauseRows(def: Definition, clause: Clause, captures?: Map<string, ProofTerm>): Row[] {
    const alternatives: Row[] = [];
    const first = clauseRow(def, clause, captures, alternatives);
    const rows = [first, ...alternatives];
    if (
      mappedPolicy &&
      decision &&
      rows.length > 1 &&
      (captures?.size === def.arity ||
        (!captures &&
          plan.demands.get(def.id!)!.every((d) => d.slot !== undefined || d.literal || d.outer)))
    ) {
      const probe = existence(rows, false, false, mappedPolicy ? sharedGuards : undefined);
      probe.terms = first.terms;
      return [probe];
    }
    return rows;
  }

  function clauseRow(
    def: Definition,
    clause: Clause,
    captures?: Map<string, ProofTerm>,
    expansion?: Row[],
  ): Row {
    let row = empty();
    let bound = new Map<string, ProofTerm>();
    const children: Expr[] = [];
    const consumed = new Set<string>();
    if (
      !captures &&
      !clause.unbound.length &&
      !proof &&
      !plan.recursive.has(def.id!) &&
      !materialized.has(def.id!) &&
      setOutput
    ) {
      for (const [i, t] of clause.head.terms.entries()) {
        if (t.kind !== "variable") continue;
        const demand = plan.demands.get(def.id!)?.[i];
        const fixed = demand && argument(demand);
        if (fixed && !bound.has(t.name)) bound.set(t.name, fixed);
      }
    }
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
    // A repeated atom with the same variables contributes one existence
    // obligation. Bag queries and proofs retain every premise occurrence.
    const seen = new Set<string>();
    const orderedJoins = clause.joins.filter((join) => {
      if (proof || !setOutput) return true;
      const signature = stringifyValues([join.relation, join.predicate.terms]);
      if (seen.has(signature)) return false;
      seen.add(signature);
      return true;
    });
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
    if (!mappedPolicy && request.projection && orderedJoins.length === 2) {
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
    return continueRule();
    function continueRule(): Row {
      while (orderedJoins.length) {
        const rank = (join: Clause["joins"][number]) => {
          const target = plan.definitions.get(join.relation!)!;
          if (materialized.has(join.relation!) && (!mappedPolicy || plan.recursive.has(def.id!)))
            return 100;

          if (mappedPolicy && target.name.startsWith("verdict_runtime_")) return 101;
          if (equalityOnly(target)) return 0;
          if (
            (!mappedPolicy || decision) &&
            target.clauses.length > 1 &&
            !plan.recursive.has(join.relation!)
          )
            return target.clauses[0].joins.length ? 1 : 0;
          return (
            (mappedPolicy && !decision ? 0 : 2) +
            join.predicate.terms.filter((t) => t.kind !== "variable" || bound.has(t.name)).length +
            (target.clauses.length && !target.clauses[0].joins.length ? 10 : 0)
          );
        };
        const index = orderedJoins.reduce(
          (best, j, i) => (rank(j) > rank(orderedJoins[best]) ? i : best),
          0,
        );
        const join = orderedJoins[index];
        orderedJoins[index] = orderedJoins.at(-1)!;
        orderedJoins.pop();
        const target = plan.definitions.get(join.relation!)!;
        const terms = join.predicate.terms;
        if (!proof && equalityOnly(target)) {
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
          setOutput &&
          terms.length === 1 &&
          terms[0].kind === "variable" &&
          bound.has(terms[0].name) &&
          !target.clauses.length &&
          !target.sources.length &&
          !target.facts.length &&
          !request.scans.has(key(target)) &&
          request.profile.arrayUnnest
        ) {
          const term = bound.get(terms[0].name)!;
          const origin = "context-array:" + key(target) + ":0:value";
          const seen = row.from.some(({ source }) => {
            if (source.op !== "arrayUnnest") return false;
            const field = source.columns.find(
              (c) => c.input.op === "bind" && origins[c.input.index - 1] === origin,
            );
            if (!field) return false;
            const value = column(source.alias, field.name);
            if (stringifyValues(term.value) === stringifyValues(value)) return true;
            return row.tests.some(
              (t) =>
                t.op === "compare" &&
                t.comparison === "eq" &&
                stringifyValues(t.left.op === "collate" ? t.left.input : t.left) ===
                  stringifyValues(value) &&
                stringifyValues(t.right) === stringifyValues(term.value),
            );
          });
          if (seen) continue;
        }
        if (
          (mappedPolicy ? decision : setOutput) &&
          !proof &&
          !hasRequestProducer(target) &&
          !target.sources.length &&
          !target.facts.length &&
          target.clauses.length > 1 &&
          target.clauses.every(
            (c) =>
              !c.joins.length &&
              !c.tests.length &&
              !c.equalities.length &&
              !c.literalFilters.length,
          )
        ) {
          const inputs = terms.map((t) => (t.kind === "variable" ? bound.get(t.name) : resolve(t)));
          const open = inputs.flatMap((t, i) => (t?.value.op === "literal" ? [] : [i]));
          const slot = open[0];
          const input = inputs[slot];
          if (
            open.length === 1 &&
            input?.tag.op === "tag" &&
            input.tag.tag === "string" &&
            target.clauses.every((c) =>
              c.head.terms.every(
                (t, i) =>
                  t.kind === "constant" &&
                  typeof t.value === "string" &&
                  (i === slot ||
                    stringifyValues(ground(t).value) === stringifyValues(inputs[i]?.value)),
              ),
            )
          ) {
            const values = new Set(
              target.clauses.map((c) => (c.head.terms[slot] as { value: string }).value),
            );
            row.tests.push({
              op: "in",
              input: request.profile.preserveTextCollation
                ? { op: "collate", input: input.value }
                : input.value,
              values: [...values].map(literal),
            });
            continue;
          }
        }
        const localFilter =
          !mappedPolicy &&
          (decision || (setOutput && request.profile.checkStorage)) &&
          !proof &&
          !materialized.has(join.relation!) &&
          terms.find(
            (term) =>
              term.kind === "variable" &&
              !bound.has(term.name) &&
              !clause.head.terms.some((t) => t.kind === "variable" && t.name === term.name) &&
              ![...clause.joins, ...clause.tests].some(
                (other) =>
                  other !== join &&
                  other.predicate.terms.some((t) => t.kind === "variable" && t.name === term.name),
              ) &&
              clause.literalFilters.some((filter) => filter.term.name === term.name),
          );
        if (
          localFilter &&
          localFilter.kind === "variable" &&
          terms.every(
            (t) => t.kind !== "variable" || t.name === localFilter.name || bound.has(t.name),
          )
        ) {
          const pos = terms.indexOf(localFilter);
          const filter = clause.literalFilters.find((f) => f.term.name === localFilter.name)!;
          const inputs = terms.map((t) => (t === localFilter ? undefined : resolve(t)));
          const choices = arms(target, inputs);
          for (const choice of choices) {
            const term = choice.terms[pos];
            const values = filter.values.map(ground);
            restrictLiterals(choice, term, values);
            match(choice, terms, choice.terms, new Map(bound), join.relation);
          }
          if (choices.length === 1) {
            row.from.push(...choices[0].from);
            row.tests.push(...choices[0].tests);
            consumed.add(localFilter.name);
            continue;
          }
          const probe = existence(choices, false, false, mappedPolicy ? sharedGuards : undefined);
          row.tests.push(probeCondition(probe, true));
          consumed.add(localFilter.name);
          continue;
        }
        const alternatives =
          !proof &&
          !plan.recursive.has(def.id!) &&
          (target.clauses.length > 0 ||
            ((decision ||
              def !== root ||
              target.sources.every((s) =>
                s.terms.every((t, i) => t.physicalType === target.sources[0].terms[i].physicalType),
              )) &&
              (target.sources.length > 1 ||
                (target.sources.length > 0 && hasRequestProducer(target)) ||
                request.scans.has(key(target))))) &&
          (mappedPolicy || !target.clauses.some((c) => c.unbound.length || c.synthetic)) &&
          (mappedPolicy || setOutput);
        if (
          (!mappedPolicy || decision) &&
          alternatives &&
          (!mappedPolicy ||
            target.clauses.length > 0 ||
            (target.sources.length === 1 && hasRequestProducer(target))) &&
          !materialized.has(join.relation!) &&
          join.predicate.terms.every((t) => t.kind !== "variable" || bound.has(t.name))
        ) {
          const args = join.predicate.terms.map(resolve);
          const closed = independent(args, new Set());
          const key = stringifyValues([join.relation, args]);
          const cached = closedGuards.get(key);
          if (cached !== undefined) {
            row.tests.push(cached);
            continue;
          }
          const before = validations.length;
          const choices = arms(target, args);
          for (const input of choices)
            match(input, join.predicate.terms, input.terms, new Map(bound), join.relation);
          const probe = existence(choices, false, false, mappedPolicy ? sharedGuards : undefined);
          if ((!closed || (!mappedPolicy && def.clauses.length === 1)) && choices.length === 1) {
            row.from.push(...probe.from);
            row.tests.push(...probe.tests);
            continue;
          }
          const guard = probeCondition(probe);
          if (before === validations.length && (!mappedPolicy || (closed && probe.from.length))) {
            closedGuards.set(key, guard);
            if (mappedPolicy && probe.from.length) sharedGuards.add(guard);
          }
          row.tests.push(guard);
          continue;
        }
        let input: Row;
        if (
          expansion &&
          alternatives &&
          target.clauses.length &&
          !materialized.has(join.relation!) &&
          (mappedPolicy || (!target.sources.length && !hasRequestProducer(target))) &&
          !request.comments &&
          (mappedPolicy ||
            target.clauses.length === 1 ||
            (orderedJoins.length === 0 &&
              (!clause.tests.some((t) => t.negated) ||
                target.clauses.some((c) => c.joins.some((j) => seedInputs.has(j.relation!)))) &&
              target.clauses.some((c) =>
                c.joins.some((j) => {
                  const child = plan.definitions.get(j.relation!)!;
                  return (
                    child.sources.length > 1 ||
                    (hasRequestProducer(child) &&
                      (child.sources.length > 0 || request.scans.has(key(child)))) ||
                    plan.recursive.has(j.relation!)
                  );
                }),
              )))
        ) {
          const args = terms.map((t) =>
            t.kind === "variable" && !bound.has(t.name) ? undefined : resolve(t),
          );
          const choices = arms(target, args);
          if (!choices.length) return { ...empty(), tests: [literal(false)] };
          if (mappedPolicy && choices.length > 1 && orderedJoins.length) {
            // Each alternative binds its own variables before the remaining premises.
            const prefix = row;
            const bindings = bound;
            const pending = orderedJoins.slice();
            const filters = new Set(consumed);
            for (const choice of choices) {
              row = { ...prefix, from: prefix.from.slice(), tests: prefix.tests.slice() };
              bound = new Map(bindings);
              orderedJoins.splice(0, orderedJoins.length, ...pending);
              consumed.clear();
              for (const name of filters) consumed.add(name);
              row.from.push(...choice.from);
              row.tests.push(...choice.tests);
              match(row, terms, choice.terms, bound, join.relation);
              expansion.push(continueRule());
            }
            return expansion.pop()!;
          }
          if (
            choices.length > 1 &&
            orderedJoins.length === 0 &&
            (mappedPolicy || choices.length <= 64)
          ) {
            const prefix = row;
            const bindings = bound;
            for (const choice of choices.slice(1)) {
              row = { ...prefix, from: prefix.from.slice(), tests: prefix.tests.slice() };
              bound = new Map(bindings);
              row.from.push(...choice.from);
              row.tests.push(...choice.tests);
              match(row, terms, choice.terms, bound, join.relation);
              expansion.push(finish());
            }
            row = prefix;
            bound = bindings;
          }
          input =
            mappedPolicy ||
            choices.length === 1 ||
            (orderedJoins.length === 0 && choices.length <= 64)
              ? choices[0]
              : read(join.relation!);
        } else if (
          mappedPolicy &&
          !decision &&
          def === root &&
          !plan.recursive.has(def.id!) &&
          clause.joins.length === 1 &&
          !clause.tests.length &&
          plan.recursive.has(join.relation!) &&
          !reversedRows.has(join.relation!) &&
          terms.every((t) => t.kind !== "variable" || bound.has(t.name)) &&
          expansion
        ) {
          const choices = arms(target, terms.map(resolve));
          if (!choices.length) return { ...empty(), tests: [literal(false)] };
          const prefix = row;
          const bindings = bound;
          for (const choice of choices.slice(1)) {
            row = {
              ...prefix,
              from: [...prefix.from, ...choice.from],
              tests: [...prefix.tests, ...choice.tests],
            };
            bound = new Map(bindings);
            match(row, terms, choice.terms, bound, join.relation);
            expansion.push(finish());
          }
          row = prefix;
          bound = bindings;
          input = choices[0];
        } else input = read(join.relation!);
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
      return finish();
    }

    /** Resolve equalities and correlated tests against the selected arm. */
    function finish(): Row {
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
        if (consumed.has(filter.term.name)) continue;
        const value = resolve(filter.term);
        const values = filter.values.map(ground);
        if (proof) {
          // The membership test picks one matching literal from the original disjunction.
          const matched: ProofTerm =
            values.length === 1
              ? values[0]
              : {
                  ...values[0],
                  value: {
                    op: "case",
                    branches: values
                      .slice(1)
                      // SQL CASE branches store an expression, never a callable.
                      // oxlint-disable-next-line unicorn/no-thenable
                      .map((v) => ({ when: compare(value.value, v.value), then: v.value })),
                    otherwise: values[0].value,
                  },
                };
          children.push(witness("eq", -4, [value, matched], new Map(), []));
        }
        restrictLiterals(row, value, values);
      }
      for (const test of clause.tests) {
        const pred = test.predicate;
        if (!isComparisonPredicate(pred.name)) {
          const target = plan.definitions.get(test.relation!)!;
          if (proof) {
            const grounded = pred.terms.every((t) => t.kind !== "variable" || bound.has(t.name));
            const direct = grounded && !target.clauses.length;
            children.push(
              witness(
                pred.name,
                direct ? -2 : -3,
                direct ? pred.terms.map(resolve) : [],
                bound,
                [],
              ),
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
              const captures = new Map<string, ProofTerm>();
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
                if (
                  t.kind === "variable" &&
                  (arg.kind !== "variable" || probeBindings.has(arg.name))
                )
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
          // A correlated anti-join succeeds only when every alternative misses.
          // Match the caller's terms inside each probe to keep the join keys local.
          if (!materialized.has(test.relation!) && (!proof || !target.clauses.length)) {
            const args = pred.terms.map((t) =>
              t.kind === "variable" && !bound.has(t.name) ? undefined : resolve(t),
            );
            const guardKey =
              !proof && args.every(Boolean)
                ? stringifyValues(["not", test.relation, args])
                : undefined;
            const cached = guardKey ? closedGuards.get(guardKey) : undefined;
            if (cached !== undefined) {
              row.tests.push(cached);
              continue;
            }
            const before = validations.length;
            const choices = arms(target, proof ? undefined : args);
            for (const input of choices)
              match(input, pred.terms, input.terms, new Map(bound), test.relation);
            // A hashed anti-probe can lose its correlated index condition.
            // Keep a non-null text range on the mapped key when context
            // contributes a separate alternative.
            if (
              native &&
              mappedPolicy &&
              (target.context.length || request.arguments.every((a) => a.variable)) &&
              args.every((a) => a?.value.op === "column")
            ) {
              for (const input of choices) {
                const key = input.terms[0];
                if (key?.value.op !== "mappedColumn") continue;
                if (key.physical === "text")
                  input.tests.push(compare(key.value, literal(""), "gte"));
                if (key.physical === "uuid")
                  input.tests.push(
                    compare(key.value, literal("00000000-0000-0000-0000-000000000000"), "gte"),
                  );
              }
            }
            const probe = existence(
              choices,
              false,
              !mappedPolicy && native && plan.recursive.size > 0 && !!request.setOutput,
            );
            if (probe.from.length) {
              const input = select(probe, [literal(1)]);
              if (
                !mappedPolicy &&
                native &&
                plan.recursive.size > 0 &&
                request.setOutput &&
                probe.from.length === 1 &&
                probe.tests.filter((t) => t.op === "compare" && t.right.op === "column").length > 1
              )
                input.block.barrier = true;
              row.tests.push({ op: "not", input: { op: "exists", input } });
            } else if (probe.tests.length)
              row.tests.push({
                op: "not",
                input: probe.tests.length === 1 ? probe.tests[0] : { op: "and", args: probe.tests },
              });
            else row.tests.push(literal(false));
            if (
              guardKey &&
              before === validations.length &&
              (!mappedPolicy || target.clauses.length)
            )
              closedGuards.set(guardKey, row.tests.at(-1)!);
            continue;
          }
          const inner = read(test.relation!);
          match(inner, pred.terms, inner.terms, new Map(bound), test.relation);
          row.tests.push({
            op: "not",
            input: { op: "exists", input: select(inner, [literal(1)]) },
          });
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
      // The action selects literal heads during deduction. A variable head
      // still compares the request parameter to its computed action.
      const action = clause.head.terms[1];
      if (
        mappedPolicy &&
        decision &&
        (def.name === "allow" || def.name === "deny") &&
        action?.kind === "variable" &&
        request.arguments[1]?.literal &&
        clause.equalities.some((a) => a.name === action.name)
      ) {
        const input = {
          tag: tag("string"),
          value: request.scalarInputs?.size
            ? argument(request.arguments[1])!.value
            : parameter("query:1", "string"),
          physical: "text" as const,
        };
        if (request.scalarInputs?.size) row.tests.push(compare(row.terms[1].value, input.value));
        else equal(row, row.terms[1], input);
        row.terms[1] = argument(request.arguments[1])!;
      }
      for (const [i, term] of clause.head.terms.entries()) {
        if (term.kind !== "variable") continue;
        const qualifier = qualifierTag(term.qualifier);
        if (!qualifier) continue;
        const expected = tag(qualifier);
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
        for (const { source, predicate } of clause.evidence ?? []) {
          const terms = predicate?.terms.map(resolve) ?? [];
          children.push(
            witness(JSON.stringify([source, predicate?.name]), -6, terms, new Map(), []),
          );
        }
        row.witness = witness(def.name, clause.index, row.terms, bound, children);
      }
      return row;
    }
  }
  function probeCondition(probe: Row, group = false): Expr {
    if (probe.from.length) return { op: "exists", input: select(probe, [literal(1)]) };
    if (!probe.tests.length) return literal(true);
    if (!group && probe.tests.length === 1) return probe.tests[0];
    return { op: "and", args: probe.tests };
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
  function arms(def: Definition, inputs?: (ProofTerm | undefined)[]): Row[] {
    if (seedInputs.has(def.id!)) return [reference(def.id!)];
    const base = producers(def);
    if (
      mappedPolicy &&
      decision &&
      def === root &&
      def.name === "authorize" &&
      def.clauses.every((c) => c.joins.some((j) => emptyRelations.has(j.relation!)))
    )
      return [];
    if (
      publicBag &&
      !plan.recursive.has(plan.root) &&
      def.sources.length &&
      base.length &&
      (def.clauses.length || (base.length > 1 && def !== root))
    ) {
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
    const feasible = def.clauses.filter((c) => !coveredGrants.has(c));
    if (mappedPolicy && setOutput && feasible.length > 1) {
      const seen = new Set<string>();
      for (let i = feasible.length - 1; i >= 0; i--) {
        const c = feasible[i];
        // Anonymous arguments have parser-wide IDs. Compare their local positions
        // so two otherwise identical rules share a single set-producing arm.
        const variables = new Map<string, number>();
        const key = stringifyValues([
          c.head,
          c.joins,
          c.tests,
          c.equalities,
          c.literalFilters,
        ]).replace(/"name":"#\d+"/g, (name) => {
          if (!variables.has(name)) variables.set(name, variables.size);
          return '"name":"#' + variables.get(name) + '"';
        });
        if (seen.has(key)) feasible.splice(i, 1);
        seen.add(key);
      }
    }
    const rows = batchLiterals(def, [
      ...base,
      ...feasible
        .filter((c) => !c.joins.some((j) => emptyRelations.has(j.relation!)))
        .flatMap((c) => {
          if (!inputs) return clauseRows(def, c);
          const captures = new Map<string, ProofTerm>();
          for (const [i, term] of c.head.terms.entries()) {
            if (term.kind === "variable" && inputs[i] && !captures.has(term.name))
              captures.set(term.name, inputs[i]!);
          }
          return clauseRows(def, c, captures);
        }),
    ]).filter((row) => !row.tests.some((test) => test.op === "literal" && test.value === false));
    if (mappedPolicy && !publicBag) return rows;
    // A mixed-layout result already projects the native values as text.
    // Use that same expression when selecting a driver from an equality.
    if (
      native &&
      def === root &&
      request.mode === "bindings" &&
      request.setOutput &&
      !request.projection
    ) {
      for (const row of rows)
        row.terms = row.terms.map((term, i) => {
          if (term.physical !== "uuid" || storage(def.id!, i) !== "text") return term;
          return { ...term, value: asPhysical(term, "text"), physical: "text" };
        });
    }
    if (
      def === root &&
      request.mode === "bindings" &&
      (request.setOutput || request.projection || request.distinct)
    )
      factorGroundOutputs(rows);
    // Large bags use the emitter's bounded compound grouping and its
    // explicit arm limit. Avoid building a long OR chain for those queries.
    return !proof && !request.comments && rows.length > 1 && (rows.length <= 64 || setOutput)
      ? factorJoins(rows, freshAlias, !!setOutput)
      : rows;
  }
  function read(id: string): Row {
    const target = plan.definitions.get(id)!;
    if (
      mappedPolicy &&
      !publicBag &&
      !request.rootTable &&
      !target.clauses.length &&
      !target.facts.length &&
      target.sources.length + Number(!!target.context.length || hasRequestProducer(target)) > 1
    ) {
      const signature = stringifyValues([key(target), target.sources, layouts.get(id)]);
      let name = mappedInputs.get(signature);
      if (!name) {
        name = shareInput(id, producers(target), "mapped_source_");
        mappedInputs.set(signature, name);
      }
      seedInputs.set(id, name);
      return reference(id);
    }
    if (materialized.has(id) || seedInputs.has(id)) {
      const reversed = reversedRows.get(id);
      if (
        mappedPolicy &&
        reversed?.op === "select" &&
        plan.demands.get(id)!.every((d) => d.slot !== undefined)
      ) {
        return {
          from: reversed.block.from.slice(),
          tests: reversed.block.tests.slice(),
          terms: plan.demands.get(id)!.map((d) => argument(d)!),
        };
      }
      const row = reference(id, reversed);
      // The reverse seed already enforces each bound slot.
      if (mappedPolicy && reversed) {
        for (const [i, d] of plan.demands.get(id)!.entries()) {
          if (d.slot !== undefined) row.terms[i] = argument(d)!;
        }
      }
      return row;
    }
    const def = plan.definitions.get(id)!;
    const rows = arms(def);
    if (rows.length === 1) {
      if (
        publicBag &&
        !plan.recursive.has(plan.root) &&
        !def.clauses.length &&
        def.sources.length &&
        !def.sources[0].primaryKey
      )
        return reference(id, select(rows[0], projection(id, rows[0]), true));
      return rows[0];
    }
    if (rows.length > 1 && !proof && rows.every((row) => !row.from.length && !row.tests.length)) {
      return literalRows(id, rows);
    }
    const compound = rows.map((row, i) => ({
      body: select(row, projection(id, row)),
      notes: notes(def.clauses[i]),
    }));
    if (!compound.length) compound.push({ body: emptySelect(id), notes: [] });
    return reference(id, {
      op: "compound",
      arms: compound,
      distinct:
        !def.clauses.length &&
        request.mode === "bindings" &&
        !request.setOutput &&
        !request.distinct &&
        !request.membership &&
        !request.projection,
    });
  }
  function emptySelect(id: string): Extract<Expr, { op: "select" }> {
    return select(
      { ...empty(), tests: [literal(false)] },
      columns(id).map((name) => {
        if (!native) return alias(literal(null), name);
        const physical =
          name === "witness"
            ? "proof"
            : name.startsWith("v")
              ? storage(id, Number(name.slice(1)))!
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

  /** An invariant position is copied unchanged along every recursive edge. */
  function invariantPosition(def: Definition, pos: number): boolean {
    return def.clauses.every((c) =>
      c.joins.every((j) => {
        if (j.relation !== def.id) return true;
        const head = c.head.terms[pos],
          prior = j.predicate.terms[pos];
        return head.kind === "variable" && prior.kind === "variable" && prior.name === head.name;
      }),
    );
  }

  /** A pure leaf can supply several independently bound callers, including
   * a walk seed and a recursive step. Count inlined calls before planning
   * the walks and share only identical producer sets and column layouts. */
  function prepareSharedInputs(): void {
    if (mappedPolicy || proof || request.comments || !setOutput) return;
    const uses = new Map<string, number>();
    const directUses = relationUses(plan.order);
    const positive = new Set(
      plan.order.flatMap((d) => d.clauses.flatMap((c) => c.joins.map((j) => j.relation))),
    );
    const widths = new Map<string, number>();
    for (const def of plan.order) {
      if (plan.recursive.has(def.id!)) continue;
      const width = def.clauses.reduce(
        (n, clause) => n + (widths.get(clause.joins[0]?.relation ?? "") ?? 1),
        0,
      );
      if (width > 1) widths.set(def.id!, width);
    }
    const groups = new Map<string, Definition[]>();
    for (const def of plan.order.slice().reverse()) {
      const id = def.id!;
      const count = plan.recursive.has(id) ? 1 : (uses.get(id) ?? 1);
      for (const clause of def.clauses) {
        const seen = new Set<string>();
        for (const call of [...clause.joins, ...clause.tests]) {
          if (!call.relation) continue;
          const signature = stringifyValues([
            call.relation,
            call.predicate.terms,
            "negated" in call && call.negated,
          ]);
          if (seen.has(signature)) continue;
          seen.add(signature);
          uses.set(call.relation, (uses.get(call.relation) ?? 0) + count);
        }
      }
      // A value-producing first call can expand the surrounding clause.
      // Each expanded arm evaluates its remaining tests independently.
      if (request.mode === "bindings" && !plan.recursive.has(id)) {
        for (const clause of def.clauses) {
          const width = widths.get(clause.joins[0]?.relation ?? "");
          if (!width) continue;
          for (const test of clause.tests) {
            if (!test.relation) continue;
            uses.set(test.relation, (uses.get(test.relation) ?? 0) + count * (width - 1));
          }
        }
      }
      if (
        id === plan.root ||
        def.clauses.length ||
        def.facts.length ||
        (!def.sources.length && !request.scans.has(key(def))) ||
        def.sources.some((source) => source.table === request.rootTable?.table)
      )
        continue;
      const signature = stringifyValues([key(def), def.sources, def.context, layouts.get(id)]);
      const group = groups.get(signature) ?? [];
      group.push(def);
      groups.set(signature, group);
    }
    for (const group of groups.values()) {
      const count = group.reduce((n, def) => n + (uses.get(def.id!) ?? 0), 0);
      if (count < 2) continue;
      const target = group[0];
      const context =
        (request.profile.arrayUnnest && target.context.length > 0) ||
        request.context.some(
          (fact) => fact.name === target.name && fact.tags.length === target.arity,
        );
      const multi =
        target.sources.length > 1 ||
        (context && (target.sources.length || request.scans.has(key(target))));
      const direct = group.reduce((n, def) => n + (directUses.get(def.id!) ?? 0), 0);
      const singleNegative = direct === 1 && !positive.has(target.id!);
      if (target.sources.length <= 1 && singleNegative && (multi || !plan.recursive.size)) continue;
      if (!multi && count <= 3) continue;
      if (!plan.recursive.size) {
        if (
          request.fragment &&
          !context &&
          group.some((def) => plan.demands.get(def.id!)?.some((d) => d.outer))
        )
          continue;
        if (multi) {
          const [first, ...others] = target.sources;
          if (
            !(root.name.startsWith("verdict_aot_filter") && count > 2) &&
            others.some((source) =>
              source.terms.some((term, i) => term.physicalType !== first.terms[i].physicalType),
            )
          )
            continue;
        } else {
          if (
            group.length > 1 &&
            !request.scans.has(key(target)) &&
            group.some((def) => positive.has(def.id!))
          )
            continue;
          if (group.some((def) => plan.demands.get(def.id!)?.some((d) => d.literal))) continue;
          if (direct <= 3 && !request.profile.checkStorage && count <= 4 && !request.setOutput)
            continue;
          if (
            direct === 1 &&
            plan.demands.get(target.id!)?.every((d) => d.slot !== undefined || d.literal || d.outer)
          )
            continue;
        }
      }
      const rows = producers(target);
      if (!rows.length) continue;
      const name = shareInput(target.id!, rows, "input");
      for (const def of group) seedInputs.set(def.id!, name);
    }
  }

  /** Share only a demand-restricted walk input. The guard applies to each
   * physical alternative before concatenation, including context producers. */
  function prepareSeedInput(def: Definition, clause: Clause): void {
    const join = clause.joins[0];
    const id = join.relation!;
    const target = plan.definitions.get(id)!;
    if (
      !proof ||
      seedInputs.has(id) ||
      target.clauses.length ||
      plan.components.has(def.id!) ||
      request.comments ||
      target.sources.length < 2
    )
      return;
    if (relationUses(plan.order).get(id) !== 1) return;
    const demand = plan.demands.get(def.id!)!;
    const fixed = join.predicate.terms.flatMap((term, i) => {
      if (term.kind !== "variable") return [];
      const pos = clause.head.terms.findIndex((t) => t.kind === "variable" && t.name === term.name);
      if (pos < 0 || demand[pos]?.slot === undefined || !invariantPosition(def, pos)) return [];

      return [{ i, input: argument(demand[pos])! }];
    });
    if (!fixed.length) return;
    const rows = producers(target);
    for (const row of rows) for (const { i, input } of fixed) equal(row, row.terms[i], input);
    seedInputs.set(id, shareInput(id, rows, "proof_seed"));
  }

  /** Keep each physical scan's predicates inside its own arm. */
  function shareInput(id: string, rows: Row[], prefix: string): string {
    const name = freshAlias(prefix);
    const arms = rows.map((row) => ({ body: select(row, projection(id, row)), notes: [] }));
    ctes.push({
      name,
      columns: columns(id),
      inlineHint: request.profile.materializationHints,
      body: arms.length === 1 ? arms[0].body : { op: "compound", distinct: false, arms },
    });
    return name;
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
      if (
        previous &&
        request.profile.lateralInRecursiveStep &&
        edge.from.some((j) => j.source.op !== "table")
      ) {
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
      (!native && !mappedPolicy) ||
      (mappedPolicy &&
        (!plan.demands.get(id)!.every((d) => d.slot !== undefined || d.literal || d.outer) ||
          step.rule.head.terms.some((t) => t.kind !== "variable"))) ||
      (!mappedPolicy && !request.profile.lateralInRecursiveStep) ||
      proof ||
      (!mappedPolicy && request.mode !== "check") ||
      !demand?.tag ||
      (demand.slot === undefined && !demand.outer) ||
      def.sources.length ||
      def.facts.length ||
      def.context.length ||
      hasRequestProducer(def) ||
      !def.clauses.some((c) => c !== step.rule && !c.joins.some((j) => j.relation === id))
    )
      return false;
    const physical =
      storage(step.edge, step.from) ?? (mappedPolicy ? physicalFor(demand.tag) : undefined);
    if (
      !physical ||
      (native && storage(step.edge, 1 - step.from) !== physical) ||
      layout(step.edge, 0) !== demand.tag ||
      layout(step.edge, 1) !== demand.tag ||
      (native && storage(id, step.moving) !== physical)
    )
      return false;
    const input = argument(demand)!;
    const value = native ? asPhysical(input, physical) : input.value;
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
    const next = native
      ? asPhysical(edge.terms[1 - step.from], physical)
      : edge.terms[1 - step.from].value;
    let output = next;
    if (mappedPolicy || (edge.from.length === 1 && edge.from[0].source.op === "table")) {
      work.from.push(...edge.from);
      work.tests.push(...edge.tests);
    } else {
      const hop = freshAlias("hop");
      work.from.push({
        source: { op: "lateral", alias: hop, body: select(edge, [alias(next, "node")]) },
        on: [],
      });
      output = column(hop, "node");
    }
    const body: Expr = {
      op: "recursive",
      distinct: true,
      seeds: [{ body: first, notes: [] }],
      steps: [{ body: select(work, [output]), notes: [] }],
    };
    ctes.push({ name, columns: ["node"], body, label: "Reverse predicate: " + key(def) });
    const arms = def.clauses
      .filter((c) => c !== step.rule)
      .map((c) => {
        const row = clauseRow(def, c);
        const aliasName = freshAlias("w");
        const probe = empty();
        probe.from.push({ source: { op: "table", name, alias: aliasName }, on: [] });
        const fixed = plan.demands.get(id)!;
        for (const [i, d] of fixed.entries()) {
          if (i !== step.moving && d.slot !== undefined && d.tag)
            equal(row, row.terms[i], argument(d)!);
        }
        equal(row, row.terms[step.moving], {
          tag: tag(demand.tag!),
          value: column(aliasName, "node"),
          physical,
        });
        row.terms[step.moving] = { ...input, value, physical };
        if (mappedPolicy) {
          row.from.push(...probe.from);
          return { body: select(row, projection(id, row)), notes: notes(c) };
        }
        const match = freshAlias("seed");
        const seedProbe = select(row, projection(id, row));
        // A fully bound probe can stop at the first matching seed for this node.
        if (fixed.length === def.arity && fixed.every((d) => d.slot !== undefined || d.outer)) {
          seedProbe.block.limit = 1;
        }
        probe.from.push({
          source: {
            op: "lateral",
            alias: match,
            body: seedProbe,
            fence: false,
          },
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
    reversedRows.set(
      id,
      arms.length === 1 ? arms[0].body : { op: "compound", arms, distinct: true },
    );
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
          // The work table lives outside the lateral probe. Its join predicates
          // become correlated filters inside the probe.
          tests: [...block.from.flatMap((j) => j.on), ...block.tests],
          from: block.from.filter((j) => j !== source).map((j) => ({ ...j, on: [] })),
        },
      });
      if (old) renameColumns(body, new Map([[old, work]]));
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
  prepareSharedInputs();
  for (const def of plan.order) {
    const id = def.id!;
    if (!plan.recursive.has(id) || materialized.has(id)) continue;
    const group = plan.components.get(id);
    const step = findLinearStep(def, mappedPolicy);
    const closure = step && strictClosure(def, step);
    const walkInputs = mappedPolicy ? undefined : seedsByWalk.get(id);
    const restrict = walkInputs?.every(
      ({ joins }) =>
        joins.length === 1 && !hasRequestProducer(plan.definitions.get(joins[0].relation!)!),
    );
    let index = ctes.length;
    while (names.has(`verdict_walk_${index}`)) index++;
    const name = reserve(`verdict_walk_${index}`);
    const members = group ?? [id];
    for (const member of members) materialized.set(member, name);
    const reversed =
      !mappedPolicy && closure && step && !hasRequestProducer(def) && reverseClosure(id, step);
    if (reversed) {
      ctes.push({
        name,
        columns: columns(id),
        body: reversed,
        label: `Reverse predicate: ${key(def)}`,
      });
      continue;
    }
    if (step && (!closure || mappedPolicy) && reverseWalk(def, step, name)) continue;
    const contracted =
      step &&
      !proof &&
      !group &&
      !hasRequestProducer(plan.definitions.get(step.edge)!) &&
      !(
        mappedPolicy &&
        plan.demands.get(id)!.every((d) => d.slot !== undefined || d.literal || d.outer) &&
        def.clauses.some((c) => c !== step.rule && !c.joins.some((j) => j.relation === id))
      )
        ? contractStep(plan, step)
        : undefined;
    const seeds: CompoundArm[] = [];
    const steps: CompoundArm[] = [];
    for (const member of members) {
      const producer = plan.definitions.get(member)!;

      for (const row of producers(producer))
        seeds.push({ body: select(row, projection(member, row)), notes: [] });
      for (const clause of producer.clauses) {
        const recursiveArm = clause.joins.some((j) => members.includes(j.relation!));
        if (!recursiveArm && clause.joins.some((j) => emptyRelations.has(j.relation!))) continue;
        if (clause.joins.length === 1 && !members.includes(clause.joins[0].relation!))
          prepareSeedInput(producer, clause);
        const rule = contracted && step?.rule === clause ? contracted : clause;
        const row = clauseRow(producer, rule);
        if (!recursiveArm && !group && !request.fragment && !walkInputs) {
          const demand = plan.demands.get(id)!;
          for (const [i, d] of demand.entries()) {
            if (d.slot === undefined || !d.tag || !invariantPosition(producer, i)) continue;
            const input = argument(d);
            if (input) equal(row, row.terms[i], input);
          }
        }
        if (!recursiveArm && walkInputs && restrict && !request.fragment)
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
    if (!steps.length) {
      ctes.push({
        name,
        columns: columns(id),
        body: { op: "compound", arms: seeds, distinct: true },
      });
      continue;
    }
    const recursiveSteps =
      request.profile.lateralInRecursiveStep &&
      (steps.length > 1 || (!mappedPolicy && steps.length === 1 && !step))
        ? lateralSteps(name, steps)
        : steps;
    const body: Expr = { op: "recursive", seeds, steps: recursiveSteps, distinct: true };
    ctes.push({
      name,
      columns: columns(id),
      body,
      label: `Recursive predicate: ${key(def)}`,
    });
  }
  // Authorization projects each side of the set difference independently.
  // A wildcard denial needs a correlated anti-join to cover every resource.
  const authorization =
    mappedPolicy && root.name === "authorize" && root.clauses.length === 1
      ? root.clauses[0]
      : undefined;
  const denial = authorization?.tests[0];
  const denied =
    denial?.negated && denial.predicate.name === "deny" && denial.relation
      ? plan.definitions.get(denial.relation)
      : undefined;
  const allowed =
    authorization?.joins[0]?.relation && plan.definitions.get(authorization.joins[0].relation);
  const separateDeny =
    denied &&
    allowed &&
    authorization?.joins.length === 1 &&
    authorization.joins[0].predicate.name === "allow" &&
    authorization.tests.length === 1 &&
    denied.clauses.length > 0 &&
    (request.mode === "check" || denied.clauses.every((c) => !c.unbound.length)) &&
    !denied.sources.length &&
    !denied.context.length &&
    !hasRequestProducer(denied);
  // When a denial covers the same bound relation, an extra condition on
  // the grant cannot make that grant survive the set difference.
  if (separateDeny && allowed && denied && !plan.recursive.has(allowed.id!)) {
    const key = (clause: Clause) =>
      stringifyValues([
        clause.head.terms,
        clause.joins.map((j) => j.predicate),
        clause.equalities,
        clause.literalFilters,
      ]);
    const unconditional = new Set(allowed.clauses.filter((c) => !c.tests.length).map(key));
    const deniedKeys = new Set(
      denied.clauses.filter((c) => !c.tests.length && !c.unbound.length).map(key),
    );
    const covered = allowed.clauses.filter((c) => c.tests.length && unconditional.has(key(c)));
    const remaining = allowed.clauses.filter((c) => !covered.includes(c));
    const deniedGrants = remaining.filter((c) => deniedKeys.has(key(c)));
    if (
      deniedGrants.some((c) =>
        c.joins.some((j) => plan.definitions.get(j.relation!)?.clauses.length),
      )
    )
      covered.push(...deniedGrants);
    for (const clause of covered) coveredGrants.add(clause);
  }
  const fullyDenied =
    separateDeny &&
    allowed &&
    allowed.clauses.every((c) => coveredGrants.has(c)) &&
    !allowed.sources.length &&
    !allowed.context.length &&
    !allowed.facts.length &&
    !hasRequestProducer(allowed);
  const rows = fullyDenied
    ? []
    : materialized.has(plan.root)
      ? [read(plan.root)]
      : allowed &&
          !allowed.clauses.length &&
          !allowed.sources.length &&
          !hasRequestProducer(allowed)
        ? []
        : separateDeny
          ? clauseRows(root, { ...authorization!, tests: [] })
          : arms(root);
  if (mappedPolicy && setOutput && request.mode === "bindings") groupProjectedMappings(rows);
  if (separateDeny && request.mode === "check" && rows.length > 1) {
    const probe = existence(rows, false, false, mappedPolicy ? sharedGuards : undefined);
    probe.terms = request.arguments.map((a) => argument(a)!);
    rows.splice(0, rows.length, probe);
  }
  const allowedCount = rows.length;
  if (separateDeny && rows.length) {
    const denyRows = clauseRows(root, { ...authorization!, joins: [denial!], tests: [] });
    for (const row of denyRows) {
      for (const [i, arg] of request.arguments.entries()) {
        const fixed = argument(arg);
        if (fixed) equal(row, row.terms[i], fixed);
      }
    }
    if (request.mode === "bindings") groupProjectedMappings(denyRows);
    if (request.mode === "check" && denyRows.length > 1) {
      const probe = existence(denyRows, false, false, sharedGuards);
      probe.terms = request.arguments.map((a) => argument(a)!);
      denyRows.splice(0, denyRows.length, probe);
    }
    rows.push(...denyRows);
  }

  /** Share a projected mapped union across alternative semijoins. */
  function groupProjectedMappings(rows: Row[]): void {
    const position = request.arguments.findIndex((a) => a.variable);
    if (position < 0 || request.arguments.filter((a) => a.variable).length !== 1) return;
    const groups = new Map<string, Row[]>();
    for (const row of rows) {
      const value = row.terms[position]?.value;
      if (value?.op !== "column" && value?.op !== "mappedColumn") continue;
      const scan = row.from.find(
        (j) => j.source.op === "table" && j.source.alias === value.qualifier,
      );
      if (scan?.source.op !== "table") continue;
      const mapped = [...mappedInputs.values()].includes(scan.source.name);
      const lookup = row.tests.find(
        (t) =>
          t.op === "compare" &&
          t.comparison === "eq" &&
          t.right.op === "bind" &&
          t.left.op === "mappedColumn" &&
          t.left.qualifier === value.qualifier,
      );
      if (
        !mapped &&
        (row.from[0] !== scan ||
          (!lookup &&
            (row.from.length > 1 ||
              !row.tests.some(
                (t) => t.op === "compare" && t.comparison === "eq" && t.right.op === "literal",
              ))))
      )
        continue;
      const key = stringifyValues([
        scan.source.schema,
        scan.source.name,
        value.name,
        mapped || !lookup
          ? null
          : scanKey({
              op: "select",
              block: { ...selectBlock({ ...empty(), from: [scan], tests: [lookup!] }, [], false) },
            }),
      ]);
      const group = groups.get(key) ?? [];
      group.push(row);
      groups.set(key, group);
    }
    for (const group of groups.values()) {
      if (group.length < 2) continue;
      const first = group[0];
      const output = first.terms[position].value;
      if (output.op !== "column" && output.op !== "mappedColumn") continue;
      const alternatives: Expr[] = [];
      const singleScan = group.every((row) => row.from.length === 1);
      const shared = first.tests.filter((t) => {
        const lookup =
          t.op === "compare" &&
          t.comparison === "eq" &&
          t.right.op === "bind" &&
          (t.left.op === "column" || t.left.op === "mappedColumn") &&
          t.left.qualifier === output.qualifier;
        if (!singleScan && !lookup) return false;
        return group.every((row) => {
          const value = row.terms[position].value;
          if (value.op !== "column" && value.op !== "mappedColumn") return false;
          const test = structuredClone(t);
          renameColumns(test, new Map([[output.qualifier, value.qualifier]]));
          return row.tests.some((other) => stringifyValues(other) === stringifyValues(test));
        });
      });
      for (const row of group) {
        const value = row.terms[position].value;
        if (value.op !== "column" && value.op !== "mappedColumn") continue;
        const sources = row.from.filter(
          (j) => j.source.op !== "table" || j.source.alias !== value.qualifier,
        );
        const seen = new Set<string>();
        const tests = row.tests.filter((t) => {
          const signature = stringifyValues(scanKey(t));
          if (seen.has(signature)) return false;
          seen.add(signature);
          const normalized = structuredClone(t);
          renameColumns(normalized, new Map([[value.qualifier, output.qualifier]]));
          return !shared.some((key) => stringifyValues(key) === stringifyValues(normalized));
        });
        const probe = probeCondition({ ...row, from: sources, tests }, true);
        if (value.qualifier !== output.qualifier)
          renameColumns(probe, new Map([[value.qualifier, output.qualifier]]));
        const signature = stringifyValues(scanKey(probe));
        if (!alternatives.some((other) => stringifyValues(scanKey(other)) === signature))
          alternatives.push(probe);
        if (row !== first) rows.splice(rows.indexOf(row), 1);
      }
      first.from = first.from.filter(
        (j) => j.source.op === "table" && j.source.alias === output.qualifier,
      );
      const unconditional = alternatives.some((t) => t.op === "literal" && t.value === true);
      first.tests =
        unconditional &&
        ![...walkDependencies(ctes, alternatives)].some((name) =>
          [...materialized.values()].includes(name),
        )
          ? shared
          : [...shared, { op: "or", args: alternatives }];
    }
  }
  // An empty allow relation still has a typed projection. Preserve the
  // authorization anti-join when its dependencies include a recursive deny.
  if (
    !mappedPolicy &&
    !rows.length &&
    request.projection &&
    plan.recursive.size &&
    root.clauses.length
  )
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
          if (native && request.projectionType === "integer" && term.physical !== "integer") {
            if (
              term.value.op === "literal" &&
              typeof term.value.value !== "boolean" &&
              term.value.value !== null &&
              (Number(term.value.value) < -2147483648 || Number(term.value.value) > 2147483647)
            ) {
              row.tests.push(literal(false));
              projected.push(alias(literal(null), "value"));
              continue;
            }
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
    if (mappedPolicy && decision && row.tests.some((t) => t.op === "literal" && t.value === false))
      continue;
    if (!projected.length) projected.push(literal(1));
    const setScan =
      ((!root.clauses.length && root.sources.length > 0) || plan.recursive.has(plan.root)) &&
      request.mode === "bindings";
    result.push({
      body: select(
        row,
        projected,
        (request.distinct || setScan) &&
          row.from.length > 0 &&
          !plan.uniqueProjection &&
          !(plan.hasInvariants && separateDeny && rows.length > allowedCount),
      ),
      notes: [...notes(root.clauses[result.length]), ...(!result.length ? inlineNotes : [])],
    });
  }
  // Recursive working rows contain only relation keys. Reapply each rule once
  // to the fixed point to collect shallow support edges for the decoder.
  if (proof && plan.recursive.size) {
    const candidates = result.splice(0);
    const goals = candidates.map((arm, index) => {
      if (arm.body.op !== "select") return arm;
      const block = {
        ...arm.body.block,
        limit: 1,
        projection: [
          alias(literal(null), "vertex"),
          alias({ op: "proofEntry", args: [rows[index].witness!] }, "premises"),
          alias(literal(index), "candidate"),
        ],
      };
      const limited: Expr = { op: "select", block };
      if (candidates.length === 1) return { ...arm, body: limited };
      const name = reserve(`proof_candidate_${index}`);
      const columns = ["vertex", "premises", "candidate"];
      const source: Expr = { op: "derived", alias: name, body: limited, columns };
      return {
        ...arm,
        body: select(
          { ...empty(), from: [{ source, on: [] }] },
          columns.map((field) => column(name, field)),
        ),
      };
    });
    const goal = empty();
    const goalName = reserve("proof_goals");
    const goalAlias = reserve("g");
    goal.from.push({ source: { op: "table", name: goalName, alias: goalAlias }, on: [] });
    ctes.push({
      name: goalName,
      materialized: true,
      columns: ["vertex", "premises", "candidate"],
      body:
        goals.length === 1
          ? goals[0].body
          : goals.length
            ? { op: "compound", arms: goals, distinct: false }
            : select({ ...empty(), tests: [literal(false)] }, [
                literal(null),
                literal(null),
                literal(null),
              ]),
    });
    result.push({
      body: select(goal, [column(goalAlias, "vertex"), column(goalAlias, "premises")]),
      notes: [],
    });
    const dependencies = goals.map(({ body }) => walkDependencies(ctes, body));
    for (const def of plan.order) {
      if (!plan.recursive.has(def.id!)) continue;
      const ids = dependencies.flatMap((walks, i) =>
        walks.has(materialized.get(def.id!)!) ? [literal(i)] : [],
      );
      if (!ids.length) continue;
      const gate: Expr = {
        op: "exists",
        input: select(
          { ...goal, tests: [{ op: "in", input: column(goalAlias, "candidate"), values: ids }] },
          [literal(1)],
        ),
      };
      const candidates = producers(def);
      for (const clause of def.clauses) candidates.push(clauseRow(def, clause));
      for (const row of candidates) {
        row.tests.push(gate);
        result.push({
          body: select(row, [
            alias(proofReference(def.id!, row.terms), "vertex"),
            alias({ op: "proofEntry", args: [row.witness!] }, "premises"),
          ]),
          notes: [],
        });
      }
    }
  }
  let body: Expr =
    result.length === 1
      ? result[0].body
      : result.length
        ? {
            op: "compound",
            arms: result,
            distinct:
              !proof &&
              (!!request.distinct ||
                !root.clauses.length ||
                root.clauses.some((c) => c.joins.some((j) => j.predicate.name === root.name))),
          }
        : select({ ...empty(), tests: [literal(false)] }, [alias(literal(null), "value")]);
  if (separateDeny && result.length > allowedCount && allowedCount) {
    const side = (arms: CompoundArm[]): Expr =>
      arms.length === 1 ? arms[0].body : { op: "compound", arms, distinct: false };
    body = {
      op: "except",
      allow: side(result.slice(0, allowedCount)),
      deny: side(result.slice(allowedCount)),
    };
  }
  // A check asks only whether an arm succeeds. Keep each alternative local
  // to its own probe so the database can stop after the first match.
  if (
    (request.mode === "check" || boundQuery) &&
    !request.comments &&
    !request.membership &&
    !request.projection &&
    !separateDeny &&
    decision &&
    result.length > 1
  ) {
    const probe = existence(
      rows.filter((row) => !row.tests.some((t) => t.op === "literal" && t.value === false)),
      false,
      false,
      mappedPolicy ? sharedGuards : undefined,
    );
    body = select(probe, [literal(1)]);
    result.splice(0, result.length, { body, notes: [] });
  }
  if (request.fragment && !request.membership && !request.projection && body.op === "select")
    body.block.projection = [literal(1)];
  if (request.comments && result.length === 1 && result[0].notes.length)
    body = { op: "compound", arms: result, distinct: false };
  if (plan.audit) {
    const arms = result.map((arm) =>
      arm.body.op === "select"
        ? {
            ...arm,
            body: {
              ...arm.body,
              block: { ...arm.body.block, projection: [alias(literal(1), "v0")], distinct: false },
            },
          }
        : arm,
    );
    body = arms.length === 1 ? arms[0].body : { op: "compound", arms, distinct: false };
    if (body.op !== "select")
      body = select(
        {
          ...empty(),
          from: [{ source: { op: "derived", body, alias: "violations", columns: ["v0"] }, on: [] }],
        },
        [alias(literal(1), "v0")],
      );
    if (body.op === "select") body.block.limit = 1;
  }
  let validation: SqlPlan["validation"];
  if (validations.length && !request.fragment && !request.projection) {
    const markerColumn = "invalid_identity_operand";
    const payload = proof
      ? plan.recursive.size
        ? ["vertex", "premises"]
        : ["proof_steps"]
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
    if (request.mode === "check" && !request.comments) {
      // A check needs only one row. A failed validation takes precedence
      // even when an alternative would otherwise authorize the request.
      const invalidInput: Expr = { op: "or", args: validations };
      const matched: Expr = { op: "exists", input: body };
      body = select({ ...empty(), tests: [{ op: "or", args: [invalidInput, matched] }] }, [
        alias(
          {
            op: "case",
            // The SQL CASE arm holds an expression rather than a callback.
            // oxlint-disable-next-line unicorn/no-thenable
            branches: [{ when: invalidInput, then: literal(1) }],
            otherwise: literal(0),
          },
          markerColumn,
        ),
        literal(1),
      ]);
    } else if (
      request.mode === "bindings" &&
      request.profile.checkStorage &&
      bindings.length &&
      !request.comments
    ) {
      // The one-row guard preserves validation even when no tuple matched.
      // Every binding has a non-null type code, so a null code identifies
      // the unmatched side of the left join.
      const guard = freshAlias("guard");
      const tuples = freshAlias("tuples");
      const marker = column(guard, markerColumn);
      const guardRow = select(empty(), [
        alias(
          {
            op: "case",
            // oxlint-disable-next-line unicorn/no-thenable
            branches: [{ when: { op: "or", args: validations }, then: literal(1) }],
            otherwise: literal(0),
          },
          markerColumn,
        ),
      ]);
      body = select(
        {
          ...empty(),
          from: [
            {
              source: { op: "derived", body: guardRow, alias: guard, columns: [markerColumn] },
              on: [],
            },
            {
              source: { op: "derived", body, alias: tuples, columns: payload },
              left: true,
              on: [compare(marker, literal(0))],
            },
          ],
          tests: [
            {
              op: "or",
              args: [
                compare(marker, literal(1)),
                { op: "notNull", input: column(tuples, payload[0]) },
              ],
            },
          ],
        },
        [alias(marker, markerColumn), ...payload.map((name) => alias(column(tuples, name), name))],
      );
    } else
      body = { op: "compound", arms: [{ body: invalid, notes: [] }, ...valid], distinct: false };
    validation = {
      markerColumn,
      markerIndex: 0,
      payloadIndices: payload.map((_, i) => i + 1),
      rowWidth: payload.length + 1,
    };
  }
  // Specialization can eliminate a call after its walk has been planned.
  // Keep the transitive dependencies of the surviving result and guards.
  // A single use of a mapping union remains a derived table.
  for (const cte of ctes.slice().reverse()) {
    if (![...mappedInputs.values()].includes(cte.name)) continue;
    const refs: Extract<Expr, { op: "table" }>[] = [];
    function collect(node: unknown) {
      if (!node || typeof node !== "object") return;
      if ("op" in node && node.op === "table" && "name" in node && node.name === cte.name)
        refs.push(node as Extract<Expr, { op: "table" }>);
      else Object.values(node).forEach(collect);
    }
    collect([body, gates, ctes]);
    if (refs.length === 1)
      Object.assign(refs[0], { op: "derived", body: cte.body, columns: cte.columns });
  }
  if (mappedPolicy) ctes.sort((a, b) => Number(!!b.inlineHint) - Number(!!a.inlineHint));
  const used = walkDependencies(ctes, [body, gates, request.membership]);
  const reachable = ctes.filter((cte) => used.has(cte.name));
  if (request.profile.useNativeLayouts && !proof && !request.scans.size) {
    // Count uses after pruning and mapping-union sharing. Reuse the physical
    // input only, keeping each caller's filters and bindings on its own scan.
    const tables = new Map<string, Extract<Expr, { op: "table" }>[]>();
    function collectScans(value: unknown): void {
      if (!value || typeof value !== "object") return;
      if (
        "op" in value &&
        value.op === "table" &&
        "name" in value &&
        typeof value.name === "string" &&
        !ctes.some((cte) => cte.name === value.name)
      ) {
        const table = value as Extract<Expr, { op: "table" }>;
        const key = stringifyValues([table.schema, table.name]);
        const refs = tables.get(key) ?? [];
        refs.push(table);
        tables.set(key, refs);
      } else Object.values(value).forEach(collectScans);
    }
    collectScans([body, gates, reachable]);
    for (const refs of tables.values()) {
      if (refs.length <= 4) continue;
      const name = freshAlias("mapped_source_");
      const source = { ...refs[0], alias: freshAlias("source") };
      const fields = new Set<string>();
      for (const def of plan.order) {
        for (const mapping of def.sources) {
          if (mapping.table !== source.name || mapping.schema !== source.schema) continue;
          for (const term of mapping.terms) fields.add(term.column);
          for (const filter of whereColumns(mapping.where)) fields.add(filter.column);
        }
      }
      if (!fields.size) continue;
      const raw = select(
        { ...empty(), from: [{ source, on: [] }] },
        [...fields].map((field) => column(source.alias, field)),
      );
      for (const ref of refs) {
        ref.schema = undefined;
        ref.name = name;
      }
      reachable.unshift({ name, columns: [], body: raw, inlineHint: true });
    }
  }
  if (request.profile.checkStorage || reachable.length !== ctes.length)
    compactBindings(origins, [reachable, body, gates, request.membership]);
  return {
    validation,
    membership: request.membership,
    body,
    ctes: reachable,
    recursive: reachable.some((cte) => cte.body.op === "recursive"),
    gates,
    wrapExists: !!request.fragment,
    offset: 0,
    origins,
    bindings,
    maxCompoundTerms: request.profile.maxCompoundTerms,
  };
}

/** Follow references in reverse dependency order, including nested probes. */
function walkDependencies(ctes: CTE[], root: unknown): Set<string> {
  const walks = new Set<string>();
  function collect(value: unknown): void {
    if (!value || typeof value !== "object") return;
    if ("op" in value && value.op === "table" && "name" in value && typeof value.name === "string")
      walks.add(value.name);
    for (const child of Object.values(value)) collect(child);
  }
  collect(root);
  for (const cte of ctes.slice().reverse()) if (walks.has(cte.name)) collect(cte.body);
  return walks;
}

/** Number surviving slots in output order. Repeated uses
 * can share the same expression object, so rewrite each bind just once. */
function compactBindings(origins: string[], roots: unknown[]): void {
  const binds = new Set<Extract<Expr, { op: "bind" }>>();
  function collect(value: unknown): void {
    if (!value || typeof value !== "object") return;
    if ("op" in value && value.op === "bind") binds.add(value as Extract<Expr, { op: "bind" }>);
    else for (const child of Object.values(value)) collect(child);
  }
  collect(roots);
  const slots = new Map<number, number>();
  const old = origins.splice(0);
  for (const bind of binds) {
    if (!slots.has(bind.index)) slots.set(bind.index, origins.push(old[bind.index - 1]));
    bind.index = slots.get(bind.index)!;
  }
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

const whereComparisons = {
  "==": "eq",
  "!=": "neq",
  "<": "lt",
  "<=": "lte",
  ">": "gt",
  ">=": "gte",
} as const;

function where(
  filter: WhereExpr,
  qualifier: string,
  outer?: readonly string[],
  collate = true,
): Expr {
  if (filter.kind !== "cmp") {
    const args = [
      where(filter.left, qualifier, outer, collate),
      where(filter.right, qualifier, outer, collate),
    ];
    return { op: filter.kind, args: filter.kind === "and" ? simplifyTests(args) : args };
  }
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
    whereComparisons[filter.op],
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
