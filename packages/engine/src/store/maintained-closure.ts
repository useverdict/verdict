import { stringifyValues } from "@useverdict/values";
import type { MaintainedClosureGraph } from "../planning/goal-ir/maintained-closure.js";
import type { StoreCapabilities } from "../planning/experiments/contracts.js";
import type { SplitOperation, SplitProgram } from "./sqlite-program.js";
import type { Fact, FactPattern } from "../types.js";
import { compactLayout, compactTermDefinitions, compactBindings } from "./compact-operations.js";
import {
  createEvaluationTermCodec,
  validateIdentityCodecSnapshot,
  type CompactTerm,
} from "./identity-codec.js";

export type MaintainedClosureCapability = {
  readonly graph: MaintainedClosureGraph;
  readonly id: number;
  readonly table: string;
  readonly generation: number;
  readonly state: "building" | "ready" | "disabled" | "retired";
};
export type MaintainedClosureBuildBudget = {
  readonly maxEdges?: number;
  readonly maxPairs?: number;
  readonly maxWork?: number;
};
const query = (sql: string, ...params: unknown[]): SplitOperation => ({
  kind: "query",
  sql,
  params,
});
const exec = (sql: string, ...params: unknown[]): SplitOperation => ({ kind: "exec", sql, params });
const canonical = (graph: MaintainedClosureGraph) => {
  const d = graph.descriptor;
  if (
    d.version !== "structural-closure-graph-v1" ||
    d.edge.arity !== 2 ||
    !/^[a-z][a-z0-9_]*$/.test(d.edge.name) ||
    d.direction !== "argument-0-to-1" ||
    d.filters.length ||
    d.equality !== "complete-tagged-term" ||
    d.paths !== "positive-length"
  )
    throw Error("Incompatible maintained closure descriptor");
  const expected = {
    version: d.version,
    edge: { name: d.edge.name, arity: 2 },
    direction: d.direction,
    filters: [],
    equality: d.equality,
    paths: d.paths,
  };
  if (stringifyValues(expected) !== graph.key || stringifyValues(d) !== graph.key)
    throw Error("Incompatible maintained closure descriptor key");
  return stringifyValues(d);
};

function snapshotGraph(graph: MaintainedClosureGraph): MaintainedClosureGraph {
  return Object.freeze({
    key: graph.key,
    descriptor: Object.freeze({
      ...graph.descriptor,
      edge: Object.freeze({ ...graph.descriptor.edge }),
      filters: Object.freeze([]) as readonly [],
    }),
  });
}

function pairSchema(table: string): { table: string; index: string } {
  const definitions = ["source", "target", "predecessor"].map((n) =>
    compactTermDefinitions(`${n}_type`, `${n}_val`),
  );
  return {
    table: `CREATE TABLE ${table} (${definitions.map((d) => d.columns.join(",")).join(",")}, depth INTEGER NOT NULL CHECK(depth>0), ${definitions.flatMap((d) => d.checks).join(",")}, PRIMARY KEY(source_type,source_val,target_type,target_val)) WITHOUT ROWID`,
    index: `CREATE INDEX ${table}_reverse ON ${table}(target_type,target_val,source_type,source_val)`,
  };
}

const CATALOG_SCHEMA = `CREATE TABLE verdict_closure_catalog (
closure_id INTEGER PRIMARY KEY AUTOINCREMENT,
table_name TEXT NOT NULL UNIQUE, definition_key TEXT NOT NULL, definition_json TEXT NOT NULL,
format_version INTEGER NOT NULL, generation INTEGER NOT NULL,
state TEXT NOT NULL CHECK(state IN ('building','ready','disabled','retired')),
codec_json TEXT NOT NULL, budget_json TEXT NOT NULL)`;

