import { afterAll, expect, it } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import {
  composeAuthorizationRules,
  createFactSources,
  parseAndCompileProgram,
} from "@useverdict/language";
import {
  compileProgram,
  lowerRelational,
  specialize,
  verifyRelational,
} from "@useverdict/engine/internal";
import { createPostgresCompiler } from "../compile.js";
import { createPostgresPolicyEvaluator } from "./evaluation.js";
import { pruneDeadProjections } from "./projection-pruning.js";
import { testPostgresAdapter } from "../testing/adapter.js";

const db = new PGlite();
const adapter = testPostgresAdapter({
  query: (sql, values) => db.query<Record<string, unknown>>(sql, values),
});

afterAll(async () => {
  await db.close();
});

it("lowers timestamptz:s and timestamptz:ms comparisons, projections, out-of-range guards, and verifyTables", async () => {
  await db.exec(`
    CREATE TABLE leases (
      doc_id text NOT NULL,
      starts_at timestamptz NOT NULL,
      expires_at timestamptz NOT NULL
    );
    INSERT INTO leases VALUES
      ('doc-1', to_timestamp(1700000000), to_timestamp(1700003600)),
      ('doc-2', to_timestamp(1700000000.500), to_timestamp(1700000001.250));
  `);

  const source = `
    @database("postgres")
    @table("leases", doc_id: "text", starts_at: "timestamptz:s", expires_at: "timestamptz:s")
    declare lease_s(Document, int, int);
    @table("leases", doc_id: "text", starts_at: "timestamptz:ms", expires_at: "timestamptz:ms")
    declare lease_ms(Document, int, int);
    active_s(d, now) if lease_s(d, s, e) and s <= now and now < e;
    valid_window(d) if lease_s(d, s, e) and s < e;
    active_ms(d, now) if lease_ms(d, s, e) and s <= now and now < e;
  `;
  const compiled = parseAndCompileProgram(source);
  const sources = createFactSources(compiled, "postgres");
  const compiler = createPostgresCompiler({ rules: compiled.clauses }, { sources });
  const evaluator = createPostgresPolicyEvaluator(
    { rules: compiled.clauses },
    { sources, adapter },
  );

  await expect(evaluator.verifyTables()).resolves.toBeUndefined();

  // SARGable to_timestamp comparison against epoch seconds bind.
  const [checkStmt] = compiler.compile(
    {
      name: "active_s",
      terms: [
        { kind: "identity", type: "Document", id: "doc-1" },
        { kind: "constant", value: 1700001000 },
      ],
    },
    { result: "check" },
  ).statements;
  expect(checkStmt.sql).toContain("to_timestamp(");
  expect(checkStmt.sql).toContain("'-infinity'::timestamptz");

  expect(
    await evaluator.check({
      name: "active_s",
      terms: [
        { kind: "identity", type: "Document", id: "doc-1" },
        { kind: "constant", value: 1700001000 },
      ],
    }),
  ).toBe(true);
  // Out-of-range epoch ordering uses infinities cleanly without PostgreSQL overflow.
  expect(
    await evaluator.check({
      name: "active_s",
      terms: [
        { kind: "identity", type: "Document", id: "doc-1" },
        { kind: "constant", value: 9223372036854775807n },
      ],
    }),
  ).toBe(false);
  // Native column-to-column timestamp comparison stays native without epoch extraction.
  const [colStmt] = compiler.compile(
    {
      name: "valid_window",
      terms: [{ kind: "identity", type: "Document", id: "doc-1" }],
    },
    { result: "check" },
  ).statements;
  expect(colStmt.sql).toContain(" < ");
  expect(colStmt.sql).not.toContain("EXTRACT(EPOCH");
  expect(
    await evaluator.check({
      name: "valid_window",
      terms: [{ kind: "identity", type: "Document", id: "doc-1" }],
    }),
  ).toBe(true);

  // Millisecond resolution comparison and epoch projection.
  expect(
    await evaluator.check({
      name: "active_ms",
      terms: [
        { kind: "identity", type: "Document", id: "doc-2" },
        { kind: "constant", value: 1700000000750n },
      ],
    }),
  ).toBe(true);
  const projected = await evaluator.query({
    name: "lease_ms",
    terms: [
      { kind: "identity", type: "Document", id: "doc-2" },
      { kind: "variable", name: "starts" },
      { kind: "variable", name: "ends" },
    ],
  });
  expect(projected).toEqual([
    {
      starts: { kind: "constant", value: 1700000000500 },
      ends: { kind: "constant", value: 1700000001250 },
    },
  ]);
});

