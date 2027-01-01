import type { EvaluationTermCodec } from "../store/identity-codec.js";
import type {
  CompoundArm,
  CTE,
  DialectProfile,
  Expr,
  ProofTerm,
  SelectBlock,
  SqlPlan,
} from "./sql-plan.js";

export const sqliteProfile: DialectProfile = {
  nativeTypes: new Set(["text", "integer", "bigint", "boolean"]),
  storageEncoding: "mapped",
  caseInsensitiveNames: true,
  checkStorage: true,
  preserveTextCollation: true,
  nativeRangeScans: true,
  useNativeLayouts: true,
  pruneEmpty: true,
  candidateMembership: true,
  booleanTextOutput: true,
  mutualRecursion: false,
  lateralInRecursiveStep: false,
  arrayUnnest: false,
  materializationHints: true,
  maxCompoundTerms: 500,
};

const maxFlatCompoundArms = 64;

const quote = (name: string) => '"' + name.replaceAll('"', '""') + '"';
const text = (value: string) => "'" + value.replaceAll("'", "''") + "'";
const operators = { eq: "=", neq: "<>", lt: "<", lte: "<=", gt: ">", gte: ">=" };

/** Emit SQLite from structured blocks alone. Numbered placeholders preserve
 * slot identity even when inlining duplicates an expression. */
