import { expect, it } from "vitest";
import { buildDefinitions } from "./clause-ir/definitions.js";
import { specializeClauses } from "./clause-ir/specialize.js";
import { buildSqlPlan } from "./build-sql-plan.js";
import { emitSqlite, sqliteProfile } from "./sqlite-emitter.js";
import { createEvaluationTermCodec } from "../store/identity-codec.js";
import { DatabaseSync } from "node:sqlite";

it("projects a native mapped column through a single-use forwarding rule", () => {
  const x = { kind: "variable", name: "x" } as const;
  const definitions = buildDefinitions({
    rules: [
      {
        head: { name: "visible", terms: [x] },
        body: { kind: "predicate", predicate: { name: "doc", terms: [x] } },
      },
    ],
    sources: [
      {
        predicate: "doc",
        table: "docs",
        terms: [
          { column: "id", physicalType: "text", type: { kind: "identity", type: "Document" } },
        ],
      },
    ],
  });
  const plan = buildSqlPlan(
    specializeClauses(definitions, "visible/1", [{ slot: 0, tag: "identity:Document" }]),
    {
      profile: sqliteProfile,
      mode: "check",
      scans: new Map(),
      context: [],
      arguments: [{ slot: 0, tag: "identity:Document" }],
    },
  );
  expect(plan.ctes).toEqual([]);
  expect(plan.origins).toEqual(["query:0"]);
  expect(plan.body).toMatchObject({
    op: "select",
    block: {
      from: [{ source: { op: "table", name: "docs" } }],
      tests: expect.arrayContaining([
        expect.objectContaining({
          op: "compare",
          left: {
            op: "collate",
            input: expect.objectContaining({ op: "mappedColumn", name: "id" }),
          },
          right: { op: "bind", index: 1 },
        }),
      ]),
    },
  });
});

it("uses structured array inputs for a dialect with native array scans", () => {
  const definitions = buildDefinitions({
    rules: [],
    context: [{ predicate: "member", terms: [{ kind: "identity", type: "User" }] }],
  });
  const plan = buildSqlPlan(specializeClauses(definitions, "member/1", []), {
    profile: { ...sqliteProfile, arrayUnnest: true },
    mode: "bindings",
    scans: new Map(),
    context: [
      { name: "member", tags: ["identity:User"] },
      { name: "member", tags: ["identity:User"] },
    ],
    arguments: [{ variable: "member" }],
  });
  expect(plan.body).toMatchObject({
    op: "select",
    block: {
      from: [{ source: { op: "arrayUnnest", columns: [{ name: "v0", physical: "text" }] } }],
    },
  });
  expect(plan.origins).toEqual(["context-array:member/1:0:value"]);
});

it("bounds storage variants before expanding mapped alternatives", () => {
  const definitions = buildDefinitions({
    rules: [],
    sources: ["uuid", "text"].map((physicalType) => ({
      predicate: "member",
      table: "users",
      terms: [{ column: "id", physicalType, type: { kind: "identity" as const, type: "User" } }],
    })),
  });
  expect(() =>
    buildSqlPlan(specializeClauses(definitions, "member/1", []), {
      profile: { ...sqliteProfile, nativeTypes: new Set(["text", "uuid"]) },
      mode: "bindings",
      scans: new Map(),
      context: [],
      arguments: [{ variable: "member" }],
      maxStorageVariants: 1,
    }),
  ).toThrow(/storage variant limit/);
});

