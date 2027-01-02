import type { ClausePlan } from "./clause-ir/specialize.js";
import type { Term } from "../types.js";
import { stringifyValues } from "@useverdict/values";
import type { Expr, ProofTerm, SelectBlock } from "./sql-plan.js";

export type Row = {
  from: SelectBlock["from"][number][];
  tests: Expr[];
  terms: ProofTerm[];
  witness?: Expr;
};

type Table = Extract<Expr, { op: "table" | "arrayUnnest" | "derived" }>;
type Alternative = { row: Row; tables: Table[] };

/** Share identical table joins across alternatives. The values relation supplies
 * one row per original arm so overlapping rules retain their bag multiplicity. */
export function factorJoins(
  rows: Row[],
  freshAlias: (prefix: string) => string,
  setOutput: boolean,
): Row[] {
  if (setOutput) factorExtraJoins(rows);
  const groups = new Map<string, Alternative[]>();
  for (const row of rows) {
    if (
      !row.from.length ||
      row.from.some(
        ({ source, on }) =>
          (source.op !== "table" &&
            source.op !== "arrayUnnest" &&
            !(
              source.op === "derived" &&
              source.body.op === "select" &&
              source.body.block.from.length === 1 &&
              source.body.block.from[0].source.op === "arrayScan"
            )) ||
          !source.alias ||
          on.length,
      )
    )
      continue;
    const tables = row.from.map((j) => j.source as Table);
    const aliases = new Map(tables.map((source, i) => [source.alias!, "source" + i]));
    const output = row.terms.map(({ tag, value, physical }) => {
      const type = structuredClone(tag);
      renameColumns(type, aliases);
      if (value.op === "literal" && value.value !== null)
        return [type, physical, "constant", typeof value.value];
      if (
        value.op === "bind" &&
        tag.op === "tag" &&
        tag.tag === "string" &&
        (!physical || physical === "text")
      )
        return [type, physical, "constant", "string"];
      const expression = structuredClone(value);
      renameColumns(expression, aliases);
      return [type, physical, expression];
    });
    const key = stringifyValues([
      tables.map((t) => {
        if (t.op === "table") return [t.op, t.schema, t.name];
        if (t.op === "arrayUnnest") return [t.op, t.columns];
        const body = structuredClone(t.body);
        const scan = body.op === "select" && body.block.from[0].source;
        if (scan && scan.op === "arrayScan") {
          renameColumns(body, new Map([[scan.alias, "input"]]));
          scan.alias = "input";
        }
        return [t.op, t.columns, body];
      }),
      output,
    ]);
    const group = groups.get(key) ?? [];
    group.push({ row, tables });
    groups.set(key, group);
  }
  const removed = new Set<Row>();
  for (const group of groups.values()) {
    if (group.length < 2) continue;
    const first = group[0];
    const varying = first.row.terms.flatMap(({ value }, i) =>
      (value.op === "literal" || value.op === "bind") &&
      group.some(({ row }) => stringifyValues(row.terms[i].value) !== stringifyValues(value))
        ? [i]
        : [],
    );
    if (!varying.length && !setOutput) continue;
    const name = freshAlias("v");
    const column = (field: string): Expr => ({ op: "column", qualifier: name, name: field });
    const fields = ["arm", ...varying.map((i) => "v" + i)];
    const values: Expr[][] = [];
    const predicates: Expr[] = [];
    for (const [i, { row, tables }] of group.entries()) {
      const aliases = new Map(tables.map((table, pos) => [table.alias!, first.tables[pos].alias!]));
      const tests = structuredClone(row.tests);
      renameColumns(tests, aliases);
      if (!varying.length) {
        predicates.push(tests.length ? { op: "and", args: tests } : { op: "literal", value: true });
        if (i) removed.add(row);
        continue;
      }
      const index: Expr = { op: "literal", value: i };
      values.push([index, ...varying.map((pos) => row.terms[pos].value)]);
      predicates.push({
        op: "and",
        args: [{ op: "compare", comparison: "eq", left: column("arm"), right: index }, ...tests],
      });
      if (i) removed.add(row);
    }
    if (varying.length)
      first.row.from.push({
        source: { op: "values", alias: name, columns: fields, rows: values },
        on: [],
      });
    const common =
      predicates[0].op === "and"
        ? predicates[0].args.filter((test) =>
            predicates.every(
              (p) =>
                p.op === "and" && p.args.some((t) => stringifyValues(t) === stringifyValues(test)),
            ),
          )
        : [];
    const keys = new Set(common.map((test) => stringifyValues(test)));
    const alternatives: Expr[] = predicates.map((p) => {
      if (p.op !== "and") return p;
      const args = p.args.filter((t) => !keys.has(stringifyValues(t)));
      return args.length === 0
        ? { op: "literal", value: true }
        : args.length === 1
          ? args[0]
          : { op: "and", args };
    });
    first.row.tests =
      alternatives.some((t) => t.op === "literal" && t.value === true) &&
      !alternatives.some((t) => t.op === "exists" || t.op === "or" || t.op === "and")
        ? [...common]
        : [...common, { op: "or", args: alternatives }];
    for (const pos of varying)
      first.row.terms[pos] = { ...first.row.terms[pos], value: column("v" + pos) };
  }
  return rows.filter((row) => !removed.has(row));
}

