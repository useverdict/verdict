import { storedPatternFilter, patternIdentityTypes, validateQualifier } from "./pattern-filter.js";
import type { Fact, FactPattern, GroundTerm } from "../types.js";
import type { BatchMutationResult } from "./types.js";
import type { StoreCapabilities, TermColumns } from "../planning/contracts.js";
import type { SplitOperation, SplitProgram } from "./sqlite-program.js";
import { validateGroundTerm } from "./encoding.js";
import { buildFactKey } from "../evaluation/cache-key.js";
import {
  createEvaluationTermCodec,
  validateIdentityCodecSnapshot,
  MAX_IDENTITY_CODE,
  type EvaluationTermCodec,
  type IdentityCodecSnapshot,
  type IdentityAllocationMode,
} from "./identity-codec.js";

export type CompactLayout = "single-table" | "split-table";
const query = (sql: string, ...params: unknown[]): SplitOperation => ({
  kind: "query",
  sql,
  params,
});
const exec = (sql: string, ...params: unknown[]): SplitOperation => ({ kind: "exec", sql, params });
const ddl = (sql: string): SplitOperation => ({ kind: "ddl", sql });
const mutation = (
  operation: SplitOperation,
  table: string,
  kind: "insert" | "delete" | "schema",
): SplitOperation => ({ ...operation, tableChange: { table, kind } });
const tableName = (name: string, arity: number) => `fact_${name}_${arity}`;
const columns = (arity: number) =>
  Array.from({ length: arity }, (_, i) => [`t${i + 1}_type_code`, `t${i + 1}_val`]).flat();

export function compactTermColumns(arity: number): TermColumns[] {
  return Array.from({ length: arity }, (_, i) => ({
    typeCode: `t${i + 1}_type_code`,
    val: `t${i + 1}_val`,
  }));
}

export function* assertEncoding(layout: CompactLayout): SplitProgram<boolean> {
  const marker = yield query(
    "SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'verdict_term_encoding'",
  );
  if (marker.length) {
    const rows = yield query(
      "SELECT encoding, allocation_version, layout FROM verdict_term_encoding",
    );
    if (
      rows.length !== 1 ||
      rows[0].encoding !== "compact-v1" ||
      rows[0].allocation_version !== 1 ||
      rows[0].layout !== layout
    )
      throw new Error("Incompatible SQLite term encoding or layout");
    return true;
  }
  {
    const existing = yield query(
      "SELECT name FROM sqlite_master WHERE name IN ('facts', 'fact_predicates', 'fact_sequence', 'verdict_identity_types', 'verdict_identity_allocator') OR name GLOB 'fact_*'",
    );
    if (existing.length)
      throw new Error("Incompatible SQLite schema: missing storage format metadata");
  }
  return false;
}

export function* initializeCompact(
  layout: CompactLayout,
  maxCompoundTerms: number,
): SplitProgram<void> {
  if (yield* assertEncoding(layout)) {
    yield* readIdentityCodec();
    return;
  }
  yield ddl(`CREATE TABLE verdict_term_encoding (encoding TEXT NOT NULL, allocation_version INTEGER NOT NULL, layout TEXT NOT NULL);
CREATE TABLE verdict_identity_types (code INTEGER PRIMARY KEY CHECK(code BETWEEN 16 AND 2147483647), type TEXT NOT NULL UNIQUE);
CREATE TABLE verdict_identity_allocator (id INTEGER PRIMARY KEY CHECK(id = 1), next_code INTEGER NOT NULL CHECK(next_code BETWEEN 16 AND 2147483648));`);
  yield exec("INSERT INTO verdict_term_encoding VALUES ('compact-v1', 1, ?)", layout);
  yield exec("INSERT INTO verdict_identity_allocator VALUES (1, 16)");
  if (layout === "single-table") yield mutation(ddl(tableDDL("facts", 3, true)), "facts", "schema");
  else {
    yield ddl(
      "CREATE TABLE fact_predicates (name TEXT NOT NULL, arity INTEGER NOT NULL CHECK(arity BETWEEN 1 AND 3), PRIMARY KEY(name, arity)); CREATE TABLE fact_sequence (id INTEGER PRIMARY KEY CHECK(id = 1), value INTEGER NOT NULL)",
    );
    yield exec("INSERT INTO fact_sequence VALUES (1, 0)");
    yield* refreshListing(maxCompoundTerms);
  }
}

