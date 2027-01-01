import { expect, it } from "vitest";
import { NodeSqliteAdapter } from "../store/node-adapter.js";
import { SqliteFactStore } from "../store/sqlite.js";
import type { Condition, GroundTerm, Query, Rule } from "../types.js";
import { compileProgram, deriveSemanticCacheIdentity, specialize } from "./query.js";
import { createExperimentalRuntime } from "./execution/execute.js";
import { createSqliteLowering } from "./sqlite-lowering.js";
import type { StoreCapabilities } from "./contracts.js";
import { decodeWitness } from "./witness.js";
import { formatPublicResult } from "./public-results.js";

const x = { kind: "variable" as const, name: "x" };
const y = { kind: "variable" as const, name: "y" };
const values: GroundTerm[] = [
  { kind: "constant", value: "1" },
  { kind: "constant", value: 1 },
  { kind: "constant", value: true },
  { kind: "identity", type: "User", id: "1" },
  { kind: "identity", type: "Team", id: "1" },
];
const caps: StoreCapabilities = {
  identityCodec: { encoding: "compact-v1", allocationVersion: 1, nextCode: 16, entries: [] },
  key: "public-results-single",
  sqlite: { version: "3.50", sourceId: "test" },
  schemaRevision: "1",
  layout: {
    kind: "single-table",
    table: "facts",
    predicateColumn: "name",
    arityColumn: "arity",
    factIdColumn: "rowid",
    terms: [1, 2, 3].map((i) => ({
      typeCode: `t${i}_type_code`,
      val: `t${i}_val`,
    })),
  },
  recursiveCte: {
    supported: true,
    maxRecursiveReferences: 1,
    recursiveReferenceInSubquery: false,
    mutualRecursion: false,
    compoundRecursiveTerms: true,
  },
  limits: { maxParameters: 32766, maxCompoundTerms: 500, maxSqlBytes: 1_000_000 },
};
const atom = (name: string, terms: Query["terms"] = [x]): Condition => ({
  kind: "predicate",
  predicate: { name, terms },
});
const head = { name: "p", terms: [x] };

it.each([
  {
    name: "source OR",
    rules: [{ head, body: { kind: "or", conditions: [atom("left"), atom("right")] } }] as Rule[],
    facts: values.flatMap((term) => ["left", "right"].map((name) => ({ name, terms: [term] }))),
  },
  {
    name: "repeated clauses",
    rules: [1, 2].map(() => ({ head, body: atom("left") })),
    facts: values.map((term) => ({ name: "left", terms: [term] })),
  },
  {
    name: "body-local projection",
    rules: [{ head, body: atom("pair", [x, y]) }],
    facts: values.flatMap((term) =>
      ["a", "b"].map((value) => ({
        name: "pair",
        terms: [term, { kind: "constant" as const, value }],
      })),
    ),
  },
])("preserves public multiplicity for $name", ({ rules, facts }) => {
  const adapter = new NodeSqliteAdapter(":memory:");
  const store = new SqliteFactStore(adapter);
  try {
    facts.forEach((fact) => store.insert(fact));
    const query = { name: "p", terms: [x] };
    const expected = values.flatMap((term) => [1, 2].map(() => ({ x: term })));
    const actual = execute(adapter, rules, query, "public-bag");
    expect(actual.kind).toBe("success");
    if (actual.kind !== "success") throw Error(actual.reason);
    expect(actual.rawMultiplicity.kind).toBe("observed");
    if (actual.rawMultiplicity.kind !== "observed") throw Error(actual.rawMultiplicity.reason);
    expect(sorted(actual.rawMultiplicity.bindings)).toEqual(sorted(expected));
    expect(actual.answer).toMatchObject({ kind: "bindings", bindings: expect.any(Array) });
    if (actual.answer.kind === "bindings") expect(actual.answer.bindings).toHaveLength(5);
    const normalized = execute(adapter, rules, query, "typed-set");
    expect(normalized).toMatchObject({
      kind: "success",
      rawMultiplicity: { kind: "observed", bindings: expect.any(Array) },
    });
    if (normalized.kind === "success" && normalized.rawMultiplicity.kind === "observed")
      expect(normalized.rawMultiplicity.bindings).toHaveLength(5);
  } finally {
    adapter.clearStatementCache();
  }
});