/** Generated aliases are unique across nested blocks. Only redirect columns
 * belonging to the shared tables, leaving outer and nested bindings intact. */
export function renameColumns(value: unknown, aliases: ReadonlyMap<string, string>): void {
  if (!value || typeof value !== "object") return;
  if ("qualifier" in value && typeof value.qualifier === "string")
    value.qualifier = aliases.get(value.qualifier) ?? value.qualifier;
  for (const child of Object.values(value)) renameColumns(child, aliases);
}

/** When every output is already bound, only existence distinguishes the
 * producers. Keep the projection once, including native literal casts. */
export function factorGroundOutputs(rows: Row[]): void {
  const groups = new Map<string, Row[]>();
  for (const row of rows) {
    if (references(row.terms, row.from)) continue;
    const key = stringifyValues(row.terms);
    const group = groups.get(key) ?? [];
    group.push(row);
    groups.set(key, group);
  }
  for (const group of groups.values()) {
    if (group.length < 2) continue;
    const first = group[0];
    const shared = existence(group, true);
    first.from = shared.from;
    first.tests = shared.tests;
    for (const row of group.slice(1)) rows.splice(rows.indexOf(row), 1);
  }
}

/** If an alternative projects only the common table, its other inputs
 * need only establish existence. Keep all predicates inside the correlated
 * probe so no local bindings or null checks escape their original arm. */
