import { describe, expect, it } from "vitest";
import { createSqlGenerator } from "./index.js";
import type { SqlLintDiagnostic, SqlLintSeverity } from "./index.js";

const policy = `
@database("postgres")
@profile("authorization")
declare $org: Organization;
declare $correlated: Organization;
@table("grants", actor_id: "uuid", document_id: "uuid", organization_id: "uuid")
declare grant(User, Document, Organization);
@context declare session(User, Document);
allow(user, "view", document) if grant(user, document, organization);
allow(user, "edit", document) if grant(user, document, $org);
allow(user, "push", document) if grant(user, document, $correlated);
allow(user, "context", document) if session(user, document);
`;

describe("host-SQL composition lint", () => {
  const guard = "verdict.is_authorized(User($1), 'view', Document(d.id))";
  const generator = createSqlGenerator({ policy });

  it.each([
    ["or", `SELECT d.id FROM documents d WHERE x OR y AND ${guard}`, "unparenthesized-or-guard"],
    [
      "nested or",
      `SELECT d.id FROM documents d WHERE x AND (y OR ${guard})`,
      "unparenthesized-or-guard",
    ],
    [
      "distinct from or",
      `SELECT d.id FROM documents d WHERE x IS DISTINCT FROM y OR ${guard}`,
      "unparenthesized-or-guard",
    ],
    ["safe or", `SELECT d.id FROM documents d WHERE (x OR y) AND ${guard}`, ""],
    [
      "outer preserved",
      `SELECT d.id FROM documents d LEFT JOIN folders f ON f.id=d.folder_id AND ${guard}`,
      "outer-join-on-primary-entity",
    ],
    [
      "outer optional",
      `SELECT d.id FROM documents d LEFT JOIN folders f ON f.id=d.folder_id AND ${guard.replace("d.id", "f.id")}`,
      "outer-join-missing-correlated",
    ],
    [
      "self",
      `SELECT d.id FROM documents d WHERE ${guard.replace("$1", "d.owner_id")}`,
      "self-authorizing-actor-column",
    ],
    [
      "fanout",
      `SELECT d.id FROM documents d JOIN recipients r ON ${guard.replace("$1", "r.id")}`,
      "",
    ],
    [
      "negated",
      `SELECT d.id FROM documents d WHERE NOT (${guard})`,
      "negated-authorization-filter",
    ],
    [
      "false",
      `SELECT d.id FROM documents d WHERE ${guard} = FALSE`,
      "negated-authorization-filter",
    ],
    ["projection", `SELECT ${guard} FROM documents d`, "unguarded-projection-only"],
    [
      "cte",
      `WITH allowed AS (SELECT d.id FROM documents d WHERE ${guard}) SELECT ${guard} FROM allowed d`,
      "",
    ],
    [
      "upsert",
      `INSERT INTO documents VALUES ($2) ON CONFLICT (id) DO UPDATE SET id=$2 WHERE ${guard}`,
      "partial-upsert-guard",
    ],
    ["safe grouped guard", `SELECT d.id FROM documents d WHERE (x OR y) AND (${guard})`, ""],
    [
      "right preserved",
      `SELECT d.id FROM folders f RIGHT JOIN documents d ON f.id=d.folder_id AND ${guard}`,
      "outer-join-on-primary-entity",
    ],
    [
      "full preserved",
      `SELECT d.id FROM documents d FULL JOIN folders f ON f.id=d.folder_id AND ${guard}`,
      "outer-join-on-primary-entity",
    ],
    [
      "optional correlated",
      `SELECT d.id FROM documents d LEFT JOIN folders f ON f.id=d.folder_id AND ${guard.replace("d.id)", "f.id), correlated => true")}`,
      "",
    ],
    [
      "ids or",
      "SELECT d.id FROM documents d WHERE x OR d.id IN (verdict.authorized_ids(User($1), 'view', Document))",
      "unparenthesized-or-guard",
    ],
    ["delete or", `DELETE FROM documents d WHERE x OR ${guard}`, "unparenthesized-or-guard"],
    [
      "update or",
      `UPDATE documents d SET title=$2 WHERE x OR ${guard}`,
      "unparenthesized-or-guard",
    ],
    [
      "upsert source",
      `INSERT INTO documents SELECT d.id FROM documents d WHERE ${guard} ON CONFLICT (id) DO UPDATE SET id=$2 WHERE ${guard}`,
      "",
    ],
    ["projection guarded", `SELECT ${guard} FROM documents d WHERE ${guard}`, ""],
    ["derived guard", `SELECT ${guard} FROM (SELECT d.id FROM documents d WHERE ${guard}) d`, ""],
    [
      "cte column list",
      `WITH allowed(id) AS (SELECT d.id FROM documents d WHERE ${guard}) SELECT ${guard} FROM allowed d`,
      "",
    ],
    [
      "unused cte",
      `WITH allowed AS (SELECT d.id FROM documents d WHERE ${guard}) SELECT ${guard} FROM documents d`,
      "unguarded-projection-only",
    ],
    [
      "unrelated subquery",
      `SELECT ${guard} FROM documents d WHERE EXISTS (SELECT 1 FROM documents x WHERE ${guard.replace("d.id", "x.id")})`,
      "unguarded-projection-only",
    ],
    [
      "suppression does not cross statements",
      `-- verdict-sql: allow(unguarded-projection-only)\nSELECT ${guard} FROM documents d; SELECT ${guard} FROM documents d`,
      "unguarded-projection-only",
    ],
    [
      "literal suppression ignored",
      `SELECT '-- verdict-sql: allow(unguarded-projection-only)', ${guard} FROM documents d`,
      "unguarded-projection-only",
    ],
    [
      "suppressed",
      `-- verdict-sql: allow(unguarded-projection-only)\nSELECT ${guard} FROM documents d`,
      "",
    ],
  ])("evaluates %s", (_name, query, code) => {
    if (!code) {
      expect(() => generator.inlineSql("query.sql", query)).not.toThrow();
      return;
    }
    let caught: unknown;
    try {
      generator.inlineSql("query.sql", query);
    } catch (error) {
      caught = error;
    }
    expect(caught).toBeInstanceOf(Error);
    expect((caught as Error).message).toContain(code);
  });

  it("applies lint severity overrides, allowWarnings, onWarning, and structured diagnostic spans", () => {
    const query =
      "SELECT d.id FROM documents d\nWHERE x OR verdict.is_authorized(User($1), 'view', Document(d.id));";
    const code = "unparenthesized-or-guard";

    for (const tc of [
      { severity: "error" as SqlLintSeverity, allow: true, want: "error" },
      { severity: "warn" as SqlLintSeverity, allow: false, want: "warn" },
      { severity: "warn" as SqlLintSeverity, allow: true, want: "warn" },
      { severity: "off" as SqlLintSeverity, allow: false, want: "" },
    ]) {
      const warnings: SqlLintDiagnostic[] = [];
      const g = createSqlGenerator({
        policy,
        lint: { [code]: tc.severity },
        allowWarnings: tc.allow,
        onWarning: (warning) => warnings.push(warning),
      });

      if (!tc.want) {
        expect(() => g.inlineSql("source.sql", query)).not.toThrow();
        expect(warnings).toHaveLength(0);
        continue;
      }

      let diagnostic: SqlLintDiagnostic | undefined;
      if (tc.allow && tc.severity === "warn") {
        expect(() => g.inlineSql("source.sql", query)).not.toThrow();
        expect(warnings).toHaveLength(1);
        diagnostic = warnings[0];
      } else {
        try {
          g.inlineSql("source.sql", query);
        } catch (error) {
          diagnostic = error as SqlLintDiagnostic;
        }
      }

      expect(diagnostic).toBeDefined();
      expect(diagnostic!.code).toBe(code);
      expect(diagnostic!.severity).toBe(tc.want);
      expect(diagnostic!.file).toBe("source.sql");
      expect(diagnostic!.line).toBe(2);
      expect(diagnostic!.column).toBe(12);
      expect(diagnostic!.message).toContain(`source.sql:2:12: ${tc.want} [${code}]`);
      expect(diagnostic!.message).toContain(`(suppress with -- verdict-sql: allow(${code}))`);
    }

    expect(() => createSqlGenerator({ policy, lint: { typo: "off" } })).toThrow(
      /unknown diagnostic/,
    );
    expect(() =>
      createSqlGenerator({
        policy,
        lint: { [code]: "warning" as SqlLintSeverity },
      }),
    ).toThrow(/expected error, warn, or off/);
  });
});
