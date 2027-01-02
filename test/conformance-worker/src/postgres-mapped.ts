import { createSqlGenerator } from "@useverdict/verdict/sqlgen";
import type { SqlGenerator } from "@useverdict/verdict/sqlgen";
import type { GeneratedClient } from "./aot.js";
import { Statements } from "./telemetry.js";
import { output, pairedFragments, pairedResult, proofResult, indexSql } from "./protocol.js";
import type { TargetRequestResult, TargetOperationResult } from "@useverdict/conformance";
import { randomBytes } from "node:crypto";
import pg from "pg";
import { createFactSources, parseAndCompileProgram } from "@useverdict/language";
import type { ProgramFactSource } from "@useverdict/language";
import type { BundleOperation, GroundValue, SemanticBundle } from "@useverdict/oracle";
import { createPostgresBackend } from "@useverdict/postgres";
import { createNodePostgresAdapter } from "@useverdict/postgres/adapters/node-postgres";
import { column, createClient, wildcard } from "@useverdict/verdict";
import type { PostgresPhysicalType } from "@useverdict/verdict";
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
import { resolvePostgresUrl } from "./postgres-1to1.js";
import type { PostgresWorkerOptions } from "./postgres-1to1.js";

type PostgresMappedClient = ReturnType<
  typeof createClient<
    ReturnType<
      ReturnType<
        typeof createPostgresBackend<pg.Client | pg.PoolClient, pg.Client | pg.PoolClient>
      >["evaluator"]["createProgram"]
    >,
    ReturnType<
      typeof createPostgresBackend<pg.Client | pg.PoolClient, pg.Client | pg.PoolClient>
    >["source"],
    Parameters<
      ReturnType<
        typeof createPostgresBackend<pg.Client | pg.PoolClient, pg.Client | pg.PoolClient>
      >["evaluator"]["createProgram"]
    >[1],
    "read-only",
    "authorization" | "general"
  >
>;

/**
 * Persistent Level 2 (`level === "physical-sql"`) PostgreSQL mapped-table conformance worker.
 *
 * Provisions `bundle.physicalTables` inside an isolated `fuzz_ts_<pid>_<rand>` schema using
 * session `search_path`, verifies mapped tables with `client.verifyTables()`, reuses ONE
 * compiled client across `bundle.requests[0..m]`, and executes real `client.sql.isAuthorized` and
 * `client.sql.authorizedIds` SQL fragments on PostgreSQL 18.
 */
export class PostgresMappedWorker {
  readonly schemaName: string;
  private readonly connectionString: string;
  private pgClient: pg.Client | undefined;
  private closed = false;

  constructor(
    options: PostgresWorkerOptions = {},
    private readonly inline = false,
  ) {
    this.connectionString = resolvePostgresUrl(options.postgresUrl);
    const prefix = options.schemaPrefix ?? "fuzz_ts";
    const suffix = randomBytes(4).toString("hex");
    this.schemaName = `${prefix}_${process.pid}_${suffix}`;
  }

