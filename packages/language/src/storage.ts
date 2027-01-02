import { scalarScope } from "./scalars.js";
import type { WhereNode, ProgramNode, FactDeclarationType, DatabaseDialect } from "./ast.js";
import type { ValidationError } from "./validate.js";
import type { Span } from "./span.js";

import type {
  WhereExpr,
  LogicalSourceTerm,
  ProgramFactSource,
  SourceProvenance,
  FactSourcePhysicalTypes,
  ContextDeclaration,
} from "@useverdict/engine";
export type { LogicalSourceTerm, ProgramFactSource, ContextDeclaration } from "@useverdict/engine";
export type FactSourceDeclaration = {
  readonly predicate: string;
  readonly terms: readonly { readonly type: LogicalSourceTerm }[];
};

export type StorageMetadata = {
  database?: DatabaseDialect;
  sources: ProgramFactSource[];
  contextDeclarations: ContextDeclaration[];
};

/**
 * Compile source annotations and validate declaration coverage without constraining request facts.
 * @param program Parsed policy with source annotations.
 * @param external Logical declarations from the supplied table mappings.
 * @param locate Optional conversion from source offsets to policy positions.
 * @param definitions Scalar definitions visible in this scope, including inherited constants.
 * @param logicalOnly Retain context declarations and omit physical mappings.
 * @returns Storage metadata and source-located static errors.
 */
export function compileStorage(
  program: ProgramNode,
  external: readonly FactSourceDeclaration[] = [],
  locate?: (offset: number) => SourceProvenance,
  definitions: ReturnType<typeof scalarScope> = scalarScope(program),
  logicalOnly = false,
): StorageMetadata & { errors: ValidationError[] } {
  const database = logicalOnly ? undefined : program.database;
  const errors: ValidationError[] = [];
  const sources: ProgramFactSource[] = [];
  const contextDeclarations: ContextDeclaration[] = [];
  const covered = new Set(
    external.map((source) =>
      signature(
        source.predicate,
        source.terms.map((t) => t.type),
      ),
    ),
  );
  const fail = (code: string, message: string, span: Span) => errors.push({ code, message, span });

  function invalidIdentifier(id: string): boolean {
    return (
      !id ||
      id.includes("\0") ||
      (database === "postgres" && new TextEncoder().encode(id).length > 63)
    );
  }

  function resolveWhere(node: WhereNode): WhereExpr | undefined {
    if (node.kind !== "cmp") {
      const left = resolveWhere(node.left),
        right = resolveWhere(node.right);
      return left && right ? { kind: node.kind, left, right } : undefined;
    }
    if (invalidIdentifier(node.column))
      fail("invalid-table-identifier", "Invalid @where column identifier", node.span);
    const ordered = node.op !== "==" && node.op !== "!=";
    const cmp = { kind: node.kind, column: node.column, op: node.op };
    let term = node.value;
    if (!term) {
      if (ordered) fail("invalid-null-comparison", "Only == and != accept null", node.span);
      return { ...cmp, null: true };
    }
    if (term.kind === "runtime") {
      const def = definitions.get(term.name);
      if (!def || def.kind === "declare") {
        fail(
          def ? "unsupported-where-runtime" : "undeclared-runtime-variable",
          def
            ? `@where cannot use runtime variable $${term.name}`
            : `Undeclared runtime variable $${term.name}`,
          term.span,
        );
        return;
      }
      if (def.value.kind === "identity") {
        fail(
          "invalid-constant",
          "@where requires a string, boolean, or integer constant",
          term.span,
        );
        return;
      }
      term = def.value;
    }
    if (ordered && term.kind === "boolean")
      fail("invalid-boolean-comparison", "Only == and != accept booleans", term.span);
    if (term.kind === "string" && term.value.includes("\0"))
      fail("invalid-constant", "@where strings cannot contain NUL bytes", term.span);
    return {
      ...cmp,
      value: term.kind === "integer" ? { integer: String(term.value) } : term.value,
    };
  }
  for (const fact of program.factDeclarations) {
    const terms = fact.types.map(logicalType);
    for (const annotation of fact.annotations ?? []) {
      if (logicalOnly && annotation.kind === "table") continue;
      if (!database && !logicalOnly) {
        fail("invalid-database", `@${annotation.kind} requires @database`, annotation.span);
        continue;
      }
      if (annotation.kind === "context") {
        const contextTerms = fact.types.map(
          (declaration, i) =>
            terms[i] ?? {
              kind: declaration.kind === "primitive" ? ("primitive" as const) : ("any" as const),
            },
        );
        contextDeclarations.push({ predicate: fact.name, terms: contextTerms });
        covered.add(
          terms.every((t) => t !== null)
            ? signature(fact.name, terms)
            : signature(fact.name, fact.types.map(declarationSignature)),
        );
        continue;
      }
      if (annotation.columns.length !== terms.length)
        fail(
          "table-arity-mismatch",
          "Table mapping arity must match its declaration",
          annotation.span,
        );
      const parts = annotation.table.split(".");
      const table = parts.at(-1)!;
      const schema = parts.length === 2 ? parts[0] : database === "sqlite" ? "main" : "public";
      const identifiers = [schema, table, ...annotation.columns.map((c) => c.column)];
      if (parts.length > 2 || identifiers.some(invalidIdentifier))
        fail("invalid-table-identifier", "Invalid table mapping identifier", annotation.span);
      if (terms.some((t) => t === null)) {
        fail("non-concrete-table-fact", "Table mapping needs concrete logical types", fact.span);
        continue;
      }
      annotation.columns.forEach((column, i) => {
        const allowed =
          database === "sqlite"
            ? ["text", "integer", "boolean"]
            : [
                "text",
                "varchar",
                "uuid",
                "integer",
                "bigint",
                "boolean",
                "timestamptz",
                "timestamptz:s",
                "timestamptz:ms",
              ];
        if (!allowed.includes(column.physicalType))
          fail(
            "unknown-physical-type",
            `Unknown physical type ${column.physicalType} for ${database}`,
            annotation.span,
          );
        const term = terms[i];
        if (!term) return;
        const expected =
          fact.types[i]?.kind === "timestamptz"
            ? ["timestamptz"]
            : term.kind === "identity" || term.valueType === "string"
              ? ["text", "varchar", "uuid"]
              : term.valueType === "number"
                ? ["integer", "bigint", "timestamptz:s", "timestamptz:ms"]
                : ["boolean"];
        if (!expected.includes(column.physicalType))
          fail(
            "table-type-mismatch",
            "Physical type is incompatible with logical type",
            annotation.span,
          );
      });
      sources.push({
        predicate: fact.name,
        schema,
        table,
        ...(annotation.primaryKey ? { primaryKey: annotation.primaryKey } : {}),
        ...(annotation.where ? { where: resolveWhere(annotation.where) } : {}),
        terms: annotation.columns.map(({ column, physicalType, span }, i) => ({
          column,
          physicalType: (physicalType === "varchar"
            ? "text"
            : physicalType) as ProgramFactSource["terms"][number]["physicalType"],
          type: terms[i]!,
          ...(locate && span ? { provenance: locate(span.start) } : {}),
        })),
        ...(locate ? { provenance: locate(annotation.span.start) } : {}),
      });
      covered.add(signature(fact.name, terms));
    }
  }
  if (database) {
    for (const fact of program.factDeclarations) {
      const terms = fact.types.map(logicalType);
      const key = terms.every((t) => t !== null)
        ? signature(fact.name, terms)
        : signature(fact.name, fact.types.map(declarationSignature));
      if (!covered.has(key))
        fail(
          "unmapped-fact",
          `Fact ${fact.name} has no table mapping or @context source`,
          fact.span,
        );
    }
  }
  return { ...(database ? { database } : {}), sources, contextDeclarations, errors };
}