export function* readIdentityCodec(): SplitProgram<IdentityCodecSnapshot> {
  const metadata = yield query("SELECT encoding, allocation_version FROM verdict_term_encoding");
  const allocator = yield query("SELECT next_code FROM verdict_identity_allocator WHERE id = 1");
  if (metadata.length !== 1 || allocator.length !== 1)
    throw new Error("Missing identity codec metadata");
  const entries = yield query("SELECT code, type FROM verdict_identity_types ORDER BY code");
  return validateIdentityCodecSnapshot({
    encoding: metadata[0].encoding as "compact-v1",
    allocationVersion: metadata[0].allocation_version as 1,
    nextCode: Number(allocator[0].next_code),
    entries: entries.map((row) => ({ code: Number(row.code), type: String(row.type) })),
  });
}

export function* replaceIdentityCodec(snapshot: IdentityCodecSnapshot): SplitProgram<void> {
  snapshot = validateIdentityCodecSnapshot(snapshot);
  const rows = yield query("SELECT 1 FROM facts LIMIT 1");
  if (rows.length) throw new Error("Identity codec replacement requires cleared facts");
  yield exec("DELETE FROM verdict_identity_types");
  for (const { code, type } of snapshot.entries)
    yield exec("INSERT INTO verdict_identity_types VALUES (?, ?)", code, type);
  yield exec("UPDATE verdict_identity_allocator SET next_code = ? WHERE id = 1", snapshot.nextCode);
}

function validateFact(fact: Fact | FactPattern, pattern = false): void {
  if (!/^[a-z][a-z0-9_]*$/.test(fact.name)) throw new Error("Invalid predicate name");
  if (!Number.isInteger(fact.terms.length) || fact.terms.length < 1 || fact.terms.length > 3)
    throw new RangeError("Stored fact arity must be between 1 and 3");
  for (const term of fact.terms)
    if (term !== null) {
      if (term.kind === "variable") {
        if (!pattern || !term.name) throw new Error("Variables are only valid in patterns");
        if (term.qualifier !== undefined) validateQualifier(term.qualifier);
      } else validateGroundTerm(term);
    }
}

export type IdentityCodecState = { snapshot: IdentityCodecSnapshot };

function* prepareCodec(
  facts: readonly Fact[],
  mode: IdentityAllocationMode,
  state: IdentityCodecState,
): SplitProgram<EvaluationTermCodec> {
  for (const fact of facts) validateFact(fact);
  const snapshot = state.snapshot;
  const names = new Set(snapshot.entries.map((e) => e.type));
  const missing = [
    ...new Set(
      facts.flatMap((f) =>
        f.terms.filter((t) => t.kind === "identity").map((t) => (t as { type: string }).type),
      ),
    ),
  ]
    .filter((type) => !names.has(type))
    .sort();
  if (mode === "require-existing" && missing.length)
    throw new Error(`Missing required identity codec assignments: ${missing.join(", ")}`);
  if (snapshot.nextCode + missing.length > MAX_IDENTITY_CODE + 1)
    throw new RangeError("Identity codec exhausted");
  for (let i = 0; i < missing.length; i++)
    yield exec(
      "INSERT INTO verdict_identity_types (code, type) VALUES (?, ?)",
      snapshot.nextCode + i,
      missing[i],
    );
  if (missing.length)
    yield exec(
      "UPDATE verdict_identity_allocator SET next_code = ? WHERE id = 1",
      snapshot.nextCode + missing.length,
    );
  if (!missing.length) return createEvaluationTermCodec(snapshot);
  const codec = createEvaluationTermCodec({
    ...snapshot,
    nextCode: snapshot.nextCode + missing.length,
    entries: [
      ...snapshot.entries,
      ...missing.map((type, i) => ({ type, code: snapshot.nextCode + i })),
    ],
  });
  state.snapshot = codec.snapshot;
  return codec;
}