function* assertCatalogSchema(): SplitProgram<void> {
  const rows = yield query(
    "SELECT sql FROM sqlite_master WHERE type='table' AND name='verdict_closure_catalog'",
  );
  if (rows.length !== 1 || rows[0].sql !== CATALOG_SCHEMA)
    throw Error("Incompatible maintained closure catalog schema");
}

export function* initializeMaintainedClosures(): SplitProgram<void> {
  yield {
    kind: "ddl",
    sql: CATALOG_SCHEMA.replace("CREATE TABLE", "CREATE TABLE IF NOT EXISTS") + ";",
  };
  yield* assertCatalogSchema();
}

export function* readMaintainedClosures(
  capabilities: Pick<StoreCapabilities, "identityCodec">,
  includeRetired = false,
  includeDisabled = false,
): SplitProgram<readonly MaintainedClosureCapability[]> {
  yield* assertCatalogSchema();
  const rows = yield query("SELECT * FROM verdict_closure_catalog ORDER BY closure_id");
  const entries: MaintainedClosureCapability[] = [];
  for (const row of rows) {
    const id = Number(row.closure_id),
      table = String(row.table_name);
    const graph = {
      key: String(row.definition_key),
      descriptor: JSON.parse(String(row.definition_json)),
    };
    canonical(graph);
    if (
      row.format_version !== 1 ||
      !Number.isSafeInteger(id) ||
      id < 1 ||
      table !== `verdict_closure_${id}` ||
      !Number.isSafeInteger(row.generation) ||
      Number(row.generation) < 1 ||
      !["building", "ready", "disabled", "retired"].includes(String(row.state))
    )
      throw Error("Incompatible maintained closure catalog");
    const schema = pairSchema(table);
    if (row.state !== "building") {
      const physical = yield query(
        "SELECT name, sql FROM sqlite_master WHERE name IN (?, ?)",
        table,
        `${table}_reverse`,
      );
      if (
        physical.length !== 2 ||
        !physical.some((r) => r.name === table && r.sql === schema.table) ||
        !physical.some((r) => r.name === `${table}_reverse` && r.sql === schema.index)
      )
        throw Error("Incompatible maintained closure physical schema");
    }
    const persisted = validateIdentityCodecSnapshot(JSON.parse(String(row.codec_json)));
    if (
      (row.state === "ready" || row.state === "retired") &&
      persisted.entries.some(
        (e) =>
          !capabilities.identityCodec.entries.some(
            (current) => current.code === e.code && current.type === e.type,
          ),
      )
    )
      throw Error("Incompatible maintained closure codec");
    if (
      row.state === "ready" ||
      (includeRetired && row.state === "retired") ||
      (includeDisabled && row.state === "disabled")
    )
      entries.push(
        Object.freeze({
          graph: snapshotGraph(graph),
          id,
          table,
          generation: Number(row.generation),
          state: row.state as "ready" | "retired" | "disabled",
        }),
      );
  }
  return Object.freeze(entries);
}

function* readEdges(
  graph: MaintainedClosureGraph,
  capabilities: StoreCapabilities,
  maxEdges: number,
): SplitProgram<readonly [CompactTerm, CompactTerm][]> {
  const layout = capabilities.layout;
  const split =
    layout.kind === "split-table"
      ? layout.tables.find(
          (t) => t.predicate.name === graph.descriptor.edge.name && t.predicate.arity === 2,
        )
      : undefined;
  if (layout.kind === "split-table" && !split) return [];
  const table = layout.kind === "single-table" ? layout.table : split!.table;
  const terms = layout.kind === "single-table" ? layout.terms : split!.terms;
  const quote = (name: string) => '"' + name.replaceAll('"', '""') + '"';
  const projection = terms
    .slice(0, 2)
    .flatMap((t, i) => [
      `${quote(t.typeCode)} AS type${i}`,
      `CASE WHEN ${quote(t.typeCode)}=3 THEN CAST(${quote(t.val)} AS TEXT) ELSE ${quote(t.val)} END AS val${i}`,
    ])
    .join(",");
  const params = layout.kind === "single-table" ? [graph.descriptor.edge.name, 2] : [];
  const where =
    layout.kind === "single-table"
      ? ` WHERE ${quote(layout.predicateColumn)}=? AND ${quote(layout.arityColumn)}=?`
      : "";
  const rows = yield query(
    `SELECT ${projection} FROM ${quote(table)}${where}${Number.isFinite(maxEdges) ? ` LIMIT ${maxEdges + 1}` : ""}`,
    ...params,
  );
  const codec = createEvaluationTermCodec(capabilities.identityCodec);
  return rows.map((r) => {
    const source = { typeCode: Number(r.type0), val: r.val0 as string | number };
    const target = { typeCode: Number(r.type1), val: r.val1 as string | number };
    codec.decode(source.typeCode, source.val);
    codec.decode(target.typeCode, target.val);
    return [source, target];
  });
}