it("binds native $N::uuid and $N::uuid[] parameters with canonical lowercase validation", async () => {
  await db.exec(`
    CREATE TABLE uuid_grants (user_id uuid NOT NULL, doc_id uuid NOT NULL);
    INSERT INTO uuid_grants VALUES (
      '00000000-0000-0000-0000-00000000000a',
      '00000000-0000-0000-0000-00000000000b'
    );
  `);

  const source = `
    @database("postgres")
    @table("uuid_grants", user_id: "uuid", doc_id: "uuid")
    declare grant(User, Document);
    @context declare candidate(Document);
    allowed(u: User, d: Document) if grant(u, d);
    filtered(u: User, d: Document) if candidate(d) and grant(u, d);
  `;
  const compiled = parseAndCompileProgram(source);
  const sources = createFactSources(compiled, "postgres");
  const compiler = createPostgresCompiler(
    { rules: compiled.clauses, contextDeclarations: compiled.contextDeclarations },
    { sources },
  );
  const evaluator = createPostgresPolicyEvaluator(
    { rules: compiled.clauses, contextDeclarations: compiled.contextDeclarations },
    { sources, adapter },
  );

  const canonicalUser = {
    kind: "identity" as const,
    type: "User",
    id: "00000000-0000-0000-0000-00000000000a",
  };
  const uppercaseUser = {
    kind: "identity" as const,
    type: "User",
    id: "00000000-0000-0000-0000-00000000000A",
  };
  const canonicalDoc = {
    kind: "identity" as const,
    type: "Document",
    id: "00000000-0000-0000-0000-00000000000b",
  };

  const [stmt] = compiler.compile(
    { name: "allowed", terms: [canonicalUser, canonicalDoc] },
    { result: "check" },
  ).statements;
  expect(stmt.sql).toContain("$1::uuid");
  expect(stmt.sql).not.toContain("~ '^[0-9a-f]");

  expect(await evaluator.check({ name: "allowed", terms: [canonicalUser, canonicalDoc] })).toBe(
    true,
  );
  // Non-canonical uppercase UUID must never match via Postgres UUID normalization or throw.
  expect(await evaluator.check({ name: "allowed", terms: [uppercaseUser, canonicalDoc] })).toBe(
    false,
  );
  expect(
    await evaluator.check({
      name: "allowed",
      terms: [{ kind: "identity", type: "User", id: "not-a-uuid" }, canonicalDoc],
    }),
  ).toBe(false);

  // @context candidate array binds as native ::uuid[] when all values are canonical.
  const [ctxStmt] = compiler.compile(
    {
      name: "filtered",
      terms: [canonicalUser, { kind: "variable", name: "d", qualifier: "Document" }],
    },
    {
      result: "bindings",
      contextFacts: [{ name: "candidate", terms: [canonicalDoc] }],
    },
  ).statements;
  expect(ctxStmt.sql).toContain("::uuid[]");
  expect(
    await evaluator.query(
      {
        name: "filtered",
        terms: [canonicalUser, { kind: "variable", name: "d", qualifier: "Document" }],
      },
      { contextFacts: [{ name: "candidate", terms: [canonicalDoc] }] },
    ),
  ).toEqual([{ d: canonicalDoc }]);
});