export function* compactLayout(
  layout: CompactLayout,
  previous?: StoreCapabilities["layout"],
): SplitProgram<StoreCapabilities["layout"]> {
  if (layout === "single-table")
    return {
      kind: layout,
      table: "facts",
      predicateColumn: "name",
      arityColumn: "arity",
      factIdColumn: "rowid",
      terms: compactTermColumns(3),
    };
  const rows = yield query("SELECT name, arity FROM fact_predicates ORDER BY name, arity");
  const tables: Extract<StoreCapabilities["layout"], { kind: "split-table" }>["tables"][number][] =
    [];
  for (const row of rows) {
    const predicate = { name: String(row.name), arity: Number(row.arity) };
    const table = tableName(predicate.name, predicate.arity);
    const terms = compactTermColumns(predicate.arity);
    const codes: (number | null)[] = [];
    const prior =
      previous?.kind === "split-table" ? previous.tables.find((t) => t.table === table) : undefined;
    for (const { typeCode } of terms) {
      const values = yield query(`SELECT DISTINCT ${typeCode} AS code FROM ${table} LIMIT 2`);
      codes.push(
        values.length === 1
          ? Number(values[0].code)
          : values.length === 0
            ? (prior?.typeCodes?.[codes.length] ?? null)
            : null,
      );
    }
    tables.push({ predicate, table, terms, factIdColumn: "rowid", typeCodes: codes });
  }
  return { kind: layout, tables };
}

export function compactTermDefinitions(
  type: string,
  val: string,
  absent?: string,
): { columns: string[]; checks: string[] } {
  const valid = `${type} IN (1,2,3) OR ${type} BETWEEN 16 AND 2147483647`;
  return {
    columns: [
      `${type} INTEGER NOT NULL CHECK(${absent ? `(${absent} AND ${type}=0 AND ${val}='') OR (NOT (${absent}) AND (${valid}))` : valid})`,
      `${val} NOT NULL CHECK((${type} IN (0,1) OR ${type}>=16) AND typeof(${val})='text' OR ${type} IN (2,3) AND typeof(${val})='integer')`,
    ],
    checks: [`CHECK(${type}!=2 OR ${val} IN (0,1))`],
  };
}

function tableDDL(table: string, arity: number, unified = false): string {
  const names = columns(arity);
  const defs = Array.from({ length: arity }, (_, i) => {
    const pos = i + 1;
    const defs = compactTermDefinitions(
      `t${pos}_type_code`,
      `t${pos}_val`,
      unified ? `arity < ${pos}` : undefined,
    );
    return [...defs.columns, ...defs.checks];
  }).flat();
  // Table constraints follow all column definitions.
  const checks = defs.filter((d) => d.startsWith("CHECK("));
  const definitions = defs.filter((d) => !d.startsWith("CHECK("));
  const prefix = unified
    ? ["name TEXT NOT NULL", "arity INTEGER NOT NULL CHECK(arity BETWEEN 1 AND 3)"]
    : [];
  const permutations =
    arity === 1
      ? [[1]]
      : arity === 2
        ? [
            [1, 2],
            [2, 1],
          ]
        : [
            [1, 2, 3],
            [2, 3, 1],
            [3, 1, 2],
            [1, 3, 2],
          ];
  const indexPrefix = unified ? ["name", "arity"] : [];
  return (
    `CREATE TABLE ${table} (fixed INTEGER NOT NULL DEFAULT 0 CHECK(fixed IN (0,1)), ${[...prefix, ...definitions, ...checks].join(", ")});\n` +
    `CREATE UNIQUE INDEX ${table}_uniq ON ${table} (${[...indexPrefix, ...names].join(", ")});\n` +
    permutations
      .map(
        (positions, i) =>
          `CREATE INDEX ${table}_${i === 3 ? "by_t1_t3" : `by_t${i + 1}`} ON ${table} (${[...indexPrefix, ...positions.flatMap((pos) => [`t${pos}_type_code`, `t${pos}_val`])].join(", ")});`,
      )
      .join("\n")
  );
}

