import { isRuntimePredicate } from "../../runtime-context.js";
import type { StoreCapabilities, TermColumns } from "../experiments/contracts.js";
import type { GroundType, SemanticPlan, SemanticTerm } from "../goal-ir/types.js";
import { sqlitePredicateKey } from "./sqlite-mapped-context.js";

type Ground = Exclude<SemanticTerm, { kind: "variable" }>;
type Term = Ground | { scan: number; position: number };
type Table = Extract<StoreCapabilities["layout"], { kind: "split-table" }>["tables"][number];
type Test =
  | { kind: "equal" | "unequal"; left: Term; right: Term }
  | { kind: "type"; term: Term; type: GroundType }
  | { kind: "absent"; alternatives: Branch[]; from: number };
type Branch = { tables: Table[]; tests: Test[]; bound: Map<string, Term> };
type CallResult = { branch: Branch; output: Term[] };
type Branches = Branch[] | undefined;

const MAX_INLINE_TABLES = 16;
const MAX_INLINE_DEPTH = 48;
const INLINE_WORK_BUDGET = 4096;

/**
 * Plan grounded Boolean checks as direct scans, with bounded expansion of
 * acyclic rule alternatives. Branches keep lexical bindings and typed tests.
 * Parameter allocation is deferred until the entire shape is accepted.
 */