export function emitSqlite(
  plan: SqlPlan,
  codec: EvaluationTermCodec,
  sources: ReadonlyMap<string, string> = new Map(),
): string {
  const render = (x: Expr): string => {
    switch (x.op) {
      case "values":
        return `(SELECT ${x.columns.map((name, i) => `column${i + 1} AS ${quote(name)}`).join(", ")} FROM (VALUES ${x.rows.map((row) => `(${row.map(render).join(", ")})`).join(", ")})) AS ${quote(x.alias)}`;
      case "arrayItem":
      case "arrayUnnest":
        throw new Error("SQLite requires a JSON context scan");
      case "arrayScan":
        return `json_each(${render(x.input)}) AS ${quote(x.alias)}`;
      case "arrayField": {
        const field = `(${quote(x.qualifier)}.value ->> ${x.position})`;
        if (x.position % 2 === 0) return field;
        return `CASE WHEN (${quote(x.qualifier)}.value ->> ${x.position - 1}) = 3 THEN CAST(${field} AS INTEGER) ELSE ${field} END`;
      }
      case "source": {
        const sql = sources.get(x.id);
        if (!sql) throw new Error(`Missing source ${x.id}`);
        return `(${sql}) AS ${quote(x.alias)}`;
      }
      case "residual":
        return `+${render(x.input)}`;
      case "payload":
        if (x.tag.op === "tag" && x.tag.tag !== "integer") return render(x.input);
        return `CASE WHEN ${render(x.tag)} = 3 THEN printf('%lld', ${render(x.input)}) ELSE ${render(x.input)} END`;
      case "tag":
        if (x.tag === "string") return "1";
        if (x.tag === "boolean") return "2";
        if (x.tag === "integer") return "3";
        return String(codec.identityCode(x.tag.slice("identity:".length)));
      case "literal":
        if (x.value === null) return "NULL";
        if (typeof x.value === "string") return text(x.value);
        if (typeof x.value === "boolean") return x.value ? "TRUE" : "FALSE";
        return String(x.value);
      case "bind":
        return `?${x.index + plan.offset}`;
      case "column":
      case "mappedColumn":
        return `${quote(x.qualifier)}.${quote(x.name)}`;
      case "external":
        return x.path.map(quote).join(".");
      case "alias":
        return `${render(x.input)} AS ${quote(x.name)}`;
      case "compare":
        return `${render(x.left)} ${operators[x.comparison]} ${render(x.right)}`;
      case "group":
        return `(${render(x.input)})`;
      case "not":
        return `NOT (${render(x.input)})`;
      case "notTrue":
        return `(${render(x.input)}) IS NOT TRUE`;
      case "isNull":
        return `${render(x.input)} IS NULL`;
      case "notNull":
        return `${render(x.input)} IS NOT NULL`;
      case "exists":
        return `EXISTS (${render(x.input)})`;
      case "identity":
        return `${render(x.input)} >= 16`;
      case "collate":
        return `${render(x.input)} COLLATE BINARY`;
      case "and":
      case "or":
        return `(${x.args.map(render).join(x.op === "and" ? " AND " : " OR ")})`;
      case "coalesce":
        return `coalesce(${x.args.map(render).join(", ")})`;
      case "in":
        return `${render(x.input)} IN (${x.values.map(render).join(", ")})`;
      case "case":
        return (
          "CASE " +
          x.branches.map((b) => `WHEN ${render(b.when)} THEN ${render(b.then)}`).join(" ") +
          (x.otherwise ? " ELSE " + render(x.otherwise) : "") +
          " END"
        );
      case "cast":
      case "nativeBound":
        return `CAST(${render(x.input)} AS ${x.physical === "text" ? "TEXT" : "INTEGER"})`;
      case "booleanText":
        return `CASE WHEN ${render(x.input)} THEN 'true' ELSE 'false' END`;
      case "storageGuard": {
        const column = render(x.input);
        // A malformed JSON literal raises SQLite's standard error for a
        // value stored with the wrong type. NULL means the fact is absent.
        if (x.physical === "boolean")
          return `CASE WHEN typeof(${column}) = 'integer' AND ${column} IN (0, 1) THEN 1 WHEN ${column} IS NULL THEN 0 ELSE json('invalid') END`;
        const kind = x.physical === "text" ? "text" : "integer";
        return `CASE typeof(${column}) WHEN '${kind}' THEN 1 WHEN 'null' THEN 0 ELSE json('') END`;
      }
      case "star":
        return "*";
      case "table":
        return (
          (x.schema ? quote(x.schema) + "." : "") +
          quote(x.name) +
          (x.alias ? " AS " + quote(x.alias) : "")
        );
      case "lateral":
        throw new Error("SQLite does not support lateral recursive probes");
      case "derived":
        return `(${render(x.body)}) AS ${quote(x.alias)}`;
      case "select":
        return select(x.block);
      case "except":
        const first = x.allow.op === "compound" ? x.allow.arms[0].body : x.allow;
        if (first.op !== "select") throw new Error("Expected an authorization projection");
        const columns = first.block.projection
          .map((p) => (p.op === "alias" ? quote(p.name) : "1"))
          .join(", ");
        return `SELECT ${columns} FROM (${render(x.allow)}) EXCEPT SELECT ${columns} FROM (${render(x.deny)})`;
      case "compound":
        return compound(x.arms, x.distinct);
      case "recursive":
        return compound([...x.seeds, ...x.steps], x.distinct, x.seeds.length);
      case "with":
        return withClause(x.ctes, x.recursive) + render(x.body);
      case "proofReference": {
        const parts = x.terms.map(pair);
        if (x.member !== undefined) parts.unshift(String(x.member));
        return `(${text(x.walk + ":")} || json_array(${parts.join(", ")}))`;
      }
      case "proofWitness": {
        const step = x.step;
        const children = x.children.map((c) =>
          c.op === "proofReference" ? render(c) : `json(${render(c)})`,
        );
        const bindings = step.bindings.map((b) => `json_array(${render(b.name)}, ${pair(b.term)})`);
        return `json_array(${render(step.name)}, ${step.rule}, json_array(${x.terms.map(pair).join(", ")}), json_array(${bindings.join(", ")}), json_array(${children.join(", ")}))`;
      }
      case "proofEntry":
      case "proofAppend":
        return `json_array(${x.args.map((c) => (c.op === "proofReference" ? render(c) : `json(${render(c)})`)).join(", ")})`;
      case "proofContains":
        return `instr(${render(x.ancestry)}, ${render(x.entry)}) > 0`;
      case "proofStep":
        throw new Error("Expected a complete proof witness");
      case "orderedTimestamp":
      case "epoch":
        throw new Error("SQLite has no timestamp storage");
    }
  };
  function pair(term: ProofTerm): string {
    return `json_array(${render(term.tag)}, CAST(${render(term.value)} AS TEXT))`;
  }
  function select(block: SelectBlock): string {
    let sql =
      "SELECT " + (block.distinct ? "DISTINCT " : "") + block.projection.map(render).join(", ");
    for (const [i, join] of block.from.entries()) {
      sql +=
        (i === 0
          ? " FROM "
          : join.left
            ? " LEFT JOIN "
            : join.on.length
              ? " JOIN "
              : " CROSS JOIN ") + render(join.source);
      if (join.on.length) sql += " ON " + join.on.map(render).join(" AND ");
    }
    if (block.tests.length) sql += " WHERE " + block.tests.map(render).join(" AND ");
    if (block.limit !== undefined) sql += " LIMIT " + block.limit;
    return sql;
  }
  function compound(arms: readonly CompoundArm[], distinct: boolean, seedCount?: number): string {
    if (arms.length > plan.maxCompoundTerms) throw new Error("SQLite compound limit exceeded");
    const operator = distinct ? "\nUNION\n" : "\nUNION ALL\n";
    const sql = arms.map(
      (arm) =>
        arm.notes.map((note) => "-- " + note.replaceAll(/[\r\n]/g, " ") + "\n").join("") +
        render(arm.body),
    );
    if (sql.length <= maxFlatCompoundArms) return sql.join(operator);
    if (seedCount === undefined) return group(sql, operator);
    // Recursive references must remain direct inputs of the recursive CTE.
    if (seedCount <= 1) return sql.join(operator);
    const seeds = group(sql.slice(0, seedCount), operator);
    return [`SELECT * FROM (\n${seeds}\n)`, ...sql.slice(seedCount)].join(operator);
  }

  /** Bound each left-associated SELECT chain while preserving arm order and multiplicity. */
  function group(sql: string[], operator: string): string {
    if (sql.length <= maxFlatCompoundArms) return sql.join(operator);
    const count = Math.ceil(sql.length / maxFlatCompoundArms);
    const branches: string[] = [];
    for (let i = 0; i < count; i++) {
      const start = Math.floor((i * sql.length) / count);
      const end = Math.floor(((i + 1) * sql.length) / count);
      branches.push(`SELECT * FROM (\n${sql.slice(start, end).join(operator)}\n)`);
    }
    return group(branches, operator);
  }
  function withClause(ctes: readonly CTE[], recursive: boolean): string {
    if (!ctes.length) return "";
    return (
      (recursive ? "WITH RECURSIVE " : "WITH ") +
      ctes
        .map((cte) => {
          const label = cte.label ? "-- " + cte.label.replaceAll(/[\r\n]/g, " ") + "\n" : "";
          return (
            label +
            quote(cte.name) +
            (cte.columns.length ? "(" + cte.columns.map(quote).join(", ") + ")" : "") +
            " AS " +
            (cte.inlineHint && cte.body.op !== "recursive" ? "NOT MATERIALIZED " : "") +
            "(" +
            render(cte.body) +
            ")"
          );
        })
        .join(",\n") +
      "\n"
    );
  }
  const body = withClause(plan.ctes, plan.recursive) + render(plan.body);
  if (plan.gates.length) return [...plan.gates.map(render), `EXISTS (${body})`].join(" AND ");
  if (plan.membership) {
    if (
      plan.body.op === "select" &&
      plan.body.block.tests.some((t) => t.op === "literal" && t.value === false)
    )
      return "FALSE";
    if (
      plan.body.op === "select" &&
      !plan.ctes.length &&
      plan.body.block.from.length === 1 &&
      plan.body.block.from[0].source.op === "table"
    )
      return `${render(plan.membership)} IN (${body})`;
    return `EXISTS (SELECT 1 FROM (${body}) AS permitted WHERE permitted.value = ${render(plan.membership)})`;
  }
  return plan.wrapExists ? `EXISTS (${body})` : body;
}
