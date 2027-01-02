import type { ProgramDefinition, Query } from "@useverdict/engine";
import { it, expect } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import { parseAndCompileProgram, composeAuthorizationRules } from "@useverdict/language";
import { createSqliteCompiler } from "@useverdict/sqlite/compile";
import { createPostgresCompiler } from "@useverdict/postgres/compile";
import { generateInvariantCases } from "@useverdict/conformance";
import { verifyProofWitness } from "@useverdict/oracle";
import {
  evaluateWithSqliteMapped,
  evaluateWithSqliteSplit,
} from "./conformance-worker/src/index.js";

const user = { kind: "identity", type: "User", id: "a" } as const;
const query = { name: "eligible", terms: [user] };
function compiler(dialect: "postgres" | "sqlite") {
  const program = parseAndCompileProgram(`@database("${dialect}") @profile("general")
 @table("grant_table", c0: "text") declare grant(User);
 @table("roles", c0: "text") declare role(User);
 @data_invariant via: assume role(x) if grant(x);
 eligible(x) if grant(x) and role(x);`);
  const def = { ...program, rules: program.clauses };
  return dialect === "postgres"
    ? createPostgresCompiler(def, { sources: program.sources })
    : createSqliteCompiler(def, { sources: program.sources });
}
it.each(["postgres", "sqlite"] as const)(
  "elides implied scans and audits unoptimized mappings on %s",
  (dialect) => {
    const c = compiler(dialect);
    expect(c.compile(query, { result: "check" }).statements[0].sql).not.toContain("roles");
    expect(c.auditInvariant("via").statements[0].sql).toContain("roles");
  },
);
it.each([1, 2] as const)("replays assumption-backed proofs on SQLite level %i", (level) => {
  const bundle = generateInvariantCases({ level, dialect: "sqlite", seeds: 0 })[0];
  const result = (level === 1 ? evaluateWithSqliteSplit : evaluateWithSqliteMapped)(bundle)[0];
  const request = bundle.requests[0];
  for (const id of ["chain", "context", "authorization"]) {
    const goal = request.operations.find((op) => op.id === id)!;
    const proof = result.operations.find((op) => op.id === id)!.result;
    if (id === "chain")
      expect(proof).toMatchObject({
        kind: "proof",
        assumptions: [{ id: "grant_role" }, { id: "role_access" }],
      });
    if (goal.kind === "prove" && proof.kind === "proof")
      expect(verifyProofWitness(bundle, request, goal, proof)).toBe(true);
  }
});

const variable = { kind: "variable", name: "d" } as const;
const doc = { kind: "identity", type: "Document", id: "a" } as const;
const tenant = {
  name: "rls_tenant",
  terms: [{ kind: "identity", type: "Org", id: "one" } as const],
};
const pin = `@table("doc_org", c0:"text", c1:"text") declare doc_org(Document,Org);
 @context declare rls_tenant(Org);
 @data_invariant pin: assume o = t if doc_org(d,o) and rls_tenant(t);
 visible(d) if doc_org(d,o) and rls_tenant(o);`;