export function planAcyclicCheck(
  semantic: SemanticPlan,
  tables: ReadonlyMap<string, Table>,
  maxCompoundTerms: number,
): readonly Branch[] | undefined {
  if (semantic.result.kind !== "check") return;
  const source = semantic.typeSpecialization?.source ?? semantic;
  if (source.regions.length || maxCompoundTerms < 1) return;
  const goals = new Map(source.goals.map((goal) => [goal.id, goal]));
  const definitions = new Map(source.definitions.map((definition) => [definition.id, definition]));
  const variables = new Map(source.variables.map((variable) => [variable.id, variable.type]));
  const root = goals.get(source.root);
  if (root?.kind !== "relation" || !root.arguments.every((term) => term.kind === "query-slot"))
    return;
  let work = INLINE_WORK_BUDGET;
  const initial: Branch = { tables: [], tests: [], bound: new Map() };
  const result = relation(root.reference.definition, root.arguments, initial, 0);
  if (!result) return;
  const branches = result.map(({ branch }) => branch);
  if (repeatsScans(branches, 0)) return;
  return branches;

  function relation(
    id: string,
    arguments_: readonly (Term | undefined)[],
    caller: Branch,
    depth: number,
  ): CallResult[] | undefined {
    const definition = definitions.get(id);
    if (
      --work < 0 ||
      depth > MAX_INLINE_DEPTH ||
      !definition ||
      definition.region !== null ||
      definition.typeRestriction ||
      definition.edb === "unresolved" ||
      definition.predicate.arity !== arguments_.length ||
      isRuntimePredicate(definition.predicate.name)
    )
      return;
    const alternatives: CallResult[] = [];
    const table = tables.get(
      sqlitePredicateKey(definition.predicate.name, definition.predicate.arity),
    );
    if (table && definition.edb === "include") {
      if (
        caller.tables.length >= MAX_INLINE_TABLES ||
        table.sql ||
        table.mappedScanSql ||
        table.terms.length !== arguments_.length
      )
        return;
      const scan = caller.tables.length;
      const branch = copy(caller);
      branch.tables.push(table);
      const output = arguments_.map((argument, position) => {
        const term = { scan, position };
        if (argument) addEquality(branch, term, argument);
        return argument ?? term;
      });
      alternatives.push({ branch, output });
    }
    for (const clause of definition.clauses) {
      if (--work < 0 || clause.head.length !== arguments_.length) return;
      const local = copy(caller);
      local.bound = new Map();
      for (const [position, argument] of arguments_.entries()) {
        if (!argument) continue;
        const head = clause.head[position];
        if (head.kind === "variable") bind(local, head.variable, argument);
        else addEquality(local, head, argument);
      }
      const branches = goal(clause.goal, local, depth + 1);
      if (!branches) return;
      for (const branch of branches) {
        const output = clause.head.map((term) => resolve(term, branch));
        if (!output.every((term) => term !== undefined)) return;
        branch.bound = new Map(caller.bound);
        alternatives.push({ branch, output });
        if (alternatives.length > maxCompoundTerms) return;
      }
    }
    return alternatives;
  }

  function goal(id: string, input: Branch, depth: number): Branches {
    const node = goals.get(id);
    if (--work < 0 || depth > MAX_INLINE_DEPTH || !node) return;
    switch (node.kind) {
      case "true":
        return [input];
      case "false":
        return [];
      case "and": {
        let branches = [input];
        for (const child of node.goals) {
          const next: Branch[] = [];
          for (const branch of branches) {
            const previousTests = branch.tests.length;
            const result = goal(child, branch, depth + 1);
            if (
              !result ||
              (branches.length > 1 &&
                result.some((expanded) =>
                  expanded.tests
                    .slice(previousTests)
                    .some((test) => test.kind === "absent" && readsOuter(test, test.from)),
                ))
            )
              return;
            next.push(...result);
            if (next.length > maxCompoundTerms) return;
          }
          branches = next;
        }
        return branches;
      }
      case "or": {
        const alternatives: Branch[] = [];
        for (const arm of node.branches) {
          const branches = goal(arm.goal, copy(input), depth + 1);
          if (!branches) return;
          for (const branch of branches) {
            const exports = arm.exports.map(({ value }) => resolve(value, branch));
            if (!exports.every((term) => term !== undefined)) return;
            branch.bound = new Map(input.bound);
            arm.exports.forEach(({ target }, index) => bind(branch, target, exports[index]));
            alternatives.push(branch);
            if (alternatives.length > maxCompoundTerms) return;
          }
        }
        return alternatives;
      }
      case "relation": {
        const arguments_ = node.arguments.map((term) => resolve(term, input));
        const results = relation(node.reference.definition, arguments_, input, depth + 1);
        return results?.map(({ branch, output }) => {
          node.arguments.forEach((term, position) => {
            if (term.kind === "variable" && !arguments_[position])
              bind(branch, term.variable, output[position]);
          });
          return branch;
        });
      }
      case "equal":
      case "compare": {
        if (node.kind === "compare" && node.operator !== "eq" && node.operator !== "neq") return;
        const left = resolve(node.left, input);
        const right = resolve(node.right, input);
        if (node.kind === "compare" && node.operator === "neq") {
          if (!left || !right) return;
          input.tests.push({ kind: "unequal", left, right });
        } else if (left && right) addEquality(input, left, right);
        else if (left && node.right.kind === "variable") bind(input, node.right.variable, left);
        else if (right && node.left.kind === "variable") bind(input, node.left.variable, right);
        else return;
        return [input];
      }
      case "type": {
        const term = resolve(node.term, input);
        if (!term) return;
        input.tests.push({ kind: "type", term, type: node.type });
        return [input];
      }
      case "not": {
        if (!node.requiredBindings.every((id) => input.bound.has(id))) return;
        const nested = goal(
          node.goal,
          {
            tables: [...input.tables],
            tests: [],
            bound: new Map(input.bound),
          },
          depth + 1,
        );
        if (!nested) return;
        if (nested.length)
          input.tests.push({ kind: "absent", alternatives: nested, from: input.tables.length });
        return [input];
      }
    }
  }

  function bind(branch: Branch, id: string, term: Term) {
    const current = branch.bound.get(id);
    if (current) addEquality(branch, current, term);
    else {
      const type = variables.get(id);
      if (type && type.kind !== "any") branch.tests.push({ kind: "type", term, type });
      branch.bound.set(id, term);
    }
  }
}

/** Preserve established sharing when expansion would duplicate a positive scan shape. */
function repeatsScans(branches: readonly Branch[], from: number): boolean {
  const shapes = new Set<string>();
  for (const branch of branches) {
    const tables = branch.tables.slice(from).map(({ table }) => table);
    const shape = JSON.stringify([...tables].sort());
    if (
      new Set(tables).size !== tables.length ||
      shapes.has(shape) ||
      branch.tests.some(
        (test) => test.kind === "absent" && repeatsScans(test.alternatives, test.from),
      )
    )
      return true;
    shapes.add(shape);
  }
  return false;
}

