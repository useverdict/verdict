import { execFileSync } from "node:child_process";
import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import ts from "typescript";
import { afterEach, describe, expect, it, vi } from "vitest";
import { commandRegistry } from "../command-registry.js";
import { runCli } from "../command-runner.js";
import { generate } from "../sdk/generate.js";
import type { SqlGenModule } from "../sdk/sql-target.js";

vi.setConfig({ testTimeout: 60000 });

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = resolve(HERE, "../../../..");
const VERDICT_AOT_MJS = resolve(REPO_ROOT, "packages/verdict/dist/aot.mjs");
const VERDICT_AOT_DTS = resolve(REPO_ROOT, "packages/verdict/dist/aot.d.mts");
const POSTGRES_PKG_JSON = resolve(REPO_ROOT, "packages/postgres/package.json");
const POSTGRES_NODE_MODULES = resolve(REPO_ROOT, "packages/postgres/node_modules");
const postgresRequire = createRequire(POSTGRES_PKG_JSON);

afterEach(() => {
  vi.restoreAllMocks();
  process.exitCode = 0;
});

async function runGenerateCli(args: string[]) {
  const stderr: string[] = [];
  const errSpy = vi.spyOn(console, "error").mockImplementation((msg) => stderr.push(String(msg)));
  const logSpy = vi.spyOn(console, "log").mockImplementation(() => {});
  process.exitCode = 0;
  try {
    await runCli(["generate", ...args], commandRegistry, "test");
    return { exitCode: process.exitCode ?? 0, stderr: stderr.join("\n") };
  } finally {
    errSpy.mockRestore();
    logSpy.mockRestore();
  }
}

/** Transpiles generated `.gen.ts` files in `dir` to runnable `.gen.mjs` files pointing at local `@useverdict/verdict/aot`. */
async function loadGeneratedModule(dir: string, entry: "verdict" | "fake") {
  const aotUrl = pathToFileURL(VERDICT_AOT_MJS).href;
  const files = ["templates.gen.ts", "verdict.gen.ts"];
  if (entry === "fake") files.push("fake.gen.ts");
  for (const name of files) {
    const src = await readFile(join(dir, name), "utf8");
    const rewritten = src
      .replaceAll('"@useverdict/verdict/aot"', JSON.stringify(aotUrl))
      .replaceAll('"./templates.gen.js"', '"./templates.gen.mjs"')
      .replaceAll('"./verdict.gen.js"', '"./verdict.gen.mjs"');
    const js = ts.transpileModule(rewritten, {
      compilerOptions: {
        target: ts.ScriptTarget.ES2022,
        module: ts.ModuleKind.ESNext,
      },
    }).outputText;
    await writeFile(join(dir, name.replace(/\.ts$/, ".mjs")), js, "utf8");
  }
  return import(pathToFileURL(join(dir, `${entry}.gen.mjs`)).href + `?t=${Date.now()}`);
}

/** Runs real `tsc --noEmit --strict` on generated files plus an optional consumer check file. */
async function typecheckGeneratedDir(dir: string, consumerCode?: string) {
  if (consumerCode) {
    await writeFile(join(dir, "consumer.ts"), consumerCode, "utf8");
  }
  const tsconfig = {
    compilerOptions: {
      target: "es2022",
      module: "nodenext",
      moduleResolution: "nodenext",
      strict: true,
      noEmit: true,
      skipLibCheck: true,
      baseUrl: ".",
      paths: {
        "@useverdict/verdict/aot": [VERDICT_AOT_DTS],
        "@useverdict/postgres": [resolve(REPO_ROOT, "packages/postgres/dist/index.d.mts")],
        "@useverdict/postgres/adapters": [
          resolve(REPO_ROOT, "packages/postgres/dist/adapters.d.mts"),
        ],
        "@useverdict/postgres/adapters/node-postgres": [
          resolve(REPO_ROOT, "packages/postgres/dist/adapters-node-postgres.d.mts"),
        ],
        "@useverdict/postgres/drizzle": [
          resolve(REPO_ROOT, "packages/postgres/dist/drizzle.d.mts"),
        ],
        "@useverdict/postgres/kysely": [resolve(REPO_ROOT, "packages/postgres/dist/kysely.d.mts")],
        "@useverdict/postgres/prisma": [resolve(REPO_ROOT, "packages/postgres/dist/prisma.d.mts")],
        "drizzle-orm": [resolve(POSTGRES_NODE_MODULES, "drizzle-orm/index.d.ts")],
        "drizzle-orm/*": [resolve(POSTGRES_NODE_MODULES, "drizzle-orm/*")],
        kysely: [resolve(POSTGRES_NODE_MODULES, "kysely/dist/index.d.ts")],
      },
    },
    include: ["./*.ts"],
  };
  const tsconfigPath = join(dir, "tsconfig.json");
  await writeFile(tsconfigPath, JSON.stringify(tsconfig, null, 2), "utf8");
  try {
    execFileSync("pnpm", ["exec", "tsc", "-p", tsconfigPath], {
      cwd: REPO_ROOT,
      stdio: "pipe",
      encoding: "utf8",
    });
  } catch (error) {
    const err = error as { stdout?: string; stderr?: string; message: string };
    throw new Error(`tsc failed:\n${err.stdout ?? ""}\n${err.stderr ?? ""}`, { cause: error });
  }
}