it.each([false, true])(
  "starts a strict reverse walk at the first neighbor (lateral: %s)",
  (lateralInRecursiveStep) => {
    const variable = (name: string) => ({ kind: "variable" as const, name });
    const x = variable("x"),
      y = variable("y"),
      z = variable("z");
    const call = (name: string, a: typeof x, b: typeof x) => ({
      kind: "predicate" as const,
      predicate: { name, terms: [a, b] },
    });
    const definitions = buildDefinitions({
      sources: [
        {
          predicate: "edge",
          table: "edges",
          terms: ["from", "to"].map((column) => ({
            column,
            physicalType: "text",
            type: { kind: "identity" as const, type: "Node" },
          })),
        },
      ],
      rules: [
        { head: call("path", x, y).predicate, body: call("edge", x, y) },
        {
          head: call("path", x, y).predicate,
          body: { kind: "and", conditions: [call("edge", x, z), call("path", z, y)] },
        },
      ],
    });
    const input = [{ slot: 0, tag: "identity:Node" }, {}];
    const plan = buildSqlPlan(specializeClauses(definitions, "path/2", input), {
      profile: { ...sqliteProfile, lateralInRecursiveStep },
      mode: "bindings",
      scans: new Map(),
      context: [],
      arguments: [input[0], { variable: "y" }],
    });
    expect(plan.ctes[0].body).toMatchObject({
      op: "recursive",
      seeds: [{ body: { block: { from: [{ source: { op: "table", name: "edges" } }] } } }],
      steps: [
        {
          body: {
            block: {
              from: [{ source: { op: "table" } }, { source: { op: "table" } }],
            },
          },
        },
      ],
    });
  },
);

it("shares a scan while retaining overlapping literal projections", () => {
  const x = { kind: "variable", name: "x" } as const;
  const definitions = buildDefinitions({
    rules: ["first", "second"].map((value) => ({
      head: { name: "label", terms: [x, { kind: "constant" as const, value }] },
      body: {
        kind: "predicate" as const,
        predicate: { name: "doc", terms: [x, { kind: "constant" as const, value: 1 }] },
      },
    })),
    sources: [
      {
        predicate: "doc",
        table: "docs",
        primaryKey: "id",
        terms: [
          { column: "id", physicalType: "text", type: { kind: "identity", type: "Document" } },
          {
            column: "rank",
            physicalType: "integer",
            type: { kind: "constant", valueType: "number" },
          },
        ],
      },
    ],
  });
  const plan = buildSqlPlan(specializeClauses(definitions, "label/2", []), {
    profile: sqliteProfile,
    mode: "bindings",
    scans: new Map(),
    context: [],
    arguments: [{ variable: "x" }, { variable: "label" }],
  });
  expect(plan.body).toMatchObject({
    op: "select",
    block: {
      from: [{ source: { op: "table", name: "docs" } }, { source: { op: "values" } }],
    },
  });
  const codec = createEvaluationTermCodec({
    encoding: "compact-v1",
    allocationVersion: 1,
    nextCode: 17,
    entries: [{ type: "Document", code: 16 }],
  });
  const db = new DatabaseSync(":memory:");
  try {
    db.exec("CREATE TABLE docs(id TEXT, rank INTEGER); INSERT INTO docs VALUES ('a',1), ('b',0)");
    const rows = db.prepare(emitSqlite(plan, codec)).all();
    expect(rows.map((row) => [row.t0_val, row.t1_val]).sort()).toEqual([
      ["a", "first"],
      ["a", "second"],
    ]);
  } finally {
    db.close();
  }
});

