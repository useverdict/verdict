type Row = Record<string, unknown>;
export type SplitOperation = {
  sql: string;
  params?: unknown[];
  kind: "query" | "exec" | "ddl";
  tableChange?: { table: string; kind: "insert" | "delete" | "schema" };
};
export type SplitProgram<T> = Generator<SplitOperation, T, Row[]>;