/**
 * Emit stable JSON mappings and carry policy positions when supplied.
 * @param document Compiled database policy metadata.
 * @param database Required source dialect, when the consumer already selected one.
 * @returns Mappings sorted and deduplicated by their table, columns, and logical types.
 */
export function createFactSources<Database extends keyof FactSourcePhysicalTypes>(
  document: StorageMetadata,
  database?: Database,
): readonly ProgramFactSource<Database>[] {
  if (!document.database) throw new TypeError("Source generation requires @database");
  if (database !== undefined && document.database !== database)
    throw new TypeError("Policy database dialect does not match source dialect");
  const mappings = new Map<string, ProgramFactSource>();
  for (const source of document.sources) {
    const { provenance: _source, terms, ...relation } = source;
    const mapping = {
      ...relation,
      terms: terms.map(({ provenance: _term, ...term }) => term),
    };
    mappings.set(JSON.stringify(mapping), source);
  }
  return [...mappings.entries()]
    .sort(([left], [right]) => (left < right ? -1 : left > right ? 1 : 0))
    .map(([, source]) => source) as readonly ProgramFactSource<Database>[];
}

/** Preserve correlated signatures and literal restrictions in normalized source metadata. */
function logicalType(declaration: FactDeclarationType): LogicalSourceTerm | null {
  if (declaration.kind === "timestamptz") return { kind: "constant", valueType: "string" };
  if (declaration.kind === "identity") return { kind: "identity", type: declaration.name };
  if (declaration.kind === "int" || declaration.kind === "string" || declaration.kind === "boolean")
    return {
      kind: "constant",
      valueType: declaration.kind === "int" ? "number" : declaration.kind,
    };
  if (declaration.kind === "literal") {
    if (declaration.term.kind === "identity")
      return { kind: "identity", type: declaration.term.typeName, literal: declaration.term.id };
    const value = declaration.term.value;
    return {
      kind: "constant",
      valueType:
        typeof value === "number" || typeof value === "bigint"
          ? "number"
          : (typeof value as "string" | "boolean"),
      literal:
        typeof value === "number" || typeof value === "bigint" ? { integer: String(value) } : value,
    };
  }
  return null;
}
function declarationSignature(declaration: FactDeclarationType): unknown {
  const { span: _span, variableName: _name, ...shape } = declaration;
  return shape;
}
function signature(name: string, terms: readonly unknown[]): string {
  return JSON.stringify([name, terms]);
}