it("splits heterogeneous storage variants within maxStorageVariants and respects shared mode", () => {
  const source = `
    @database("postgres")
    @table("uuid_members", user_id: "uuid") declare uuid_member(User);
    @table("text_members", user_id: "text") declare text_member(User);
    @table("uuid_docs", owner_id: "uuid", doc_id: "uuid") declare owns(User, Document);
    member(u: User) if uuid_member(u);
    member(u: User) if text_member(u);
    can_view(d: Document) if member(u) and owns(u, d);
  `;
  const compiled = parseAndCompileProgram(source);
  const sources = createFactSources(compiled, "postgres");
  const query = {
    name: "can_view",
    terms: [
      { kind: "identity" as const, type: "Document", id: "00000000-0000-0000-0000-000000000002" },
    ],
  };

  const specialized = createPostgresCompiler(
    { rules: compiled.clauses },
    { sources, maxStorageVariants: 64 },
  ).compile(query, { result: "check" });
  expect(specialized.statements[0].sql).toContain("EXISTS (");
  expect(specialized.statements[0].sql).not.toContain("to_jsonb");

  const shared = createPostgresCompiler(
    { rules: compiled.clauses },
    { sources, maxStorageVariants: 0 },
  ).compile(query, { result: "check" });
  expect(shared.statements[0].sql).toContain("to_jsonb");

  expect(() =>
    createPostgresCompiler({ rules: compiled.clauses }, { sources, maxStorageVariants: 1 }).compile(
      query,
      { result: "check" },
    ),
  ).toThrow(/storage-variant-limit|maxStorageVariants/i);
});

it("supports defensiveCollation, useSearchPath, and factored sqlComments", () => {
  const source = `
    @database("postgres")
    @table("docs", owner_id: "text", doc_id: "text")
    @where(status == "active")
    declare owns(User, Document);
    @table("shares", user_id: "text", doc_id: "text")
    declare shared(User, Document);
    // Owners can always read their documents.
    allow(u: User, "read", d: Document) if owns(u, d);
    // Direct share grants read access.
    allow(u: User, "read", d: Document) if shared(u, d);
  `;
  const compiled = parseAndCompileProgram(source);
  const sources = createFactSources(compiled, "postgres");
  const rules = composeAuthorizationRules(compiled.clauses, "authorize");
  const query = {
    name: "authorize",
    terms: [
      { kind: "identity" as const, type: "User", id: "alice" },
      { kind: "constant" as const, value: "read" },
      { kind: "identity" as const, type: "Document", id: "doc-1" },
    ],
  };

  const defaultStmt = createPostgresCompiler({ rules }, { sources }).compile(query, {
    result: "check",
  }).statements[0];
  expect(defaultStmt.sql).toContain('"public"."docs"');
  expect(defaultStmt.sql).not.toContain('s."status" COLLATE "C"');
  expect(defaultStmt.sql).not.toContain("-- Shared:");
  expect(defaultStmt.sql).not.toContain("Owners can always read their documents.");

  const configuredStmt = createPostgresCompiler(
    { rules },
    { sources, defensiveCollation: true, useSearchPath: true, sqlComments: true },
  ).compile(query, { result: "check" }).statements[0];
  expect(configuredStmt.sql).not.toContain('"public".');
  expect(configuredStmt.sql).toContain('"docs"');
  expect(configuredStmt.sql).toContain('s."status" COLLATE "C"');
  expect(configuredStmt.sql).not.toContain("-- " + "Via" + ":");
  expect(configuredStmt.sql).toContain('-- allow("read") and allow("read")');
  expect(configuredStmt.sql).toContain("Owners can always read their documents.");
});

it("prunes dead helper columns inside a join without breaking relational schema verification", async () => {
  await db.exec(`
    CREATE TABLE pruned_docs (id uuid NOT NULL, role text NOT NULL);
    CREATE TABLE pruned_owners (id uuid NOT NULL, user_id uuid NOT NULL);
    INSERT INTO pruned_docs VALUES ('00000000-0000-0000-0000-000000000010', 'editor');
    INSERT INTO pruned_owners VALUES (
      '00000000-0000-0000-0000-000000000010',
      '00000000-0000-0000-0000-000000000020'
    );
  `);
  const source = `
    @database("postgres")
    @table("pruned_docs", id: "uuid", role: "text") declare doc(Document, string);
    @table("pruned_owners", id: "uuid", user_id: "uuid") declare owner(Document, User);
    helper(d: Document, r: string) if doc(d, r);
    can_read(u: User, d: Document) if helper(d, _unused) and owner(d, u);
  `;
  const compiled = parseAndCompileProgram(source);
  const sources = createFactSources(compiled, "postgres");
  const specialized = specialize(compileProgram({ rules: compiled.clauses, programId: "prune" }), {
    query: {
      name: "can_read",
      terms: [
        { kind: "identity", type: "User", id: "00000000-0000-0000-0000-000000000020" },
        { kind: "identity", type: "Document", id: "00000000-0000-0000-0000-000000000010" },
      ],
    },
    result: "check",
  });
  if (specialized.kind !== "ok") throw new Error(specialized.reason);
  const lowered = lowerRelational(specialized.plan, "typed-set", "resource-first-v1");
  const pruned = pruneDeadProjections(lowered);
  expect(verifyRelational(pruned)).toEqual([]);

  const evaluator = createPostgresPolicyEvaluator(
    { rules: compiled.clauses },
    { sources, adapter },
  );
  expect(
    await evaluator.check({
      name: "can_read",
      terms: [
        { kind: "identity", type: "User", id: "00000000-0000-0000-0000-000000000020" },
        { kind: "identity", type: "Document", id: "00000000-0000-0000-0000-000000000010" },
      ],
    }),
  ).toBe(true);
});