function* refreshListing(maxCompoundTerms: number): SplitProgram<void> {
  const old = yield query(
    "SELECT name FROM sqlite_master WHERE type='view' AND (name='facts' OR name GLOB '_verdict_fact_listing_*')",
  );
  for (const row of old) yield ddl(`DROP VIEW ${row.name}`);
  const rows = yield query("SELECT name, arity FROM fact_predicates ORDER BY name, arity");
  let parts = rows.map((row) => {
    const arity = Number(row.arity);
    return `SELECT rowid, fixed, '${row.name}' AS name, ${arity} AS arity, ${Array.from({ length: 3 }, (_, i) => (i < arity ? `t${i + 1}_type_code, t${i + 1}_val` : `0 AS t${i + 1}_type_code, '' AS t${i + 1}_val`)).join(", ")} FROM ${tableName(String(row.name), arity)}`;
  });
  if (!parts.length)
    parts = [
      "SELECT NULL AS rowid, 0 AS fixed, NULL AS name, 0 AS arity, 0 AS t1_type_code, '' AS t1_val, 0 AS t2_type_code, '' AS t2_val, 0 AS t3_type_code, '' AS t3_val WHERE 0",
    ];
  if (parts.length > 1 && maxCompoundTerms < 2)
    throw new RangeError("Split listing requires at least two compound terms");
  for (let level = 0; parts.length > maxCompoundTerms; level++) {
    const next: string[] = [];
    for (let offset = 0; offset < parts.length; offset += maxCompoundTerms) {
      const name = `_verdict_fact_listing_${level}_${offset}`;
      yield ddl(
        `CREATE VIEW ${name} AS ${parts.slice(offset, offset + maxCompoundTerms).join(" UNION ALL ")}`,
      );
      next.push(`SELECT * FROM ${name}`);
    }
    parts = next;
  }
  yield ddl(`CREATE VIEW facts AS ${parts.join(" UNION ALL ")}`);
}

function* ensurePredicate(
  name: string,
  arity: number,
  maxCompoundTerms: number,
): SplitProgram<void> {
  if (
    (yield query("SELECT name FROM fact_predicates WHERE name=? AND arity=?", name, arity)).length
  )
    return;
  yield mutation(ddl(tableDDL(tableName(name, arity), arity)), tableName(name, arity), "schema");
  yield exec("INSERT INTO fact_predicates VALUES (?, ?)", name, arity);
  yield* refreshListing(maxCompoundTerms);
}

export function compactBindings(cols: readonly string[], offset = 0): string[] {
  return cols.map((column, i) =>
    column.endsWith("_val")
      ? `CASE WHEN ?${offset + i} IN (2,3) THEN CAST(?${offset + i + 1} AS INTEGER) ELSE ?${offset + i + 1} END`
      : `?${offset + i + 1}`,
  );
}
export const COMPACT_FACT_ROW_PROJECTION: string = [
  "name",
  "arity",
  ...Array.from({ length: 3 }, (_, i) => [
    `t${i + 1}_type_code`,
    `CASE WHEN t${i + 1}_type_code=3 THEN CAST(t${i + 1}_val AS TEXT) ELSE t${i + 1}_val END AS t${i + 1}_val`,
  ]).flat(),
].join(", ");
function projection(name: string, arity: number, layout: CompactLayout): string {
  return layout === "single-table"
    ? COMPACT_FACT_ROW_PROJECTION
    : [
        `'${name}' AS name`,
        `${arity} AS arity`,
        ...Array.from({ length: arity }, (_, i) => [
          `t${i + 1}_type_code`,
          `CASE WHEN t${i + 1}_type_code=3 THEN CAST(t${i + 1}_val AS TEXT) ELSE t${i + 1}_val END AS t${i + 1}_val`,
        ]).flat(),
      ].join(", ");
}
function encodeTerms(terms: readonly GroundTerm[], codec: EvaluationTermCodec): unknown[] {
  return terms.flatMap((term) => {
    const enc = codec.encode(term);
    return [enc.typeCode, enc.val];
  });
}
export function decodeCompactFact(row: Record<string, unknown>, codec: EvaluationTermCodec): Fact {
  return {
    name: String(row.name),
    terms: Array.from({ length: Number(row.arity) }, (_, i) =>
      codec.decode(Number(row[`t${i + 1}_type_code`]), row[`t${i + 1}_val`]),
    ),
  };
}
function params(fact: Fact, codec: EvaluationTermCodec, layout: CompactLayout): unknown[] {
  return layout === "split-table"
    ? encodeTerms(fact.terms, codec)
    : [
        fact.name,
        fact.terms.length,
        ...encodeTerms(fact.terms, codec),
        ...Array.from({ length: 3 - fact.terms.length }, () => [0, ""]).flat(),
      ];
}