it("keeps recursive membership set-valued for nonrecursive callers", () => {
  const adapter = new NodeSqliteAdapter(":memory:");
  const store = new SqliteFactStore(adapter);
  const rules: Rule[] = [
    { head: { name: "recursive", terms: [x] }, body: atom("seed") },
    { head: { name: "recursive", terms: [x] }, body: atom("recursive") },
    ...[1, 2].map(() => ({ head, body: atom("recursive") })),
  ];
  try {
    values.forEach((term) => store.insert({ name: "seed", terms: [term] }));
    const direct = execute(adapter, rules, { name: "recursive", terms: [x] }, "public-bag");
    expect(direct).toMatchObject({
      kind: "success",
      rawMultiplicity: { kind: "observed", bindings: expect.any(Array) },
    });
    if (direct.kind === "success" && direct.rawMultiplicity.kind === "observed")
      expect(direct.rawMultiplicity.bindings).toHaveLength(5);
    const caller = execute(adapter, rules, { name: "p", terms: [x] }, "public-bag");
    if (caller.kind !== "success" || caller.rawMultiplicity.kind !== "observed")
      throw Error("Expected complete bindings");
    expect(caller.rawMultiplicity.bindings).toHaveLength(10);
  } finally {
    adapter.clearStatementCache();
  }
});

it("does not share SQL identities between public bags and experiment sets", () => {
  const plan = specialize(
    compileProgram({ rules: [], programId: "identity" }),
    { query: head, result: "bindings" },
    caps,
  );
  if (plan.kind !== "ok") throw Error(plan.reason);
  const publicMode = createSqliteLowering({ rules: [] });
  const standard = createSqliteLowering({ rules: [] }, "typed-set");
  expect(publicMode.deriveSqlCacheIdentity(plan.plan, caps)).not.toEqual(
    standard.deriveSqlCacheIdentity(plan.plan, caps),
  );
});

it("formats raw duplicate tagged bindings without exposing clause-local variables", () => {
  const rows = values.flatMap((term) =>
    [1, 2].map(() =>
      Object.fromEntries([
        ["__proto__", term],
        ["local", term],
      ]),
    ),
  );
  const result = formatPublicResult(
    {
      kind: "success",
      normalization: "typed-set",
      answer: { kind: "bindings", bindings: values.map((term) => ({ ["__proto__"]: term })) },
      rawMultiplicity: { kind: "observed", bindings: rows },
    },
    { name: "p", terms: [{ kind: "variable", name: "__proto__" }] },
  );
  expect(JSON.parse(JSON.stringify(result))).toEqual({
    kind: "bindings",
    bindings: values.flatMap((term) => [1, 2].map(() => ({ ["__proto__"]: term }))),
  });
});

it.each(["invalid", "unsupported", "execution-error", "incomplete"] as const)(
  "preserves %s instead of returning denial",
  (kind) => {
    const failure = { kind, code: "specific-code", reason: "specific reason", diagnostics: [] };
    expect(() => formatPublicResult(failure, head)).toThrow(
      expect.objectContaining({ kind, code: "specific-code", message: "specific reason" }),
    );
  },
);

it("rejects unavailable raw multiplicity instead of exposing normalized bindings", () => {
  expect(() =>
    formatPublicResult(
      {
        kind: "success",
        normalization: "typed-set",
        answer: { kind: "bindings", bindings: [{ x: values[0] }] },
        rawMultiplicity: { kind: "unavailable", reason: "not observed" },
      },
      head,
    ),
  ).toThrow(expect.objectContaining({ kind: "unsupported", code: "public-multiplicity" }));
});

it("keeps stored facts additive when rules fail or derive another typed value", () => {
  const adapter = new NodeSqliteAdapter(":memory:");
  const store = new SqliteFactStore(adapter);
  const rules: Rule[] = [{ head, body: atom("derived") }];
  store.insert({ name: "p", terms: [values[0]] });
  store.insert({ name: "derived", terms: [values[1]] });
  const outcome = execute(adapter, rules, head, "public-bag");
  if (outcome.kind !== "success" || outcome.answer.kind !== "bindings")
    throw Error("Expected bindings");
  expect(sorted(outcome.answer.bindings)).toEqual(sorted([{ x: values[0] }, { x: values[1] }]));
  const publicResult = formatPublicResult(outcome, head);
  if (publicResult.kind !== "bindings") throw Error("Expected public bindings");
  expect(new Set(sorted(publicResult.bindings))).toEqual(new Set(sorted(outcome.answer.bindings)));
  for (const value of [values[0], values[1]]) {
    const query = { name: "p", terms: [value] };
    expect(formatPublicResult(execute(adapter, rules, query, "public-bag"), query)).toEqual({
      kind: "boolean",
      result: true,
    });
  }
});