it("preserves column IDs when splitting storage variants joined with an existing OR union", async () => {
  await db.exec(`
    CREATE TABLE sv_uuid_members (user_id uuid NOT NULL);
    CREATE TABLE sv_text_members (user_id text NOT NULL);
    CREATE TABLE sv_docs_a (owner_id uuid NOT NULL, doc_id uuid NOT NULL);
    CREATE TABLE sv_docs_b (owner_id uuid NOT NULL, doc_id uuid NOT NULL);
    INSERT INTO sv_uuid_members VALUES ('00000000-0000-0000-0000-000000000031');
    INSERT INTO sv_docs_b VALUES (
      '00000000-0000-0000-0000-000000000031',
      '00000000-0000-0000-0000-000000000032'
    );
  `);
  const source = `
    @database("postgres")
    @table("sv_uuid_members", user_id: "uuid") declare uuid_member(User);
    @table("sv_text_members", user_id: "text") declare text_member(User);
    @table("sv_docs_a", owner_id: "uuid", doc_id: "uuid") declare doc_a(User, Document);
    @table("sv_docs_b", owner_id: "uuid", doc_id: "uuid") declare doc_b(User, Document);
    member(u: User) if uuid_member(u);
    member(u: User) if text_member(u);
    can_view(d: Document) if (doc_a(u, d) or doc_b(u, d)) and member(u);
  `;
  const compiled = parseAndCompileProgram(source);
  const sources = createFactSources(compiled, "postgres");
  const evaluator = createPostgresPolicyEvaluator(
    { rules: compiled.clauses },
    { sources, adapter },
  );
  expect(
    await evaluator.check({
      name: "can_view",
      terms: [{ kind: "identity", type: "Document", id: "00000000-0000-0000-0000-000000000032" }],
    }),
  ).toBe(true);
});

it("quotes INT64_MIN policy literals safely in PostgreSQL", async () => {
  await db.exec(`
    CREATE TABLE min_vals (v bigint NOT NULL);
    INSERT INTO min_vals VALUES (-9223372036854775808);
  `);
  const source = `
    @database("postgres")
    @table("min_vals", v: "bigint") declare val(int);
    has_min(x: int) if val(x) and x = -9223372036854775808;
  `;
  const compiled = parseAndCompileProgram(source);
  const sources = createFactSources(compiled, "postgres");
  const evaluator = createPostgresPolicyEvaluator(
    { rules: compiled.clauses },
    { sources, adapter },
  );
  expect(
    await evaluator.check({
      name: "has_min",
      terms: [{ kind: "constant", value: -9223372036854775808n }],
    }),
  ).toBe(true);
});