type Predicate = { sql: string; independentExclusion?: true };
type Select = { sources: string[]; predicates: Predicate[] };

/** Check whether a predicate reads from an ancestor SELECT's positive scan. */
function readsOuter(test: Test, boundary: number): boolean {
  const reads = (term: Term) => "scan" in term && term.scan < boundary;
  if (test.kind === "absent")
    return test.alternatives.some((branch) =>
      branch.tests.some((child) => readsOuter(child, boundary)),
    );
  return test.kind === "type" ? reads(test.term) : reads(test.left) || reads(test.right);
}

/** Render the admitted branch plan as a row-presence result with native typed predicates. */
export function renderAcyclicCheck(
  branches: readonly Branch[],
  ground: (term: Ground) => TermColumns,
  typeCode: (type: GroundType) => number,
  quote: (name: string) => string,
): string {
  if (!branches.length) return 'SELECT 1 AS "unit" WHERE 0';
  const alias = (index: number) => quote(`fact_${index}`);
  const roots = branches.map((branch) => selectParts(branch, 0));
  const shared =
    roots.length < 2
      ? []
      : roots[0].predicates
          .filter(
            ({ sql, independentExclusion }) =>
              independentExclusion &&
              roots.every(({ predicates }) =>
                predicates.some(
                  (predicate) => predicate.independentExclusion && predicate.sql === sql,
                ),
              ),
          )
          .map(({ sql }) => sql);
  const alternatives = roots.map((root) => select(root, shared)).join(" UNION ALL ");
  return `SELECT 1 AS "unit" WHERE ${[`EXISTS (${alternatives})`, ...shared].join(" AND ")}`;

  function selectParts(branch: Branch, from: number): Select {
    const termSql = (term: Term): TermColumns => {
      if (!("scan" in term)) return ground(term);
      const { typeCode, val } = branch.tables[term.scan].terms[term.position];
      return {
        typeCode: `${alias(term.scan)}.${quote(typeCode)}`,
        val: `${alias(term.scan)}.${quote(val)}`,
      };
    };
    const seen = new Set<string>();
    const predicates = branch.tests
      .flatMap<Predicate>((test) => {
        if (test.kind === "absent") {
          const sql = `NOT EXISTS (${test.alternatives.map((branch) => select(selectParts(branch, test.from))).join(" UNION ALL ")})`;
          return readsOuter(test, test.from) ? [{ sql }] : [{ sql, independentExclusion: true }];
        }
        if (test.kind === "type") {
          const actual = termSql(test.term).typeCode;
          const expected = String(typeCode(test.type));
          return actual === expected ? [] : [{ sql: `${actual} IS ${expected}` }];
        }
        const left = termSql(test.left);
        const right = termSql(test.right);
        const parts = (["typeCode", "val"] as const)
          .filter((component) => left[component] !== right[component])
          .map((component) => `${left[component]} IS ${right[component]}`);
        return (test.kind === "unequal" ? [`NOT (${parts.join(" AND ") || "1"})`] : parts).map(
          (sql) => ({ sql }),
        );
      })
      .filter(({ sql }) => {
        if (seen.has(sql)) return false;
        seen.add(sql);
        return true;
      });
    const sources = branch.tables
      .slice(from)
      .map((table, index) => `${quote(table.table)} AS ${alias(index + from)}`);
    return { sources, predicates };
  }
}

function select({ sources, predicates }: Select, omitted: readonly string[] = []): string {
  const where = predicates.map(({ sql }) => sql).filter((sql) => !omitted.includes(sql));
  return `SELECT 1${sources.length ? ` FROM ${sources.join(", ")}` : ""}${where.length ? ` WHERE ${where.join(" AND ")}` : ""}`;
}

function resolve(term: SemanticTerm, branch: Branch): Term | undefined {
  return term.kind === "variable" ? branch.bound.get(term.variable) : term;
}

function addEquality(branch: Branch, left: Term, right: Term) {
  branch.tests.push({ kind: "equal", left, right });
}

function copy(branch: Branch): Branch {
  return { tables: [...branch.tables], tests: [...branch.tests], bound: new Map(branch.bound) };
}