const key = (t: CompactTerm) => JSON.stringify([t.typeCode, String(t.val)]);
const bound = (n: number | undefined) => {
  if (n !== undefined && (!Number.isSafeInteger(n) || n < 0))
    throw RangeError("Closure budget must be a nonnegative safe integer");
  return n ?? Infinity;
};
function computePairs(
  edges: readonly [CompactTerm, CompactTerm][],
  sources: ReadonlyMap<string, CompactTerm>,
  budget: MaintainedClosureBuildBudget,
  retainedPairs = 0,
) {
  const maxEdges = bound(budget.maxEdges),
    maxPairs = bound(budget.maxPairs) - retainedPairs,
    maxWork = bound(budget.maxWork);
  const nodes = new Map<string, CompactTerm>(),
    adjacency = new Map<string, Map<string, CompactTerm>>();
  for (const [s, t] of edges) {
    nodes.set(key(s), s);
    nodes.set(key(t), t);
    const next = adjacency.get(key(s)) ?? new Map();
    next.set(key(t), t);
    adjacency.set(key(s), next);
  }
  let work = 0,
    disabled = edges.length > maxEdges;
  const pairs: {
    source: CompactTerm;
    target: CompactTerm;
    predecessor: CompactTerm;
    depth: number;
  }[] = [];
  outer: for (const sourceKey of [...sources.keys()].sort()) {
    if (disabled) break;
    const source = sources.get(sourceKey)!,
      depths = new Map([[sourceKey, 0]]),
      pending = [source];
    let self = false;
    for (let offset = 0; offset < pending.length; offset++) {
      const predecessor = pending[offset],
        depth = depths.get(key(predecessor))! + 1;
      for (const targetKey of [...(adjacency.get(key(predecessor))?.keys() ?? [])].sort()) {
        if (++work > maxWork) {
          disabled = true;
          break outer;
        }
        if (targetKey === sourceKey ? self : depths.has(targetKey)) continue;
        const target = nodes.get(targetKey)!;
        if (pairs.length >= maxPairs) {
          disabled = true;
          break outer;
        }
        pairs.push({ source, target, predecessor, depth });
        if (targetKey === sourceKey) self = true;
        else {
          depths.set(targetKey, depth);
          pending.push(target);
        }
      }
    }
  }
  return { pairs, disabled };
}

function* writePairs(
  table: string,
  pairs: ReturnType<typeof computePairs>["pairs"],
): SplitProgram<void> {
  const cols = [
    "source_type",
    "source_val",
    "target_type",
    "target_val",
    "predecessor_type",
    "predecessor_val",
    "depth",
  ];
  // compactBindings identifies payloads by suffix, retaining SQLite integer storage.
  const bindings = compactBindings([
    "source_type_code",
    "source_val",
    "target_type_code",
    "target_val",
    "predecessor_type_code",
    "predecessor_val",
    "depth",
  ]);
  for (const pair of pairs)
    yield {
      ...exec(
        `INSERT INTO ${table}(${cols.join(",")}) VALUES (${bindings.join(",")})`,
        pair.source.typeCode,
        pair.source.val,
        pair.target.typeCode,
        pair.target.val,
        pair.predecessor.typeCode,
        pair.predecessor.val,
        pair.depth,
      ),
      tableChange: { table, kind: "insert" },
    };
}