it("shares a table scan for set-valued alternatives with the same output", () => {
  const actor = { kind: "variable", name: "actor" } as const;
  const definitions = buildDefinitions({
    rules: ["reader", "editor"].map((value) => ({
      head: { name: "allowed", terms: [actor] },
      body: {
        kind: "predicate" as const,
        predicate: { name: "role", terms: [actor, { kind: "constant" as const, value }] },
      },
    })),
    sources: [
      {
        predicate: "role",
        table: "roles",
        terms: [
          { column: "actor", type: { kind: "identity", type: "User" } },
          { column: "role", type: { kind: "constant", valueType: "string" } },
        ],
      },
    ],
  });
  const plan = buildSqlPlan(specializeClauses(definitions, "allowed/1", []), {
    profile: sqliteProfile,
    mode: "bindings",
    distinct: true,
    scans: new Map(),
    context: [],
    arguments: [{ variable: "actor" }],
  });
  const db = new DatabaseSync(":memory:");
  try {
    db.exec(
      "CREATE TABLE roles(actor TEXT, role TEXT); INSERT INTO roles VALUES ('a','reader'),('a','editor'),('b','other')",
    );
    const codec = createEvaluationTermCodec({
      encoding: "compact-v1",
      allocationVersion: 1,
      nextCode: 17,
      entries: [{ type: "User", code: 16 }],
    });
    const sql = emitSqlite(plan, codec);
    expect(
      db
        .prepare(sql)
        .all()
        .map((row) => row.t0_val),
    ).toEqual(["a"]);
    expect(sql.match(/"roles"/g)).toHaveLength(1);
  } finally {
    db.close();
  }
});