  /**
   * Evaluate one Level 2 (`level === "physical-sql"`, `core-mapped-pg`) SemanticBundle against
   * live PostgreSQL physical tables provisioned in this worker's isolated scratch schema.
   */
  async evaluate(
    bundle: SemanticBundle,
    generated?: GeneratedClient,
  ): Promise<TargetRequestResult[]> {
    if (this.closed) {
      throw new Error("PostgresMappedWorker is closed");
    }
    const profile = mappedProfile(bundle);
    const support = isLevel2SupportedByTs(bundle, "postgres-mapped", profile);
    if (!support.supported) {
      throw new Error(`Unsupported Level 2 bundle for postgres-mapped: ${support.reason}`);
    }

    const conn = await this.ensureConnected();
    const quotedSchema = quoteIdent(this.schemaName);

    await conn.query(`DROP SCHEMA IF EXISTS ${quotedSchema} CASCADE`);
    await conn.query(`CREATE SCHEMA ${quotedSchema}`);
    await conn.query(`SET search_path TO ${quotedSchema}`);

    for (const table of bundle.physicalTables) {
      const colDefs = table.columns.map((col) => {
        const ddlType = postgresColumnDdl(col.sqlType);
        return `${quoteIdent(col.name)} ${ddlType}${col.nullable ? "" : " NOT NULL"}`;
      });
      await conn.query(
        `CREATE TABLE ${quotedSchema}.${quoteIdent(table.tableName)} (${colDefs.join(", ")})`,
      );

      for (const sql of indexSql(table, quoteIdent)) await conn.query(sql);
      if (table.rows.length === 0 || table.columns.length === 0) continue;

      const colsSql = table.columns.map((c) => quoteIdent(c.name)).join(", ");
      const params: unknown[] = [];
      const rowPlaceholders: string[] = [];
      for (const row of table.rows) {
        const placeholders = table.columns.map((col) => {
          const cell = Object.hasOwn(row, col.name) ? row[col.name] : null;
          params.push(encodePgPhysicalCell(cell ?? null, col.sqlType));
          return `$${params.length}`;
        });
        rowPlaceholders.push(`(${placeholders.join(", ")})`);
      }
      await conn.query(
        `INSERT INTO ${quotedSchema}.${quoteIdent(table.tableName)} (${colsSql}) VALUES ${rowPlaceholders.join(", ")}`,
        params,
      );
    }

    const compiled = parseAndCompileProgram(bundle.renderedPolicyVd, { profile });
    const explicitSchemaTables = new Set(
      bundle.declarations.tables.filter((t) => t.tableName.includes(".")).map((t) => t.tableName),
    );
    // Clear the default "public" schema on unqualified @table(...) declarations so
    // @useverdict/postgres resolves every relation through the session search_path.
    const sources = createFactSources(compiled, "postgres").map((source) =>
      explicitSchemaTables.has(`${source.schema}.${source.table}`)
        ? source
        : { ...source, schema: "" },
    );

    const client = createClient({
      profile,
      program: bundle.renderedPolicyVd,
      backend: createPostgresBackend({
        adapter: createNodePostgresAdapter(),
        sources,
        useSearchPath: true,
      }),
    });

    await client.verifyTables({ conn });

    const statements = new Statements();
    const observed = statements.observe(conn);
    const generator = this.inline
      ? createSqlGenerator({
          policy: bundle.renderedPolicyVd,
          useSearchPath: true,
          allowWarnings: true,
        })
      : undefined;
    const root = generated?.createVerdict(createNodePostgresAdapter()).withTx(observed);
    const results: TargetRequestResult[] = [];
    for (const request of bundle.requests) {
      const evalOpts = buildEvaluationOptions(request);
      const sdk = root?.bind
        ? root.bind(
            Object.fromEntries(
              Object.entries(request.runtimeBindings).map(([key, value]) => [
                key.replace(/_([a-z0-9])/g, (_, c: string) => c.toUpperCase()),
                encodePgScalarParam(value),
              ]),
            ),
          )
        : root;
      const reqOpts = { ...evalOpts, conn: observed };
      const opResults: TargetRequestResult["operations"] = [];
      for (const operation of request.operations) {
        try {
          const result = sdk
            ? await generated!.execute(sdk, request, operation, observed)
            : await evaluateOperation(
                client,
                observed,
                sources,
                operation,
                evalOpts,
                reqOpts,
                generator,
              );
          opResults.push(output(operation.id, result, await statements.postgres(conn)));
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
  }

  /** Drop the scratch schema and close the PostgreSQL client connection. */
  async close(): Promise<void> {
    if (this.closed) return;
    this.closed = true;
    const conn = this.pgClient;
    this.pgClient = undefined;
    if (!conn) return;
    try {
      await conn.query(`DROP SCHEMA IF EXISTS ${quoteIdent(this.schemaName)} CASCADE`);
    } finally {
      await conn.end();
    }
  }

  private async ensureConnected(): Promise<pg.Client> {
    if (!this.pgClient) {
      const client = new pg.Client({ connectionString: this.connectionString });
      await client.connect();
      this.pgClient = client;
    }
    return this.pgClient;
  }
}

/**
 * Convenience one-shot evaluator for a single Level 2 bundle on `postgres-mapped`.
 * Allocates and drops its own scratch schema.
 */
export async function evaluateWithPostgresMapped(
  bundle: SemanticBundle,
  options?: PostgresWorkerOptions,
): Promise<TargetRequestResult[]> {
  const worker = new PostgresMappedWorker(options);
  try {
    return await worker.evaluate(bundle);
  } finally {
    await worker.close();
  }
}

async function evaluateOperation(
  client: PostgresMappedClient,
  conn: pg.Client,
  sources: readonly ProgramFactSource<"postgres">[],
  operation: BundleOperation,
  evalOpts: ReturnType<typeof buildEvaluationOptions>,
  reqOpts: ReturnType<typeof buildEvaluationOptions> & { conn: pg.Client },
  generator?: SqlGenerator,
): Promise<TargetOperationResult> {
  if (generator && (operation.kind === "sql.exists" || operation.kind === "sql.enumerate")) {
    try {
      return await inlineSql(generator, conn, sources, operation, evalOpts);
    } catch (error) {
      if (
        error instanceof Error &&
        operation.kind === "sql.enumerate" &&
        /mixed PostgreSQL storage/.test(error.message)
      )
        return { kind: "unsupported", reason: "mixed-storage-authorized-ids" };
      if (error instanceof Error && /requires @context relation/.test(error.message))
        return { kind: "unsupported", reason: "context-relation" };
      throw error;
    }
  }
  if (operation.kind === "prove")
    return proofResult(
      await client.prove(
        { name: operation.predicate, terms: operation.terms.map(groundValueToTerm) },
        reqOpts,
      ),
    );
  if (operation.kind === "query") {
    const { query, freeVarNames } = buildEngineQuery(operation);
    const rows = await client.query(query, reqOpts);
    return {
      kind: "tuples",
      tuples: bindingsToTuples(rows, freeVarNames),
    };
  }
  if (!("authorize" in client))
    throw new Error("Authorization operations require the authorization profile");
  switch (operation.kind) {
    case "authorize": {
      const value = await client.authorize(
        groundValueToTerm(operation.actor),
        operation.action,
        groundValueToTerm(operation.resource),
        reqOpts,
      );
      return { kind: "boolean", value };
    }

    case "enumerate": {
      const values = await client.enumerate(
        groundValueToTerm(operation.actor),
        operation.action,
        { type: toVdQualifier(operation.resourceType) },
        reqOpts,
      );
      return {
        kind: "values",
        values: canonicalizeValues([...values].map(termToGroundValue)),
      };
    }

    case "filter": {
      const candidates = operation.candidates.map(groundValueToTerm);
      const allowed = await client.filter(
        groundValueToTerm(operation.actor),
        operation.action,
        candidates,
        reqOpts,
      );
      return {
        kind: "values",
        values: allowed.map(termToGroundValue),
      };
    }

    case "sql.exists": {
      if (operation.pairs) {
        if (!operation.pairs.length) return { kind: "tuples", tuples: [] };
        const physical = (type: string) => postgresHostPhysicalType(type, sources);
        const params: unknown[] = [];
        const values = operation.pairs.map((pair, i) => {
          const slots = pair.map((value) => {
            params.push(encodePgScalarParam(value));
            return `$${params.length}::${physical(groundValueType(value))}`;
          });
          return `(${i},${slots.join(",")})`;
        });
        const { projections, parameters } = pairedFragments(
          client.sql,
          operation,
          evalOpts,
          physical,
          params.length + 1,
        );
        const rows = await conn.query(
          `WITH pairs(pair_index,${quoteIdent(operation.actorColumn!)},${quoteIdent(operation.resourceColumn!)}) AS (VALUES ${values.join(",")}) SELECT a.pair_index, ${projections} FROM pairs a JOIN pairs r USING (pair_index)`,
          [...params, ...parameters],
        );
        return pairedResult(operation, rows.rows);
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
        const physicalType = postgresHostPhysicalType(typeName, sources);
        const valueCast = physicalType === "text" ? '::text COLLATE "C"' : `::${physicalType}`;
        const valueParams = group.map(encodePgScalarParam);
        const valuesSql = valueParams.map((_, idx) => `($${idx + 1}${valueCast})`).join(", ");

        const fragment = client.sql.isAuthorized(
          groundValueToTerm(operation.actor),
          operation.action,
          column("c.id", toVdQualifier(typeName)),
          {
            ...evalOpts,
            physicalType,
            startParameter: valueParams.length + 1,
            correlated: operation.correlated,
            traversal: operation.traversal,
          },
        );

        const queryText = `SELECT c.id FROM (VALUES ${valuesSql}) AS c(id) WHERE ${fragment.sql}`;
        const res = await conn.query(queryText, [...valueParams, ...fragment.parameters]);
        for (const row of res.rows as Record<string, unknown>[]) {
          matched.push(decodePgCell(row.id, typeName));
        }
      }
      return {
        kind: "values",
        values: canonicalizeValues(matched),
      };
    }

    case "sql.enumerate": {
      const physicalType = postgresHostPhysicalType(operation.resourceType, sources);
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
      const res = await conn.query(fragment.sql, [...fragment.parameters]);
      const domainForType = operation.candidateDomain.filter(
        (candidate) => groundValueType(candidate) === operation.resourceType,
      );
      const matched: GroundValue[] = [];
      for (const row of res.rows as Record<string, unknown>[]) {
        const decoded = decodePgCell(row[fragment.column], operation.resourceType);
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

async function inlineSql(
  generator: SqlGenerator,
  conn: pg.Client,
  sources: readonly ProgramFactSource<"postgres">[],
  op: Extract<BundleOperation, { kind: "sql.exists" | "sql.enumerate" }>,
  options: ReturnType<typeof buildEvaluationOptions>,
): Promise<TargetOperationResult> {
  const physical = (type: string) =>
    type === "int" ? "bigint" : postgresHostPhysicalType(type, sources);
  const params: unknown[] = [];
  const boundInputs: string[] = [];
  const bind = (value: GroundValue) => {
    params.push(encodePgScalarParam(value));
    const placeholder = `$${params.length}::${physical(groundValueType(value))}`;
    boundInputs.push(placeholder);
    return placeholder;
  };
  const actorType = groundValueType(op.actor);
  const paired = op.kind === "sql.exists" && op.pairs;
  if (!paired) bind(op.actor);
  const actor = paired
    ? `${actorType}(a.${op.actorColumn}::${physical(actorType)})`
    : `${actorType}($1::${physical(actorType)})`;
  const globals = Object.entries(options.runtimeBindings ?? {})
    .map(([name, term]) => `, ${name} => ${bind(termToGroundValue(term))}`)
    .join("");
  const host = boundInputs.length ? `(VALUES (${boundInputs.join(",")})) AS request_inputs` : "";
  const action = (value: string) => "'" + value.replaceAll("'", "''") + "'";
  if (op.kind === "sql.enumerate") {
    const type = op.resourceType;
    const sql = generator.inlineSql(
      "ids.sql",
      `SELECT ids.value FROM ${host} CROSS JOIN verdict.authorized_ids(${actor}, ${action(op.action)}, ${type}${globals}) AS ids`,
    );
    // The static compiler emits a typed, parameter-free empty projection for
    // an absent action. Its host wrapper has no rows to execute.
    if (
      /^SELECT ids\.value FROM \(VALUES \([^)]+\)\) AS request_inputs CROSS JOIN \(\s*SELECT NULL::[a-z0-9]+ AS "value"\s+WHERE FALSE\s*\) AS ids$/i.test(
        sql,
      )
    )
      return { kind: "values", values: [] };
    const result = await conn.query(sql, params);
    const values = result.rows.map((row) => decodePgCell(Object.values(row)[0], type));
    return {
      kind: "values",
      values: canonicalizeValues(values.filter((v) => domainContains(op.candidateDomain, v))),
    };
  }
  const predicate = (type: string, ref: string, act: string) =>
    `verdict.is_authorized(${actor}, ${action(act)}, ${type}(${paired ? "r" : "c"}.${ref}::${physical(type)})${globals}${op.correlated ? ", correlated => true" : ""})`;
  if (op.pairs) {
    if (!op.pairs.length) return { kind: "tuples", tuples: [] };
    const values = op.pairs.map(([a, r], i) => `(${i},${bind(a)},${bind(r)})`);
    const projections = (op.fragments ?? [op]).map(
      ({ action }, i) =>
        `${predicate(groundValueType(op.pairs![0]![1]), op.resourceColumn!, action)} AS decision_${i}`,
    );
    const sql = generator.inlineSql(
      "pairs.sql",
      `WITH pairs(pair_index,${quoteIdent(op.actorColumn!)},${quoteIdent(op.resourceColumn!)}) AS (VALUES ${values.join(",")}) SELECT a.pair_index,${projections.join(",")} FROM pairs a JOIN pairs r USING (pair_index) ${host ? "CROSS JOIN " + host : ""}`,
    );
    return pairedResult(op, (await conn.query(sql, params)).rows);
  }
  const matched: GroundValue[] = [];
  const prefix = params.length;
  for (const type of new Set(op.candidateDomain.map(groundValueType))) {
    params.length = prefix;
    const group = canonicalizeValues(op.candidateDomain.filter((v) => groundValueType(v) === type));
    const values = group.map((v) => `(${bind(v)})`);
    const sql = generator.inlineSql(
      "exists.sql",
      `SELECT c.id FROM (VALUES ${values.join(",")}) AS c(id) CROSS JOIN ${host} WHERE ${predicate(type, "id", op.action)}`,
    );
    const result = await conn.query(sql, params);
    matched.push(...result.rows.map((row) => decodePgCell(row.id, type)));
  }
  return { kind: "values", values: canonicalizeValues(matched) };
}

function postgresColumnDdl(sqlType: string): string {
  switch (sqlType) {
    case "text":
      return 'text COLLATE "C"';
    case "varchar":
      return 'varchar COLLATE "C"';
    case "uuid":
      return "uuid";
    case "integer":
      return "integer";
    case "bigint":
      return "bigint";
    case "boolean":
      return "boolean";
    case "timestamptz":
    case "timestamptz:s":
    case "timestamptz:ms":
      return "timestamptz";
    default:
      throw new Error(`Unsupported PostgreSQL column sqlType "${sqlType}"`);
  }
}

/**
 * Select the host PostgreSQL physical type matching the mapped `@table` columns for `typeName`.
 * `@useverdict/postgres` requires `options.physicalType` to appear in the mapped column types for
 * that logical type whenever at least one column is mapped (e.g. `"uuid"` for UUID-only entities
 * or `"integer"` for integer-only scalar columns).
 */
function postgresHostPhysicalType(
  typeName: string,
  sources: readonly ProgramFactSource<"postgres">[],
): PostgresPhysicalType {
  const mapped = new Set<PostgresPhysicalType>();
  for (const source of sources) {
    for (const term of source.terms) {
      if (matchesLogicalType(term.type, typeName)) {
        mapped.add(term.physicalType);
      }
    }
  }
  if (mapped.size === 1) {
    return [...mapped][0]!;
  }
  if (mapped.size > 1) {
    if (typeName === "int" && mapped.has("bigint")) return "bigint";
    if (mapped.has("text")) return "text";
    return [...mapped][0]!;
  }
  switch (typeName) {
    case "int":
      return "bigint";
    case "bool":
    case "boolean":
      return "boolean";
    default:
      return "text";
  }
}

function matchesLogicalType(
  termType: ProgramFactSource<"postgres">["terms"][number]["type"],
  typeName: string,
): boolean {
  if (termType.kind === "identity") {
    return termType.type === typeName;
  }
  if (typeName === "int") return termType.valueType === "number";
  if (typeName === "bool" || typeName === "boolean") return termType.valueType === "boolean";
  if (typeName === "string") return termType.valueType === "string";
  return false;
}

function encodePgPhysicalCell(
  value: GroundValue | null,
  sqlType: string,
): string | boolean | Date | null {
  if (value === null) return null;
  switch (value.kind) {
    case "identity":
      return value.id;
    case "string":
      return value.value;
    case "bool":
      return value.value;
    case "int":
      if (sqlType === "timestamptz:s") {
        return new Date(Number(BigInt(value.value) * 1000n)).toISOString();
      }
      if (sqlType === "timestamptz:ms") {
        return new Date(Number(BigInt(value.value))).toISOString();
      }
      return value.value;
    case "timestamptz":
      return value.iso;
  }
}

function encodePgScalarParam(value: GroundValue): string | boolean {
  switch (value.kind) {
    case "identity":
      return value.id;
    case "string":
      return value.value;
    case "int":
      return value.value;
    case "bool":
      return value.value;
    case "timestamptz":
      throw new Error("@useverdict/*@0.3.0 does not support timestamptz values");
  }
}

function decodePgCell(raw: unknown, typeName: string): GroundValue {
  if (raw === null || raw === undefined) {
    throw new Error(`Unexpected null/undefined PostgreSQL cell for type "${typeName}"`);
  }
  if (typeName === "int") {
    return { kind: "int", value: String(raw) };
  }
  if (typeName === "bool" || typeName === "boolean") {
    const value = typeof raw === "boolean" ? raw : raw === "t" || raw === "true" || raw === true;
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