export function* clearCompactFacts(layout: CompactLayout): SplitProgram<void> {
  if (layout === "single-table") {
    yield mutation(exec("DELETE FROM facts"), "facts", "delete");
    return;
  }
  const rows = yield query("SELECT name, arity FROM fact_predicates");
  for (const row of rows) {
    const table = tableName(String(row.name), Number(row.arity));
    yield mutation(exec(`DELETE FROM ${table}`), table, "delete");
  }
}

export function* batchCompactFacts(
  inserts: readonly Fact[],
  deletes: readonly FactPattern[],
  layout: CompactLayout,
  limits: StoreCapabilities["limits"],
  mode: IdentityAllocationMode,
  state: IdentityCodecState,
): SplitProgram<BatchMutationResult> {
  for (const pattern of deletes) validateFact(pattern, true);
  const persisted = yield* prepareCodec(inserts, mode, state);
  const codec = createEvaluationTermCodec(
    persisted.snapshot,
    deletes.flatMap((p) => patternIdentityTypes(p.terms)),
  );
  const insertedFacts = new Map<string, Fact>(),
    deletedFacts = new Map<string, Fact>();
  let inserted = 0,
    deleted = 0;
  const groups = new Map<string, FactPattern[]>();
  for (const pattern of deletes) {
    if (pattern.terms.some((term) => term?.kind === "variable")) {
      const { name, terms } = pattern;
      const arity = terms.length;
      const table = layout === "single-table" ? "facts" : tableName(name, arity);
      if (
        layout === "split-table" &&
        !(yield query("SELECT name FROM fact_predicates WHERE name=? AND arity=?", name, arity))
          .length
      )
        continue;
      const filter = storedPatternFilter(terms, codec);
      const conditions = [
        "fixed=0",
        ...(layout === "single-table" ? ["name=?", "arity=?"] : []),
        ...filter.conditions,
      ];
      const bindings = [...(layout === "single-table" ? [name, arity] : []), ...filter.params];
      if (bindings.length > limits.maxParameters)
        throw new RangeError("SQL parameter limit is too small for a delete");
      const rows = yield mutation(
        query(
          `DELETE FROM ${table} WHERE ${conditions.join(" AND ")} RETURNING ${projection(name, arity, layout)}`,
          ...bindings,
        ),
        table,
        "delete",
      );
      deleted += rows.length;
      for (const row of rows) {
        const fact = decodeCompactFact(row, codec);
        deletedFacts.set(buildFactKey(fact), fact);
      }
      continue;
    }
    const mask = pattern.terms.map((t) => (t === null ? "0" : "1")).join("");
    const key = `${pattern.name}/${pattern.terms.length}/${mask}`;
    const group = groups.get(key) ?? [];
    group.push(pattern);
    groups.set(key, group);
  }
  for (const patterns of groups.values()) {
    const { name, terms } = patterns[0],
      arity = terms.length;
    const table = layout === "single-table" ? "facts" : tableName(name, arity);
    if (
      layout === "split-table" &&
      !(yield query("SELECT name FROM fact_predicates WHERE name=? AND arity=?", name, arity))
        .length
    )
      continue;
    const cols = [
      ...(layout === "single-table" ? ["name", "arity"] : []),
      ...terms.flatMap((t, i) => (t === null ? [] : [`t${i + 1}_type_code`, `t${i + 1}_val`])),
    ];
    const size = Math.min(100, Math.floor(limits.maxParameters / Math.max(1, cols.length)));
    if (size < 1) throw new RangeError("SQL parameter limit is too small for a delete");
    for (let offset = 0; offset < patterns.length; offset += size) {
      const chunk = patterns.slice(offset, offset + size);
      const condition = cols.length
        ? " AND (" +
          chunk
            .map(
              (_, i) =>
                `(${cols.map((c, j) => `${c} IS ${compactBindings(cols, i * cols.length)[j]}`).join(" AND ")})`,
            )
            .join(" OR ") +
          ")"
        : "";
      const bindings = chunk.flatMap((p) => [
        ...(layout === "single-table" ? [p.name, p.terms.length] : []),
        ...encodeTerms(
          p.terms.filter((t): t is GroundTerm => t !== null && t.kind !== "variable"),
          codec,
        ),
      ]);
      const rows = yield mutation(
        query(
          `DELETE FROM ${table} WHERE fixed=0${condition} RETURNING ${projection(name, arity, layout)}`,
          ...bindings,
        ),
        table,
        "delete",
      );
      deleted += rows.length;
      for (const row of rows) {
        const f = decodeCompactFact(row, codec);
        deletedFacts.set(buildFactKey(f), f);
      }
    }
  }
  const insertGroups = new Map<string, Fact[]>();
  for (const fact of inserts) {
    const key = layout === "single-table" ? "facts" : `${fact.name}/${fact.terms.length}`;
    const group = insertGroups.get(key) ?? [];
    group.push(fact);
    insertGroups.set(key, group);
  }
  for (const facts of insertGroups.values()) {
    const { name, terms } = facts[0],
      arity = terms.length;
    const table = layout === "single-table" ? "facts" : tableName(name, arity);
    if (layout === "split-table") yield* ensurePredicate(name, arity, limits.maxCompoundTerms);
    const cols =
      layout === "single-table" ? ["name", "arity", ...columns(3)] : ["rowid", ...columns(arity)];
    const size = Math.min(100, Math.floor(limits.maxParameters / cols.length));
    if (size < 1) throw new RangeError("SQL parameter limit is too small for an insert");
    for (let offset = 0; offset < facts.length; offset += size) {
      const chunk = facts.slice(offset, offset + size);
      let firstId = 0;
      if (layout === "split-table") {
        const ids = yield query(
          "UPDATE fact_sequence SET value=value+? WHERE id=1 AND value<=? RETURNING value",
          chunk.length,
          Number.MAX_SAFE_INTEGER - chunk.length,
        );
        if (!ids.length) throw new RangeError("Fact cursor IDs exhausted");
        firstId = Number(ids[0].value) - chunk.length + 1;
      }
      const rows = yield mutation(
        query(
          `INSERT OR IGNORE INTO ${table} (${cols.join(", ")}) VALUES ${chunk.map((_, i) => `(${compactBindings(cols, i * cols.length).join(", ")})`).join(", ")} RETURNING ${projection(name, arity, layout)}`,
          ...chunk.flatMap((fact, i) => [
            ...(layout === "split-table" ? [firstId + i] : []),
            ...params(fact, codec, layout),
          ]),
        ),
        table,
        "insert",
      );
      inserted += rows.length;
      for (const row of rows) {
        const f = decodeCompactFact(row, codec);
        insertedFacts.set(buildFactKey(f), f);
      }
    }
  }
  for (const key of deletedFacts.keys()) if (insertedFacts.delete(key)) deletedFacts.delete(key);
  return {
    inserted,
    deleted,
    delta: { inserted: [...insertedFacts.values()], deleted: [...deletedFacts.values()] },
  };
}

