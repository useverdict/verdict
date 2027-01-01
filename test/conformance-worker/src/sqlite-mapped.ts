import { Statements } from "./telemetry.js";
import { output, pairedFragments, pairedResult, proofResult, indexSql } from "./protocol.js";
import type { TargetRequestResult, TargetOperationResult } from "@useverdict/conformance";
import { DatabaseSync } from "node:sqlite";
import type { SQLInputValue } from "node:sqlite";
import { createFactSources, parseAndCompileProgram } from "@useverdict/language";
import type { BundleOperation, GroundValue, SemanticBundle } from "@useverdict/oracle";
import { createSqliteBackend, createSqliteSource } from "@useverdict/sqlite";
import { createNodeSqliteAdapter } from "@useverdict/sqlite/node";
import { column, createClient, wildcard } from "@useverdict/verdict";
import type { SqlitePhysicalType } from "@useverdict/verdict";
import { isLevel2SupportedByTs, mappedProfile } from "./capabilities.js";
import {
  bindingsToTuples,
  buildEngineQuery,
  buildEvaluationOptions,
  canonicalizeValues,
  domainContains,
  groundValueToTerm,
  groundValueType,
  termToGroundValue,
  toVdQualifier,
} from "./convert.js";

type SqliteMappedClient = ReturnType<
  typeof createClient<
    ReturnType<ReturnType<typeof createSqliteBackend>["evaluator"]["createProgram"]>,
    ReturnType<typeof createSqliteBackend>["source"],
    Parameters<ReturnType<typeof createSqliteBackend>["evaluator"]["createProgram"]>[1],
    "read-only",
    "authorization" | "general"
  >
>;

/**
 * Evaluate a Level 2 (`level === "physical-sql"`, `core-mapped-sqlite`) SemanticBundle against
 * an in-memory `node:sqlite` `DatabaseSync` wrapped with `@useverdict/sqlite`.
 *
 * Provisions `bundle.physicalTables` preserving nullable columns, duplicate rows, `null` cells,
 * and omitted keys (`NULL`), verifies mapped tables with `client.verifyTables()`, reuses ONE
 * compiled client across `bundle.requests[0..m]`, and executes real `client.sql.isAuthorized` and
 * `client.sql.authorizedIds` SQL fragments against the SQLite database.
 */
export function evaluateWithSqliteMapped(bundle: SemanticBundle): TargetRequestResult[] {
  const profile = mappedProfile(bundle);
  const support = isLevel2SupportedByTs(bundle, "sqlite-mapped", profile);
  if (!support.supported) {
    throw new Error(`Unsupported Level 2 bundle for sqlite-mapped: ${support.reason}`);
  }

  const database = new DatabaseSync(":memory:");
  try {
    for (const table of bundle.physicalTables) {
      const colDefs = table.columns.map((col) => {
        const ddlType = sqliteColumnDdl(col.sqlType);
        return `${quoteIdent(col.name)} ${ddlType}${col.nullable ? "" : " NOT NULL"}`;
      });
      database.exec(`CREATE TABLE ${quoteIdent(table.tableName)} (${colDefs.join(", ")})`);

      for (const sql of indexSql(table, quoteIdent)) database.exec(sql);
      if (table.rows.length === 0 || table.columns.length === 0) continue;

      const colsSql = table.columns.map((c) => quoteIdent(c.name)).join(", ");
      const placeholders = table.columns.map(() => "?").join(", ");
      const insertStmt = database.prepare(
        `INSERT INTO ${quoteIdent(table.tableName)} (${colsSql}) VALUES (${placeholders})`,
      );
      for (const row of table.rows) {
        const values = table.columns.map((col) => {
          const cell = Object.hasOwn(row, col.name) ? row[col.name] : null;
          return encodeSqliteParam(cell ?? null);
        });
        insertStmt.run(...values);
      }
    }

    const compiled = parseAndCompileProgram(bundle.renderedPolicyVd, { profile });
    const sources = createFactSources(compiled, "sqlite");
    const adapter = createNodeSqliteAdapter(database);
    const statements = new Statements();
    const query = adapter.query.bind(adapter);
    adapter.query = (sql, ...params) => {
      statements.record(sql, params);
      return query(sql, ...params);
    };
    const source = createSqliteSource({ adapter, sources });

    const client = createClient({
      profile,
      program: bundle.renderedPolicyVd,
      backend: createSqliteBackend(source),
    });

    client.verifyTables();

    statements.reset();
    const results: TargetRequestResult[] = [];
    for (const request of bundle.requests) {
      const evalOpts = buildEvaluationOptions(request);
      const opResults: TargetRequestResult["operations"] = [];
      for (const operation of request.operations) {
        try {
          const result = evaluateOperation(client, database, operation, evalOpts, statements);
          opResults.push(output(operation.id, result, statements.sqlite(query)));
        } catch (error) {
          const code = error instanceof Error && "code" in error ? ` [${error.code}]` : "";
          throw new Error(
            `${request.id}/${operation.id} ${operation.kind}${code}: ${String(error)}`,
            { cause: error },
          );
        }
      }
      results.push({ id: request.id, operations: opResults });
    }
    return results;
  } finally {
    database.close();
  }
}

