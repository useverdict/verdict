import Ajv from "ajv";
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

const nonempty = { type: "string", minLength: 1 };
const identifier = { type: "string", pattern: "^[A-Za-z][A-Za-z0-9_]*$" };
const identifiers = { type: "array", uniqueItems: true, items: identifier };

const authorizeSchema = {
  type: "object",
  propertyNames: identifier,
  additionalProperties: {
    type: "object",
    additionalProperties: false,
    required: ["actions", "operations"],
    properties: {
      actions: {
        anyOf: [{ const: "*" }, { type: "array", minItems: 1, uniqueItems: true, items: nonempty }],
      },
      operations: {
        type: "array",
        minItems: 1,
        uniqueItems: true,
        items: { enum: operations },
      },
    },
  },
};

const queriesSchema = {
  type: "array",
  items: {
    type: "object",
    additionalProperties: false,
    required: ["name", "query", "mode"],
    properties: {
      name: nonempty,
      query: nonempty,
      mode: { enum: ["check", "query"] },
      inputs: identifiers,
    },
  },
};

const tsTargetSchema = {
  type: "object",
  additionalProperties: false,
  properties: {
    out: { type: "string", minLength: 1, default: "src/generated/verdict" },
    id_types: { enum: ["raw", "branded"], default: "raw" },
    integer_mode: { enum: ["bigint", "number", "adaptive"], default: "bigint" },
    sql_variants: { enum: ["specialized", "shared"], default: "specialized" },
    max_variants: { type: "integer", minimum: 1, default: DEFAULT_MAX_VARIANTS },
    sql_comments: { type: "boolean", default: false },
    defensive_collation: { type: "boolean", default: false },
    use_search_path: { type: "boolean", default: false },
    emit_test_fake: { type: "boolean", default: false },
    authorize: authorizeSchema,
    queries: queriesSchema,
  },
};

const sqlTargetSchema = {
  type: "object",
  additionalProperties: false,
  required: ["inline"],
  properties: {
    inline: {
      type: "array",
      minItems: 1,
      items: {
        type: "object",
        additionalProperties: false,
        required: ["src", "out"],
        properties: {
          src: nonempty,
          out: nonempty,
        },
      },
    },
    lint: {
      type: "object",
      propertyNames: nonempty,
      additionalProperties: { enum: ["error", "warn", "off"] },
    },
    sql_comments: { type: "boolean", default: false },
    defensive_collation: { type: "boolean", default: false },
    use_search_path: { type: "boolean", default: false },
  },
};

const ajv = new Ajv({ useDefaults: true, allErrors: true });
const validateAuthorize = ajv.compile<Record<string, ResourceConfig>>(authorizeSchema);
const validateQueries =
  ajv.compile<{ name: string; query: string; inputs?: string[]; mode: "check" | "query" }[]>(
    queriesSchema,
  );
const validateTsTarget = ajv.compile<
  Omit<TypeScriptTargetConfig, "authorize" | "queries"> & {
    authorize?: Record<string, ResourceConfig>;
    queries?: { name: string; query: string; inputs?: string[]; mode: "check" | "query" }[];
  }
>(tsTargetSchema);
const validateSqlTarget = ajv.compile<SqlTargetConfig>(sqlTargetSchema);

function formatAjvErrors(prefix: string, errors: typeof validateTsTarget.errors): string {
  return (errors ?? [])
    .map(({ instancePath, message }) => `${prefix}${instancePath || ""} ${message ?? ""}`.trim())
    .join("\n");
}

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

  let rootAuthorize: Record<string, ResourceConfig> = {};
  if (record.authorize !== undefined) {
    const cloned = structuredClone(record.authorize);
    if (!validateAuthorize(cloned)) {
      throw new Error(formatAjvErrors("authorize", validateAuthorize.errors));
    }
    rootAuthorize = cloned;
  }

  let rootQueries: { name: string; query: string; inputs?: string[]; mode: "check" | "query" }[] =
    [];
  if (record.queries !== undefined) {
    const cloned = structuredClone(record.queries);
    if (!validateQueries(cloned)) {
      throw new Error(formatAjvErrors("queries", validateQueries.errors));
    }
    rootQueries = cloned;
  }

  const catalog = record.catalog !== undefined ? parseCatalogEntries(record.catalog) : [];

  const typescript: TypeScriptTargetConfig[] = [];
  if (record.typescript !== undefined) {
    const rawTargets = Array.isArray(record.typescript) ? record.typescript : [record.typescript];
    if (rawTargets.length === 0) {
      throw new Error("typescript target list must not be empty");
    }
    for (const [index, entry] of rawTargets.entries()) {
      const cloned = structuredClone(entry);
      if (!validateTsTarget(cloned)) {
        throw new Error(formatAjvErrors(`typescript[${index}]`, validateTsTarget.errors));
      }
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
    const cloned = structuredClone(record.sql);
    if (!validateSqlTarget(cloned)) {
      throw new Error(formatAjvErrors("sql", validateSqlTarget.errors));
    }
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