/** Replaces static tuple ownership while preserving the persisted fixed marker and runtime protection. */
export function* replaceCompactStaticFacts(
  facts: readonly Fact[],
  layout: CompactLayout,
  limits: StoreCapabilities["limits"],
  mode: IdentityAllocationMode,
  state: IdentityCodecState,
): SplitProgram<void> {
  const codec = yield* prepareCodec(facts, mode, state);
  const tables =
    layout === "single-table"
      ? ["facts"]
      : (yield query("SELECT name, arity FROM fact_predicates")).map((r) =>
          tableName(String(r.name), Number(r.arity)),
        );
  const retired = new Map<string, Record<string, unknown>[]>();
  for (const table of tables) {
    retired.set(table, yield query(`SELECT rowid FROM ${table} WHERE fixed=1`));
    yield exec(`UPDATE ${table} SET fixed=0 WHERE fixed=1`);
  }
  yield* batchCompactFacts(facts, [], layout, limits, "require-existing", state);
  for (const fact of facts) {
    const table = layout === "single-table" ? "facts" : tableName(fact.name, fact.terms.length);
    const cols =
      layout === "single-table" ? ["name", "arity", ...columns(3)] : columns(fact.terms.length);
    yield exec(
      `UPDATE ${table} SET fixed=1 WHERE ${cols.map((c, i) => `${c} IS ${compactBindings(cols)[i]}`).join(" AND ")}`,
      ...params(fact, codec, layout),
    );
  }
  for (const [table, rows] of retired)
    for (const row of rows)
      yield mutation(
        exec(`DELETE FROM ${table} WHERE rowid=? AND fixed=0`, row.rowid),
        table,
        "delete",
      );
}