function evaluateOperation(
  client: SqliteMappedClient,
  database: DatabaseSync,
  operation: BundleOperation,
  evalOpts: ReturnType<typeof buildEvaluationOptions>,
  statements: Statements,
): TargetOperationResult {
  if (operation.kind === "prove")
    return proofResult(
      client.prove(
        { name: operation.predicate, terms: operation.terms.map(groundValueToTerm) },
        evalOpts,
      ),
    );
  if (operation.kind === "query") {
    const { query, freeVarNames } = buildEngineQuery(operation);
    const rows = client.query(query, evalOpts);
    return {
      kind: "tuples",
      tuples: bindingsToTuples(rows, freeVarNames),
    };
  }
  if (!("authorize" in client))
    throw new Error("Authorization operations require the authorization profile");
  switch (operation.kind) {
    case "authorize": {
      const value = client.authorize(
        groundValueToTerm(operation.actor),
        operation.action,
        groundValueToTerm(operation.resource),
        evalOpts,
      );
      return { kind: "boolean", value };
    }

    case "enumerate": {
      const values = client.enumerate(
        groundValueToTerm(operation.actor),
        operation.action,
        { type: toVdQualifier(operation.resourceType) },
        evalOpts,
      );
      return {
        kind: "values",
        values: canonicalizeValues([...values].map(termToGroundValue)),
      };
    }

    case "filter": {
      const candidates = operation.candidates.map(groundValueToTerm);
      const allowed = client.filter(
        groundValueToTerm(operation.actor),
        operation.action,
        candidates,
        evalOpts,
      );
      return {
        kind: "values",
        values: allowed.map(termToGroundValue),
      };
    }

    case "sql.exists": {
      if (operation.pairs) {
        if (!operation.pairs.length) return { kind: "tuples", tuples: [] };
        const [actor, resource] = operation.pairs[0]!;
        const ddl = (value: GroundValue) =>
          sqliteColumnDdl(sqliteHostPhysicalType(groundValueType(value)));
        database.exec("DROP TABLE IF EXISTS temp._verdict_pairs");
        database.exec(
          `CREATE TEMP TABLE _verdict_pairs (pair_index INTEGER, ${quoteIdent(operation.actorColumn!)} ${ddl(actor)}, ${quoteIdent(operation.resourceColumn!)} ${ddl(resource)})`,
        );
        const insert = database.prepare("INSERT INTO temp._verdict_pairs VALUES (?,?,?)");
        operation.pairs.forEach(([a, r], i) =>
          insert.run(i, encodeSqliteParam(a), encodeSqliteParam(r)),
        );
        const { projections, parameters } = pairedFragments(
          client.sql,
          operation,
          evalOpts,
          sqliteHostPhysicalType,
          1,
        );
        const sql = `SELECT a.pair_index, ${projections} FROM temp._verdict_pairs a JOIN temp._verdict_pairs r USING (pair_index)`;
        statements.record(sql, parameters);
        return pairedResult(
          operation,
          database.prepare(sql).all(...(parameters as SQLInputValue[])),
        );
      }
      const uniqueDomain = canonicalizeValues(operation.candidateDomain);
      const byType = new Map<string, GroundValue[]>();
      for (const candidate of uniqueDomain) {
        const typeName = groundValueType(candidate);
        let group = byType.get(typeName);
        if (!group) {
          group = [];
          byType.set(typeName, group);
        }
        group.push(candidate);
      }

      const matched: GroundValue[] = [];
      for (const [typeName, group] of byType) {
        const physicalType = sqliteHostPhysicalType(typeName);
        database.exec("DROP TABLE IF EXISTS temp._verdict_candidates");
        database.exec(
          `CREATE TEMP TABLE _verdict_candidates (id ${sqliteColumnDdl(physicalType)})`,
        );
        const insertStmt = database.prepare("INSERT INTO temp._verdict_candidates (id) VALUES (?)");
        for (const candidate of group) {
          insertStmt.run(encodeSqliteParam(candidate));
        }

        const fragment = client.sql.isAuthorized(
          groundValueToTerm(operation.actor),
          operation.action,
          column("c.id", toVdQualifier(typeName)),
          {
            ...evalOpts,
            physicalType,
            correlated: operation.correlated,
            traversal: operation.traversal,
          },
        );

        const stmt = database.prepare(
          `SELECT c.id FROM temp._verdict_candidates AS c WHERE ${fragment.sql}`,
        );
        stmt.setReadBigInts(true);
        statements.record(stmt.sourceSQL, fragment.parameters);
        const rows = stmt.all(...(fragment.parameters as SQLInputValue[])) as Record<
          string,
          unknown
        >[];
        for (const row of rows) {
          matched.push(decodeSqliteCell(row.id, typeName));
        }
      }
      return {
        kind: "values",
        values: canonicalizeValues(matched),
      };
    }

    case "sql.enumerate": {
      const physicalType = sqliteHostPhysicalType(operation.resourceType);
      const fragment = client.sql.authorizedIds(
        groundValueToTerm(operation.actor),
        operation.action,
        wildcard(toVdQualifier(operation.resourceType)),
        {
          ...evalOpts,
          physicalType,
        },
      );
      if (Symbol.for("verdict.staticEmpty") in fragment) return { kind: "values", values: [] };
      const stmt = database.prepare(fragment.sql);
      stmt.setReadBigInts(true);
      statements.record(stmt.sourceSQL, fragment.parameters);
      const rows = stmt.all(...(fragment.parameters as SQLInputValue[])) as Record<
        string,
        unknown
      >[];
      const domainForType = operation.candidateDomain.filter(
        (candidate) => groundValueType(candidate) === operation.resourceType,
      );
      const matched: GroundValue[] = [];
      for (const row of rows) {
        const decoded = decodeSqliteCell(row[fragment.column], operation.resourceType);
        if (domainContains(domainForType, decoded)) {
          matched.push(decoded);
        }
      }
      return {
        kind: "values",
        values: canonicalizeValues(matched),
      };
    }
  }
}

