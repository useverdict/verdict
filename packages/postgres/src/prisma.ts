import { ormAdapter } from "./adapters/orm.js";
import { quoteColumn, validateChunks } from "./adapters/aot.js";
import type { AotSqlChunkTemplate, AotSqlOptions, SqlFormatter } from "./adapters/aot.js";
import { preserveExactIntegers } from "./adapters/values.js";

/** Structural shape of a Prisma `Sql` fragment across Prisma v6, v7, and custom client outputs. */
export interface PrismaSqlLike {
  readonly strings: readonly string[];
  readonly values: readonly unknown[];
}

/** Signature of a generated client's `Prisma.sql` tagged template function. */
export type PrismaSqlTag<TSql = PrismaSqlLike> = (
  strings: TemplateStringsArray,
  ...values: unknown[]
) => TSql;

/** Raw query methods available on generated Prisma clients and interactive transactions. */
export interface PrismaTransaction {
  $queryRawUnsafe<T = unknown>(query: string, ...values: unknown[]): PromiseLike<T>;
  $executeRawUnsafe(query: string, ...values: unknown[]): PromiseLike<number>;
}
export interface PrismaConnection<
  Tx extends PrismaTransaction = PrismaTransaction,
> extends PrismaTransaction {
  $transaction<R>(operation: (tx: Tx) => Promise<R>): Promise<R>;
}

const MISSING_SQL_TAG_MESSAGE =
  "Supply Prisma.sql to verdictPrisma(prisma, Prisma.sql) to compose Prisma SQL fragments";

/** Adapts generated Prisma clients without depending on a generated application schema. */
export function verdictPrisma<Tx extends PrismaTransaction, TSql = PrismaSqlLike>(
  db: PrismaConnection<Tx> | Tx,
  sqlTag?: PrismaSqlTag<TSql>,
) {
  const formatter: SqlFormatter<TSql, TSql> = sqlTag
    ? prismaSqlFormatter(sqlTag)
    : { isAuthorized: throwMissingSqlTag, authorizedIds: throwMissingSqlTag };
  return ormAdapter<PrismaConnection<Tx> | Tx, Tx, TSql, TSql, string>(
    db,
    (handle) => ({
      connection: "dedicated",
      async query(text, values) {
        preserveExactIntegers(values);
        if (
          /^(?:SET TRANSACTION|SAVEPOINT|RELEASE SAVEPOINT|ROLLBACK TO SAVEPOINT)\b/i.test(text)
        ) {
          await handle.$executeRawUnsafe(text, ...values);
          return { rows: [] };
        }
        const rows = await handle.$queryRawUnsafe<Record<string, unknown>[]>(text, ...values);
        preserveExactIntegers(rows);
        return { rows };
      },
    }),
    (handle, operation) => {
      if (!("$transaction" in handle))
        throw new TypeError("Prisma transaction handle cannot start a new transaction");
      return handle.$transaction(operation);
    },
    formatter,
    "$transaction" in db ? undefined : db,
  );
}

/** Creates a connectionless formatter using the generated client's `Prisma.sql` tag. */
export function prismaSqlFormatter<TSql = PrismaSqlLike>(
  sqlTag: PrismaSqlTag<TSql>,
): SqlFormatter<TSql, TSql> {
  const compose = (
    template: AotSqlChunkTemplate,
    args: readonly unknown[],
    options?: AotSqlOptions,
  ) => format(template, args, options, sqlTag);
  return { isAuthorized: compose, authorizedIds: compose };
}

function throwMissingSqlTag(): never {
  throw new TypeError(MISSING_SQL_TAG_MESSAGE);
}

/** Creates a native Prisma SQL fragment via `sqlTag` with a frozen `TemplateStringsArray`. */
function format<TSql>(
  template: AotSqlChunkTemplate,
  args: readonly unknown[],
  options: AotSqlOptions = {},
  sqlTag?: PrismaSqlTag<TSql>,
): TSql {
  if (!sqlTag) throw new TypeError(MISSING_SQL_TAG_MESSAGE);
  const columns = options.columns ?? [];
  validateChunks(template, args, columns);
  preserveExactIntegers(args);
  const strings = [template.chunks[0]];
  const values: unknown[] = [];
  for (const [index, slot] of template.slots.entries()) {
    if (slot.kind === "column")
      strings[strings.length - 1] += quoteColumn(columns[slot.index]) + template.chunks[index + 1];
    else {
      values.push(args[slot.index]);
      strings.push(template.chunks[index + 1]);
    }
  }
  const tsa = Object.freeze(
    Object.assign([...strings], { raw: Object.freeze([...strings]) }),
  ) as TemplateStringsArray;
  return sqlTag(tsa, ...values);
}