function mapped(
  dialect: "postgres" | "sqlite",
  source: string,
  extra: Partial<ProgramDefinition> = {},
) {
  const program = parseAndCompileProgram(`@database("${dialect}") ${source}`);
  const definition = { ...program, rules: program.clauses, ...extra };
  return dialect === "postgres"
    ? createPostgresCompiler(definition, {
        sources: program.sources,
        useSearchPath: true,
        defensiveCollation: true,
      })
    : createSqliteCompiler(definition, { sources: program.sources });
}
it.each(["postgres", "sqlite"] as const)(
  "matches the data-invariant scan and parameter shapes on %s",
  (dialect) => {
    const docs = '@table("doc_org", c0:"text", c1:"text") declare doc_org(Document,Org);';
    const access = ["admin", "guest", "contractor", "member"]
      .map((name) => `@table("${name}", c0:"text") declare ${name}(User);`)
      .join("\n");
    const exclusive = `${access} @data_invariant assume not (admin(u) and contractor(u)); allow(u,"read",Document:a) if admin(u); deny(u,"read",Document:a) if contractor(u);`;
    const auth = {
      name: "authorize",
      terms: [user, { kind: "constant", value: "read" } as const, variable],
    };
    const check = { name: "visible", terms: [doc] };
    const link = (
      key: boolean,
      active: boolean,
    ) => `@profile("general") @table("document", c0:"text") @primary_key("c0") declare document(Document);
 @table("link", c0:"text", c1:"text") ${key ? '@primary_key("c0")' : ""} declare link(User,Document);
 ${active ? "@data_invariant unique_link: assume a = b if link(a,d) and link(b,d);" : ""}
 visible(d) if document(d) and link(l,d);`;
    const cases: [string, string, Query, (typeof tenant)[]?][] = [
      [
        "self-join",
        docs +
          " @data_invariant assume o = t if doc_org(d,o) and doc_org(d,t); visible(d) if doc_org(d,o) and doc_org(d,t);",
        check,
      ],
      ["deny", exclusive, auth],
      ["partial", exclusive + ' allow(u,"read",Document:a) if guest(u);', auth],
      [
        "implication",
        access +
          " @data_invariant assume member(u) if admin(u); eligible(u) if admin(u) and member(u); eligible(u) if member(u);",
        query,
      ],
      ["present", pin, check, [tenant]],
      ["absent", pin, check],
      ["distinct-elide", link(true, true), { name: "visible", terms: [variable] }],
      ["duplicate-rows", link(false, true), { name: "visible", terms: [variable] }],
      ["undetermined-key", link(true, false), { name: "visible", terms: [variable] }],
    ];
    const sql = cases.map(([label, source, q, facts]) => {
      const program = parseAndCompileProgram(`@database("${dialect}") ${source}`);
      const rules =
        q.name === "authorize"
          ? composeAuthorizationRules(program.clauses, "authorize")
          : program.clauses;
      const c = mapped(dialect, source, { rules });
      const result = c.compile(q, {
        result: q.terms.some((t) => t.kind === "variable") ? "bindings" : "check",
        contextFacts: facts,
        ...(q.terms.some((t) => t.kind === "variable") && { distinctLimit: 0 }),
      });
      const stmt = result.statements[0];
      if (label === "distinct-elide")
        expect(result.optimizations).toContainEqual(
          expect.objectContaining({ kind: "distinct_elide" }),
        );
      if (label === "self-join")
        expect(result.optimizations?.map((e) => e.kind)).toEqual(["egd_unify", "self_join_elide"]);
      if (label === "deny")
        expect(result.optimizations?.map((e) => e.kind)).toContain("deny_prune");
      if (label === "implication")
        expect(result.optimizations?.map((e) => e.kind)).toEqual(["tgd_elide", "union_subsume"]);
      if (label === "present")
        expect(result.optimizations?.map((e) => e.kind)).toContain("context_elide");
      if (label === "duplicate-rows" || label === "undetermined-key")
        expect(stmt.sql).toContain("DISTINCT");
      if (label === "partial") expect(stmt.sql).toContain("EXCEPT");
      if (label === "deny") expect(stmt.sql).not.toContain("contractor");
      if (label === "self-join") expect(stmt.sql.match(/FROM .*?doc_org/g)).toHaveLength(1);
      if (label === "implication") expect(stmt.sql).not.toContain("admin");
      if (label === "present") expect(stmt.parameters).toHaveLength(1);
      if (label === "absent") expect(stmt.parameters).toHaveLength(2);
      return `-- ${label} | params: ${stmt.parameters.length}\n${stmt.sql}`;
    });
    expect(sql.join("\n\n")).toMatchSnapshot();
  },
);
it.each(["postgres", "sqlite"] as const)(
  "isolates typed context and cardinality on %s",
  (dialect) => {
    const c = mapped(dialect, pin + " @context declare rls_tenant(User);");
    const q = { name: "visible", terms: [doc] };
    const compile = (facts: (typeof tenant)[]) =>
      c.compile(q, { result: "check", contextFacts: facts });
    const empty = compile([]);
    expect(empty.statements[0].parameters).toHaveLength(2);
    expect(compile([tenant]).statements[0].parameters).toHaveLength(1);
    expect(compile([tenant, tenant]).statements[0].parameters).toHaveLength(1);
    expect(compile([]).statements).toEqual(empty.statements);
    expect(
      c.compile(q, { result: "check", contextFacts: [{ name: "rls_tenant", terms: [user] }] })
        .statements[0].parameters,
    ).toHaveLength(2);
    expect(() => c.auditInvariant("pin")).toThrow();
    expect(c.auditInvariant("pin", { contextFacts: [tenant] }).statements[0].sql).toContain(
      "LIMIT 1",
    );
    const present = mapped(dialect, pin, { contextModes: { rls_tenant: "present" } });
    expect(() => present.compile(q)).toThrow(/Missing required/);
    expect(
      present.compile(q, { result: "check", contextFacts: [tenant] }).statements[0].parameters,
    ).toHaveLength(1);
    const template = mapped(dialect, pin, {
      templateOnly: true,
      contextModes: { rls_tenant: "present" },
    });
    expect(template.compile(q, { result: "check" }).statements[0].parameters).toHaveLength(1);
    expect(template.auditInvariant("pin").statements[0].sql).toContain("LIMIT 1");
    expect(() =>
      mapped(dialect, pin, {
        contextModes: { rls_tenant: "present", "rls_tenant/1": "absent" },
      }).compile(q),
    ).toThrow(/Conflicting/);
    expect(() => mapped(dialect, pin, { contextModes: { unknown: "present" } }).compile(q)).toThrow(
      /Unknown/,
    );
    const absent = mapped(dialect, pin, { contextModes: { "rls_tenant/1": "absent" } });
    expect(() => absent.compile(q, { contextFacts: [tenant] })).toThrow(/absent/);
    expect(absent.compile(q, { result: "check" }).statements[0].parameters).toHaveLength(0);
  },
);
it("audits mixed uuid/text inequality against PostgreSQL", async () => {
  const c = mapped(
    "postgres",
    `@table("owners",id:"uuid",label:"text") declare owner(User,User);
 @data_invariant equal: assume a = b if owner(a,b);`,
  );
  const s = c.auditInvariant("equal").statements[0];
  const db = new PGlite();
  try {
    await db.exec(
      "CREATE TABLE owners(id uuid,label text); INSERT INTO owners VALUES ('00000000-0000-0000-0000-000000000001','not-a-uuid')",
    );
    expect((await db.query(s.sql)).rows).toEqual([{ v0: 1 }]);
  } finally {
    await db.close();
  }
});
