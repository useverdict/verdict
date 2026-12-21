import type { DatabaseSync } from "node:sqlite";
import type { Fact } from "@useverdict/engine";
import type { SqliteFactSource } from "@useverdict/sqlite";
import { matchesMappedTerm } from "./mapped-fixture.js";

/** Create and seed caller-owned SQLite relations while retaining duplicate application rows. */
export function seedSqliteDirect(
  db: DatabaseSync,
  sources: readonly SqliteFactSource[],
  facts: readonly Fact[],
  schema?: string,
): void {
  db.exec(schema ?? fixtureSchema(sources));
  for (const fact of facts) {
    const matches = sources.filter(
      ({ predicate, terms }) =>
        predicate === fact.name &&
        terms.length === fact.terms.length &&
        terms.every((term, index) => matchesMappedTerm(term, fact.terms[index])),
    );
    if (matches.length !== 1)
      throw new Error(
        `Expected one SQLite mapping for ${fact.name}/${fact.terms.length}, got ${matches.length}`,
      );
    const source = matches[0];
    const values = new Map<string, string | number | bigint>();
    source.terms.forEach(({ column }, index) => {
      const term = fact.terms[index];
      const value = term.kind === "identity" ? term.id : term.value;
      const cell = typeof value === "boolean" ? Number(value) : value;
      if (values.has(column) && values.get(column) !== cell)
        throw new Error(`Conflicting fixture values for ${relation(source)}.${quote(column)}`);
      values.set(column, cell);
    });
    const columns = [...values.keys()].map(quote).join(", ");
    const slots = Array.from(values, () => "?").join(", ");
    db.prepare(`INSERT INTO ${relation(source)} (${columns}) VALUES (${slots})`).run(
      ...values.values(),
    );
  }
}

/** Merge physical columns from all declarations that share a fixture table. */
function fixtureSchema(sources: readonly SqliteFactSource[]): string {
  const schemas = new Set<string>();
  const tables = new Map<string, Map<string, string>>();
  for (const source of sources) {
    if (source.schema && source.schema !== "main" && source.schema !== "temp")
      schemas.add(source.schema);
    const name = relation(source);
    const columns = tables.get(name) ?? new Map<string, string>();
    for (const { column, physicalType, type } of source.terms) {
      const declaredType =
        physicalType?.toUpperCase() ??
        (type.kind === "identity" || type.valueType === "string" ? "TEXT" : "INTEGER");
      if (columns.has(column) && columns.get(column) !== declaredType)
        throw new Error(
          `Conflicting fixture types for ${name}.${quote(column)}; supply schema.sql`,
        );
      columns.set(column, declaredType);
    }
    tables.set(name, columns);
  }
  return [
    ...[...schemas].map((schema) => `ATTACH ':memory:' AS ${quote(schema)};`),
    ...[...tables].map(
      ([table, columns]) =>
        `CREATE TABLE ${table} (${[...columns].map(([column, type]) => `${quote(column)} ${type}`).join(", ")});`,
    ),
  ].join("\n");
}

function relation(source: SqliteFactSource): string {
  return `${quote(source.schema ?? "main")}.${quote(source.table)}`;
}

function quote(identifier: string): string {
  return `"${identifier.replaceAll('"', '""')}"`;
}