export function* buildMaintainedClosure(
  graph: MaintainedClosureGraph,
  capabilities: StoreCapabilities,
  budget: MaintainedClosureBuildBudget = {},
): SplitProgram<MaintainedClosureCapability> {
  yield* assertCatalogSchema();
  const json = canonical(graph);
  const maxEdges = bound(budget.maxEdges);
  bound(budget.maxPairs);
  bound(budget.maxWork);
  if (capabilities.limits.maxParameters < 7)
    throw RangeError("SQL parameter limit too small for closure build");
  const old = yield query(
    "SELECT generation FROM verdict_closure_catalog WHERE definition_key=? ORDER BY generation DESC LIMIT 1",
    graph.key,
  );
  const generation = old.length ? Number(old[0].generation) + 1 : 1;
  const allocated = yield query(
    "INSERT INTO verdict_closure_catalog(table_name,definition_key,definition_json,format_version,generation,state,codec_json,budget_json) VALUES ('pending',?,?,1,?,'building',?,?) RETURNING closure_id",
    graph.key,
    json,
    generation,
    JSON.stringify(capabilities.identityCodec),
    JSON.stringify(budget),
  );
  const id = Number(allocated[0].closure_id),
    table = `verdict_closure_${id}`;
  yield exec("UPDATE verdict_closure_catalog SET table_name=? WHERE closure_id=?", table, id);
  const schema = pairSchema(table);
  const schemaSql = `${schema.table}; ${schema.index};`;
  if (new TextEncoder().encode(schemaSql).length > capabilities.limits.maxSqlBytes)
    throw RangeError("SQLite SQL length limit too small for closure schema");
  yield { kind: "ddl", sql: schemaSql, tableChange: { table, kind: "schema" } };
  const edges = yield* readEdges(graph, capabilities, maxEdges);
  const sources = new Map<string, CompactTerm>();
  for (const [source, target] of edges) {
    sources.set(key(source), source);
    sources.set(key(target), target);
  }
  const { pairs, disabled } = computePairs(edges, sources, budget);
  if (!disabled) yield* writePairs(table, pairs);
  yield exec(
    "UPDATE verdict_closure_catalog SET state='retired',codec_json=? WHERE definition_key=? AND closure_id!=? AND state='ready'",
    JSON.stringify(capabilities.identityCodec),
    graph.key,
    id,
  );
  const state = disabled ? "disabled" : "ready";
  yield exec("UPDATE verdict_closure_catalog SET state=? WHERE closure_id=?", state, id);
  return Object.freeze({ graph: snapshotGraph(graph), id, table, generation, state });
}

/** Reconcile desired graph meaning inside the program owner's transaction. */
export function* reconcileMaintainedClosures(
  graphs: readonly MaintainedClosureGraph[],
  capabilities: StoreCapabilities,
  budget?: MaintainedClosureBuildBudget,
): SplitProgram<void> {
  for (const graph of graphs) canonical(graph);
  const desired = new Set(graphs.map((graph) => graph.key));
  const rows = yield query("SELECT closure_id, definition_key, state FROM verdict_closure_catalog");
  for (const row of rows) {
    if (!desired.has(String(row.definition_key)) && row.state === "ready")
      yield exec(
        "UPDATE verdict_closure_catalog SET state='retired',codec_json=? WHERE closure_id=?",
        JSON.stringify(capabilities.identityCodec),
        row.closure_id,
      );
  }
  for (const graph of graphs) {
    if (rows.some((row) => row.definition_key === graph.key && row.state === "ready")) continue;
    yield* buildMaintainedClosure(graph, capabilities, budget);
  }
}

