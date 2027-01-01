import { withPostgresSnapshot } from "@useverdict/postgres/adapters";
import type {
  PostgresAdapter,
  PostgresBoundSession,
  PostgresConnectionSelection,
} from "@useverdict/postgres/adapters";
import type { GroundTerm } from "@useverdict/engine";

/** Compiled executable statement and its ordered argument origins. */
export interface AotTemplate {
  readonly sql: string;
  readonly parameterOrigins: readonly string[];
  readonly comparisonValidation: boolean;
}

export type AotExecution<Conn = never, Tx = never> =
  | PostgresBoundSession
  | PostgresAdapter<Conn, Tx>;
export type IntegerMode = "bigint" | "number" | "adaptive";
export interface AotReadOptions {
  readonly limit?: number;
  readonly overflow?: "throw" | "truncate";
  readonly integerMode?: IntegerMode;
}

/** A negative decision from an enforced authorization. */
export class AuthorizationDeniedError extends Error {
  constructor(
    readonly actor: GroundTerm,
    readonly action: string,
    readonly resource: GroundTerm,
  ) {
    super("Authorization denied");
    this.name = "AuthorizationDeniedError";
  }
}

/** A complete result exceeded its configured limit. */
export class QueryLimitExceededError extends Error {
  constructor(readonly limit: number) {
    super(`Query exceeds limit ${limit}`);
    this.name = "QueryLimitExceededError";
  }
}

/** Executes a boolean template, rejecting malformed results. */
export async function execCheck<C, T>(
  adapter: AotExecution<C, T>,
  template: AotTemplate,
  args: readonly unknown[],
  selection: PostgresConnectionSelection<C, T> = {},
): Promise<boolean> {
  if (
    template.sql === "SELECT FALSE AS result" &&
    !template.comparisonValidation &&
    !template.parameterOrigins.length &&
    !args.length
  )
    return false;
  const rows = await execute(adapter, template, args, selection);
  if (rows.length === 0 && template.comparisonValidation) return false;
  if (rows.length !== 1 || typeof rows[0].result !== "boolean")
    throw new TypeError("Boolean statement must return exactly one boolean");
  return rows[0].result;
}

/** Executes a query and applies the requested row limit and decoding mode. */
export async function execRead<R, C = never, T = never>(
  adapter: AotExecution<C, T>,
  template: AotTemplate,
  args: readonly unknown[],
  decode: (row: Record<string, unknown>, mode: IntegerMode) => R,
  options: AotReadOptions & { overflow: "truncate" },
  selection?: PostgresConnectionSelection<C, T>,
): Promise<{ values: R[]; truncated: boolean }>;
export async function execRead<R, C = never, T = never>(
  adapter: AotExecution<C, T>,
  template: AotTemplate,
  args: readonly unknown[],
  decode: (row: Record<string, unknown>, mode: IntegerMode) => R,
  options?: AotReadOptions & { overflow?: "throw" },
  selection?: PostgresConnectionSelection<C, T>,
): Promise<R[]>;
export async function execRead<R, C = never, T = never>(
  adapter: AotExecution<C, T>,
  template: AotTemplate,
  args: readonly unknown[],
  decode: (row: Record<string, unknown>, mode: IntegerMode) => R,
  options: AotReadOptions = {},
  selection: PostgresConnectionSelection<C, T> = {},
): Promise<R[] | { values: R[]; truncated: boolean }> {
  const limit = options.limit ?? 0;
  if (!Number.isSafeInteger(limit) || limit < 0)
    throw new TypeError("limit must be a nonnegative safe integer");
  const rows = await execute(adapter, template, args, selection);
  const truncated = limit > 0 && rows.length > limit;
  if (truncated && options.overflow !== "truncate") throw new QueryLimitExceededError(limit);
  const values = (limit ? rows.slice(0, limit) : rows).map((row) =>
    decode(row, options.integerMode ?? "bigint"),
  );
  return options.overflow === "truncate" ? { values, truncated } : values;
}

/** Enforces a decision and constructs the denial error only if it fails. */
export async function execEnforce<C, T>(
  adapter: AotExecution<C, T>,
  template: AotTemplate,
  args: readonly unknown[],
  actor: GroundTerm,
  action: string,
  resource: GroundTerm,
  options: {
    error?: Error | ((actor: GroundTerm, action: string, resource: GroundTerm) => Error);
    selection?: PostgresConnectionSelection<C, T>;
  } = {},
): Promise<void> {
  if (await execCheck(adapter, template, args, options.selection)) return;
  throw (
    (typeof options.error === "function"
      ? options.error(actor, action, resource)
      : options.error) ?? new AuthorizationDeniedError(actor, action, resource)
  );
}

