import { isAlias, isMap, isPair, isScalar, isSeq, parseAllDocuments } from "yaml";
import type { SqlLintSeverity } from "./sql-target.js";

export const operations = [
  "authorize",
  "enforce",
  "enumerate",
  "filter",
  "sql.is_authorized",
  "sql.authorized_ids",
] as const;

export type Operation = (typeof operations)[number];
export type IdTypesMode = "raw" | "branded";
export type IntegerModeConfig = "bigint" | "number" | "adaptive";
export type SqlVariantsMode = "specialized" | "shared";

export type ResourceConfig = {
  readonly actions: "*" | readonly string[];
  readonly operations: readonly Operation[];
};

export type QueryConfig = {
  readonly name: string;
  readonly policyName: string;
  readonly query: string;
  readonly inputs?: readonly string[];
  readonly mode: "check" | "query";
};

export type TypeScriptTargetConfig = {
  readonly out: string;
  readonly id_types: IdTypesMode;
  readonly integer_mode: IntegerModeConfig;
  readonly sql_variants: SqlVariantsMode;
  readonly max_variants: number;
  readonly sql_comments: boolean;
  readonly defensive_collation: boolean;
  readonly use_search_path: boolean;
  readonly emit_test_fake: boolean;
  readonly authorize: Readonly<Record<string, ResourceConfig>>;
  readonly queries: readonly QueryConfig[];
};

export type SqlInlineEntry = {
  readonly src: string;
  readonly out: string;
};

export type SqlTargetConfig = {
  readonly inline: readonly SqlInlineEntry[];
  readonly lint?: Readonly<Record<string, SqlLintSeverity>>;
  readonly sql_comments: boolean;
  readonly defensive_collation: boolean;
  readonly use_search_path: boolean;
};

export type UnifiedGenConfig = {
  readonly version: 1;
  readonly policy: string;
  readonly catalog: readonly string[];
  readonly typescript: readonly TypeScriptTargetConfig[];
  readonly sql?: SqlTargetConfig;
  readonly hasGo: boolean;
};

const DEFAULT_MAX_VARIANTS = 64;
const KNOWN_ROOT_KEYS = new Set([
  "version",
  "policy",
  "authorize",
  "queries",
  "catalog",
  "typescript",
  "sql",
  "go",
]);

export const JS_RESERVED_WORDS = new Set(
  "break case catch class const continue debugger default delete do else enum export extends false finally for function if import in instanceof new null return super switch this throw true try typeof var void while with yield let static implements interface package private protected public await async".split(
    " ",
  ),
);

function rejectAliasesAndMergeKeys(node: unknown): void {
  if (!node || typeof node !== "object") return;
  if (isAlias(node)) {
    throw new Error("YAML aliases and merge keys are unsupported");
  }
  if (isPair(node)) {
    if (isScalar(node.key) && node.key.value === "<<") {
      throw new Error("YAML aliases and merge keys are unsupported");
    }
    rejectAliasesAndMergeKeys(node.key);
    rejectAliasesAndMergeKeys(node.value);
    return;
  }
  if (isMap(node) || isSeq(node)) {
    for (const item of node.items) rejectAliasesAndMergeKeys(item);
  }
}

/** Converts a policy or config name into a valid JavaScript camelCase identifier. */
export function tsCamelName(name: string): string {
  const words = splitIdentifierWords(name);
  if (words.length === 0) return "";
  const [first, ...rest] = words;
  const head = first.toLowerCase();
  const tail = rest.map((word) => word[0].toUpperCase() + word.slice(1).toLowerCase()).join("");
  return head + tail;
}

/** Converts a policy or config name into a valid JavaScript PascalCase identifier. */
export function tsPascalName(name: string): string {
  const words = splitIdentifierWords(name);
  if (words.length === 0) return "";
  return words.map((word) => word[0].toUpperCase() + word.slice(1).toLowerCase()).join("");
}

function splitIdentifierWords(name: string): string[] {
  return name
    .replace(/([A-Z]+)([A-Z][a-z])/g, "$1_$2")
    .replace(/([a-z0-9])([A-Z])/g, "$1_$2")
    .split(/[^A-Za-z0-9]+/)
    .filter(Boolean);
}

/** Validates that a normalized TypeScript identifier is syntactically valid and not reserved. */
export function assertValidTsIdentifier(name: string, subject: string): string {
  if (!/^[A-Za-z_$][A-Za-z0-9_$]*$/.test(name) || JS_RESERVED_WORDS.has(name)) {
    throw new Error(`Invalid TypeScript ${subject} identifier "${name}"`);
  }
  return name;
}