function factorExtraJoins(rows: Row[]): void {
  const groups = new Map<
    string,
    { row: Row; base: Row["from"][number]; projection: ProofTerm[] }[]
  >();
  for (const row of rows) {
    if (row.from.some((j) => j.on.length || j.left)) continue;
    const candidates = row.from.flatMap((base) => {
      if (!("alias" in base.source) || !base.source.alias) return [];
      const alias = base.source.alias;
      const projection = row.terms.map((term) => {
        if (qualifier(term.value) === alias) return term;
        const match = row.tests.find(
          (t) =>
            t.op === "compare" &&
            t.comparison === "eq" &&
            ((qualifier(t.left) === alias &&
              stringifyValues(t.right) === stringifyValues(term.value)) ||
              (qualifier(t.right) === alias &&
                stringifyValues(t.left.op === "collate" ? t.left.input : t.left) ===
                  stringifyValues(term.value))),
        );
        if (match?.op !== "compare") return term;
        const value = qualifier(match.left) === alias ? match.left : match.right;
        if (value.op === "collate" && value.input.op === "column")
          return { ...term, value: value.input };
        return { ...term, value };
      });
      if (
        !projection.some((t) => qualifier(t.value) === alias) ||
        references(
          projection,
          row.from.filter((j) => j !== base),
        )
      )
        return [];
      const normalized = structuredClone(projection);
      renameColumns(normalized, new Map([[alias, "base"]]));
      return [{ base, projection, key: stringifyValues([scanKey(base.source), normalized]) }];
    });
    const driver = candidates.find((c) => groups.has(c.key)) ?? candidates[0];
    if (!driver) continue;
    const { key, base, projection } = driver;
    const group = groups.get(key) ?? [];
    group.push({ row, base, projection });
    groups.set(key, group);
  }
  for (const group of groups.values()) {
    if (group.length < 2) continue;
    const first = group[0];
    const scans = group.map(({ row }) =>
      stringifyValues(row.from.map(({ source }) => scanKey(source))),
    );
    if (
      scans.every((key) => key === scans[0]) &&
      first.row.from.every(({ source }) => source.op === "table" || source.op === "arrayUnnest")
    )
      continue;
    const alias = (first.base.source as Table).alias!;
    const alternatives = group.map(({ row, base }) => {
      const rest = structuredClone({
        from: row.from.filter((j) => j !== base),
        tests: row.tests,
        terms: [],
      });
      renameColumns(rest, new Map([[(base.source as Table).alias!, alias]]));
      return rest;
    });
    const shared = existence(alternatives, true);
    first.row.terms = first.projection;
    first.row.from = [first.base, ...shared.from];
    first.row.tests = shared.tests;
    for (const { row } of group.slice(1)) rows.splice(rows.indexOf(row), 1);
  }
}

/** A derived driver can contain several physical mappings. Normalize its local
 * aliases by scan order so repeated references can share the whole relation. */
export function scanKey(source: Expr): Expr {
  const copy = structuredClone(source);
  const aliases = new Map<string, string>();
  function visit(value: unknown): void {
    if (!value || typeof value !== "object") return;
    if ("alias" in value && typeof value.alias === "string") {
      const name = aliases.get(value.alias) ?? "scan" + aliases.size;
      aliases.set(value.alias, name);
      value.alias = name;
    }
    for (const child of Object.values(value)) visit(child);
  }
  visit(copy);
  renameColumns(copy, aliases);
  return copy;
}

/** Strict comparisons reject nulls on either side. Keep source validation
 * guards, but remove duplicate equalities and implied null checks. */
