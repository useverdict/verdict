import type {
  CTE,
  CompoundArm,
  DialectProfile,
  Expr,
  PhysicalType,
  ProofTerm,
  SelectBlock,
  SqlPlan,
} from "@useverdict/engine/internal";
import { PostgresBackendError } from "./config.js";
import { epochBigintExpr, isTimestampStorage, sqlTypeName, timestampBound } from "./timestamptz.js";
import { uuidFromText } from "./columns.js";
import type { PostgresStaticInputs } from "./static.js";

export const postgresProfile: DialectProfile = {
  nativeTypes: new Set([
    "text",
    "uuid",
    "integer",
    "bigint",
    "boolean",
    "timestamptz:s",
    "timestamptz:ms",
  ]),
  storageEncoding: "mapped",
  caseInsensitiveNames: false,
  checkStorage: false,
  preserveTextCollation: true,
  nativeRangeScans: false,
  useNativeLayouts: true,
  pruneEmpty: true,
  candidateMembership: true,
  booleanTextOutput: true,
  mutualRecursion: false,
  lateralInRecursiveStep: true,
  arrayUnnest: true,
  materializationHints: true,
  maxCompoundTerms: 65535,
};
const quote = (name: string) => '"' + name.replaceAll('"', '""') + '"';
const text = (value: string) => {
  const escaped = value.replaceAll("'", "''");
  return escaped.includes("\\")
    ? "E'" + escaped.replaceAll("\\", "\\\\") + "'"
    : "'" + escaped + "'";
};
const operators = { eq: "=", neq: "<>", lt: "<", lte: "<=", gt: ">", gte: ">=" };
function typeName(type: PhysicalType): string {
  return type === "proof" ? "jsonb" : sqlTypeName(type);
}

/** Render typed expressions and structured sources. Static input text enters
 * here, after the planner has assigned the same origins used by runtime binds. */