export function* disableMaintainedClosures(
  capabilities: Pick<StoreCapabilities, "identityCodec">,
): SplitProgram<void> {
  for (const entry of yield* readMaintainedClosures(capabilities, true)) {
    yield {
      ...exec(`DELETE FROM ${entry.table}`),
      tableChange: { table: entry.table, kind: "delete" },
    };
    yield exec("UPDATE verdict_closure_catalog SET state='disabled' WHERE closure_id=?", entry.id);
  }
}

/** Capture old effective edges before applying the mutation, then repair only affected source trees. */
export function* maintainClosureMutation<T>(
  capabilities: StoreCapabilities,
  mutation: SplitProgram<T>,
  state: { snapshot: StoreCapabilities["identityCodec"] },
  candidates?: { inserts: readonly Fact[]; deletes: readonly FactPattern[] },
): SplitProgram<T> {
  const entries = yield* readMaintainedClosures(capabilities, true);
  const old = new Map<
    number,
    {
      edges: readonly [CompactTerm, CompactTerm][];
      ancestors: Map<string, readonly CompactTerm[]>;
    }
  >();
  for (const entry of entries) {
    if (
      candidates &&
      ![...candidates.inserts, ...candidates.deletes].some(
        (f) => f.name === entry.graph.descriptor.edge.name && f.terms.length === 2,
      )
    )
      continue;
    const edges = yield* readEdges(entry.graph, capabilities, Infinity);
    const inserted =
      candidates?.inserts.filter(
        (f) => f.name === entry.graph.descriptor.edge.name && f.terms.length === 2,
      ) ?? [];
    const deleted =
      candidates?.deletes.filter(
        (f) => f.name === entry.graph.descriptor.edge.name && f.terms.length === 2,
      ) ?? [];
    const codec = createEvaluationTermCodec(
      capabilities.identityCodec,
      [...inserted, ...deleted].flatMap((f) =>
        f.terms.filter((t) => t?.kind === "identity").map((t) => (t as { type: string }).type),
      ),
    );
    const tails = new Map<string, CompactTerm>();
    for (const [source, target] of edges) {
      const terms = [source, target];
      if (!candidates) tails.set(key(target), target);
      if (
        !candidates ||
        deleted.some((pattern) =>
          pattern.terms.every(
            (term, i) =>
              term === null ||
              term.kind === "variable" ||
              key(codec.encode(term)) === key(terms[i]),
          ),
        )
      )
        tails.set(key(source), source);
    }
    for (const fact of inserted) {
      const source = codec.encode(fact.terms[0]);
      tails.set(key(source), source);
    }
    const ancestors = new Map<string, readonly CompactTerm[]>();
    for (const source of tails.values()) {
      const rows = yield query(
        `SELECT source_type, CASE WHEN source_type=3 THEN CAST(source_val AS TEXT) ELSE source_val END source_val FROM ${entry.table} WHERE target_type=?1 AND target_val=${compactBindings(["target_val"], 1)[0]}`,
        source.typeCode,
        source.val,
      );
      ancestors.set(
        key(source),
        rows.map((row) => ({
          typeCode: Number(row.source_type),
          val: row.source_val as string | number,
        })),
      );
    }
    old.set(entry.id, { edges, ancestors });
  }
  const result = yield* mutation;
  if (!old.size) return result;
  const finalCapabilities = {
    ...capabilities,
    identityCodec: state.snapshot,
    layout: yield* compactLayout(capabilities.layout.kind),
  };
  for (const entry of entries) {
    const captured = old.get(entry.id);
    if (!captured) continue;
    const previous = captured.edges;
    const budgetRows = yield query(
      "SELECT budget_json FROM verdict_closure_catalog WHERE closure_id=?",
      entry.id,
    );
    const budget = JSON.parse(String(budgetRows[0].budget_json)) as MaintainedClosureBuildBudget;
    const edges = yield* readEdges(entry.graph, finalCapabilities, bound(budget.maxEdges));
    const edgeKey = ([source, target]: readonly CompactTerm[]) =>
      JSON.stringify([key(source), key(target)]);
    const before = new Set(previous.map(edgeKey)),
      after = new Set(edges.map(edgeKey));
    const tails = new Map<string, CompactTerm>();
    for (const edge of previous) if (!after.has(edgeKey(edge))) tails.set(key(edge[0]), edge[0]);
    for (const edge of edges) if (!before.has(edgeKey(edge))) tails.set(key(edge[0]), edge[0]);
    if (!tails.size && edges.length <= bound(budget.maxEdges)) continue;
    const sources = new Map(tails);
    for (const tail of tails.keys())
      for (const source of captured.ancestors.get(tail) ?? []) {
        sources.set(key(source), source);
      }
    for (const source of sources.values())
      yield {
        ...exec(
          `DELETE FROM ${entry.table} WHERE source_type=?1 AND source_val=${compactBindings(["source_val"], 1)[0]}`,
          source.typeCode,
          source.val,
        ),
        tableChange: { table: entry.table, kind: "delete" },
      };
    const retained = yield query(`SELECT COUNT(*) n FROM ${entry.table}`);
    const { pairs, disabled } = computePairs(edges, sources, budget, Number(retained[0].n));
    if (disabled) {
      yield {
        ...exec(`DELETE FROM ${entry.table}`),
        tableChange: { table: entry.table, kind: "delete" },
      };
      yield exec(
        "UPDATE verdict_closure_catalog SET state='disabled' WHERE closure_id=?",
        entry.id,
      );
    } else {
      yield* writePairs(entry.table, pairs);
      yield exec(
        "UPDATE verdict_closure_catalog SET codec_json=? WHERE closure_id=?",
        JSON.stringify(state.snapshot),
        entry.id,
      );
    }
  }
  return result;
}