it("keeps a stored fact additive when an empty-OR rule fails", () => {
  const adapter = new NodeSqliteAdapter(":memory:");
  const store = new SqliteFactStore(adapter);
  const value = values[0];
  const rules: Rule[] = [{ head, body: { kind: "or", conditions: [] } }];
  const query = { name: "p", terms: [value] };
  store.insert({ name: "p", terms: [value] });
  try {
    const outcome = execute(adapter, rules, query, "public-bag");
    expect(outcome.kind, outcome.kind === "success" ? undefined : outcome.reason).toBe("success");
    expect(formatPublicResult(outcome, query)).toEqual({ kind: "boolean", result: true });
  } finally {
    adapter.clearStatementCache();
  }
});

it("skips an unreachable unbound comparison after an empty conjunction prefix", () => {
  const adapter = new NodeSqliteAdapter(":memory:");
  const store = new SqliteFactStore(adapter);
  const value = values[0];
  const unreachable = { kind: "variable" as const, name: "unreachable" };
  const rules: Rule[] = [
    {
      head,
      body: {
        kind: "and",
        conditions: [
          { kind: "or", conditions: [] },
          atom("gt", [unreachable, { kind: "constant", value: 0 }]),
        ],
      },
    },
  ];
  const query = { name: "p", terms: [value] };
  store.insert({ name: "p", terms: [value] });
  try {
    const outcome = execute(adapter, rules, query, "public-bag");
    expect(outcome.kind, outcome.kind === "success" ? undefined : outcome.reason).toBe("success");
    expect(formatPublicResult(outcome, query)).toEqual({ kind: "boolean", result: true });
  } finally {
    adapter.clearStatementCache();
  }
});

it("binds ground head-only variables through a clause return", () => {
  const actor = { kind: "variable" as const, name: "actor" };
  const action = { kind: "variable" as const, name: "action" };
  const resource = { kind: "variable" as const, name: "resource" };
  const principal = { kind: "identity" as const, type: "User", id: "alice" };
  const object = { kind: "identity" as const, type: "Document", id: "doc1" };
  const read = { kind: "constant" as const, value: "read" };
  const admin = { kind: "constant" as const, value: "admin" };
  const rules: Rule[] = [
    {
      head: { name: "allow", terms: [actor, action, resource] },
      body: atom("role", [actor, admin]),
    },
  ];
  const query = { name: "allow", terms: [principal, read, object] };
  const adapter = new NodeSqliteAdapter(":memory:");
  const store = new SqliteFactStore(adapter);
  store.insert({ name: "role", terms: [principal, admin] });
  try {
    const outcome = execute(adapter, rules, query, "public-bag");
    expect(outcome.kind, outcome.kind === "success" ? undefined : outcome.reason).toBe("success");
    expect(formatPublicResult(outcome, query)).toEqual({ kind: "boolean", result: true });
  } finally {
    adapter.clearStatementCache();
  }
});

it.each([
  { name: "matching", right: "read", expected: true },
  { name: "different", right: "write", expected: false },
])("preserves $name repeated ground head-only positions", ({ right, expected }) => {
  const actor = { kind: "variable" as const, name: "actor" };
  const permission = { kind: "variable" as const, name: "permission" };
  const principal = { kind: "identity" as const, type: "User", id: "alice" };
  const read = { kind: "constant" as const, value: "read" };
  const compared = { kind: "constant" as const, value: right };
  const admin = { kind: "constant" as const, value: "admin" };
  const rules: Rule[] = [
    {
      head: { name: "allowed_pair", terms: [actor, permission, permission] },
      body: atom("role", [actor, admin]),
    },
  ];
  const query = { name: "allowed_pair", terms: [principal, read, compared] };
  const adapter = new NodeSqliteAdapter(":memory:");
  const store = new SqliteFactStore(adapter);
  store.insert({ name: "role", terms: [principal, admin] });
  try {
    const outcome = execute(adapter, rules, query, "public-bag");
    expect(outcome.kind, outcome.kind === "success" ? undefined : outcome.reason).toBe("success");
    expect(formatPublicResult(outcome, query)).toEqual({ kind: "boolean", result: expected });
  } finally {
    adapter.clearStatementCache();
  }
});