it("validates nullable mapped values once per column without accepting malformed rows", () => {
  const definitions = buildDefinitions({
    rules: [],
    sources: [
      {
        predicate: "entry",
        table: "entries",
        terms: [
          { column: "label", type: { kind: "constant", valueType: "string" } },
          { column: "amount", type: { kind: "constant", valueType: "number" } },
          { column: "enabled", type: { kind: "constant", valueType: "boolean" } },
        ],
      },
    ],
  });
  const plan = buildSqlPlan(specializeClauses(definitions, "entry/3", []), {
    profile: sqliteProfile,
    mode: "bindings",
    scans: new Map(),
    context: [],
    arguments: [{ variable: "label" }, { variable: "amount" }, { variable: "enabled" }],
  });
  const codec = createEvaluationTermCodec({
    encoding: "compact-v1",
    allocationVersion: 1,
    nextCode: 16,
    entries: [],
  });
  const sql = emitSqlite(plan, codec);
  using db = new DatabaseSync(":memory:");
  db.exec(
    "CREATE TABLE entries(label, amount, enabled); INSERT INTO entries VALUES ('a',42,1),('b',NULL,1),(NULL,2,1),('c',4,0)",
  );
  expect(
    db
      .prepare(sql)
      .all()
      .map((row) => row.t0_val),
  ).toEqual(["a", "c"]);
  db.exec("INSERT INTO entries VALUES (X'01',3,1)");
  expect(() => db.prepare(sql).all()).toThrow(/malformed JSON/i);
  expect(sql.match(/typeof\(/g)).toHaveLength(3);
  expect(sql).not.toContain("IS NOT NULL");
});

it("reuses the context bind across independent role projections", () => {
  const actor = { kind: "variable", name: "actor" } as const;
  const org = { kind: "variable", name: "org" } as const;
  const doc = { kind: "variable", name: "doc" } as const;
  const definitions = buildDefinitions({
    rules: ["reader", "editor"].map((value) => ({
      head: { name: "permission", terms: [actor, { kind: "constant" as const, value }, doc] },
      body: {
        kind: "and" as const,
        conditions: [
          { kind: "predicate" as const, predicate: { name: "active", terms: [org] } },
          { kind: "predicate" as const, predicate: { name: "grant", terms: [actor, org, doc] } },
        ],
      },
    })),
    sources: [
      {
        predicate: "grant",
        table: "grants",
        terms: [
          { column: "actor", physicalType: "text", type: { kind: "identity", type: "User" } },
          { column: "org", physicalType: "text", type: { kind: "identity", type: "Org" } },
          { column: "doc", physicalType: "text", type: { kind: "identity", type: "Doc" } },
        ],
      },
    ],
    context: [{ predicate: "active", terms: [{ kind: "identity", type: "Org" }] }],
  });
  const plan = buildSqlPlan(specializeClauses(definitions, "permission/3", []), {
    profile: { ...sqliteProfile, checkStorage: false, arrayUnnest: true },
    mode: "bindings",
    distinct: true,
    scans: new Map(),
    context: [{ name: "active", tags: ["identity:Org"] }],
    arguments: [{ variable: "actor" }, { variable: "role" }, { variable: "doc" }],
  });
  const arm = {
    body: {
      op: "select",
      block: {
        from: [{ source: { op: "arrayUnnest" } }, { source: { op: "table", name: "grants" } }],
      },
    },
  };
  expect(plan.body).toMatchObject({ op: "compound", arms: [arm, arm] });
  expect(plan.origins).toEqual(["context-array:active/1:0:value"]);
});

it("checks separate deny alternatives against each candidate without a union", () => {
  const x = { kind: "variable", name: "x" } as const;
  const sources = ["docs", "blocked", "deleted"].map((table) => ({
    predicate: table,
    table,
    terms: [{ column: "id", type: { kind: "constant" as const, valueType: "string" as const } }],
  }));
  const call = (name: string) => ({ kind: "predicate" as const, predicate: { name, terms: [x] } });
  const definitions = buildDefinitions({
    sources,
    rules: [
      ...["blocked", "deleted"].map((name) => ({ head: call("deny").predicate, body: call(name) })),
      {
        head: call("visible").predicate,
        body: { kind: "and", conditions: [call("docs"), { kind: "not", condition: call("deny") }] },
      },
    ],
  });
  const plan = buildSqlPlan(specializeClauses(definitions, "visible/1", []), {
    profile: sqliteProfile,
    mode: "bindings",
    distinct: true,
    context: [],
    scans: new Map(),
    arguments: [{ variable: "x" }],
  });
  const sql = emitSqlite(
    plan,
    createEvaluationTermCodec({
      encoding: "compact-v1",
      allocationVersion: 1,
      nextCode: 16,
      entries: [],
    }),
  );
  using db = new DatabaseSync(":memory:");
  db.exec(
    "CREATE TABLE docs(id); CREATE TABLE blocked(id); CREATE TABLE deleted(id); INSERT INTO docs VALUES ('a'),('b'),('c'); INSERT INTO blocked VALUES ('a'); INSERT INTO deleted VALUES ('b')",
  );
  expect(
    db
      .prepare(sql)
      .all()
      .map((row) => row.t0_val),
  ).toEqual(["c"]);
  expect(sql).not.toContain("UNION");
});

it("preserves separate mapped columns across different predicates", () => {
  const x = { kind: "variable", name: "x" } as const;
  const names = ["first", "second", "third", "fourth", "fifth"];
  const definitions = buildDefinitions({
    sources: names.map((predicate) => ({
      predicate,
      table: "docs",
      terms: [
        { column: predicate, type: { kind: "constant" as const, valueType: "string" as const } },
      ],
    })),
    rules: names.map((name) => ({
      head: { name: "label", terms: [x] },
      body: { kind: "predicate" as const, predicate: { name, terms: [x] } },
    })),
  });
  const plan = buildSqlPlan(specializeClauses(definitions, "label/1", []), {
    profile: sqliteProfile,
    mode: "bindings",
    distinct: true,
    context: [],
    scans: new Map(),
    arguments: [{ variable: "x" }],
  });
  const sql = emitSqlite(
    plan,
    createEvaluationTermCodec({
      encoding: "compact-v1",
      allocationVersion: 1,
      nextCode: 16,
      entries: [],
    }),
  );
  using db = new DatabaseSync(":memory:");
  db.exec(
    "CREATE TABLE docs(first,second,third,fourth,fifth); INSERT INTO docs VALUES ('a','b',NULL,'d','e')",
  );
  expect(
    db
      .prepare(sql)
      .all()
      .map((row) => row.t0_val)
      .sort(),
  ).toEqual(["a", "b", "d", "e"]);
  expect(sql).not.toContain("verdict_shared");
});

it.each([false, true])(
  "shares mixed physical inputs across repeated joins (bound: %s)",
  (bound) => {
    const x = { kind: "variable", name: "x" } as const;
    const y = { kind: "variable", name: "y" } as const;
    const definitions = buildDefinitions({
      sources: ["uuid", "text"].map((physicalType) => ({
        predicate: "edge",
        table: "edge_" + physicalType,
        terms: ["src", "dst"].map((column) => ({
          column,
          physicalType,
          type: { kind: "identity" as const, type: "Node" },
        })),
      })),
      rules: [
        {
          head: { name: "linked", terms: [x, y] },
          body: {
            kind: "and",
            conditions: [
              { kind: "predicate", predicate: { name: "edge", terms: [x, y] } },
              { kind: "predicate", predicate: { name: "edge", terms: [y, x] } },
            ],
          },
        },
      ],
    });
    const args = bound ? [{ slot: 0, tag: "identity:Node" }, {}] : [];
    const plan = buildSqlPlan(specializeClauses(definitions, "linked/2", args), {
      profile: {
        ...sqliteProfile,
        checkStorage: false,
        nativeTypes: new Set(["uuid", "text"]),
        materializationHints: true,
      },
      mode: "bindings",
      distinct: true,
      context: [],
      scans: new Map(),
      arguments: [bound ? args[0] : { variable: "x" }, { variable: "y" }],
    });
    expect(plan.ctes).toHaveLength(1);
    const [source] = plan.ctes;
    expect(source).toMatchObject({ inlineHint: true, body: { op: "compound" } });
    const scan = { source: { op: "table", name: source.name } };
    expect(plan.body).toMatchObject({
      op: "select",
      block: { from: [scan, scan] },
    });
  },
);

it("keeps disjoint literal views without allowing a role from the other view", () => {
  const user = { kind: "variable", name: "user" } as const;
  const role = { kind: "variable", name: "role" } as const;
  const constant = (value: string) => ({ kind: "constant" as const, value });
  const atom = (
    name: string,
    ...terms: (typeof user | typeof role | ReturnType<typeof constant>)[]
  ) => ({ kind: "predicate" as const, predicate: { name, terms } });
  const definitions = buildDefinitions({
    sources: [
      {
        predicate: "grant",
        table: "grants",
        terms: ["user", "kind"].map((column) => ({
          column,
          type: { kind: "constant" as const, valueType: "string" as const },
        })),
      },
    ],
    rules: [
      ...["owner", "reader", "writer"].map((value) => ({
        head: atom("role", user, constant(value)).predicate,
        body: atom("grant", user, constant(value)),
      })),
      {
        head: atom("allowed", user, constant("edit")).predicate,
        body: {
          kind: "and",
          conditions: [
            atom("role", user, role),
            {
              kind: "or",
              conditions: [
                atom("eq", role, constant("owner")),
                atom("eq", role, constant("writer")),
              ],
            },
          ],
        },
      },
      {
        head: atom("allowed", user, constant("read")).predicate,
        body: atom("role", user, constant("reader")),
      },
    ],
  });
  const plan = buildSqlPlan(specializeClauses(definitions, "allowed/2", []), {
    profile: sqliteProfile,
    mode: "bindings",
    distinct: true,
    context: [],
    scans: new Map(),
    arguments: [{ variable: "user" }, { variable: "action" }],
  });
  const sql = emitSqlite(
    plan,
    createEvaluationTermCodec({
      encoding: "compact-v1",
      allocationVersion: 1,
      nextCode: 16,
      entries: [],
    }),
  );
  using db = new DatabaseSync(":memory:");
  db.exec(
    "CREATE TABLE grants(user,kind); INSERT INTO grants VALUES ('a','owner'),('b','reader'),('c','writer')",
  );
  expect(
    db
      .prepare(sql)
      .all()
      .map((row) => [row.t0_val, row.t1_val])
      .sort(),
  ).toEqual([
    ["a", "edit"],
    ["b", "read"],
    ["c", "edit"],
  ]);
  expect(sql).not.toContain("verdict_shared");
});

it("tests independent alternatives as existential probes for a bound check", () => {
  const x = { kind: "variable", name: "x" } as const;
  const names = ["first", "second"];
  const definitions = buildDefinitions({
    sources: names.map((predicate) => ({
      predicate,
      table: predicate,
      terms: [{ column: "id", type: { kind: "constant" as const, valueType: "string" as const } }],
    })),
    rules: names.map((name) => ({
      head: { name: "allowed", terms: [x] },
      body: { kind: "predicate" as const, predicate: { name, terms: [x] } },
    })),
  });
  const args = [{ slot: 0, tag: "string" }];
  const plan = buildSqlPlan(specializeClauses(definitions, "allowed/1", args), {
    profile: sqliteProfile,
    mode: "check",
    context: [],
    scans: new Map(),
    arguments: args,
  });
  const sql = emitSqlite(
    plan,
    createEvaluationTermCodec({
      encoding: "compact-v1",
      allocationVersion: 1,
      nextCode: 16,
      entries: [],
    }),
  );
  using db = new DatabaseSync(":memory:");
  db.exec(
    "CREATE TABLE first(id); CREATE TABLE second(id); INSERT INTO first VALUES ('a'); INSERT INTO second VALUES ('b')",
  );
  const check = db.prepare(sql);
  expect(["a", "b", "c"].map((id) => !!check.get({ 1: id }))).toEqual([true, true, false]);
  expect(sql).not.toContain("UNION");
});

it.each([true, false])(
  "retains narrower grants only for bag queries or different actions (set: %s)",
  (distinct) => {
    const x = { kind: "variable", name: "x" } as const;
    const atom = (name: string) => ({
      kind: "predicate" as const,
      predicate: { name, terms: [x] },
    });
    const head = (value: string) => ({
      name: "allowed",
      terms: [x, { kind: "constant" as const, value }],
    });
    const definitions = buildDefinitions({
      sources: ["direct", "extra"].map((predicate) => ({
        predicate,
        table: predicate,
        primaryKey: "id",
        terms: [
          { column: "id", type: { kind: "constant" as const, valueType: "string" as const } },
        ],
      })),
      rules: [
        {
          head: atom("link").predicate,
          body: {
            kind: "and",
            conditions: [
              atom("direct"),
              atom("extra"),
              { kind: "predicate", predicate: { name: "eq", terms: [x, x] } },
            ],
          },
        },
        { head: head("read"), body: atom("direct") },
        {
          head: head("read"),
          body: {
            kind: "and",
            conditions: [atom("link"), { kind: "not", condition: atom("missing") }],
          },
        },
        { head: head("write"), body: atom("extra") },
      ],
    });
    const plan = buildSqlPlan(specializeClauses(definitions, "allowed/2", []), {
      profile: sqliteProfile,
      mode: "bindings",
      distinct,
      context: [],
      scans: new Map(),
      arguments: [{ variable: "x" }, { variable: "action" }],
    });
    const sql = emitSqlite(
      plan,
      createEvaluationTermCodec({
        encoding: "compact-v1",
        allocationVersion: 1,
        nextCode: 16,
        entries: [],
      }),
    );
    using db = new DatabaseSync(":memory:");
    db.exec(
      "CREATE TABLE direct(id); CREATE TABLE extra(id); INSERT INTO direct VALUES ('a'),('b'); INSERT INTO extra VALUES ('a')",
    );
    expect(
      db
        .prepare(sql)
        .all()
        .map((r) => String(r.t0_val) + r.t1_val)
        .sort(),
    ).toEqual(distinct ? ["aread", "awrite", "bread"] : ["aread", "aread", "awrite", "bread"]);
    expect(sql).not.toContain("verdict_shared");
  },
);

it("prunes a head whose equality assigns a different policy literal", () => {
  const x = { kind: "variable", name: "x" } as const;
  const literal = (value: string) => ({ kind: "constant" as const, value });
  const definitions = buildDefinitions({
    rules: ["read", "write"].map((value) => ({
      head: { name: "allow", terms: [x] },
      body: { kind: "predicate" as const, predicate: { name: "eq", terms: [x, literal(value)] } },
    })),
  });
  const selected = specializeClauses(definitions, "allow/1", [
    { literal: literal("read"), tag: "string" },
  ]);
  expect(selected.definitions.get("allow/1")!.clauses.map((c) => c.index)).toEqual([0]);
});

it("preserves correlated denial for the guarded caller", () => {
  const x = { kind: "variable", name: "x" } as const;
  const call = (name: string) => ({ kind: "predicate" as const, predicate: { name, terms: [x] } });
  const definitions = buildDefinitions({
    sources: ["direct", "other"].map((predicate) => ({
      predicate,
      table: predicate,
      terms: [{ column: "id", type: { kind: "constant" as const, valueType: "string" as const } }],
    })),
    rules: [
      { head: call("allow").predicate, body: call("direct") },
      { head: call("allow").predicate, body: call("other") },
      { head: call("deny").predicate, body: call("direct") },
      {
        head: call("visible").predicate,
        body: {
          kind: "and",
          conditions: [call("allow"), { kind: "not", condition: call("deny") }],
        },
      },
    ],
  });
  const plan = buildSqlPlan(specializeClauses(definitions, "visible/1", []), {
    profile: sqliteProfile,
    mode: "bindings",
    distinct: true,
    context: [],
    scans: new Map(),
    arguments: [{ variable: "x" }],
  });
  const sql = emitSqlite(
    plan,
    createEvaluationTermCodec({
      encoding: "compact-v1",
      allocationVersion: 1,
      nextCode: 16,
      entries: [],
    }),
  );
  using db = new DatabaseSync(":memory:");
  db.exec(
    "CREATE TABLE direct(id); CREATE TABLE other(id); INSERT INTO direct VALUES ('a'),('b'); INSERT INTO other VALUES ('b'),('c')",
  );
  expect(
    db
      .prepare(sql)
      .all()
      .map((row) => row.t0_val),
  ).toEqual(["c"]);
  expect(sql).not.toContain("verdict_shared");
});

it("uses a single set projection for an identity-ordering guard and its matches", () => {
  const x = { kind: "variable", name: "x" } as const;
  const y = { kind: "variable", name: "y" } as const;
  const definitions = buildDefinitions({
    rules: [
      {
        head: { name: "allowed", terms: [x] },
        body: {
          kind: "and",
          conditions: [
            { kind: "predicate", predicate: { name: "scope", terms: [x, y] } },
            {
              kind: "predicate",
              predicate: { name: "lt", terms: [y, { kind: "constant", value: 5 }] },
            },
          ],
        },
      },
    ],
  });
  const plan = buildSqlPlan(specializeClauses(definitions, "allowed/1", []), {
    profile: { ...sqliteProfile, useNativeLayouts: false },
    mode: "bindings",
    distinct: true,
    scans: new Map([
      [
        "scope/2",
        {
          table: "scope",
          terms: [
            { typeCode: "k0", val: "v0" },
            { typeCode: "k1", val: "v1" },
          ],
        },
      ],
    ]),
    context: [],
    arguments: [{ variable: "x" }],
  });
  const sql = emitSqlite(
    plan,
    createEvaluationTermCodec({
      encoding: "compact-v1",
      allocationVersion: 1,
      nextCode: 17,
      entries: [{ type: "Doc", code: 16 }],
    }),
  );
  using db = new DatabaseSync(":memory:");
  db.exec("CREATE TABLE scope(k0,v0,k1,v1); INSERT INTO scope VALUES (16,'a',3,4),(16,'b',3,9)");
  const query = db.prepare(sql);
  expect(query.all().map((r) => r.t0_val)).toEqual(["a"]);
  db.exec("DELETE FROM scope");
  expect(query.all()).toEqual([]);
  db.exec("INSERT INTO scope VALUES (16,'b',16,'c')");
  expect(query.all()).toEqual([expect.objectContaining({ invalid_identity_operand: 1 })]);
  expect(sql).not.toContain("UNION");
});

it("deduplicates results when direct rules cover helper alternatives", () => {
  const x = { kind: "variable", name: "x" } as const;
  const call = (name: string) => ({ kind: "predicate" as const, predicate: { name, terms: [x] } });
  const definitions = buildDefinitions({
    sources: ["direct", "other", "extra"].map((predicate) => ({
      predicate,
      table: predicate,
      terms: [{ column: "id", type: { kind: "constant" as const, valueType: "string" as const } }],
    })),
    rules: [
      {
        head: call("link").predicate,
        body: { kind: "and", conditions: [call("direct"), call("extra")] },
      },
      { head: call("link").predicate, body: call("other") },
      { head: call("visible").predicate, body: call("direct") },
      { head: call("visible").predicate, body: call("other") },
      { head: call("visible").predicate, body: call("link") },
    ],
  });
  const plan = buildSqlPlan(specializeClauses(definitions, "visible/1", []), {
    profile: sqliteProfile,
    mode: "bindings",
    distinct: true,
    context: [],
    scans: new Map(),
    arguments: [{ variable: "x" }],
  });
  const sql = emitSqlite(
    plan,
    createEvaluationTermCodec({
      encoding: "compact-v1",
      allocationVersion: 1,
      nextCode: 16,
      entries: [],
    }),
  );
  using db = new DatabaseSync(":memory:");
  db.exec(
    "CREATE TABLE direct(id); CREATE TABLE other(id); CREATE TABLE extra(id); INSERT INTO direct VALUES ('a'),('b'); INSERT INTO other VALUES ('b'),('c')",
  );
  expect(
    db
      .prepare(sql)
      .all()
      .map((row) => row.t0_val)
      .sort(),
  ).toEqual(["a", "b", "c"]);
  expect(sql).not.toContain("verdict_shared");
});

it("keeps distinct joins in projected alternatives", () => {
  const x = { kind: "variable", name: "x" } as const;
  const call = (name: string) => ({ kind: "predicate" as const, predicate: { name, terms: [x] } });
  const definitions = buildDefinitions({
    sources: ["direct", "blocked", "extra"].map((predicate) => ({
      predicate,
      table: predicate,
      terms: [{ column: "id", type: { kind: "constant" as const, valueType: "string" as const } }],
    })),
    rules: [
      {
        head: call("visible").predicate,
        body: {
          kind: "and",
          conditions: [call("direct"), { kind: "not", condition: call("blocked") }],
        },
      },
      {
        head: call("visible").predicate,
        body: { kind: "and", conditions: [call("direct"), call("extra")] },
      },
    ],
  });
  const plan = buildSqlPlan(specializeClauses(definitions, "visible/1", []), {
    profile: sqliteProfile,
    mode: "bindings",
    distinct: true,
    context: [],
    scans: new Map(),
    arguments: [{ variable: "x" }],
  });
  const sql = emitSqlite(
    plan,
    createEvaluationTermCodec({
      encoding: "compact-v1",
      allocationVersion: 1,
      nextCode: 16,
      entries: [],
    }),
  );
  using db = new DatabaseSync(":memory:");
  db.exec(
    "CREATE TABLE direct(id); CREATE TABLE blocked(id); CREATE TABLE extra(id); INSERT INTO direct VALUES ('a'),('b'),('c'); INSERT INTO blocked VALUES ('b'),('c'); INSERT INTO extra VALUES ('b'),('b')",
  );
  expect(
    db
      .prepare(sql)
      .all()
      .map((row) => row.t0_val)
      .sort(),
  ).toEqual(["a", "b"]);
  expect(sql).toContain("UNION");
});
