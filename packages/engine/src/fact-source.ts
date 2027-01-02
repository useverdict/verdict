/** Logical projection metadata shared by compilers and mapped database backends. */
export type LogicalSourceTerm =
  | { readonly kind: "identity"; readonly type: string; readonly literal?: string }
  | {
      readonly kind: "constant";
      readonly valueType: "string" | "number" | "boolean";
      readonly literal?: string | boolean | { readonly integer: string };
    };
/** One-based position in the policy that declares a table or column mapping. */
export type SourceProvenance = {
  readonly line: number;
  readonly column: number;
};
export type FactSourceTerm = {
  readonly column: string;
  readonly type: LogicalSourceTerm;
  readonly physicalType?: string;
  readonly provenance?: SourceProvenance;
};
export type WhereValue = string | boolean | { readonly integer: string };
export type WhereComparison = {
  readonly kind: "cmp";
  readonly column: string;
  readonly op: "==" | "!=" | "<" | "<=" | ">" | ">=";
} & (
  | { readonly null: true; readonly value?: never }
  | { readonly value: WhereValue; readonly null?: never }
);
export type WhereExpr =
  | WhereComparison
  | { readonly kind: "and" | "or"; readonly left: WhereExpr; readonly right: WhereExpr };

export type FactSource<Term extends FactSourceTerm = FactSourceTerm> = {
  readonly predicate: string;
  readonly schema?: string;
  readonly table: string;
  /** Single-column primary key asserted by the policy author. */
  readonly primaryKey?: string;
  readonly where?: WhereExpr;
  readonly terms: readonly Term[];
  readonly provenance?: SourceProvenance;
};
export type FactSourcePhysicalTypes = {
  readonly sqlite: "text" | "integer" | "boolean";
  readonly postgres:
    | "text"
    | "uuid"
    | "integer"
    | "bigint"
    | "boolean"
    | "timestamptz:s"
    | "timestamptz:ms";
};
type FactSourceDatabase = keyof FactSourcePhysicalTypes;

export type ProgramFactSource<Database extends FactSourceDatabase = FactSourceDatabase> =
  FactSource<FactSourceTerm & { readonly physicalType: FactSourcePhysicalTypes[Database] }> & {
    readonly schema: string;
  };
export type ContextDeclaration = {
  readonly predicate: string;
  readonly terms: readonly (LogicalSourceTerm | { readonly kind: "any" | "primitive" })[];
};
export type TableMismatchIssue = {
  readonly predicate: string;
  readonly schema: string;
  readonly table: string;
  readonly column?: string;
  readonly kind:
    | "missing-relation"
    | "missing-column"
    | "type-mismatch"
    | "non-deterministic-collation"
    | "unreadable-relation";
  readonly expected: string;
  readonly actual: string | null;
  readonly message: string;
};
/** Reports issues found while checking the application tables and views declared with `@table(...)`. */
export class TableVerificationError extends Error {
  readonly code = "schema-mismatch";
  constructor(readonly issues: readonly TableMismatchIssue[]) {
    super(issues.map((i) => i.message).join("; "));
    this.name = "TableVerificationError";
  }
}

/** @deprecated Use ProgramFactSource instead. */
export type PolicyFactSource<Database extends FactSourceDatabase = FactSourceDatabase> =
  ProgramFactSource<Database>;