export function emitPostgres(
  plan: SqlPlan,
  options: {
    inputs?: PostgresStaticInputs;
    comments?: boolean;
    check?: boolean;
  } = {},
): string {
  const render = (expr: Expr): string => {
    switch (expr.op) {
      case "literal":
        if (expr.value === null) return "NULL";
        if (typeof expr.value === "string") return text(expr.value);
        if (typeof expr.value === "boolean") return expr.value ? "TRUE" : "FALSE";
        return String(expr.value);
      case "tag":
        return text(expr.tag);
      case "bind": {
        const origin = plan.origins[expr.index - 1];
        const input = options.inputs?.[origin];
        const value = input ? input.sql : `$${expr.index + plan.offset}`;
        if (!expr.physical || input?.physical === expr.physical) return value;
        if (expr.physical === "boolean" && !input) return `${value}::text::boolean`;
        return `${value}::${typeName(expr.physical)}`;
      }
      case "external":
        return expr.path.map(quote).join(".");
      case "mappedColumn":
      case "column":
        return `${quote(expr.qualifier)}.${quote(expr.name)}`;
      case "alias":
        return `${render(expr.input)} AS ${quote(expr.name)}`;
      case "cast": {
        const input = render(expr.input);
        // PostgreSQL applies a cast before unary minus, including at the
        // signed minimum where the positive magnitude would overflow.
        const bare = expr.input.op === "literal" && !input.startsWith("-");
        return `${bare ? input : `(${input})`}::${typeName(expr.physical)}`;
      }
      case "nativeBound":
      case "orderedTimestamp": {
        const value = render(expr.input);
        if (expr.physical === "uuid") {
          if (
            expr.input.op === "bind" &&
            options.inputs?.[plan.origins[expr.input.index - 1]]?.physical === "uuid"
          )
            return value;
          if (expr.input.op === "bind" && !options.inputs)
            return `$${expr.input.index + plan.offset}::uuid`;
          return uuidFromText({ sql: value, type: "text" });
        }
        if (expr.physical !== "proof" && isTimestampStorage(expr.physical))
          return timestampBound(value, expr.physical, expr.op === "orderedTimestamp");
        return `(${value})::${typeName(expr.physical)}`;
      }
      case "epoch":
        if (expr.physical === "proof" || !isTimestampStorage(expr.physical))
          throw new Error("Expected timestamp storage");
        return epochBigintExpr(render(expr.input), expr.physical);
      case "collate":
        return `${render(expr.input)} COLLATE "C"`;
      case "payload":
        return `(${render(expr.input)})::text`;
      case "residual":
        return render(expr.input);
      case "identity":
        return `${render(expr.input)} LIKE 'identity:%'`;
      case "booleanText":
        return `(${render(expr.input)})::text`;
      case "compare":
        return `${render(expr.left)} ${operators[expr.comparison]} ${render(expr.right)}`;
      case "group":
        return `(${render(expr.input)})`;
      case "not":
        return `NOT (${render(expr.input)})`;
      case "notTrue":
        return `(${render(expr.input)}) IS NOT TRUE`;
      case "isNull":
        return `${render(expr.input)} IS NULL`;
      case "notNull":
        return `${render(expr.input)} IS NOT NULL`;
      case "exists":
        return `EXISTS (${render(expr.input)})`;
      case "and":
      case "or":
        return `(${expr.args.map(render).join(expr.op === "and" ? " AND " : " OR ")})`;
      case "coalesce":
        return `coalesce(${expr.args.map(render).join(", ")})`;
      case "in":
        return `${render(expr.input)} IN (${expr.values.map(render).join(", ")})`;
      case "case":
        return (
          "CASE " +
          expr.branches.map((b) => `WHEN ${render(b.when)} THEN ${render(b.then)}`).join(" ") +
          (expr.otherwise ? " ELSE " + render(expr.otherwise) : "") +
          " END"
        );
      case "star":
        return "*";
      case "table":
        return (
          (expr.schema ? quote(expr.schema) + "." : "") +
          quote(expr.name) +
          (expr.alias ? " AS " + quote(expr.alias) : "")
        );
      case "derived":
        return `(${render(expr.body)}) AS ${quote(expr.alias)}`;
      case "lateral":
        return `LATERAL (${render(expr.body)}${expr.fence === false ? "" : " OFFSET 0"}) AS ${quote(expr.alias)}`;
      case "values":
        return `(VALUES ${expr.rows.map((row) => `(${row.map(render).join(", ")})`).join(", ")}) AS ${quote(expr.alias)}(${expr.columns.map(quote).join(", ")})`;
      case "arrayItem":
        return `(${render(expr.input)}::${typeName(expr.physical)}[])[1]`;
      case "arrayUnnest":
        return `unnest(${expr.columns.map((c) => `${render(c.input)}::${typeName(c.physical)}[]`).join(", ")}) AS ${quote(expr.alias)}(${expr.columns.map((c) => quote(c.name)).join(", ")})`;
      case "select":
        return select(expr.block);
      case "except":
        return `(${render(expr.allow)}) EXCEPT (${render(expr.deny)})`;
      case "compound":
        return compound(expr.arms, expr.distinct);
      case "recursive": {
        const seeds = compound(expr.seeds, expr.distinct);
        const steps = compound(expr.steps, expr.distinct);
        return (
          (expr.seeds.length > 1 ? `(${seeds})` : seeds) +
          (expr.distinct ? "\nUNION\n" : "\nUNION ALL\n") +
          steps
        );
      }
      case "with":
        return withClause(expr.ctes, expr.recursive) + render(expr.body);
      case "proofReference": {
        const parts = expr.terms.map(pair);
        if (expr.member !== undefined) parts.unshift(String(expr.member));
        return `(${text(expr.walk + ":")} || jsonb_build_array(${parts.join(", ")})::text)`;
      }
      case "proofWitness": {
        const step = expr.step;
        const bindings = step.bindings.map(
          (b) => `jsonb_build_array(${render(b.name)}, ${pair(b.term)})`,
        );
        return `jsonb_build_array(${render(step.name)}, ${step.rule}, jsonb_build_array(${expr.terms.map(pair).join(", ")}), jsonb_build_array(${bindings.join(", ")}), jsonb_build_array(${expr.children.map(render).join(", ")}))`;
      }
      case "proofEntry":
      case "proofAppend":
        return `jsonb_build_array(${expr.args.map(render).join(", ")})`;
      case "proofContains":
        return `${render(expr.ancestry)} @> ${render(expr.entry)}`;
      case "source":
      case "storageGuard":
      case "arrayScan":
      case "arrayField":
      case "proofStep":
        throw new PostgresBackendError(
          "invalid-plan",
          `Unsupported PostgreSQL expression ${expr.op}`,
        );
    }
  };
  function pair(term: ProofTerm): string {
    const value =
      term.physical && term.physical !== "proof" && isTimestampStorage(term.physical)
        ? epochBigintExpr(render(term.value), term.physical)
        : render(term.value);
    const encoded = term.physical === "boolean" ? `(${value})::text` : `concat(${value})`;
    return `jsonb_build_array(${render(term.tag)}, ${encoded})`;
  }
  function select(block: SelectBlock): string {
    let sql =
      "SELECT " + (block.distinct ? "DISTINCT " : "") + block.projection.map(render).join(", ");
    for (const [index, join] of block.from.entries()) {
      sql +=
        (index === 0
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
    if (block.barrier) sql += " OFFSET 0";
    return sql;
  }
  function note(value: string): string {
    return options.comments ? "-- " + value.replaceAll(/[\r\n]/g, " ") + "\n" : "";
  }
  function compound(arms: readonly CompoundArm[], distinct: boolean): string {
    return arms
      .map((arm) => arm.notes.map(note).join("") + render(arm.body))
      .join(distinct ? "\nUNION\n" : "\nUNION ALL\n");
  }
  function withClause(ctes: readonly CTE[], recursive: boolean): string {
    if (!ctes.length) return "";
    return (
      (recursive ? "WITH RECURSIVE " : "WITH ") +
      ctes
        .map(
          (cte) =>
            note(cte.label ?? cte.name) +
            quote(cte.name) +
            (cte.columns.length ? "(" + cte.columns.map(quote).join(", ") + ")" : "") +
            " AS " +
            (cte.materialized
              ? "MATERIALIZED "
              : cte.inlineHint && cte.body.op !== "recursive"
                ? "NOT MATERIALIZED "
                : "") +
            "(" +
            render(cte.body) +
            ")",
        )
        .join(",\n") +
      "\n"
    );
  }
  const body = withClause(plan.ctes, plan.recursive) + render(plan.body);
  if (plan.membership) {
    if (
      plan.body.op === "select" &&
      plan.body.block.tests.some((t) => t.op === "literal" && t.value === false)
    )
      return "FALSE";
    const outer = options.inputs?.["query:2"] ?? options.inputs?.["query:0"];
    const ref = render(plan.membership);
    const value =
      outer?.physical === "text" && outer.sql === ref ? ref + '::text COLLATE "C"' : ref;
    return `${value} IN (${body})`;
  }
  if (plan.wrapExists || options.check)
    return [...plan.gates.map(render), `EXISTS (${body})`].join(" AND ");
  return body;
}