function parseCatalogEntries(raw: unknown): string[] {
  const list = Array.isArray(raw) ? raw : [raw];
  const outputs: string[] = [];
  for (const [index, entry] of list.entries()) {
    if (typeof entry === "string") {
      if (!entry.trim()) throw new Error(`catalog[${index}] requires a non-empty output path`);
      outputs.push(entry);
      continue;
    }
    if (entry && typeof entry === "object" && !Array.isArray(entry)) {
      const record = entry as Record<string, unknown>;
      const keys = Object.keys(record);
      if (
        keys.some((key) => key !== "out") ||
        typeof record.out !== "string" ||
        !record.out.trim()
      ) {
        throw new Error(`catalog[${index}] must be a path string or { out: "<path>" }`);
      }
      outputs.push(record.out);
      continue;
    }
    throw new Error(`catalog[${index}] must be a path string or { out: "<path>" }`);
  }
  return outputs;
}

function normalizeQueries(
  raw: readonly { name: string; query: string; inputs?: string[]; mode: "check" | "query" }[],
): QueryConfig[] {
  const seen = new Set<string>();
  return raw.map((entry) => {
    const normalized = assertValidTsIdentifier(tsCamelName(entry.name), `query "${entry.name}"`);
    if (seen.has(normalized)) {
      throw new Error(`Duplicate normalized TypeScript query name "${normalized}"`);
    }
    seen.add(normalized);
    return {
      name: normalized,
      policyName: entry.name,
      query: entry.query,
      ...(entry.inputs !== undefined ? { inputs: [...entry.inputs] } : {}),
      mode: entry.mode,
    };
  });
}

/** Parses and validates unified `verdict.gen.yaml` version 1 configuration. */
export function parseConfig(source: string): UnifiedGenConfig {
  const docs = parseAllDocuments(source, { strict: true, uniqueKeys: true });
  if (docs.length !== 1) {
    throw new Error("Expected exactly one YAML document");
  }
  const [document] = docs;
  if (document.errors.length > 0) {
    throw new Error(document.errors.map(({ message }) => message).join("\n"));
  }
  rejectAliasesAndMergeKeys(document.contents);
  const root: unknown = document.toJS({ maxAliasCount: 0 });
  if (!root || typeof root !== "object" || Array.isArray(root)) {
    throw new Error("Config must be a YAML mapping");
  }
  const record = root as Record<string, unknown>;
  if (record.version !== 1 || typeof record.policy !== "string" || !record.policy.trim()) {
    throw new Error("Config requires version: 1 and a non-empty policy path");
  }

  const rootAuthorize =
    record.authorize === undefined ? {} : parseAuthorize(record.authorize, "authorize");
  const rootQueries = record.queries === undefined ? [] : parseQueries(record.queries, "queries");

  const catalog = record.catalog !== undefined ? parseCatalogEntries(record.catalog) : [];

  const typescript: TypeScriptTargetConfig[] = [];
  if (record.typescript !== undefined) {
    const rawTargets = Array.isArray(record.typescript) ? record.typescript : [record.typescript];
    if (rawTargets.length === 0) {
      throw new Error("typescript target list must not be empty");
    }
    for (const [index, entry] of rawTargets.entries()) {
      const cloned = parseTypeScriptTarget(entry, `typescript[${index}]`);
      if (!cloned.out.trim()) {
        throw new Error(`typescript[${index}].out must not be empty`);
      }
      const authorize = cloned.authorize ?? rootAuthorize;
      const queries = normalizeQueries(cloned.queries ?? rootQueries);
      if (Object.keys(authorize).length + queries.length === 0) {
        throw new Error(
          `typescript[${index}] must declare at least one authorization resource or query`,
        );
      }
      typescript.push({
        out: cloned.out,
        id_types: cloned.id_types,
        integer_mode: cloned.integer_mode,
        sql_variants: cloned.sql_variants,
        max_variants: cloned.max_variants,
        sql_comments: cloned.sql_comments,
        defensive_collation: cloned.defensive_collation,
        use_search_path: cloned.use_search_path,
        emit_test_fake: cloned.emit_test_fake,
        authorize,
        queries,
      });
    }
  }

  let sql: SqlTargetConfig | undefined;
  if (record.sql !== undefined) {
    const cloned = parseSqlTarget(record.sql, "sql");
    for (const [index, entry] of cloned.inline.entries()) {
      if (!entry.src.trim() || !entry.out.trim()) {
        throw new Error(`sql.inline[${index}] requires non-empty src and out paths`);
      }
    }
    sql = cloned;
  }

  const hasGo = record.go !== undefined && record.go !== null;
  const unknownKeys = Object.keys(record).filter((key) => !KNOWN_ROOT_KEYS.has(key));
  const hasAnyTarget = typescript.length > 0 || sql !== undefined || catalog.length > 0 || hasGo;

  if (!hasAnyTarget) {
    if (unknownKeys.length > 0) {
      throw new Error(`No supported targets; unrecognized keys: ${unknownKeys.join(", ")}`);
    }
    throw new Error("Config requires at least one target (typescript, sql, catalog, or go)");
  }

  return {
    version: 1,
    policy: record.policy,
    catalog,
    typescript,
    ...(sql ? { sql } : {}),
    hasGo,
  };
}