it("propagates ground head-only values through a nested nonrecursive demand", () => {
  const actor = { kind: "variable" as const, name: "actor" };
  const action = { kind: "variable" as const, name: "action" };
  const resource = { kind: "variable" as const, name: "resource" };
  const principal = { kind: "identity" as const, type: "User", id: "alice" };
  const object = { kind: "identity" as const, type: "Document", id: "doc1" };
  const read = { kind: "constant" as const, value: "read" };
  const admin = { kind: "constant" as const, value: "admin" };
  const rules: Rule[] = [
    {
      head: { name: "allow", terms: [actor, action, resource] },
      body: atom("eligible", [actor, action, resource]),
    },
    {
      head: { name: "eligible", terms: [actor, action, resource] },
      body: atom("role", [actor, admin]),
    },
  ];
  const query = { name: "allow", terms: [principal, read, object] };
  const adapter = new NodeSqliteAdapter(":memory:");
  const store = new SqliteFactStore(adapter);
  store.insert({ name: "role", terms: [principal, admin] });
  try {
    const outcome = execute(adapter, rules, query, "public-bag");
    expect(outcome.kind, outcome.kind === "success" ? undefined : outcome.reason).toBe("success");
    expect(formatPublicResult(outcome, query)).toEqual({ kind: "boolean", result: true });
  } finally {
    adapter.clearStatementCache();
  }
});

it("materializes distinct ground demand variants for one helper", () => {
  const actor = { kind: "variable" as const, name: "actor" };
  const action = { kind: "variable" as const, name: "action" };
  const resource = { kind: "variable" as const, name: "resource" };
  const requestedAction = { kind: "variable" as const, name: "requestedAction" };
  const principal = { kind: "identity" as const, type: "User", id: "alice" };
  const object = { kind: "identity" as const, type: "Document", id: "doc1" };
  const read = { kind: "constant" as const, value: "read" };
  const write = { kind: "constant" as const, value: "write" };
  const admin = { kind: "constant" as const, value: "admin" };
  const rules: Rule[] = [
    {
      head: { name: "permission", terms: [actor, read, resource] },
      body: atom("eligible", [actor, read, resource]),
    },
    {
      head: { name: "permission", terms: [actor, write, resource] },
      body: atom("eligible", [actor, write, resource]),
    },
    {
      head: { name: "eligible", terms: [actor, action, resource] },
      body: atom("role", [actor, admin]),
    },
  ];
  const query = { name: "permission", terms: [principal, requestedAction, object] };
  const adapter = new NodeSqliteAdapter(":memory:");
  const store = new SqliteFactStore(adapter);
  store.insert({ name: "role", terms: [principal, admin] });
  try {
    const outcome = execute(adapter, rules, query, "public-bag");
    expect(outcome.kind, outcome.kind === "success" ? undefined : outcome.reason).toBe("success");
    const result = formatPublicResult(outcome, query);
    if (result.kind !== "bindings") throw Error("Expected bindings");
    expect(sorted(result.bindings)).toEqual(
      sorted([{ requestedAction: read }, { requestedAction: write }]),
    );
  } finally {
    adapter.clearStatementCache();
  }
});

it("deduplicates equal runtime values from distinct ground demand origins", () => {
  const result = { kind: "variable" as const, name: "result" };
  const left = { kind: "variable" as const, name: "left" };
  const right = { kind: "variable" as const, name: "right" };
  const action = { kind: "variable" as const, name: "action" };
  const granted = { kind: "variable" as const, name: "granted" };
  const output = { kind: "variable" as const, name: "output" };
  const read = { kind: "constant" as const, value: "read" };
  const ok = { kind: "constant" as const, value: "ok" };
  const rules: Rule[] = [
    {
      head: { name: "permitted", terms: [result, left, right] },
      body: {
        kind: "and",
        conditions: [atom("eligible", [left, result]), atom("eligible", [right, result])],
      },
    },
    {
      head: { name: "eligible", terms: [action, granted] },
      body: atom("grant", [granted]),
    },
  ];
  const query = { name: "permitted", terms: [output, read, read] };
  const adapter = new NodeSqliteAdapter(":memory:");
  const store = new SqliteFactStore(adapter);
  store.insert({ name: "grant", terms: [ok] });
  try {
    const outcome = execute(adapter, rules, query, "public-bag");
    expect(outcome.kind, outcome.kind === "success" ? undefined : outcome.reason).toBe("success");
    if (
      outcome.kind !== "success" ||
      outcome.answer.kind !== "bindings" ||
      outcome.rawMultiplicity.kind !== "observed"
    )
      throw Error("Expected complete bindings");
    expect(outcome.answer.bindings).toEqual([{ output: ok }]);
    expect(outcome.rawMultiplicity.bindings).toEqual([{ output: ok }]);
  } finally {
    adapter.clearStatementCache();
  }
});