it("respects defensiveCollation in mapped-forwarding and mapped-joins and avoids dead CTEs on check", () => {
  const source = `
    @database("postgres")
    @table("mf_users", user_id: "text") declare is_user(User);
    @table("mf_docs", owner_id: "text", doc_id: "text") declare owns(User, Document);
    @table("mf_shares", user_id: "text", doc_id: "text") declare shared(User, Document);
    can_join(u, d) if is_user(u) and owns(u, d);
    can_either(u: User, d: Document) if owns(u, d);
    can_either(u: User, d: Document) if shared(u, d);
  `;
  const compiled = parseAndCompileProgram(source);
  const sources = createFactSources(compiled, "postgres");

  const defaultCompiler = createPostgresCompiler({ rules: compiled.clauses }, { sources });
  const defensiveCompiler = createPostgresCompiler(
    { rules: compiled.clauses },
    { sources, defensiveCollation: true },
  );

  // mapped-forwarding
  const [fwdDefault] = defaultCompiler.compile(
    { name: "is_user", terms: [{ kind: "identity", type: "User", id: "alice" }] },
    { result: "check" },
  ).statements;
  const [fwdDef] = defensiveCompiler.compile(
    { name: "is_user", terms: [{ kind: "identity", type: "User", id: "alice" }] },
    { result: "check" },
  ).statements;
  expect(fwdDefault.sql).not.toContain('COLLATE "C"');
  expect(fwdDef.sql).toContain('COLLATE "C"');

  // mapped-joins
  const [joinDefault] = defaultCompiler.compile(
    {
      name: "can_join",
      terms: [
        { kind: "identity", type: "User", id: "alice" },
        { kind: "identity", type: "Document", id: "doc-1" },
      ],
    },
    { result: "check" },
  ).statements;
  const [joinDef] = defensiveCompiler.compile(
    {
      name: "can_join",
      terms: [
        { kind: "identity", type: "User", id: "alice" },
        { kind: "identity", type: "Document", id: "doc-1" },
      ],
    },
    { result: "check" },
  ).statements;
  expect(joinDefault.sql).not.toContain('COLLATE "C"');
  expect(joinDef.sql).toContain('COLLATE "C"');

  // check with bound-membership distribution must not leak unused CTEs from a prior render
  const [eitherStmt] = defaultCompiler.compile(
    {
      name: "can_either",
      terms: [
        { kind: "identity", type: "User", id: "alice" },
        { kind: "identity", type: "Document", id: "doc-1" },
      ],
    },
    { result: "check" },
  ).statements;
  expect(eitherStmt.sql).not.toContain("pg_def_0 AS");
});

it("retains referenced commented CTEs and prunes unused ones in correlated exists", async () => {
  const { finalizeExists } = await import("./composition-ctes.js");
  const result = finalizeExists(
    "SELECT 1 FROM live WHERE live.id = outer_row.id",
    [
      "-- Shared predicate: document/1\nlive AS (SELECT 1 AS id)",
      "-- Shared predicate: unused/1\ndead AS (SELECT 2 AS id)",
    ],
    [],
  );
  expect(result.sql).toContain("live AS");
  expect(result.sql).not.toContain("dead AS");
  const rows = await db.query(`SELECT ${result.sql} AS allowed FROM (SELECT 1 AS id) outer_row`);
  expect(rows.rows).toEqual([{ allowed: true }]);
});

it("attributes hoisted recursive predicates only when SQL comments are enabled", async () => {
  await db.exec(
    `CREATE TABLE comment_grants (actor text, node text); CREATE TABLE comment_edges (child text, parent text); INSERT INTO comment_grants VALUES ('alice', 'root'); INSERT INTO comment_edges VALUES ('child', 'root');`,
  );
  const program = parseAndCompileProgram(`
    @database("postgres")
    @table("comment_grants", actor: "text", node: "text") declare grant(User, Document);
    @table("comment_edges", child: "text", parent: "text") declare edge(Document, Document);
    reachable(a, n) if grant(a, n);
    reachable(a, n) if edge(n, parent) and reachable(a, parent);
    allow(a, n) if reachable(a, n);
  `);
  const sources = createFactSources(program, "postgres");
  const query = {
    name: "allow",
    terms: [
      { kind: "identity" as const, type: "User", id: "alice" },
      { kind: "variable" as const, qualifier: "Document", name: "value" },
    ],
  };
  for (const sqlComments of [false, true]) {
    const statement = createPostgresCompiler(
      { rules: program.clauses },
      { sources, sqlComments },
    ).compile(query, { result: "bindings" }).statements[0];
    if (sqlComments) {
      expect(statement.sql).toContain("-- Recursive predicate: reachable/2");
      expect(statement.sql).toContain("-- Shared predicate:");
    } else expect(statement.sql).not.toMatch(/-- (Shared|Recursive) predicate:/);
    const result = await db.query(statement.sql, statement.parameters);
    expect(result.rows.length).toBeGreaterThan(0);
  }
});