type RawQuery = { name: string; query: string; inputs?: string[]; mode: "check" | "query" };
type RawTypeScriptTarget = Omit<TypeScriptTargetConfig, "authorize" | "queries"> & {
  authorize?: Record<string, ResourceConfig>;
  queries?: RawQuery[];
};

/** Collects validation errors while building fresh configuration objects. */
class ConfigValidator {
  readonly errors: string[] = [];

  object(value: unknown, path: string): Record<string, unknown> {
    if (
      value === null ||
      typeof value !== "object" ||
      Array.isArray(value) ||
      (Object.getPrototypeOf(value) !== Object.prototype && Object.getPrototypeOf(value) !== null)
    ) {
      this.errors.push(`${path} must be an object`);
      return {};
    }
    return value as Record<string, unknown>;
  }

  keys(value: Record<string, unknown>, allowed: readonly string[], path: string): void {
    for (const key of Object.keys(value)) {
      if (!allowed.includes(key)) this.errors.push(`${path}/${key} is not allowed`);
    }
  }

  string(value: unknown, path: string): string {
    if (typeof value !== "string" || value.length === 0) {
      this.errors.push(`${path} must be a non-empty string`);
      return "";
    }
    return value;
  }

  choice<T extends string>(value: unknown, choices: readonly T[], path: string): T {
    if (typeof value !== "string" || !choices.includes(value as T)) {
      this.errors.push(`${path} must be one of ${choices.join(", ")}`);
      return choices[0];
    }
    return value as T;
  }

  boolean(value: unknown, path: string): boolean {
    if (typeof value !== "boolean") {
      this.errors.push(`${path} must be a boolean`);
      return false;
    }
    return value;
  }

  array(value: unknown, path: string, nonempty: boolean): unknown[] {
    if (!Array.isArray(value)) {
      this.errors.push(`${path} must be an array`);
      return [];
    }
    if (nonempty && value.length === 0) this.errors.push(`${path} must not be empty`);
    return value;
  }

  unique(values: readonly unknown[], path: string): void {
    if (new Set(values).size !== values.length)
      this.errors.push(`${path} must contain unique values`);
  }

  finish(): void {
    if (this.errors.length) throw new Error(this.errors.join("\n"));
  }
}

const IDENTIFIER = /^[A-Za-z][A-Za-z0-9_]*$/;

/** Validates authorization resources without retaining caller-owned arrays. */
function readAuthorize(
  value: unknown,
  path: string,
  v: ConfigValidator,
): Record<string, ResourceConfig> {
  const record = v.object(value, path);
  const result: Record<string, ResourceConfig> = {};
  for (const [name, raw] of Object.entries(record)) {
    const resourcePath = `${path}/${name}`;
    if (!IDENTIFIER.test(name))
      v.errors.push(`${resourcePath} must be a valid resource identifier`);
    const resource = v.object(raw, resourcePath);
    v.keys(resource, ["actions", "operations"], resourcePath);
    let actions: "*" | string[] = "*";
    if (resource.actions !== "*") {
      const items = v.array(resource.actions, `${resourcePath}/actions`, true);
      v.unique(items, `${resourcePath}/actions`);
      actions = items.map((item, index) => v.string(item, `${resourcePath}/actions/${index}`));
    }
    const items = v.array(resource.operations, `${resourcePath}/operations`, true);
    v.unique(items, `${resourcePath}/operations`);
    const ops = items.map((item, index) =>
      v.choice(item, operations, `${resourcePath}/operations/${index}`),
    );
    result[name] = { actions, operations: ops };
  }
  return result;
}

/** Validates query definitions before TypeScript name normalization. */
function readQueries(value: unknown, path: string, v: ConfigValidator): RawQuery[] {
  return v.array(value, path, false).map((raw, index) => {
    const itemPath = `${path}/${index}`;
    const item = v.object(raw, itemPath);
    v.keys(item, ["name", "query", "mode", "inputs"], itemPath);
    const name = v.string(item.name, `${itemPath}/name`);
    const query = v.string(item.query, `${itemPath}/query`);
    const mode = v.choice(item.mode, ["check", "query"] as const, `${itemPath}/mode`);
    let inputs: string[] | undefined;
    if (item.inputs !== undefined) {
      const values = v.array(item.inputs, `${itemPath}/inputs`, false);
      v.unique(values, `${itemPath}/inputs`);
      inputs = values.map((input, i) => {
        if (typeof input !== "string" || !IDENTIFIER.test(input)) {
          v.errors.push(`${itemPath}/inputs/${i} must be a valid identifier`);
          return "";
        }
        return input;
      });
    }
    return { name, query, mode, ...(inputs !== undefined ? { inputs } : {}) };
  });
}