it("keeps a free head-only output outside the finite binding domain", () => {
  const actor = { kind: "variable" as const, name: "actor" };
  const action = { kind: "variable" as const, name: "action" };
  const resource = { kind: "variable" as const, name: "resource" };
  const requestedAction = { kind: "variable" as const, name: "requestedAction" };
  const principal = { kind: "identity" as const, type: "User", id: "alice" };
  const object = { kind: "identity" as const, type: "Document", id: "doc1" };
  const admin = { kind: "constant" as const, value: "admin" };
  const rules: Rule[] = [
    {
      head: { name: "allow", terms: [actor, action, resource] },
      body: atom("role", [actor, admin]),
    },
  ];
  const query = { name: "allow", terms: [principal, requestedAction, object] };
  const adapter = new NodeSqliteAdapter(":memory:");
  const store = new SqliteFactStore(adapter);
  store.insert({ name: "role", terms: [principal, admin] });
  try {
    expect(execute(adapter, rules, query, "public-bag")).toMatchObject({
      kind: "invalid",
      code: "unbound-output",
    });
  } finally {
    adapter.clearStatementCache();
  }
});

const c = (value: string | number | boolean): GroundTerm => ({ kind: "constant", value });
const and = (...conditions: Condition[]): Condition => ({ kind: "and", conditions });
const or = (...conditions: Condition[]): Condition => ({ kind: "or", conditions });
const eq = (left: Query["terms"][number], right: Query["terms"][number]) =>
  atom("eq", [left, right]);

it("keeps independent OR continuations within SQL compound limits after equality", () => {
  const adapter = new NodeSqliteAdapter(":memory:");
  const store = new SqliteFactStore(adapter);
  try {
    store.insert({ name: "value", terms: [c("read")] });
    const body = and(
      eq(x, c("read")),
      ...Array.from({ length: 9 }, () => or(atom("value"), atom("value"))),
    );
    const outcome = execute(
      adapter,
      [{ head, body }],
      { name: "p", terms: [x] },
      "public-bag",
      "bindings",
      600,
    );
    expect(outcome, outcome.kind === "success" ? undefined : outcome.reason).toMatchObject({
      kind: "success",
      rawMultiplicity: { kind: "observed" },
    });
    if (outcome.kind !== "success" || outcome.rawMultiplicity.kind !== "observed")
      throw Error("Expected concrete bindings");
    expect(outcome.rawMultiplicity.bindings).toHaveLength(512);
    expect(
      outcome.rawMultiplicity.bindings.every(
        (binding) => sorted([binding.x])[0] === sorted([c("read")])[0],
      ),
    ).toBe(true);
  } finally {
    adapter.clearStatementCache();
  }
});

it.each([
  { name: "unqualified", body: eq(x, y), result: true },
  {
    name: "same primitive type",
    body: eq({ ...x, qualifier: "int" }, { ...y, qualifier: "int" }),
    result: true,
  },
  {
    name: "conflicting primitive types",
    body: eq({ ...x, qualifier: "int" }, { ...y, qualifier: "string" }),
    result: false,
  },
  {
    name: "primitive and identity types",
    body: eq({ ...x, qualifier: "int" }, { ...y, qualifier: "User" }),
    result: false,
  },
  {
    name: "same identity type",
    body: eq({ ...x, qualifier: "User" }, { ...y, qualifier: "User" }),
    result: true,
  },
  {
    name: "conflicting identity types",
    body: eq({ ...x, qualifier: "User" }, { ...y, qualifier: "Team" }),
    result: false,
  },
  {
    name: "transitive identity type conflict",
    body: and(
      eq({ ...x, qualifier: "User" }, y),
      eq(y, { kind: "variable", name: "z", qualifier: "Team" }),
    ),
    result: false,
  },
])("resolves existential equality without fabricated values: $name", ({ body, result }) => {
  const adapter = new NodeSqliteAdapter(":memory:");
  new SqliteFactStore(adapter);
  const query = { name: "p", terms: [] };
  try {
    const rules = [{ head: query, body }];
    for (const mode of ["bindings"] as const) {
      const outcome = execute(adapter, rules, query, "public-bag", mode);
      expect(outcome, outcome.kind === "success" ? mode : outcome.reason).toMatchObject({
        kind: "success",
        answer: { bindings: result ? [{}] : [] },
      });
    }
  } finally {
    adapter.clearStatementCache();
  }
});