function sqliteColumnDdl(sqlType: string): string {
  switch (sqlType) {
    case "text":
    case "varchar":
    case "uuid":
    case "timestamptz":
    case "timestamptz:s":
    case "timestamptz:ms":
      return "TEXT";
    case "integer":
    case "bigint":
      return "INTEGER";
    case "boolean":
      return "BOOLEAN";
    default:
      throw new Error(`Unsupported SQLite column sqlType "${sqlType}"`);
  }
}

function sqliteHostPhysicalType(typeName: string): SqlitePhysicalType {
  switch (typeName) {
    case "int":
      return "integer";
    case "bool":
    case "boolean":
      return "boolean";
    default:
      return "text";
  }
}

function encodeSqliteParam(value: GroundValue | null): SQLInputValue {
  if (value === null) return null;
  switch (value.kind) {
    case "identity":
      return value.id;
    case "string":
      return value.value;
    case "bool":
      return value.value ? 1 : 0;
    case "int":
      return BigInt(value.value);
    case "timestamptz":
      return value.iso;
  }
}

function decodeSqliteCell(raw: unknown, typeName: string): GroundValue {
  if (raw === null || raw === undefined) {
    throw new Error(`Unexpected null/undefined SQLite cell for type "${typeName}"`);
  }
  if (typeName === "int") {
    return { kind: "int", value: String(raw) };
  }
  if (typeName === "bool" || typeName === "boolean") {
    const value =
      typeof raw === "boolean"
        ? raw
        : raw === 1 || raw === 1n || raw === "1" || raw === "true" || raw === "t";
    return { kind: "bool", value };
  }
  if (typeName === "string") {
    return { kind: "string", value: String(raw) };
  }
  return { kind: "identity", entityType: typeName, id: String(raw) };
}

function quoteIdent(name: string): string {
  return `"${name.replaceAll('"', '""')}"`;
}
