import { PGlite } from "@electric-sql/pglite";
import type { Fact } from "@useverdict/engine";
import type { PostgresAdapter, PostgresFactSource, PostgresTerm } from "@useverdict/postgres";

import { matchesMappedTerm } from "./mapped-fixture.js";
import type { Statement } from "./sql-target.js";

/** Open and seed the same database fixture for evaluator and public client scenarios. */
export async function openPostgresDatabase(
  sources: readonly PostgresFactSource[],
  facts: readonly Fact[],
  schema?: string,
): Promise<PGlite> {
  const db = new PGlite();
  try {
    await seedPostgres(db, sources, facts, schema);
    return db;
  } catch (error) {
    await db.close();
    throw error;
  }
}

/** Observe SQL statements issued by evaluation, including statements inside filter snapshots. */
export function observingPostgresAdapter(db: PGlite, statements?: Statement[]) {
  type Session = Pick<PGlite, "query">;
  function bind(session: Session) {
    return {
      connection: "dedicated" as const,
      query(sql: string, parameters: unknown[]) {
        statements?.push({ sql, parameters: [...parameters] });
        return session.query<Record<string, unknown>>(sql, parameters);
      },
    };
  }
  const adapter: PostgresAdapter<Session, Session> = {
    async withConnection(selection, operation) {
      return operation({
        executor: bind(selection.tx ?? selection.conn ?? db),
        transaction: selection.tx !== undefined,
      });
    },
    transaction(_selection, operation) {
      return db.transaction((tx) => operation({ tx, sql: bind(tx) }));
    },
  };
  return adapter;
}

/** Create and populate an isolated fixture using normalized mappings from the production compiler. */
async function seedPostgres(
  db: PGlite,
  sources: readonly PostgresFactSource[],
  facts: readonly Fact[],
  schema?: string,
): Promise<void> {
  await db.exec(schema ?? fixtureSchema(sources));
  for (const { sql, parameters } of factInserts(sources, facts)) {
    await db.query(sql, parameters);
  }
}

function factInserts(sources: readonly PostgresFactSource[], facts: readonly Fact[]) {
  return facts.map((fact) => {
    const matches = sources.filter(
      ({ predicate, terms }) =>
        predicate === fact.name &&
        terms.length === fact.terms.length &&
        terms.every((term, index) => matchesMappedTerm(term, fact.terms[index])),
    );
    if (matches.length !== 1)
      throw new Error(
        `Expected one PostgreSQL mapping for ${fact.name}/${fact.terms.length}, got ${matches.length}`,
      );
    const source = matches[0];
    const values = fact.terms.map((term) => (term.kind === "identity" ? term.id : term.value));
    const columns = source.terms.map(({ column }) => quote(column)).join(", ");
    const slots = source.terms.map((_, index) => `$${index + 1}`).join(", ");
    return {
      sql: `INSERT INTO ${relation(source)} (${columns}) VALUES (${slots})`,
      parameters: values,
    };
  });
}

/** Merge physical columns for shared relations, leaving duplicates and nullability to the fixture. */
function fixtureSchema(sources: readonly PostgresFactSource[]): string {
  const schemas = new Set<string>();
  const tables = new Map<string, Map<string, PostgresTerm["physicalType"]>>();
  for (const source of sources) {
    if (source.schema !== "public") schemas.add(source.schema);
    const name = relation(source);
    const columns = tables.get(name) ?? new Map();
    tables.set(name, columns);
    for (const { column, physicalType } of source.terms) {
      if (columns.has(column) && columns.get(column) !== physicalType)
        throw new Error(`Conflicting fixture types for ${name}.${quote(column)}`);
      columns.set(column, physicalType);
    }
  }
  return [
    ...[...schemas].map((schema) => `CREATE SCHEMA ${quote(schema)};`),
    ...[...tables].map(
      ([table, columns]) =>
        `CREATE TABLE ${table} (${[...columns].map(([column, type]) => `${quote(column)} ${type}`).join(", ")});`,
    ),
  ].join("\n");
}

function relation(source: PostgresFactSource): string {
  return `${quote(source.schema)}.${quote(source.table)}`;
}

function quote(identifier: string): string {
  return `"${identifier.replaceAll('"', '""')}"`;
}