it.each([
  { name: "literal binding", body: eq(x, c("read")), facts: [], expected: [c("read")] },
  {
    name: "delayed alias",
    body: and(eq(x, y), atom("value", [y])),
    facts: values,
    expected: values,
  },
  {
    name: "alias cycle",
    body: and(eq(x, y), eq(y, x), atom("value", [y])),
    facts: values,
    expected: values,
  },
  {
    name: "independent alternatives",
    body: or(eq(x, c("read")), eq(x, c("write"))),
    facts: [],
    expected: [c("read"), c("write")],
  },
  {
    name: "conflict isolation",
    body: or(and(eq(x, c("read")), eq(x, c("write"))), eq(x, c("ok"))),
    facts: [],
    expected: [c("ok")],
  },
  {
    name: "branch alias continuation",
    body: and(or(eq(x, y), eq(x, c("fixed"))), atom("value", [y])),
    facts: [c("a")],
    expected: [c("a"), c("fixed")],
  },
  {
    name: "repeated variable",
    body: and(eq(x, y), atom("pair", [x, y])),
    facts: [],
    expected: [c("same")],
  },
])("unifies scalar and identity terms: $name", ({ body, facts, expected }) => {
  const adapter = new NodeSqliteAdapter(":memory:");
  const store = new SqliteFactStore(adapter);
  try {
    facts.forEach((term) => store.insert({ name: "value", terms: [term] }));
    store.insert({ name: "pair", terms: [c("same"), c("same")] });
    store.insert({ name: "pair", terms: [c("a"), c("b")] });
    const rules = [{ head, body }];
    const result = execute(adapter, rules, { name: "p", terms: [x] }, "public-bag");
    expect(result).toMatchObject({ kind: "success", rawMultiplicity: { kind: "observed" } });
    if (result.kind !== "success" || result.rawMultiplicity.kind !== "observed")
      throw Error("Expected bindings");
    expect(sorted(result.rawMultiplicity.bindings)).toEqual(sorted(expected.map((x) => ({ x }))));
    for (const term of [...expected, c("missing")]) {
      const check = execute(adapter, rules, { name: "p", terms: [term] }, "typed-set");
      expect(check).toMatchObject({
        kind: "success",
        answer: {
          bindings: expected.some((v) => sorted([v])[0] === sorted([term])[0]) ? [{}] : [],
        },
      });
    }
  } finally {
    adapter.clearStatementCache();
  }
});

it("unifies through finite rule calls and recursive rules", () => {
  const adapter = new NodeSqliteAdapter(":memory:");
  new SqliteFactStore(adapter);
  const rules: Rule[] = [
    { head: { name: "base", terms: [x] }, body: eq(x, c("read")) },
    { head: { name: "recursive", terms: [x] }, body: atom("base") },
    { head: { name: "recursive", terms: [x] }, body: and(eq(x, y), atom("recursive", [y])) },
    { head, body: atom("recursive") },
  ];
  try {
    expect(execute(adapter, rules, { name: "p", terms: [x] }, "public-bag")).toMatchObject({
      kind: "success",
      answer: { bindings: [{ x: c("read") }] },
    });
  } finally {
    adapter.clearStatementCache();
  }
});

it.each(
  ["policy-literal", "fact-column"].flatMap((source) =>
    [false, true].map((nested) => ({ source, nested })),
  ),
)(
  "passes caller bindings into equality-only helpers: $source, nested=$nested",
  ({ source, nested }) => {
    const adapter = new NodeSqliteAdapter(":memory:");
    const store = new SqliteFactStore(adapter);
    const rules: Rule[] = [
      { head: { name: "same", terms: [x, y] }, body: eq(x, y) },
      ...(nested ? [{ head: { name: "wrapped", terms: [x, y] }, body: atom("same", [x, y]) }] : []),
      {
        head,
        body: and(
          source === "policy-literal" ? eq(y, c("read")) : atom("value", [y]),
          atom(nested ? "wrapped" : "same", [x, y]),
        ),
      },
    ];
    try {
      values.forEach((term) => store.insert({ name: "value", terms: [term] }));
      const result = execute(adapter, rules, { name: "p", terms: [x] }, "public-bag");
      expect(result).toMatchObject({ kind: "success" });
      if (result.kind !== "success" || result.answer.kind !== "bindings")
        throw Error("Expected bindings");
      expect(sorted(result.answer.bindings)).toEqual(
        sorted((source === "policy-literal" ? [c("read")] : values).map((x) => ({ x }))),
      );
    } finally {
      adapter.clearStatementCache();
    }
  },
);

it("does not export unresolved equalities from a helper call", () => {
  const adapter = new NodeSqliteAdapter(":memory:");
  try {
    const rules: Rule[] = [
      { head: { name: "same", terms: [x, y] }, body: eq(x, y) },
      { head, body: and(atom("same", [x, y]), atom("value", [y])) },
    ];
    expect(execute(adapter, rules, { name: "p", terms: [x] }, "public-bag")).toMatchObject({
      kind: "invalid",
      code: "unbound-output",
    });
  } finally {
    adapter.clearStatementCache();
  }
});