/** Filters unique candidate chunks, retaining input order and duplicate IDs. */
export async function execFilter<ID, C = never, T = never>(
  adapter: AotExecution<C, T>,
  ids: readonly ID[],
  chunkSize: number,
  query: (session: PostgresBoundSession, ids: ID[]) => Promise<readonly ID[]>,
  selection: PostgresConnectionSelection<C, T> = {},
): Promise<ID[]> {
  if (!Number.isSafeInteger(chunkSize) || chunkSize < 1)
    throw new TypeError("chunkSize must be a positive safe integer");
  const candidates = [...new Set(ids)];
  if (!candidates.length) return [];
  const allowed = new Set<ID>();
  const run = async (session: PostgresBoundSession) => {
    for (let start = 0; start < candidates.length; start += chunkSize)
      for (const id of await query(session, candidates.slice(start, start + chunkSize)))
        allowed.add(id);
  };
  if (candidates.length <= chunkSize) {
    if ("query" in adapter) await run(adapter);
    else await adapter.withConnection(selection, ({ executor }) => run(executor));
  } else {
    if ("query" in adapter) throw new TypeError("Multi-chunk filter requires snapshot support");
    if (
      "withSnapshot" in adapter &&
      typeof adapter.withSnapshot === "function" &&
      selection.conn === undefined &&
      selection.tx === undefined
    )
      await adapter.withSnapshot(run);
    else await withPostgresSnapshot(adapter, selection, run);
  }
  return ids.filter((id) => allowed.has(id));
}

/** Decodes an exact signed PostgreSQL integer in the generated client's selected mode. */
export function decodeInteger(value: unknown, mode: IntegerMode = "bigint"): number | bigint {
  if (
    (typeof value !== "string" || !/^-?\d+$/.test(value)) &&
    typeof value !== "bigint" &&
    (typeof value !== "number" || !Number.isSafeInteger(value))
  )
    throw new TypeError("Invalid exact integer result");
  const integer = BigInt(value as string | number | bigint);
  if (integer < -(1n << 63n) || integer >= 1n << 63n)
    throw new RangeError("Integer outside signed int64 range");
  if (mode === "bigint") return integer;
  if (Number.isSafeInteger(Number(integer))) return Number(integer);
  if (mode === "number") throw new RangeError("Integer outside safe number range");
  return integer;
}

/** Decodes paired type and value columns emitted by generated binding statements. */
export function decodeTerms(
  row: Record<string, unknown>,
  count: number,
  mode: IntegerMode = "bigint",
): GroundTerm[] {
  if (!Number.isSafeInteger(count) || count < 1)
    throw new TypeError("Expected at least one binding column");
  return Array.from({ length: count }, (_, index) => {
    const tag = row[`t${index}_tag`],
      raw = row[`t${index}_value`];
    const value =
      typeof raw === "number" || typeof raw === "bigint" || typeof raw === "boolean"
        ? String(raw)
        : raw;
    if (typeof tag !== "string" || typeof value !== "string")
      throw new TypeError("Invalid binding result");
    if (tag.startsWith("identity:") && tag.length > 9)
      return { kind: "identity", type: tag.slice(9), id: value };
    if (tag === "string") return { kind: "constant", value };
    if (tag === "integer") return { kind: "constant", value: decodeInteger(value, mode) };
    if (tag === "boolean" && (value === "true" || value === "false"))
      return { kind: "constant", value: value === "true" };
    throw new TypeError("Invalid binding type or value");
  });
}

/** Executes generated SQL and removes comparison-validation transport columns. */
async function execute<C, T>(
  adapter: AotExecution<C, T>,
  template: AotTemplate,
  args: readonly unknown[],
  selection: PostgresConnectionSelection<C, T>,
): Promise<Record<string, unknown>[]> {
  if (args.length !== template.parameterOrigins.length)
    throw new TypeError("Invalid template argument count");
  const run = async (session: PostgresBoundSession) => {
    const { rows } = await session.query(template.sql, [...args]);
    return rows.flatMap((row) => {
      if (
        template.comparisonValidation ||
        ("invalid_identity_operand" in row && "verdict_row" in row)
      ) {
        if (typeof row.invalid_identity_operand !== "boolean")
          throw new TypeError("Invalid comparison validation result");
        if (row.invalid_identity_operand)
          throw new TypeError("Ordering comparisons cannot use an identity operand");
        if ("verdict_row" in row) {
          if (
            row.verdict_row === null ||
            typeof row.verdict_row !== "object" ||
            Array.isArray(row.verdict_row)
          )
            throw new TypeError("Invalid guarded result row");
          return [row.verdict_row as Record<string, unknown>];
        }
        const { invalid_identity_operand: _invalid, found, ...data } = row;
        if (typeof found !== "boolean") throw new TypeError("Invalid comparison result presence");
        return found ? [data] : [];
      }
      return [row];
    });
  };
  return "query" in adapter
    ? run(adapter)
    : adapter.withConnection(selection, ({ executor }) => run(executor));
}
