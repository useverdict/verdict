import { parseInt64 } from "@useverdict/values";
import type { WhereExpr } from "./fact-source.js";

export function validateWhere(expr: WhereExpr | undefined, dialect: "postgres" | "sqlite"): void {
  if (expr === undefined) return;
  const path = new Set<WhereExpr>();
  function visit(node: WhereExpr) {
    if (!node || path.has(node)) throw new TypeError("Invalid or cyclic row filter");
    Object.freeze(node);
    if (node.kind === "and" || node.kind === "or") {
      if ("column" in node || "op" in node || "value" in node || "null" in node)
        throw new TypeError("Invalid compound row filter");
      path.add(node);
      visit(node.left);
      visit(node.right);
      path.delete(node);
    } else if (node.kind === "cmp") {
      const { column, op, value } = node;
      if (
        "left" in node ||
        "right" in node ||
        typeof column !== "string" ||
        !column ||
        column.includes("\0") ||
        (dialect === "postgres" && new TextEncoder().encode(column).length > 63) ||
        !["==", "!=", "<", "<=", ">", ">="].includes(op)
      )
        throw new TypeError("Invalid row filter comparison");
      if (op !== "==" && op !== "!=" && (node.null || typeof value === "boolean"))
        throw new TypeError("Ordered row filters require an integer or string");
      if (node.null === true && value === undefined) return;
      if (node.null !== undefined) throw new TypeError("Invalid row filter null comparison");
      if (typeof value === "boolean" || (typeof value === "string" && !value.includes("\0")))
        return;
      if (!value || typeof value !== "object" || typeof value.integer !== "string")
        throw new TypeError("Invalid row filter value");
      parseInt64(value.integer);
      Object.freeze(value);
    } else throw new TypeError("Invalid row filter operator");
  }
  visit(expr);
}

type WhereColumn = { column: string; type: "any" | "text" | "integer" | "boolean" };
export function whereColumns(expr?: WhereExpr): WhereColumn[] {
  const columns: WhereColumn[] = [];
  function visit(node: WhereExpr) {
    if (node.kind === "cmp")
      columns.push({
        column: node.column,
        type: node.null
          ? "any"
          : typeof node.value === "string"
            ? "text"
            : typeof node.value === "boolean"
              ? "boolean"
              : "integer",
      });
    else {
      visit(node.left);
      visit(node.right);
    }
  }
  if (expr) visit(expr);
  return columns;
}

export function renderWhere(
  expr: WhereExpr,
  dialect: "postgres" | "sqlite",
  alias: string,
  defensiveCollation = false,
): string {
  if (expr.kind !== "cmp") {
    const op = expr.kind === "and" ? "AND" : "OR";
    return `(${renderWhere(expr.left, dialect, alias, defensiveCollation)} ${op} ${renderWhere(expr.right, dialect, alias, defensiveCollation)})`;
  }
  const column = (alias ? alias + "." : "") + '"' + expr.column.replaceAll('"', '""') + '"';
  if (expr.null) return column + (expr.op === "==" ? " IS NULL" : " IS NOT NULL");
  const pg = dialect === "postgres";
  const value = expr.value;
  let left = column,
    right: string;
  if (typeof value === "string") {
    const collation = pg ? (defensiveCollation ? ' COLLATE "C"' : "") : " COLLATE BINARY";
    left += collation;
    const escaped = value.replaceAll("'", "''");
    const literal =
      pg && escaped.includes("\\")
        ? "E'" + escaped.replaceAll("\\", "\\\\") + "'"
        : "'" + escaped + "'";
    right = literal + (pg ? "::text" : "") + collation;
  } else if (typeof value === "boolean")
    right = pg ? String(value).toUpperCase() : String(Number(value));
  else right = String(parseInt64(value.integer));
  if (expr.op === "!=") return `(${column} IS NOT NULL AND ${left} != ${right})`;
  return `${left} ${expr.op === "==" ? "=" : expr.op} ${right}`;
}