it.each(["eq", "neq"])("compares complete bound identities with %s", (operator) => {
  const adapter = new NodeSqliteAdapter(":memory:");
  const store = new SqliteFactStore(adapter);
  const alice: GroundTerm = { kind: "identity", type: "User", id: "1" };
  try {
    values.forEach((term) => store.insert({ name: "value", terms: [term] }));
    const result = execute(
      adapter,
      [{ head, body: and(atom("value"), atom(operator, [x, alice])) }],
      { name: "p", terms: [x] },
      "public-bag",
    );
    const expected =
      operator === "eq"
        ? [alice]
        : values.filter((term) => sorted([term])[0] !== sorted([alice])[0]);
    expect(result.kind).toBe("success");
    if (result.kind !== "success" || result.answer.kind !== "bindings")
      throw Error("Expected bindings");
    expect(sorted(result.answer.bindings)).toEqual(sorted(expected.map((x) => ({ x }))));
  } finally {
    adapter.clearStatementCache();
  }
});

it.each([{ body: eq(x, y), code: "unbound-output" }])(
  "diagnoses unresolved unification outputs and filters: $code",
  ({ body, code }) => {
    const adapter = new NodeSqliteAdapter(":memory:");
    try {
      expect(
        execute(adapter, [{ head, body }], { name: "p", terms: [x] }, "public-bag"),
      ).toMatchObject({ kind: "invalid", code });
    } finally {
      adapter.clearStatementCache();
    }
  },
);

const z = { kind: "variable" as const, name: "z" };
const alias = { kind: "variable" as const, name: "alias" };
const reach = (terms: Query["terms"]) => atom("reach", terms);
const seed = { head: { name: "reach", terms: [x, y] }, body: atom("edge", [x, y]) };
const step = { name: "reach", terms: [x, z] };

it.each(["exact", "alias"])("executes %s transitivity with complete witnesses", (mode) => {
  const adapter = new NodeSqliteAdapter(":memory:");
  const store = new SqliteFactStore(adapter);
  const [a, b, d] = ["a", "b", "d"].map(c);
  const rules = [
    seed,
    {
      head: step,
      body:
        mode === "exact"
          ? and(reach([x, y]), reach([y, z]))
          : and(eq(y, alias), reach([x, y]), reach([alias, z])),
    },
  ];
  try {
    for (const terms of [
      [a, b],
      [b, d],
    ])
      store.insert({ name: "edge", terms });
    const query = { name: "reach", terms: [a, d] };
    expect(execute(adapter, rules, query, "public-bag", "check")).toMatchObject({
      answer: { value: true },
    });
    expect(execute(adapter, rules, { name: "reach", terms: [a, z] }, "public-bag")).toMatchObject({
      answer: { bindings: expect.arrayContaining([{ z: b }, { z: d }]) },
    });
    const proof = execute(adapter, rules, query, "public-bag", "proof");
    if (proof.kind !== "success" || proof.answer.kind !== "proof" || !proof.answer.evidence)
      throw Error("Expected proof");
    const claims = proof.answer.evidence.nodes.map((node) => node.claim);
    expect(claims).toContainEqual(
      expect.objectContaining({
        kind: "rule",
        ruleIndex: 1,
        bindings: mode === "exact" ? { x: a, y: b, z: d } : { x: a, y: b, alias: b, z: d },
      }),
    );
    if (mode === "alias")
      expect(claims).toContainEqual({ kind: "comparison", operator: "eq", left: b, right: b });
  } finally {
    adapter.clearStatementCache();
  }
});

it.each([
  ["three joins", and(reach([x, y]), reach([y, alias]), reach([alias, z]))],
  ["reversed endpoint", and(reach([x, y]), reach([z, y]))],
  ["extra constraint", and(reach([x, y]), reach([y, z]), eq(x, z))],
  [
    "negated equality",
    and(reach([x, y]), reach([alias, z]), { kind: "not", condition: eq(y, alias) }),
  ],
] as const)("rejects nonlinear recursion with %s", (_, body) => {
  const adapter = new NodeSqliteAdapter(":memory:");
  try {
    expect(execute(adapter, [seed, { head: step, body }], step, "public-bag")).toMatchObject({
      kind: "unsupported",
      code: "nonlinear-recursion",
    });
  } finally {
    adapter.clearStatementCache();
  }
});

