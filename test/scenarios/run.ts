import { DatabaseSync } from "node:sqlite";
import { isBoundQuery, SqliteSplitFactStore } from "@useverdict/engine";
import type { Bindings, Fact, ProgramDefinition, ProgramRuntime } from "@useverdict/engine";
import {
  createQueryCompiler,
  createSqliteProgramPreparation,
  createSqliteProgramEvaluation,
} from "@useverdict/engine/internal";
import type { ParameterReference, TraceEvidence } from "@useverdict/engine/internal";
import { NodeSqliteAdapter } from "@useverdict/engine/sqlite";
import { parseQuery } from "@useverdict/language";
import { createPostgresBackend } from "@useverdict/postgres";
import { createPostgresCompiler } from "@useverdict/postgres/compile";
import { createSqliteBackend, createSqliteSource } from "@useverdict/sqlite";
import { createSqliteCompiler } from "@useverdict/sqlite/compile";
import { createNodeSqliteAdapter } from "@useverdict/sqlite/node";
import { stringifyValues } from "@useverdict/values";
import { validateGroundEvidence } from "../test-fixtures/src/compiler/ground-evidence.js";
import { observingPostgresAdapter, openPostgresDatabase } from "./postgres-fixture.js";
import { seedSqliteDirect } from "./sqlite-direct-fixture.js";
import type { Statement } from "./sql-target.js";
import { fixtureName, loadFixture, selectFacts } from "./suites.js";
import type {
  Fixture,
  Invocation,
  PostgresFixture,
  SqliteDirectFixture,
  Target,
} from "./suites.js";

export type CapturedStatement = Statement & {
  readonly parameterOrigins?: readonly (ParameterReference<unknown> | string)[];
};
type Session = {
  readonly client: Client;
  readonly executed: Statement[] | undefined;
  readonly compile: (
    query: QueryInput,
    options: CompileOptions,
  ) => readonly CapturedStatement[] | Promise<readonly CapturedStatement[]>;
  readonly close: () => void | Promise<void>;
};

type QueryInput = Invocation["query"];
export type CompileOptions = NonNullable<Invocation["options"]> & { result: Invocation["mode"] };
export type ObservedProof = { result: boolean; evidence: TraceEvidence | null };
type Client = {
  prove(query: QueryInput, options?: Invocation["options"]): Promise<ObservedProof>;
  check(query: QueryInput, options?: Invocation["options"]): Promise<boolean>;
  query(query: QueryInput, options?: Invocation["options"]): Promise<readonly Bindings[]>;
};

/** Open the fixture lazily and share its policy and capabilities between execution and compilation. */
export function createCompilationFixture(
  moduleUrl: string,
  definition: Fixture,
  options: {
    datasets: readonly string[];
  },
) {
  let session: Promise<Session> | undefined;
  let loaded: ReturnType<typeof loadFixture> | undefined;

  function getFixture() {
    return (loaded ??= loadFixture(moduleUrl, definition));
  }

  function getSession() {
    return (session ??= (async () => {
      const fixture = getFixture();
      return openSession(
        fixture.target,
        { key: fixtureName(moduleUrl), rules: fixture.rules },
        selectFacts(fixture, options.datasets),
        fixture,
        [],
      );
    })());
  }

  return {
    sqlCase(caseId: string, trackSql = true) {
      return sqlCase(moduleUrl, definition.target, caseId, trackSql);
    },
    client: {
      async check(query: QueryInput, options?: Invocation["options"]) {
        return (await getSession()).client.check(query, options);
      },
      async query(query: QueryInput, options?: Invocation["options"]) {
        return (await getSession()).client.query(query, options);
      },
      async prove(query: QueryInput, options?: Invocation["options"]) {
        return (await getSession()).client.prove(query, options);
      },
    } satisfies Client,
    validateProof(query: QueryInput, evidence: TraceEvidence | null) {
      if (!evidence) return { kind: "invalid", issues: ["Missing grounded proof witness"] };
      const fixture = getFixture();
      return validateGroundEvidence({
        rules: fixture.rules,
        facts: selectFacts(fixture, options.datasets),
        query: toQuery(query),
        evidence,
        limits: { maxIterations: 100, maxTuples: 1_000 },
      });
    },
    compiler: {
      async compile(query: QueryInput, options: CompileOptions) {
        return (await getSession()).compile(query, options);
      },
    },
    async executedStatements() {
      return (await getSession()).executed?.slice() ?? [];
    },
    async close() {
      if (!session) return;
      const [opened] = await Promise.allSettled([session]);
      if (opened.status === "fulfilled") await opened.value.close();
      session = undefined;
    },
  };
}

/** Identify a test and its SQL snapshot path. */
export function sqlCase(moduleUrl: string, target: Target, caseId: string, trackSql = true) {
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(caseId)) throw new Error(`Invalid SQL case ID: ${caseId}`);
  const suite = fixtureName(moduleUrl);
  const id = `${suite}/${caseId}`;
  return {
    suite,
    case: caseId,
    target,
    trackSql,
    name: `[sql] ${target}/${id}`,
  };
}

