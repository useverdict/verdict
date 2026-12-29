import { describe, expect, it } from "vitest";
import { parseConfig, tsCamelName } from "./config.js";
import { QUOTED_OUTER_COLUMN, splitSqlChunks, stripSqlComments } from "./model.js";

describe("unified verdict.gen.yaml config parser", () => {
  it("inherits root authorize/queries defaults, normalizes TS query names, and applies target defaults", () => {
    const cfg = parseConfig(`
version: 1
policy: ./policy.vd
authorize:
  Document:
    actions: "*"
    operations: [authorize, enforce, enumerate, filter, sql.is_authorized, sql.authorized_ids]
queries:
  - name: ImpactedServices
    query: "impacted_by(service: Service, incident: Incident)"
    inputs: [incident]
    mode: query
  - name: check_membership
    query: "member(u: User, org: Org)"
    mode: check
typescript: {}
`);
    expect(cfg.version).toBe(1);
    expect(cfg.policy).toBe("./policy.vd");
    expect(cfg.typescript).toHaveLength(1);
    expect(cfg.typescript[0]).toMatchObject({
      out: "src/generated/verdict",
      id_types: "raw",
      integer_mode: "bigint",
      sql_variants: "specialized",
      max_variants: 64,
      sql_comments: false,
      defensive_collation: false,
      use_search_path: false,
      emit_test_fake: false,
    });
    expect(cfg.typescript[0].queries.map((q) => q.name)).toEqual([
      "impactedServices",
      "checkMembership",
    ]);
    expect(Object.keys(cfg.typescript[0].authorize)).toEqual(["Document"]);
  });

  it("accepts explicit TypeScript options and SQL targets", () => {
    const config = parseConfig(`version: 1
policy: policy.vd
typescript:
  out: generated
  id_types: branded
  integer_mode: adaptive
  sql_variants: shared
  max_variants: 2
  sql_comments: true
  defensive_collation: true
  use_search_path: true
  emit_test_fake: true
  authorize:
    Document: { actions: [read, write], operations: [authorize, filter] }
  queries:
    - { name: Find, query: find(x), mode: query, inputs: [x] }
sql:
  inline: [{ src: input.sql, out: output.sql }]
  lint: { self-table-in-locking-query: warn, other: off }
`);
    expect(config.typescript[0]).toMatchObject({
      out: "generated",
      id_types: "branded",
      integer_mode: "adaptive",
      sql_variants: "shared",
      max_variants: 2,
      sql_comments: true,
      defensive_collation: true,
      use_search_path: true,
      emit_test_fake: true,
    });
    expect(config.sql).toEqual({
      inline: [{ src: "input.sql", out: "output.sql" }],
      lint: { "self-table-in-locking-query": "warn", other: "off" },
      sql_comments: false,
      defensive_collation: false,
      use_search_path: false,
    });
  });

  it.each([
    ["authorize: []", "authorize"],
    ["authorize: { 1bad: { actions: '*', operations: [authorize] } }", "authorize/1bad"],
    [
      "authorize: { Doc: { actions: [read, read], operations: [authorize, authorize] } }",
      "authorize/Doc/actions",
    ],
    ["authorize: { Doc: { actions: [], operations: [unknown], extra: true } }", "authorize/Doc"],
    ["authorize: { Doc: {} }", "authorize/Doc/actions"],
    [
      "authorize: { Doc: { actions: [read], operations: [authorize, authorize] } }",
      "authorize/Doc/operations",
    ],
    ["authorize: { Doc: { actions: [''], operations: [authorize] } }", "authorize/Doc/actions/0"],
    ["queries: {}", "queries"],
    ["queries: [{ name: q, query: q, mode: check, inputs: [x, x] }]", "queries/0/inputs"],
    ["queries: [{ name: q, query: q, mode: check, inputs: [1bad] }]", "queries/0/inputs/0"],
    ["queries: [{ name: '', query: '', mode: invalid, inputs: [x, x], extra: true }]", "queries/0"],
    ["queries: [{ inputs: [1bad] }]", "queries/0/name"],
    ["typescript: null", "typescript[0]"],
    [
      "typescript: { out: '', id_types: nope, integer_mode: nope, sql_variants: nope, unknown: true }",
      "typescript[0]/out",
    ],
    ["typescript: { sql_comments: null }", "typescript[0]/sql_comments"],
    ["typescript: { max_variants: 0 }", "typescript[0]/max_variants"],
    ["typescript: { max_variants: 1.5 }", "typescript[0]/max_variants"],
    ["typescript: { authorize: [], queries: {} }", "typescript[0]/authorize"],
    ["sql: []", "sql"],
    ["sql: { inline: [] }", "sql/inline"],
    ["sql: { inline: [{}], lint: { rule: invalid }, unknown: true }", "sql/inline/0/src"],
    ["sql: { inline: [{ src: a, out: b, extra: 1 }] }", "sql/inline/0/extra"],
    ["sql: { inline: [{ src: a, out: b }], lint: { '': warn } }", "sql/lint"],
    ["sql: { inline: [null] }", "sql/inline/0"],
    ["sql: { inline: [{ src: a, out: b }], lint: { rule: invalid } }", "sql/lint/rule"],
  ])("rejects invalid config %s", (section, path) => {
    expect(() => parseConfig(`version: 1\npolicy: p.vd\n${section}\ncatalog: c.json\n`)).toThrow(
      path,
    );
  });

  it("reports multiple errors in one section", () => {
    try {
      parseConfig(
        "version: 1\npolicy: p.vd\nsql: { inline: [{}], lint: { bad: invalid }, extra: true }",
      );
      throw new Error("expected validation failure");
    } catch (error) {
      expect(String(error)).toContain("sql/inline/0/src");
      expect(String(error)).toContain("sql/inline/0/out");
      expect(String(error)).toContain("sql/lint/bad");
      expect(String(error)).toContain("sql/extra");
    }
  });

  it("supports catalog as string, object, or array of either", () => {
    expect(parseConfig("version: 1\npolicy: p.vd\ncatalog: ./cat.json\n").catalog).toEqual([
      "./cat.json",
    ]);
    expect(parseConfig("version: 1\npolicy: p.vd\ncatalog:\n  out: ./cat.json\n").catalog).toEqual([
      "./cat.json",
    ]);
    expect(
      parseConfig("version: 1\npolicy: p.vd\ncatalog:\n  - ./a.json\n  - out: ./b.json\n").catalog,
    ).toEqual(["./a.json", "./b.json"]);
  });

  it("ignores foreign top-level keys when >= 1 known target is present, and fails when 0 match", () => {
    const ok = parseConfig(`
version: 1
policy: ./policy.vd
catalog: ./catalog.json
python:
  out: ./py
rust:
  out: ./rs
`);
    expect(ok.catalog).toEqual(["./catalog.json"]);

    expect(() =>
      parseConfig(`
version: 1
policy: ./policy.vd
python:
  out: ./py
rust:
  out: ./rs
`),
    ).toThrow(/unrecognized keys: python, rust/);
  });

  it("rejects YAML aliases, merge keys, multiple documents, and reserved JS query names", () => {
    expect(() =>
      parseConfig("version: 1\npolicy: p.vd\ncatalog: a.json\n---\nversion: 1\n"),
    ).toThrow(/one YAML document/);
    expect(() =>
      parseConfig("version: 1\npolicy: p.vd\ndefaults: &d\n  out: ./a\ncatalog: *d\n"),
    ).toThrow(/aliases/);
    expect(() =>
      parseConfig(`
version: 1
policy: p.vd
typescript:
  queries:
    - name: default
      query: "foo(x: User)"
      mode: check
`),
    ).toThrow(/Invalid TypeScript query/);
  });

  it("normalizes camelCase query identifiers cleanly", () => {
    expect(tsCamelName("ImpactedServices")).toBe("impactedServices");
    expect(tsCamelName("get_user_id")).toBe("getUserId");
    expect(tsCamelName("HTTPStatus")).toBe("httpStatus");
  });
});

describe("SQL chunk splitting and comment stripping", () => {
  it("splits outer column and repeated $N parameters while skipping quoted literals and dollar quotes", () => {
    const sql = `SELECT 1 FROM docs WHERE ${QUOTED_OUTER_COLUMN} = $1 AND note <> '$1' AND tag = $$${QUOTED_OUTER_COLUMN}$$ AND owner = $1`;
    const split = splitSqlChunks(sql, QUOTED_OUTER_COLUMN, ["query:0"], "text");
    expect(split.slots).toEqual([
      { kind: "column", index: 0 },
      { kind: "parameter", index: 0 },
      { kind: "parameter", index: 0 },
    ]);
    expect(split.chunks).toEqual([
      "SELECT 1 FROM docs WHERE ",
      " = ",
      ` AND note <> '$1' AND tag = $$${QUOTED_OUTER_COLUMN}$$ AND owner = `,
      "",
    ]);
  });

  it("strips line and block comments without touching quoted SQL", () => {
    const sql = `-- allow(u, "read", d) if owns(u, d)\nSELECT '-- keep' /* block */ FROM t WHERE a = '/* keep */'`;
    expect(stripSqlComments(sql)).toBe("SELECT '-- keep'   FROM t WHERE a = '/* keep */'");
  });
});