function parseAuthorize(value: unknown, path: string): Record<string, ResourceConfig> {
  const v = new ConfigValidator();
  const result = readAuthorize(value, path, v);
  v.finish();
  return result;
}

function parseQueries(value: unknown, path: string): RawQuery[] {
  const v = new ConfigValidator();
  const result = readQueries(value, path, v);
  v.finish();
  return result;
}

/** Validates target options and applies defaults only to absent values. */
function parseTypeScriptTarget(value: unknown, path: string): RawTypeScriptTarget {
  const v = new ConfigValidator();
  const item = v.object(value, path);
  v.keys(
    item,
    [
      "out",
      "id_types",
      "integer_mode",
      "sql_variants",
      "max_variants",
      "sql_comments",
      "defensive_collation",
      "use_search_path",
      "emit_test_fake",
      "authorize",
      "queries",
    ],
    path,
  );
  const max = item.max_variants === undefined ? DEFAULT_MAX_VARIANTS : item.max_variants;
  if (typeof max !== "number" || !Number.isInteger(max) || max < 1)
    v.errors.push(`${path}/max_variants must be an integer >= 1`);
  const result: RawTypeScriptTarget = {
    out: v.string(item.out === undefined ? "src/generated/verdict" : item.out, `${path}/out`),
    id_types: v.choice(
      item.id_types === undefined ? "raw" : item.id_types,
      ["raw", "branded"] as const,
      `${path}/id_types`,
    ),
    integer_mode: v.choice(
      item.integer_mode === undefined ? "bigint" : item.integer_mode,
      ["bigint", "number", "adaptive"] as const,
      `${path}/integer_mode`,
    ),
    sql_variants: v.choice(
      item.sql_variants === undefined ? "specialized" : item.sql_variants,
      ["specialized", "shared"] as const,
      `${path}/sql_variants`,
    ),
    max_variants: typeof max === "number" ? max : DEFAULT_MAX_VARIANTS,
    sql_comments: v.boolean(
      item.sql_comments === undefined ? false : item.sql_comments,
      `${path}/sql_comments`,
    ),
    defensive_collation: v.boolean(
      item.defensive_collation === undefined ? false : item.defensive_collation,
      `${path}/defensive_collation`,
    ),
    use_search_path: v.boolean(
      item.use_search_path === undefined ? false : item.use_search_path,
      `${path}/use_search_path`,
    ),
    emit_test_fake: v.boolean(
      item.emit_test_fake === undefined ? false : item.emit_test_fake,
      `${path}/emit_test_fake`,
    ),
    ...(item.authorize !== undefined
      ? { authorize: readAuthorize(item.authorize, `${path}/authorize`, v) }
      : {}),
    ...(item.queries !== undefined
      ? { queries: readQueries(item.queries, `${path}/queries`, v) }
      : {}),
  };
  v.finish();
  return result;
}

/** Validates SQL target entries and lint severity settings. */
function parseSqlTarget(value: unknown, path: string): SqlTargetConfig {
  const v = new ConfigValidator();
  const item = v.object(value, path);
  v.keys(item, ["inline", "lint", "sql_comments", "defensive_collation", "use_search_path"], path);
  const inline = v.array(item.inline, `${path}/inline`, true).map((raw, index) => {
    const entryPath = `${path}/inline/${index}`;
    const entry = v.object(raw, entryPath);
    v.keys(entry, ["src", "out"], entryPath);
    return {
      src: v.string(entry.src, `${entryPath}/src`),
      out: v.string(entry.out, `${entryPath}/out`),
    };
  });
  let lint: Record<string, SqlLintSeverity> | undefined;
  if (item.lint !== undefined) {
    lint = {};
    for (const [key, severity] of Object.entries(v.object(item.lint, `${path}/lint`))) {
      if (!key.length) v.errors.push(`${path}/lint key must not be empty`);
      Object.defineProperty(lint, key, {
        value: v.choice(severity, ["error", "warn", "off"] as const, `${path}/lint/${key}`),
        enumerable: true,
        configurable: true,
        writable: true,
      });
    }
  }
  const result: SqlTargetConfig = {
    inline,
    ...(lint !== undefined ? { lint } : {}),
    sql_comments: v.boolean(
      item.sql_comments === undefined ? false : item.sql_comments,
      `${path}/sql_comments`,
    ),
    defensive_collation: v.boolean(
      item.defensive_collation === undefined ? false : item.defensive_collation,
      `${path}/defensive_collation`,
    ),
    use_search_path: v.boolean(
      item.use_search_path === undefined ? false : item.use_search_path,
      `${path}/use_search_path`,
    ),
  };
  v.finish();
  return result;
}