/** Canonicalize typed bindings for order-independent comparison. Keep duplicates in bag mode. */
export function normalizeBindings(
  rows: readonly Bindings[],
  multiplicity: "bag" | "set" = "bag",
): readonly string[] {
  const sorted = rows
    .map((row) => stringifyValues(Object.entries(row).sort(([a], [b]) => a.localeCompare(b))))
    .sort();
  return multiplicity === "set" ? [...new Set(sorted)] : sorted;
}

async function openSession(
  target: Target,
  definition: ProgramDefinition,
  facts: Fact[],
  fixture: { program?: string; postgres?: PostgresFixture; sqliteDirect?: SqliteDirectFixture },
  executed: Statement[] | undefined,
): Promise<Session> {
  switch (target) {
    case "sqlite-split":
      return openSqlite(definition, facts, executed);
    case "embedded-postgres":
      return openPostgres(definition, facts, fixture.postgres, executed);
    case "embedded-sqlite":
      return openSqliteDirect(definition, facts, fixture.sqliteDirect, executed);
  }
}

function openSqlite(definition: ProgramDefinition, facts: Fact[], executed?: Statement[]): Session {
  const adapter = new NodeSqliteAdapter();
  try {
    const store = new SqliteSplitFactStore(adapter);
    store.batch(facts, []);
    const capabilities = store.getCapabilities();
    const compiler = createQueryCompiler(
      createSqliteProgramPreparation(definition),
      () => capabilities,
    );
    if (executed) {
      const query = adapter.query.bind(adapter);
      adapter.query = (sql, ...parameters) => {
        executed.push({ sql, parameters });
        return query(sql, ...parameters);
      };
    }
    const evaluator = createSqliteProgramEvaluation(definition, {
      adapter,
      getCapabilities: () => capabilities,
    });
    return {
      compile: (query, options) => compiler.compile(toQuery(query), options).statements,
      client: createClient(evaluator, executed),
      executed,
      close: () => adapter.close(),
    };
  } catch (error) {
    adapter.close();
    throw error;
  }
}

/** Compile and evaluate mapped facts on the same caller-owned SQLite connection. */
function openSqliteDirect(
  definition: ProgramDefinition,
  facts: Fact[],
  fixture: SqliteDirectFixture | undefined,
  executed: Statement[] | undefined,
): Session {
  if (!fixture) throw new Error("Suite requires SQLite Direct mappings");
  const db = new DatabaseSync(":memory:");
  try {
    const native = createNodeSqliteAdapter(db);
    const source = createSqliteSource({
      sources: fixture.sources,
      adapter: native,
    });
    seedSqliteDirect(db, source.sources, facts, fixture.schema);
    if (executed) {
      const query = native.query;
      native.query = (sql, ...parameters) => {
        executed.push({ sql, parameters });
        return query(sql, ...parameters);
      };
    }
    const compiler = createSqliteCompiler(definition, source);
    const evaluator = createSqliteBackend(source).evaluator.createProgram(definition);
    return {
      compile: (query, options) => compiler.compile(toQuery(query), options).statements,
      client: createClient(evaluator, executed),
      executed,
      close: () => db.close(),
    };
  } catch (error) {
    db.close();
    throw error;
  }
}

async function openPostgres(
  definition: ProgramDefinition,
  facts: Fact[],
  postgres: PostgresFixture | undefined,
  executed?: Statement[],
): Promise<Session> {
  if (!postgres) throw new Error("Suite requires PostgreSQL mappings");
  const { sources, schema, contextDeclarations } = postgres;
  const db = await openPostgresDatabase(sources, facts, schema);
  try {
    const complete = { ...definition, contextDeclarations };
    const compiler = createPostgresCompiler(complete, { sources });
    const evaluator = createPostgresBackend({
      sources,
      adapter: observingPostgresAdapter(db, executed),
    }).evaluator.createProgram(complete);
    return {
      compile: (query, options) => compiler.compile(toQuery(query), options).statements,
      client: createClient(evaluator, executed),
      executed,
      close: () => db.close(),
    };
  } catch (error) {
    await db.close();
    throw error;
  }
}

/** Execute an engine query, retaining the statement sequence for the latest call. */
function createClient(
  evaluator:
    | ReturnType<ReturnType<typeof createPostgresBackend>["evaluator"]["createProgram"]>
    | ProgramRuntime,
  executed: Statement[] | undefined,
): Client {
  return {
    async prove(query, options) {
      const parsed = toQuery(query);
      if (!isBoundQuery(parsed)) throw new Error("Proof invocation requires a bound query");
      if (executed) executed.length = 0;
      const proof = await evaluator.prove(parsed, options);
      return { result: proof.result, evidence: proof.evidence?.trace ?? null };
    },
    async check(query, options) {
      const parsed = toQuery(query);
      if (!isBoundQuery(parsed)) throw new Error("Check invocation requires a bound query");
      if (executed) executed.length = 0;
      return evaluator.check(parsed, options);
    },
    async query(query, options) {
      if (executed) executed.length = 0;
      return evaluator.query(toQuery(query), options);
    },
  };
}

function toQuery(query: QueryInput) {
  return typeof query === "string" ? parseQuery(query) : query;
}