it("rejects composition over multiple base rules", () => {
  const adapter = new NodeSqliteAdapter(":memory:");
  try {
    const rules = [
      seed,
      { head: seed.head, body: atom("other", [x, y]) },
      { head: step, body: and(reach([x, y]), reach([y, z])) },
    ];
    expect(execute(adapter, rules, step, "public-bag")).toMatchObject({
      kind: "unsupported",
      code: "nonlinear-recursion",
    });
  } finally {
    adapter.clearStatementCache();
  }
});

it("renders a replacement plan under its own SQL cache identity", () => {
  const adapter = new NodeSqliteAdapter(":memory:");
  const options: Parameters<typeof createSqliteLowering>[1] = {
    renderer: "empty-result",
    transformPlan(plan, context) {
      expect(context.plan.result.kind).toBe("bindings");
      expect(context.clauses.order).toHaveLength(1);
      expect(context.codec).toBeDefined();
      expect(context.capabilities.limits.maxParameters).toBeGreaterThan(0);
      if (plan.body.op !== "select") throw Error("Expected select");
      return {
        ...plan,
        body: {
          ...plan.body,
          block: { ...plan.body.block, tests: [{ op: "literal", value: false }] },
        },
      };
    },
  };
  const prepared = specialize(
    compileProgram({ rules: [], programId: "identity" }),
    { query: head, result: "bindings" },
    caps,
  );
  if (prepared.kind !== "ok") throw Error(prepared.reason);
  expect(
    createSqliteLowering({ rules: [] }, options).deriveSqlCacheIdentity(prepared.plan, caps),
  ).not.toEqual(createSqliteLowering({ rules: [] }).deriveSqlCacheIdentity(prepared.plan, caps));
  try {
    new SqliteFactStore(adapter).insert({ name: "p", terms: [values[0]] });
    expect(execute(adapter, [], head, options)).toMatchObject({ answer: { bindings: [] } });
  } finally {
    adapter.clearStatementCache();
  }
});

it("returns a transform failure before SQLite rendering", () => {
  const adapter = new NodeSqliteAdapter(":memory:");
  const failure = {
    kind: "unsupported" as const,
    code: "compound-limit",
    reason: "Too many arms",
    diagnostics: [],
  };
  try {
    expect(
      execute(adapter, [], head, { renderer: "bounded", transformPlan: () => failure }),
    ).toEqual(failure);
  } finally {
    adapter.clearStatementCache();
  }
});

/** Exercises SQL and decoding through the existing runtime without switching public defaults. */
function execute(
  adapter: NodeSqliteAdapter,
  rules: Rule[],
  query: Query,
  enumeration: Parameters<typeof createSqliteLowering>[1],
  result: "bindings" | "check" | "proof" = "bindings",
  maxRows = 100,
) {
  const runtime = createExperimentalRuntime({
    compileProgram,
    specialize,
    deriveSemanticCacheIdentity,
    ...createSqliteLowering({ rules }, enumeration),
    adapter,
    cacheMode: "both",
  });
  return runtime.evaluate({
    policy: compileProgram({ rules, programId: "public-results" }),
    query,
    result,
    capabilities: new SqliteFactStore(adapter).getCapabilities(),
    limits: { maxRows, timeoutMs: 1000 },
  });
}

/** Ignores unspecified row ordering while retaining every typed row and duplicate. */
function sorted(rows: readonly unknown[]) {
  return rows.map((row) => JSON.stringify(row)).sort();
}

it("selects the shortest recursive support independently of edge order", () => {
  const node = (value: string, index: number, ...children: unknown[]) => [
    "reach",
    index,
    [["string", value]],
    [],
    children,
  ];
  const ref = (value: string) => node(value, -5);
  const edges = [
    node("start", -1),
    node("middle", 0, ref("start")),
    node("end", 0, ref("middle")),
    node("end", 0, ref("end")),
    node("end", 0, ref("start")),
    node("longer", 0, ref("middle")),
  ];
  const decode = decodeWitness([], ([, value]) => ({ kind: "constant", value }));
  for (const order of [edges, edges.slice().reverse()]) {
    const result = decode({
      rows: [
        { proof_root: 1, proof_steps: ref("longer") },
        { proof_root: 1, proof_steps: ref("end") },
        ...order.map((proof_steps) => ({ proof_root: 0, proof_steps })),
      ],
      output: {
        bindings: [],
        result: {
          kind: "proof",
          outputs: [],
          evidence: "finite-success-or-coarse-denial",
          recursion: "finite-route",
        },
      },
      trace: null,
      values: {},
    });
    expect(result).toMatchObject({ answer: { evidence: { roots: ["2"] } } });
  }
});