export function simplifyTests(tests: Expr[]): Expr[] {
  const strict = new Set<string>();
  const seen = new Set<string>();
  const id = (expr: Expr): string =>
    expr.op === "collate" || expr.op === "residual" ? id(expr.input) : stringifyValues(expr);
  const normalized = tests.map((test): Expr => {
    if (test.op === "compare" && test.comparison === "eq" && id(test.left) === id(test.right)) {
      // A self comparison still rejects nulls, even when it is the sole use of a slot.
      return { op: "notNull", input: test.left };
    }
    return test;
  });
  for (const test of normalized.flatMap((t) => (t.op === "and" ? t.args : [t]))) {
    if (test.op === "compare") {
      strict.add(id(test.left.op === "cast" ? test.left.input : test.left));
      strict.add(id(test.right.op === "cast" ? test.right.input : test.right));
    } else if (test.op === "in" && test.input.op !== "collate") strict.add(id(test.input));
  }
  return normalized.filter((test) => {
    if (test.op === "notNull" && strict.has(id(test.input))) return false;
    const key = id(test);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

/** Keep the shared inputs outside the alternatives. A remaining scan is a
 * correlated existence probe, while an input-free branch is a predicate. */
export function existence(
  rows: Row[],
  retainAlternatives = false,
  correlate = false,
  guards?: ReadonlySet<Expr>,
): Row {
  const common: Row = { from: [], tests: [], terms: [] };
  if (!rows.length) {
    common.tests.push({ op: "literal", value: false });
    return common;
  }
  if (rows.length === 1) return rows[0];
  const scans = rows.map((row) => new Set(row.from.map((j) => stringifyValues(j))));
  const checks = rows.map((row) => new Set(row.tests.map((t) => stringifyValues(t))));
  common.from = rows[0].from.filter((j) => scans.every((set) => set.has(stringifyValues(j))));
  common.tests = rows[0].tests.filter((t) => checks.every((set) => set.has(stringifyValues(t))));
  const sharedScans = new Set(common.from.map((j) => stringifyValues(j)));
  const sharedChecks = new Set(common.tests.map((t) => stringifyValues(t)));
  const alternatives: Expr[] = [];
  const groups = new Map<Expr | undefined, Expr[]>();
  for (const row of rows) {
    const from = row.from.filter((j) => !sharedScans.has(stringifyValues(j)));
    const tests = row.tests.filter((t) => !sharedChecks.has(stringifyValues(t)));
    const guard = guards && tests.findLast((t) => guards.has(t));
    if (guard) tests.splice(tests.lastIndexOf(guard), 1);
    const conditions = groups.get(guard) ?? [];
    groups.set(guard, conditions);
    const choices = guards ? conditions : alternatives;
    if (!from.length && !tests.length) {
      if (!retainAlternatives && !guard) return common;
      choices.push({ op: "literal", value: true });
      continue;
    }
    if (from.length) {
      const shared = guards
        ? []
        : tests.filter(
            (t) =>
              !references(t, from) &&
              rows.some((other) => other !== row && other.tests.some((test) => test === t)),
          );
      const probe: Expr = {
        op: "exists",
        input: {
          op: "select",
          block: {
            from,
            tests: simplifyTests(tests.filter((t) => !shared.includes(t))),
            projection: [{ op: "literal", value: 1 }],
            distinct: false,
            barrier:
              correlatedKeys(tests).size > 1 ||
              (correlate &&
                from.length === 1 &&
                tests.filter((t) => t.op === "compare" && t.right.op === "column").length > 1),
          },
        },
      };
      choices.push(shared.length ? { op: "and", args: [...shared, probe] } : probe);
    } else choices.push(tests.length === 1 ? tests[0] : { op: "and", args: tests });
  }
  if (guards) {
    for (const [guard, probes] of groups) {
      const choices = mergeProbes(probes);
      const condition: Expr = choices.length === 1 ? choices[0] : { op: "or", args: choices };
      alternatives.push(
        !guard
          ? condition
          : choices.some((t) => t.op === "literal" && t.value === true)
            ? guard
            : { op: "and", args: [guard, condition] },
      );
    }
    common.tests.push(
      alternatives.length === 1 ? alternatives[0] : { op: "or", args: alternatives },
    );
  } else common.tests.push(disjunction(alternatives));
  return common;
}

/** Fold one varying literal per physical scan. Normalize only the local
 * alias so correlated columns and parameter origins remain part of the key. */
function mergeProbes(choices: Expr[]): Expr[] {
  const groups = new Map<string, { values: Expr[]; index: number }>();
  const result: Expr[] = [];
  for (const choice of choices) {
    if (choice.op !== "exists" || choice.input.op !== "select") {
      result.push(choice);
      continue;
    }
    const block = choice.input.block;
    const scan = block.from[0];
    if (block.from.length !== 1 || scan.source.op !== "table" || scan.on.length) {
      result.push(choice);
      continue;
    }
    const local = scan.source.alias;
    const keys = block.tests.flatMap((test, slot) => {
      if (test.op !== "compare" || test.comparison !== "eq" || test.right.op !== "literal")
        return [];
      const left = test.left.op === "collate" ? test.left.input : test.left;
      if (left.op !== "mappedColumn" || left.qualifier !== local) return [];
      const tests = block.tests.slice();
      tests[slot] = { ...test, right: { op: "literal", value: null } };
      return [
        {
          key: stringifyValues([slot, scanKey({ op: "select", block: { ...block, tests } })]),
          test,
          slot,
        },
      ];
    });
    const match = keys.find(({ key }) => groups.has(key));
    if (!match) {
      for (const { key, test } of keys)
        groups.set(key, { values: [test.right], index: result.length });
      result.push(choice);
      continue;
    }
    const group = groups.get(match.key)!;
    const first = result[group.index];
    if (first.op !== "exists" || first.input.op !== "select") continue;
    const tests = first.input.block.tests.slice();
    const original = tests[match.slot];
    if (original.op !== "compare" && original.op !== "in") {
      result.push(choice);
      continue;
    }
    if (original.op === "compare") {
      for (const [key, candidate] of groups)
        if (candidate.index === group.index && key !== match.key) groups.delete(key);
    }
    if (!group.values.some((v) => stringifyValues(v) === stringifyValues(match.test.right)))
      group.values.push(match.test.right);
    tests[match.slot] = {
      op: "in",
      input: original.op === "compare" ? original.left : original.input,
      values: group.values,
    };
    result[group.index] = {
      ...first,
      input: { ...first.input, block: { ...first.input.block, tests } },
    };
  }
  return result;
}

/** A probe with keys from two different outer scans needs its own plan.
 * PostgreSQL can otherwise pull it into a hash join over the entire mapping. */
function correlatedKeys(tests: Expr[]): Set<string> {
  const keys = new Set<string>();
  for (const test of tests) {
    if (test.op !== "compare" || test.comparison !== "eq") continue;
    const left = test.left.op === "collate" ? test.left.input : test.left;
    const mapped = left.op === "residual" ? left.input : left;
    if (mapped.op === "mappedColumn" && test.right.op === "column") keys.add(test.right.qualifier);
    if (test.right.op === "mappedColumn" && left.op === "column") keys.add(left.qualifier);
  }
  return keys;
}

/** Check whether a guard depends on a local source. */
function references(expr: unknown, from: Row["from"]): boolean {
  if (!expr || typeof expr !== "object") return false;
  if (
    "qualifier" in expr &&
    from.some(({ source }) => "alias" in source && source.alias === expr.qualifier)
  )
    return true;
  return Object.values(expr).some((child) => references(child, from));
}

/** A closed guard can occur in a nested alternative as well as a sibling.
 * Factor its conjunction before rendering the SQL tree. */
function disjunction(choices: Expr[]): Expr {
  const guards = new Set(choices.filter((t) => t.op === "exists" || t.op === "or"));
  if (guards.size) {
    // A closed guard that can succeed on its own covers a nested probe
    // requiring the same guard. Retain other independent alternatives.
    function absorb(test: Expr): Expr {
      if (test.op !== "and" && test.op !== "or") return test;
      const args = test.args.map(absorb);
      if (test.op === "and") return { ...test, args };
      const rest = args.filter(
        (arg) =>
          !(
            arg.op === "exists" &&
            arg.input.op === "select" &&
            arg.input.block.tests.some((guard) => guards.has(guard))
          ),
      );
      return rest.length ? { ...test, args: rest } : test;
    }
    choices = choices.map(absorb);
  }
  const arms: Expr[][] = [];
  function add(expr: Expr): void {
    if (expr.op === "or") {
      for (const child of expr.args) add(child);
      return;
    }
    const terms: Expr[] = [];
    function flatten(t: Expr): void {
      if (t.op === "and") t.args.forEach(flatten);
      else terms.push(t);
    }
    flatten(expr);
    const nested = terms.find(
      (t) => t.op === "or" && t.args.some((a) => a.op === "and" || a.op === "or"),
    );
    if (nested?.op === "or" && arms.length + nested.args.length < 64) {
      for (const child of nested.args)
        add({ op: "and", args: [...terms.filter((t) => t !== nested), child] });
      return;
    }
    arms.push(terms);
  }
  for (const choice of choices) add(choice);
  const keys = new Map<Expr, string>();
  function signature(expr: Expr): string {
    const existing = keys.get(expr);
    if (existing) return existing;
    const key = stringifyValues(scanKey(expr));
    keys.set(expr, key);
    return key;
  }
  const counts = new Map<string, number>();
  for (const arm of arms)
    for (const t of arm) {
      if (t.op !== "exists" && t.op !== "or" && t.op !== "not") continue;
      const key = signature(t);
      counts.set(key, (counts.get(key) ?? 0) + 1);
    }
  const groups = new Map<string, Expr[][]>();
  for (const arm of arms) {
    const guard = arm.find((t) => (counts.get(signature(t)) ?? 0) > 1);
    const key = guard ? signature(guard) : "";
    const group = groups.get(key) ?? [];
    group.push(arm);
    groups.set(key, group);
  }
  const result: Expr[] = [];
  for (const [key, group] of groups) {
    if (!key || group.length === 1) {
      for (const arm of group) result.push(arm.length === 1 ? arm[0] : { op: "and", args: arm });
      continue;
    }
    const guard = group[0].find((t) => signature(t) === key)!;
    const rest = group.map((arm) => arm.filter((t) => signature(t) !== key));
    if (rest.some((arm) => !arm.length)) {
      result.push(guard);
      for (const arm of group) if (arm.length > 1) result.push({ op: "and", args: arm });
      continue;
    }
    result.push({
      op: "and",
      args: [guard, disjunction(rest.map((args) => ({ op: "and", args })))],
    });
  }
  return result.length === 1 ? result[0] : { op: "or", args: result };
}

/** Promote direct comparisons to the first join that has both operands.
 * Keep correlated predicates, range constraints and nested guards in WHERE. */
export function selectBlock(row: Row, projection: Expr[], distinct: boolean): SelectBlock {
  const tests = simplifyTests(row.tests);
  const prior = new Set<string>();
  const from = row.from.map((join) => {
    const source = join.source;
    if (!("alias" in source) || !source.alias || join.left) return join;
    const name = source.alias;
    const on = [...join.on];
    for (const test of tests) {
      if (test.op !== "compare" || test.comparison !== "eq") continue;
      const left = qualifier(test.left);
      const right = qualifier(test.right);
      if ((left === name && prior.has(right)) || (right === name && prior.has(left))) on.push(test);
    }
    prior.add(name);
    return { ...join, on };
  });
  const promoted = new Set(from.flatMap((j) => j.on));
  return {
    projection,
    from,
    tests: tests.filter((t) => !promoted.has(t)),
    distinct,
    barrier: false,
  };
}

function qualifier(expr: Expr): string {
  if (expr.op === "collate") return qualifier(expr.input);
  return expr.op === "column" || expr.op === "mappedColumn" ? expr.qualifier : "";
}

/** A projected position is unnecessary only when every consumer uses a
 * fresh, unqualified variable there. Retain the row even if all columns
 * are dead, since each derivation still contributes to bag multiplicity. */
export function deadColumns(plan: ClausePlan): Map<string, Set<number>> {
  const dead = new Map<string, Set<number>>();
  for (const def of plan.order) {
    if (def.id === plan.root || plan.recursive.has(def.id!) || !def.clauses.length) continue;
    dead.set(def.id!, new Set(def.clauses[0].head.terms.map((_, i) => i)));
  }
  for (const def of plan.order) {
    for (const clause of def.clauses) {
      const inputs = [...clause.joins, ...clause.tests];
      const used = new Set<string>();
      const repeated = new Set<string>();
      function record(term: Term) {
        if (term.kind !== "variable") return;
        if (used.has(term.name)) repeated.add(term.name);
        used.add(term.name);
      }
      for (const term of clause.head.terms) record(term);
      for (const input of inputs) for (const term of input.predicate.terms) record(term);
      for (const filter of clause.literalFilters) record(filter.term);
      for (const input of inputs) {
        const unused = dead.get(input.relation!);
        if (!unused) continue;
        for (const [i, term] of input.predicate.terms.entries()) {
          if (term.kind !== "variable" || term.qualifier || repeated.has(term.name))
            unused.delete(i);
        }
      }
    }
  }
  return dead;
}