describe("verdict generate unified CLI and TypeScript AOT codegen", () => {
  it("generates polymorphic + bindings + context + queries TS AOT client, passes tsc --strict, and executes on PGlite with raw, Drizzle, and Kysely adapters", async () => {
    const dir = await mkdtemp(join(tmpdir(), "verdict-aot-e2e-"));
    const policyPath = join(dir, "policy.vd");
    const configPath = join(dir, "verdict.gen.yaml");
    const outDir = join(dir, "generated");

    try {
      await writeFile(
        policyPath,
        `
@profile("authorization")
@database("postgres")

declare $org_id: Organization;
declare $min_level: int;

@context declare superadmin(User);
@context declare blocked_doc(Document);

@table("documents", id: "text", org_id: "text", owner_id: "text")
declare doc_owner(Document, Organization, User);

@table("documents", id: "text", level: "bigint")
declare doc_level(Document, int);

@table("service_grants", service_id: "text", doc_id: "text")
declare service_grant(ServiceAccount, Document);

allow(user: User, "read", doc: Document) if doc_owner(doc, $org_id, user) and not blocked_doc(doc);
allow(user: User, "delete", doc: Document) if doc_owner(doc, $org_id, user);
allow(svc: ServiceAccount, "read", doc: Document) if service_grant(svc, doc) and doc_owner(doc, $org_id, _u);
allow(user: User, "read", doc: Document) if superadmin(user) and doc_owner(doc, $org_id, _u);

high_level_doc(doc: Document, lvl: int) if doc_owner(doc, $org_id, _u) and doc_level(doc, lvl) and lvl >= $min_level;
owns_doc(user: User, doc: Document) if doc_owner(doc, $org_id, user);
`,
        "utf8",
      );

      await writeFile(
        configPath,
        `
version: 1
policy: ./policy.vd
authorize:
  Document:
    actions: "*"
    operations:
      - authorize
      - enforce
      - enumerate
      - filter
      - sql.is_authorized
      - sql.authorized_ids
queries:
  - name: HighLevelDocs
    query: "high_level_doc(doc: Document, lvl: int)"
    inputs: []
    mode: query
  - name: OwnsDoc
    query: "owns_doc(user: User, doc: Document)"
    inputs: [user, doc]
    mode: check
catalog: ./catalog.json
typescript:
  out: ./generated
  id_types: raw
  integer_mode: bigint
  emit_test_fake: true
  sql_comments: true
`,
        "utf8",
      );

      const res = await runGenerateCli(["--config", configPath]);
      expect(res.exitCode, res.stderr).toBe(0);

      // Verify generated files exist and fake.gen.ts is NOT re-exported from verdict.gen.ts
      const verdictSrc = await readFile(join(outDir, "verdict.gen.ts"), "utf8");
      const templatesSrc = await readFile(join(outDir, "templates.gen.ts"), "utf8");
      const fakeSrc = await readFile(join(outDir, "fake.gen.ts"), "utf8");
      const sqlDirEntries = (await readdir(join(outDir, "sql"))).sort();

      expect(verdictSrc).not.toContain("fake.gen");
      expect(verdictSrc).toContain("export interface DocumentActorMap");
      expect(verdictSrc).toContain("export function User(");
      expect(verdictSrc).toContain("export function ServiceAccount(");
      expect(verdictSrc).toContain("export function createVerdictSql");
      expect(templatesSrc).toContain("export const SQL_FRAGMENTS");
      expect(templatesSrc).toContain("export const TABLES");
      expect(fakeSrc).toContain("export function createFakeVerdict");
      expect(sqlDirEntries.some((name) => name.endsWith("_enumerate.gen.sql"))).toBe(true);
      expect(sqlDirEntries.some((name) => name.endsWith("_authorized_ids.gen.sql"))).toBe(true);
      expect(sqlDirEntries.every((name) => name.endsWith(".gen.sql"))).toBe(true);

      // Verify --check passes cleanly
      const checkOk = await runGenerateCli(["--config", configPath, "--check"]);
      expect(checkOk.exitCode, checkOk.stderr).toBe(0);

      // Strict TypeScript typechecking with ORM adapters (Drizzle, Kysely, Prisma, node-postgres)
      await typecheckGeneratedDir(
        outDir,
        `
import type { SQL } from "drizzle-orm";
import type { PgDatabase, PgQueryResultHKT, PgTransaction } from "drizzle-orm/pg-core";
import type { Expression, Kysely, RawBuilder, SqlBool, Transaction } from "kysely";
import { verdictDrizzle, drizzleSqlFormatter } from "@useverdict/postgres/drizzle";
import { verdictKysely, kyselySqlFormatter } from "@useverdict/postgres/kysely";
import { verdictPrisma } from "@useverdict/postgres/prisma";
import type { PrismaConnection, PrismaSqlTag, PrismaTransaction } from "@useverdict/postgres/prisma";
import { createNodePostgresAdapter } from "@useverdict/postgres/adapters/node-postgres";
import type { SqlFragment } from "@useverdict/verdict/aot";
import { createVerdict, createVerdictSql, User, ServiceAccount } from "./verdict.gen.js";
import { createFakeVerdict, allowDocument, denyDocument, onDocumentAuthorize, onDocumentEnumerate } from "./fake.gen.js";

// 1. Drizzle adapter inference
declare const drizzleDb: PgDatabase<PgQueryResultHKT, Record<string, never>, Record<string, never>>;
declare const drizzleTx: PgTransaction<PgQueryResultHKT, Record<string, never>, Record<string, never>>;
const dRoot = createVerdict(verdictDrizzle(drizzleDb));
const dClient = dRoot.withTx(drizzleTx).bind({ orgId: "org1" });
const dExists: SQL<boolean> = dClient.document.sql.isAuthorized(User("alice"), "read", "d.id");
const dEnum: SQL = dClient.document.sql.authorizedIds(ServiceAccount("bot"), "read");
void dExists;
void dEnum;

// 2. Kysely adapter inference
interface DbSchema { documents: { id: string } }
declare const kyselyDb: Kysely<DbSchema>;
declare const kyselyTx: Transaction<DbSchema>;
const kClient = createVerdict(verdictKysely(kyselyDb)).withTx(kyselyTx).bind({ orgId: "org1" });
const kExists: Expression<SqlBool> = kClient.document.sql.isAuthorized(User("alice"), "delete", "documents.id");
const kEnum: RawBuilder<unknown> = kClient.document.sql.authorizedIds(User("alice"), "read");
void kExists;
void kEnum;

// 3. Prisma adapter inference
interface CustomPrismaSql { readonly brand: "prisma"; readonly strings: readonly string[]; readonly values: readonly unknown[] }
declare const prismaClient: PrismaConnection<PrismaTransaction>;
declare const prismaSqlTag: PrismaSqlTag<CustomPrismaSql>;
const pClient = createVerdict(verdictPrisma(prismaClient, prismaSqlTag)).bind({ orgId: "org1" });
const pExists: CustomPrismaSql = pClient.document.sql.isAuthorized(User("alice"), "read", "d.id");
void pExists;

// 4. Raw node-postgres adapter inference
const rawClient = createVerdict(createNodePostgresAdapter()).bind({ orgId: "org1" });
const rawExists: SqlFragment = rawClient.document.sql.isAuthorized(User("alice"), "read", "d.id");
const rawEnum: SqlFragment = rawClient.document.sql.authorizedIds(User("alice"), "read");
const idsDefault: Promise<string[]> = rawClient.document.enumerate(User("alice"), "read");
const idsTrunc: Promise<{ readonly ids: string[]; readonly truncated: boolean }> =
  rawClient.document.enumerate(User("alice"), "read", { limit: 10, overflow: "truncate" });
const bigRows: Promise<readonly { readonly doc: string; readonly lvl: bigint }[]> =
  rawClient.highLevelDocs(5n);
void rawExists;
void rawEnum;
void idsDefault;
void idsTrunc;
void bigRows;

// 5. Connectionless createVerdictSql
const connlessRaw: SqlFragment = createVerdictSql().bind({ orgId: "org1" }).document.sql.isAuthorized(User("alice"), "read", "d.id");
const connlessDrizzle: SQL<boolean> = createVerdictSql(drizzleSqlFormatter).bind({ orgId: "org1" }).document.sql.isAuthorized(User("alice"), "read", "d.id");
const connlessKysely: Expression<SqlBool> = createVerdictSql(kyselySqlFormatter).bind({ orgId: "org1" }).document.sql.isAuthorized(User("alice"), "read", "d.id");
void connlessRaw;
void connlessDrizzle;
void connlessKysely;

// 6. Fake client
const fake = createFakeVerdict(
  allowDocument(User("alice"), "read", "doc1"),
  denyDocument(User("alice"), "delete", "doc1"),
  onDocumentAuthorize(() => true),
  onDocumentEnumerate(() => ["doc1"]),
);
void fake.bind({ orgId: "org1" });
`,
      );

      // Execute generated client against PGlite!
      const { PGlite } = postgresRequire(
        "@electric-sql/pglite",
      ) as typeof import("@electric-sql/pglite");
      const { drizzle } = postgresRequire("drizzle-orm/pglite") as {
        drizzle: (client: unknown) => unknown;
      };
      const { sql: drizzleSql } = postgresRequire("drizzle-orm") as {
        sql: typeof import("drizzle-orm").sql;
      };
      const {
        Kysely,
        PostgresAdapter: KyselyPgAdapter,
        PostgresIntrospector,
        PostgresQueryCompiler,
        sql: kyselySql,
      } = postgresRequire("kysely") as typeof import("kysely");
      const { verdictDrizzle } = await import(
        pathToFileURL(resolve(REPO_ROOT, "packages/postgres/dist/drizzle.mjs")).href
      );
      const { verdictKysely } = await import(
        pathToFileURL(resolve(REPO_ROOT, "packages/postgres/dist/kysely.mjs")).href
      );
      const { AuthorizationDeniedError } = await import(pathToFileURL(VERDICT_AOT_MJS).href);

      const generatedMod = await loadGeneratedModule(outDir, "verdict");
      const fakeMod = await loadGeneratedModule(outDir, "fake");

      const pg = new PGlite();
      try {
        await pg.exec(`
          CREATE TABLE documents (id text PRIMARY KEY, org_id text NOT NULL, owner_id text NOT NULL, level bigint NOT NULL);
          CREATE TABLE service_grants (service_id text NOT NULL, doc_id text NOT NULL);
          INSERT INTO documents VALUES
            ('doc1', 'org1', 'alice', 10),
            ('doc2', 'org1', 'bob', 20),
            ('doc3', 'org1', 'alice', 3),
            ('doc4', 'org2', 'alice', 50);
          INSERT INTO service_grants VALUES ('svc1', 'doc2');
        `);

        // 1. Raw adapter
        const rawAdapter = {
          async withConnection(
            _selection: unknown,
            op: (ctx: { executor: unknown; transaction: boolean }) => Promise<unknown>,
          ) {
            return op({
              executor: {
                connection: "dedicated",
                query: (text: string, values: unknown[]) => pg.query(text, values),
              },
              transaction: false,
            });
          },
          async transaction(
            _selection: unknown,
            op: (ctx: { sql: unknown; tx: unknown }) => Promise<unknown>,
          ) {
            const exec = {
              connection: "dedicated",
              query: (text: string, values: unknown[]) => pg.query(text, values),
            };
            await pg.query("BEGIN");
            try {
              const out = await op({ sql: exec, tx: exec });
              await pg.query("COMMIT");
              return out;
            } catch (e) {
              await pg.query("ROLLBACK");
              throw e;
            }
          },
        };

        const root = generatedMod.createVerdict(rawAdapter);
        await root.verifyTables();
        const client = root.bind({ orgId: "org1" });

        // Polymorphic authorize
        expect(await client.document.authorize(generatedMod.User("alice"), "read", "doc1")).toBe(
          true,
        );
        expect(await client.document.authorize(generatedMod.User("alice"), "read", "doc2")).toBe(
          false,
        );
        expect(await client.document.authorize(generatedMod.User("alice"), "read", "doc4")).toBe(
          false,
        );
        expect(
          await client.document.authorize(generatedMod.ServiceAccount("svc1"), "read", "doc2"),
        ).toBe(true);
        // @context options
        expect(
          await client.document.authorize(generatedMod.User("alice"), "read", "doc1", {
            blockedDoc: ["doc1"],
          }),
        ).toBe(false);
        expect(
          await client.document.authorize(generatedMod.User("alice"), "read", "doc2", {
            superadmin: ["alice"],
          }),
        ).toBe(true);

        // enforce
        await expect(
          client.document.enforce(generatedMod.User("alice"), "read", "doc1"),
        ).resolves.toBeUndefined();
        await expect(
          client.document.enforce(generatedMod.User("alice"), "read", "doc2"),
        ).rejects.toBeInstanceOf(AuthorizationDeniedError);

        // enumerate default + truncate
        expect(
          (await client.document.enumerate(generatedMod.User("alice"), "read")).sort(),
        ).toEqual(["doc1", "doc3"]);
        const truncated = await client.document.enumerate(generatedMod.User("alice"), "read", {
          limit: 1,
          overflow: "truncate",
        });
        expect(truncated.ids).toHaveLength(1);
        expect(truncated.truncated).toBe(true);

        // filterIds & filter<T>
        expect(
          await client.document.filterIds(generatedMod.User("alice"), "read", [
            "doc2",
            "doc3",
            "doc1",
            "doc3",
          ]),
        ).toEqual(["doc3", "doc1", "doc3"]);
        const filteredObjs = await client.document.filter(
          generatedMod.User("alice"),
          "read",
          [
            { id: "doc1", title: "A" },
            { id: "doc2", title: "B" },
          ],
          (d: { id: string }) => d.id,
        );
        expect(filteredObjs).toEqual([{ id: "doc1", title: "A" }]);

        // Custom queries (bigint mode + check mode)
        expect(await client.ownsDoc("alice", "doc1")).toBe(true);
        expect(await client.ownsDoc("bob", "doc1")).toBe(false);
        const high = await client.highLevelDocs(10n);
        expect(
          high.sort((a: { doc: string }, b: { doc: string }) => a.doc.localeCompare(b.doc)),
        ).toEqual([
          { doc: "doc1", lvl: 10n },
          { doc: "doc2", lvl: 20n },
        ]);

        // Raw sql.isAuthorized (semi-join + correlated) and sql.authorizedIds
        const semiFrag = client.document.sql.isAuthorized(
          generatedMod.User("alice"),
          "read",
          "d.id",
        );
        const semiRows = await pg.query<{ id: string }>(
          `SELECT d.id FROM documents d WHERE ${semiFrag.sql} ORDER BY d.id`,
          [...semiFrag.parameters],
        );
        expect(semiRows.rows.map((r) => r.id)).toEqual(["doc1", "doc3"]);

        const corrFrag = client.document.sql.isAuthorized(
          generatedMod.User("alice"),
          "read",
          "d.id",
          {
            correlated: true,
          },
        );
        const corrRows = await pg.query<{ id: string }>(
          `SELECT d.id FROM documents d WHERE ${corrFrag.sql} ORDER BY d.id`,
          [...corrFrag.parameters],
        );
        expect(corrRows.rows.map((r) => r.id)).toEqual(["doc1", "doc3"]);

        const enumFrag = client.document.sql.authorizedIds(
          generatedMod.ServiceAccount("svc1"),
          "read",
        );
        const enumRows = await pg.query<{ value: string }>(enumFrag.sql, [...enumFrag.parameters]);
        expect(enumRows.rows.map((r) => r.value)).toEqual(["doc2"]);

        // 2. Drizzle adapter end-to-end on PGlite
        const drizzleDb = drizzle(pg) as {
          execute: (q: unknown) => Promise<{ rows: { id: string }[] }>;
        };
        const drizzleAuth = generatedMod
          .createVerdict(verdictDrizzle(drizzleDb))
          .bind({ orgId: "org1" });
        expect(
          await drizzleAuth.document.authorize(generatedMod.User("alice"), "read", "doc1"),
        ).toBe(true);
        const drizzlePred = drizzleAuth.document.sql.isAuthorized(
          generatedMod.User("alice"),
          "read",
          "d.id",
        );
        const drizzleRows = await drizzleDb.execute(
          drizzleSql`SELECT d.id FROM documents d WHERE ${drizzlePred} ORDER BY d.id`,
        );
        expect(drizzleRows.rows.map((r) => r.id)).toEqual(["doc1", "doc3"]);

        // 3. Kysely adapter end-to-end on PGlite
        const kyselyDb = new Kysely<{ documents: { id: string } }>({
          dialect: {
            createAdapter: () => new KyselyPgAdapter(),
            createIntrospector: (db) => new PostgresIntrospector(db),
            createQueryCompiler: () => new PostgresQueryCompiler(),
            createDriver: () => ({
              init: async () => {},
              acquireConnection: async () => ({
                executeQuery: async (compiled) => {
                  const r = await pg.query(compiled.sql, [...compiled.parameters]);
                  return { rows: r.rows as never[] };
                },
                streamQuery: async function* () {},
              }),
              beginTransaction: async (conn) => {
                await conn.executeQuery({ sql: "BEGIN", parameters: [], query: {} as never });
              },
              commitTransaction: async (conn) => {
                await conn.executeQuery({ sql: "COMMIT", parameters: [], query: {} as never });
              },
              rollbackTransaction: async (conn) => {
                await conn.executeQuery({ sql: "ROLLBACK", parameters: [], query: {} as never });
              },
              releaseConnection: async () => {},
              destroy: async () => {},
            }),
          },
        });
        const kyselyAuth = generatedMod
          .createVerdict(verdictKysely(kyselyDb))
          .bind({ orgId: "org1" });
        expect(
          await kyselyAuth.document.authorize(generatedMod.User("alice"), "read", "doc1"),
        ).toBe(true);
        const kyselyPred = kyselyAuth.document.sql.isAuthorized(
          generatedMod.User("alice"),
          "read",
          "documents.id",
        );
        const kyselyRows = await kyselyDb
          .selectFrom("documents")
          .select("id")
          .where(kyselyPred)
          .orderBy("id")
          .execute();
        expect(kyselyRows.map((r) => r.id)).toEqual(["doc1", "doc3"]);
        void kyselySql;

        // 4. Fake client execution and recording
        const fakeRoot = fakeMod.createFakeVerdict(
          fakeMod.allowDocument(generatedMod.User("alice"), "read", "doc1"),
          fakeMod.denyDocument(generatedMod.User("alice"), "delete", "doc1"),
        );
        const fakeClient = fakeRoot.withTx("tx-1").bind({ orgId: "org1" });
        expect(
          await fakeClient.document.authorize(generatedMod.User("alice"), "read", "doc1"),
        ).toBe(true);
        expect(
          await fakeClient.document.authorize(generatedMod.User("alice"), "delete", "doc1"),
        ).toBe(false);
        expect(fakeClient.recorded).toEqual([
          { kind: "withTx", value: "tx-1" },
          { kind: "bind", value: { orgId: "org1" } },
        ]);
      } finally {
        await pg.close();
      }

      // Toggle emit_test_fake to false -> verify --check detects stale fake.gen.ts and generate deletes it!
      await writeFile(
        configPath,
        (await readFile(configPath, "utf8")).replace(
          "emit_test_fake: true",
          "emit_test_fake: false",
        ),
        "utf8",
      );
      const staleCheck = await runGenerateCli(["--config", configPath, "--check"]);
      expect(staleCheck.exitCode).toBe(1);
      const cleaned = await runGenerateCli(["--config", configPath]);
      expect(cleaned.exitCode, cleaned.stderr).toBe(0);
      await expect(readFile(join(outDir, "fake.gen.ts"), "utf8")).rejects.toMatchObject({
        code: "ENOENT",
      });
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it("supports single-actor branded IDs, number/adaptive integer modes, multi-target typescript, and rejects duplicate output paths", async () => {
    const dir = await mkdtemp(join(tmpdir(), "verdict-aot-branded-"));
    const policyPath = join(dir, "policy.vd");
    const configPath = join(dir, "verdict.gen.yaml");
    try {
      await writeFile(
        policyPath,
        `
@profile("authorization")
@database("postgres")
@table("items", id: "text", owner_id: "text", score: "bigint")
declare item_row(Item, User, int);
allow(u: User, "read", item: Item) if item_row(item, u, _s);
item_score(item: Item, s: int) if item_row(item, _u, s);
`,
        "utf8",
      );
      await writeFile(
        configPath,
        `
version: 1
policy: ./policy.vd
authorize:
  Item:
    actions: [read]
    operations: [authorize, enumerate]
queries:
  - name: ItemScore
    query: "item_score(item: Item, s: int)"
    inputs: [item]
    mode: query
typescript:
  - out: ./out-number
    id_types: branded
    integer_mode: number
    sql_variants: shared
  - out: ./out-adaptive
    id_types: raw
    integer_mode: adaptive
`,
        "utf8",
      );

      const res = await runGenerateCli(["--config", configPath]);
      expect(res.exitCode, res.stderr).toBe(0);

      const brandedSrc = await readFile(join(dir, "out-number/verdict.gen.ts"), "utf8");
      expect(brandedSrc).toContain("declare const ItemIdBrand: unique symbol;");
      expect(brandedSrc).toContain('const INTEGER_MODE = "number" as const;');
      const adaptiveSrc = await readFile(join(dir, "out-adaptive/verdict.gen.ts"), "utf8");
      expect(adaptiveSrc).toContain('const INTEGER_MODE = "adaptive" as const;');

      await typecheckGeneratedDir(
        join(dir, "out-number"),
        `
import { createNodePostgresAdapter } from "@useverdict/postgres/adapters/node-postgres";
import { createVerdict } from "./verdict.gen.js";
import type { ItemId, UserId } from "./verdict.gen.js";
const client = createVerdict(createNodePostgresAdapter());
const u = "u1" as UserId;
const item = "i1" as ItemId;
const ok: Promise<boolean> = client.item.authorize(u, "read", item);
const scores: Promise<number[]> = client.itemScore(item);
// @ts-expect-error branded UserId cannot be passed where ItemId is expected
void client.item.authorize(u, "read", u);
void ok;
void scores;
`,
      );

      await typecheckGeneratedDir(
        join(dir, "out-adaptive"),
        `
import { createNodePostgresAdapter } from "@useverdict/postgres/adapters/node-postgres";
import { createVerdict } from "./verdict.gen.js";
const client = createVerdict(createNodePostgresAdapter());
const scores: Promise<(number | bigint)[]> = client.itemScore("i1");
void scores;
`,
      );

      // Duplicate resolved output paths must fail
      const dupConfig = join(dir, "dup.yaml");
      await writeFile(
        dupConfig,
        `
version: 1
policy: ./policy.vd
authorize:
  Item:
    actions: [read]
    operations: [authorize]
typescript:
  - out: ./same
  - out: ./sub/../same
`,
        "utf8",
      );
      const dupRes = await runGenerateCli(["--config", dupConfig]);
      expect(dupRes.exitCode).toBe(1);
      expect(dupRes.stderr).toContain("Duplicate TypeScript output directory");
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it("enforces catalog non-catalog overwrite protection, --target/--skip scoping, sql target loader, and go delegation", async () => {
    const dir = await mkdtemp(join(tmpdir(), "verdict-aot-targets-"));
    const policyPath = join(dir, "policy.vd");
    const configPath = join(dir, "verdict.gen.yaml");
    const catPath = join(dir, "catalog.json");
    const sqlSrcPath = join(dir, "queries/list.sql");
    try {
      await writeFile(
        policyPath,
        `@database("postgres") @table("docs", id: "text") declare doc(Document);`,
        "utf8",
      );
      await writeFile(
        configPath,
        `
version: 1
policy: ./policy.vd
catalog: ./catalog.json
sql:
  inline:
    - src: ./queries/*.sql
      out: ./generated-sql
  lint:
    unparenthesized-or-guard: error
go:
  out: ./go-out
`,
        "utf8",
      );
      await writeFile(catPath, '{"not": "a catalog"}\n', "utf8");

      // Refuses to overwrite non-catalog JSON
      await expect(generate({ configPath, targets: ["catalog"] })).rejects.toThrow(
        /refusing to overwrite non-catalog JSON file/,
      );

      // Remove non-catalog JSON and generate catalog only
      await rm(catPath);
      await generate({ configPath, targets: ["catalog"] });
      expect(JSON.parse(await readFile(catPath, "utf8"))).toHaveLength(1);

      // SQL target with injected SqlGenModule + stale cleanup
      const { mkdir } = await import("node:fs/promises");
      await mkdir(join(dir, "queries"), { recursive: true });
      await writeFile(
        sqlSrcPath,
        "SELECT id FROM docs WHERE verdict.is_authorized(User($1), 'read', id);\n",
        "utf8",
      );
      const warnings: string[] = [];
      const mockSqlGen: SqlGenModule = {
        createSqlGenerator(opts) {
          if (opts.allowWarnings && opts.onWarning) opts.onWarning("mock lint warning");
          return {
            inlineSql(_filename, text) {
              return text.replace("verdict.is_authorized(User($1), 'read', id)", "TRUE");
            },
          };
        },
      };
      await generate({
        configPath,
        targets: ["sql"],
        allowWarnings: true,
        onWarning: (w) => warnings.push(String(w)),
        sqlGenModule: mockSqlGen,
      });
      expect(warnings).toEqual(["mock lint warning"]);
      const inlined = await readFile(join(dir, "generated-sql/list.gen.sql"), "utf8");
      expect(inlined).toContain("-- Code generated by verdict. DO NOT EDIT.");
      expect(inlined).toContain("-- Verdict config:");
      expect(inlined).toContain("WHERE TRUE;");

      // Remove source template -> stale .gen.sql gets cleaned up!
      await rm(sqlSrcPath);
      await generate({ configPath, targets: ["sql"], sqlGenModule: mockSqlGen });
      await expect(readFile(join(dir, "generated-sql/list.gen.sql"), "utf8")).rejects.toMatchObject(
        {
          code: "ENOENT",
        },
      );

      // Go delegation forwards --target go --config <abs> --check --allow-warnings
      const seenGoArgs: string[][] = [];
      await generate({
        configPath,
        targets: ["go"],
        check: true,
        allowWarnings: true,
        goRunner(args) {
          seenGoArgs.push([...args]);
          return { status: 0, stdout: "", stderr: "" };
        },
      });
      expect(seenGoArgs).toEqual([
        [
          "tool",
          "verdict-gen",
          "--target",
          "go",
          "--config",
          configPath,
          "--check",
          "--allow-warnings",
        ],
      ]);

      // Go ENOENT produces actionable --skip go message
      await expect(
        generate({
          configPath,
          targets: ["go"],
          goRunner() {
            const err = new Error("spawn go ENOENT") as NodeJS.ErrnoException;
            err.code = "ENOENT";
            return { status: null, stdout: "", stderr: "", error: err };
          },
        }),
      ).rejects.toThrow(/--skip go/);

      // CLI --target and --skip mutually exclusive + repeatable flags
      const both = await runGenerateCli([
        "--config",
        configPath,
        "--target",
        "catalog",
        "--skip",
        "go",
      ]);
      expect(both.exitCode).toBe(1);
      expect(both.stderr).toContain("mutually exclusive");

      const repeatedSkip = await runGenerateCli([
        "--config",
        configPath,
        "--skip",
        "go",
        "--skip",
        "sql",
        "--check",
      ]);
      expect(repeatedSkip.exitCode, repeatedSkip.stderr).toBe(0);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it("generates catalog, typescript, and sql from one unified config with lint error/warning flows and executes the expanded SQL on PGlite", async () => {
    const dir = await mkdtemp(join(tmpdir(), "verdict-aot-unified-"));
    const policyPath = join(dir, "policy.vd");
    const configPath = join(dir, "verdict.gen.yaml");
    const queryPath = join(dir, "queries/readable.sql");
    const writeConfig = (lintYaml: string) =>
      writeFile(
        configPath,
        `
version: 1
policy: ./policy.vd
authorize:
  Document:
    actions: [read]
    operations: [authorize]
catalog: ./catalog.json
typescript:
  out: ./generated
sql:
  inline:
    - src: ./queries/*.sql
      out: ./generated-sql
  lint:
    unparenthesized-or-guard: ${lintYaml}
`,
        "utf8",
      );
    try {
      await writeFile(
        policyPath,
        `
@profile("authorization")
@database("postgres")
@table("docs", id: "text", owner_id: "text")
declare doc_owner(Document, User);
allow(user: User, "read", doc: Document) if doc_owner(doc, user);
`,
        "utf8",
      );
      await mkdir(join(dir, "queries"), { recursive: true });
      await writeConfig("error");

      // 1. Error-severity lint fails generation even with --allow-warnings
      await writeFile(
        queryPath,
        "SELECT d.id FROM docs d WHERE verdict.is_authorized(User($1), 'read', Document(d.id)) OR d.id = $2;\n",
        "utf8",
      );
      const errRes = await runGenerateCli(["--config", configPath, "--allow-warnings"]);
      expect(errRes.exitCode).toBe(1);
      expect(errRes.stderr).toContain("unparenthesized-or-guard");

      // 2. Warning-severity lint fails without --allow-warnings but succeeds with it
      await writeFile(
        queryPath,
        "SELECT verdict.is_authorized(User($1), 'read', Document($2));\n",
        "utf8",
      );
      const warnRes = await runGenerateCli(["--config", configPath]);
      expect(warnRes.exitCode).toBe(1);
      expect(warnRes.stderr).toContain("unguarded-projection-only");

      const allowRes = await runGenerateCli(["--config", configPath, "--allow-warnings"]);
      expect(allowRes.exitCode, allowRes.stderr).toBe(0);
      expect(allowRes.stderr).toContain("unguarded-projection-only");

      // 3. Clean template generates catalog + typescript + sql from the unified config
      await writeFile(
        queryPath,
        "SELECT d.id FROM docs d WHERE verdict.is_authorized(User($1), 'read', Document(d.id)) ORDER BY d.id;\n",
        "utf8",
      );
      const okRes = await runGenerateCli(["--config", configPath]);
      expect(okRes.exitCode, okRes.stderr).toBe(0);
      const catalog = JSON.parse(await readFile(join(dir, "catalog.json"), "utf8"));
      expect(catalog).toHaveLength(1);
      expect(catalog[0].predicate).toBe("doc_owner");
      expect(await readFile(join(dir, "generated/verdict.gen.ts"), "utf8")).toContain(
        "export function createVerdict",
      );
      const expanded = await readFile(join(dir, "generated-sql/readable.gen.sql"), "utf8");
      expect(expanded).toContain("-- Code generated by verdict. DO NOT EDIT.");
      expect(expanded).toContain("$1::text");
      expect(expanded).not.toContain("verdict.is_authorized");

      // 4. --check passes on the freshly generated state
      const checkRes = await runGenerateCli(["--config", configPath, "--check"]);
      expect(checkRes.exitCode, checkRes.stderr).toBe(0);

      // 5. Execute the expanded .gen.sql query directly on PGlite
      const { PGlite } = postgresRequire(
        "@electric-sql/pglite",
      ) as typeof import("@electric-sql/pglite");
      const pg = new PGlite();
      try {
        await pg.exec(
          "CREATE TABLE docs (id text PRIMARY KEY, owner_id text NOT NULL);" +
            "INSERT INTO docs (id, owner_id) VALUES ('doc1', 'alice'), ('doc2', 'bob'), ('doc3', 'alice');",
        );
        const rows = await pg.query<{ id: string }>(expanded, ["alice"]);
        expect(rows.rows.map((r) => r.id)).toEqual(["doc1", "doc3"]);
      } finally {
        await pg.close();
      }
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
});
