import { validateAuthorizationContextFacts } from "@useverdict/language";
import type { Query, BindingsResult, EvaluationOptions } from "@useverdict/engine";
import type { VerdictProgram } from "./index.js";
import type { ClientReturn } from "./authorization.js";
import { captureResultBounds } from "./result-bounds.js";
import type { ResultBoundOptions } from "./result-bounds.js";

export type UnboundedQueryOptions<
  P extends VerdictProgram,
  Options = NonNullable<Parameters<P["query"]>[1]>,
> = Options extends unknown ? Omit<Options, "distinctLimit"> : never;

export type QueryRequestOptions<P extends VerdictProgram> = UnboundedQueryOptions<P> &
  ResultBoundOptions;
export type TruncatedQueryResult = {
  readonly bindings: BindingsResult;
  readonly truncated: boolean;
};
export type ClientQueryMethod<P extends VerdictProgram> = {
  (
    query: Query,
    options: QueryRequestOptions<P> & { readonly overflow: "truncate" },
  ): ClientReturn<P, TruncatedQueryResult>;
  (
    query: Query,
    options?: QueryRequestOptions<P> & { readonly overflow?: "throw" },
  ): ClientReturn<P, BindingsResult>;
  (
    query: Query,
    options: QueryRequestOptions<P>,
  ): ClientReturn<P, BindingsResult | TruncatedQueryResult>;
};

/** A bounded query cannot return a complete binding set within its requested limit. */
export class QueryLimitExceededError extends Error {
  readonly code = "query-limit-exceeded";
  constructor(
    readonly query: Query,
    readonly limit: number,
  ) {
    super(`Query exceeds the distinct binding row limit of ${limit}.`);
    this.name = "QueryLimitExceededError";
  }
}

/** Wrap native query execution with explicit completeness semantics and optional profile protection.
 * @param program Backend program, retaining its native per-call options and execution mode.
 * @param authorization Whether reserved authorization context facts must be rejected.
 * @param checkRuntimeBindings Validates bindings against constants in the captured policy.
 * @returns A query operation with SQL-style limits and explicit metadata or strict overflow modes.
 */
export function createQueryMethod<P extends VerdictProgram>(
  program: P,
  authorization: boolean,
  checkRuntimeBindings: (options?: EvaluationOptions) => void,
): ClientQueryMethod<P> {
  const query = (
    query: Query,
    options?: QueryRequestOptions<P>,
  ): ClientReturn<P, BindingsResult | TruncatedQueryResult> => {
    checkRuntimeBindings(options);
    if (authorization) validateAuthorizationContextFacts(options?.contextFacts);
    const { limit, overflow } = captureResultBounds(options);
    const captured = structuredClone(query);
    const finish = (rows: BindingsResult): BindingsResult | TruncatedQueryResult => {
      const exceedsLimit = limit > 0 && rows.length > limit;
      if (exceedsLimit && overflow === "throw") throw new QueryLimitExceededError(captured, limit);
      const bindings = exceedsLimit ? rows.slice(0, limit) : rows;
      return overflow === "truncate" ? { bindings, truncated: exceedsLimit } : bindings;
    };
    const rows = program.query(captured, {
      ...options,
      distinctLimit: limit > 0 ? limit + 1 : 0,
    });
    return (isPromise(rows) ? rows.then(finish) : finish(rows)) as ClientReturn<
      P,
      BindingsResult | TruncatedQueryResult
    >;
  };
  return query as ClientQueryMethod<P>;
}
function isPromise<T>(value: T | Promise<T>): value is Promise<T> {
  return value !== null && typeof value === "object" && "then" in value;
}
