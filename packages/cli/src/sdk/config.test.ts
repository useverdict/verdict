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
