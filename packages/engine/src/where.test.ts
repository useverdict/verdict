import { DatabaseSync } from "node:sqlite";
import { expect, it } from "vitest";
import { renderWhere, validateWhere } from "./where.js";
import type { WhereComparison } from "./fact-source.js";

it.each([
  ["<", [-1]],
  ["<=", [-1, 0]],
  [">", [1]],
  [">=", [0, 1]],
] as const)("renders and executes %s with nulls excluded", (op, expected) => {
  const db = new DatabaseSync(":memory:");
  try {
    db.exec(
      "CREATE TABLE items(id INTEGER, name TEXT); INSERT INTO items VALUES (NULL,NULL),(-1,'a'),(0,'b'),(1,'c')",
    );
    for (const [column, value] of [
      ["id", { integer: "0" }],
      ["name", "b"],
    ] as const) {
      const expr: WhereComparison = { kind: "cmp", column, op, value };
      for (const dialect of ["sqlite", "postgres"] as const) {
        validateWhere(expr, dialect);
        const sql = renderWhere(expr, dialect, "i");
        expect(sql).toContain(" " + op + " ");
        if (dialect === "sqlite") {
          const rows = db.prepare("SELECT id FROM items i WHERE " + sql + " ORDER BY id").all();
          expect(rows.map((row) => row.id)).toEqual(expected);
        }
      }
    }
  } finally {
    db.close();
  }
});

it.each(["<", "<=", ">", ">="] as const)("rejects %s on null and boolean values", (op) => {
  expect(() => validateWhere({ kind: "cmp", column: "id", op, null: true }, "sqlite")).toThrow();
  expect(() => validateWhere({ kind: "cmp", column: "id", op, value: true }, "postgres")).toThrow();
});