export function* rebuildMaintainedClosures(
  entries: readonly MaintainedClosureCapability[],
  capabilities: StoreCapabilities,
): SplitProgram<void> {
  for (const entry of entries) {
    const rows = yield query(
      "SELECT budget_json FROM verdict_closure_catalog WHERE closure_id=?",
      entry.id,
    );
    const budget = JSON.parse(String(rows[0].budget_json)) as MaintainedClosureBuildBudget;
    const edges = yield* readEdges(entry.graph, capabilities, bound(budget.maxEdges));
    const sources = new Map(
      edges.flatMap(
        ([source, target]) =>
          [
            [key(source), source],
            [key(target), target],
          ] as [string, CompactTerm][],
      ),
    );
    const { pairs, disabled } = computePairs(edges, sources, budget);
    yield {
      ...exec(`DELETE FROM ${entry.table}`),
      tableChange: { table: entry.table, kind: "delete" },
    };
    if (!disabled) yield* writePairs(entry.table, pairs);
    yield exec(
      "UPDATE verdict_closure_catalog SET state=?,codec_json=? WHERE closure_id=?",
      disabled ? "disabled" : entry.state,
      JSON.stringify(capabilities.identityCodec),
      entry.id,
    );
  }
}

/** Disabled or retired generations can be reclaimed only under the store lease barrier. */
export function* reclaimMaintainedClosures(
  capabilities: Pick<StoreCapabilities, "identityCodec">,
): SplitProgram<number> {
  let dropped = 0;
  for (const entry of yield* readMaintainedClosures(capabilities, true, true)) {
    if (entry.state !== "retired" && entry.state !== "disabled") continue;
    yield {
      kind: "ddl",
      sql: `DROP TABLE ${entry.table};`,
      tableChange: { table: entry.table, kind: "schema" },
    };
    yield exec(
      "DELETE FROM verdict_closure_catalog WHERE closure_id=? AND state IN ('retired','disabled')",
      entry.id,
    );
    dropped++;
  }
  return dropped;
}
