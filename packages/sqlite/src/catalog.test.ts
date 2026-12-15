import { createSqliteBackend } from "./index.js";
import { DatabaseSync } from "node:sqlite";
import { expect, it } from "vitest";
import { parseAndCompileProgram, createFactSources } from "@useverdict/language";
import { createSqliteSource } from "./source.js";
import { createNodeSqliteAdapter } from "./node.js";

it("loads JSON table mappings and verifies the real adapter's mapped layout", () => {
  const db = new DatabaseSync(":memory:");
  db.exec("CREATE TABLE members(user_id TEXT, org_id INTEGER)");
  const sources = createFactSources(
    parseAndCompileProgram(
      `@database("sqlite") @table("members", user_id: "text", org_id: "text") declare member(User, Organization);`,
    ),
    "sqlite",
  );
  try {
    const source = createSqliteSource({
      adapter: createNodeSqliteAdapter(db),
      sources: JSON.parse(JSON.stringify(sources)),
    });
    expect(source.sources).toHaveLength(1);
    expect(() => source.verifyTables()).toThrow(/org_id/);
  } finally {
    db.close();
  }
});

it("queries quoted mapped columns with reserved words, dashes and preserved case", () => {
  const db = new DatabaseSync(":memory:");
  db.exec(
    `CREATE TABLE audit_log("user-id" TEXT, "select" TEXT, "createdAt" TEXT); INSERT INTO audit_log VALUES ('alice','read','today')`,
  );
  try {
    const sources = createFactSources(
      parseAndCompileProgram(
        '@database("sqlite") @table("audit_log","user-id":"text","select":"text","createdAt":"text") declare audit(User,string,string);',
      ),
      "sqlite",
    );
    const source = createSqliteSource({
      adapter: createNodeSqliteAdapter(db),
      sources,
    });
    expect(() => source.verifyTables()).not.toThrow();
    const program = createSqliteBackend(source).evaluator.createProgram({ rules: [] });
    expect(
      program.query({
        name: "audit",
        terms: [
          { kind: "variable", name: "user" },
          { kind: "variable", name: "action" },
          { kind: "variable", name: "created" },
        ],
      }),
    ).toEqual([
      {
        user: { kind: "identity", type: "User", id: "alice" },
        action: { kind: "constant", value: "read" },
        created: { kind: "constant", value: "today" },
      },
    ]);
  } finally {
    db.close();
  }
});

it("filters SQLite rows with binary string comparisons and verifies unprojected columns", () => {
  const db = new DatabaseSync(":memory:");
  try {
    db.exec(`
      CREATE TABLE documents(id TEXT, role TEXT COLLATE NOCASE, visible INTEGER, rank INTEGER, deleted_at DATETIME);
      INSERT INTO documents VALUES
        ('a','Client',1,-1,NULL), ('b','client',1,-1,NULL), ('c',NULL,1,-1,NULL),
        ('d','member',0,-1,NULL), ('e','member',1,0,NULL), ('f','member',1,-1,123);
    `);
    const sources = createFactSources(
      parseAndCompileProgram(`@database("sqlite")
        @table("documents", id: "text")
        @where(role != "client" and visible == true and rank == -1 and deleted_at == null)
        declare document(Document);`),
      "sqlite",
    );
    const source = createSqliteSource({ adapter: createNodeSqliteAdapter(db), sources });
    source.verifyTables();
    const program = createSqliteBackend(source).evaluator.createProgram({ rules: [] });
    expect(program.query({ name: "document", terms: [{ kind: "variable", name: "doc" }] })).toEqual(
      [{ doc: { kind: "identity", type: "Document", id: "a" } }],
    );
    db.exec("ALTER TABLE documents DROP COLUMN deleted_at");
    expect(() => source.verifyTables()).toThrow(/deleted_at/);
  } finally {
    db.close();
  }
});
