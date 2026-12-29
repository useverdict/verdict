import { captureResultBounds } from "./result-bounds.js";
import type { ResultBoundOptions } from "./result-bounds.js";
import {
  EngineError,
  buildFactKey,
  boundedAuthorizationRules,
  qualifierType,
} from "@useverdict/engine";
import type {
  EvaluationOptions,
  GroundTerm,
  Fact,
  Rule,
  BindingsResult,
  Query,
  Term,
} from "@useverdict/engine";
import { validateAuthorizationContextFacts } from "@useverdict/language";
import type { VerdictProgram } from "./index.js";
import type { UnboundedQueryOptions } from "./query.js";

export type ClientReturn<P extends VerdictProgram, T> =
  ReturnType<P["check"]> extends Promise<boolean> ? Promise<T> : T;
/** Denial error instance or factory, resolved only when authorization is denied. */
export type EnforceErrorOption =
  | Error
  | ((actor: GroundTerm, action: string, resource: GroundTerm) => Error);
export type EnforceRequestOptions<P extends VerdictProgram> = NonNullable<
  Parameters<P["check"]>[1]
> & { readonly error?: EnforceErrorOption };
/** Uncapped enumeration by default; a limit can truncate, track truncation, or require completeness. */
export type EnumerateRequestOptions<P extends VerdictProgram> = UnboundedQueryOptions<P> &
  ResultBoundOptions;

/** The sole projected argument: null accepts any type; an object supplies a logical qualifier. */
export type EnumerationPlaceholder = null | {
  readonly type: string;
  readonly kind?: never;
  readonly id?: never;
  readonly value?: never;
};

/** Bound values match authorize; exactly one argument must be a placeholder. */
export type EnumerationArguments =
  | [actor: EnumerationPlaceholder, action: string, resource: GroundTerm]
  | [actor: GroundTerm, action: EnumerationPlaceholder, resource: GroundTerm]
  | [actor: GroundTerm, action: string, resource: EnumerationPlaceholder];

export type EnumerationPosition = "actor" | "action" | "resource";

/** A bounded sample of logical terms, with explicit finite-limit overflow metadata. */
export type EnumerationResult = { readonly values: Set<GroundTerm>; readonly truncated: boolean };

export type EnumerateOperation<P extends VerdictProgram> = {
  (
    ...args: [
      ...EnumerationArguments,
      options: EnumerateRequestOptions<P> & { readonly overflow: "truncate" },
    ]
  ): ClientReturn<P, EnumerationResult>;
  (
    ...args: [
      ...EnumerationArguments,
      options?: EnumerateRequestOptions<P> & { readonly overflow?: "throw" },
    ]
  ): ClientReturn<P, Set<GroundTerm>>;
  (
    ...args: [...EnumerationArguments, options: EnumerateRequestOptions<P>]
  ): ClientReturn<P, Set<GroundTerm> | EnumerationResult>;
};

/** Overflow includes the projected position and complete query, retaining bound arguments and type. */
export class EnumerationLimitExceededError extends Error {
  readonly code = "enumeration-limit-exceeded";
  constructor(
    readonly position: EnumerationPosition,
    readonly query: Query,
    readonly limit: number,
  ) {
    super(`Enumeration of ${position} exceeds the distinct value limit of ${limit}.`);
    this.name = "EnumerationLimitExceededError";
  }
}

export type FilterRequestOptions<P extends VerdictProgram, T> = UnboundedQueryOptions<P> & {
  readonly chunkSize?: number;
} & ([T] extends [GroundTerm]
    ? { readonly mapResource?: (item: T) => GroundTerm }
    : { readonly mapResource: (item: T) => GroundTerm });
export type AuthorizationMethods<P extends VerdictProgram> = {
  enforce(
    actor: GroundTerm,
    action: string,
    resource: GroundTerm,
    options?: EnforceRequestOptions<P>,
  ): ClientReturn<P, void>;
  enumerate: EnumerateOperation<P>;
  /** Filter candidate resources in the resource position of authorize(actor, action, resource).
   * @param actor Bound actor requesting access.
   * @param action Bound action to evaluate.
   * @param items Candidate resources, returned in input order when authorized.
   * @param args Request options; mapResource maps each item to its resource term.
   * @returns Authorized input resources, preserving references and duplicates.
   */
  filter<T>(
    actor: GroundTerm,
    action: string,
    items: readonly T[],
    ...args: [T] extends [GroundTerm]
      ? [options?: FilterRequestOptions<P, T>]
      : [options: FilterRequestOptions<P, T>]
  ): ClientReturn<P, T[]>;
};
/** A negative decision from enforce, distinct from an execution failure. */
export class AuthorizationDeniedError extends Error {
  constructor(
    readonly actor: GroundTerm,
    readonly action: string,
    readonly resource: GroundTerm,
    message = "Authorization denied",
  ) {
    super(message);
    this.name = "AuthorizationDeniedError";
  }
}
type SnapshotProgram = VerdictProgram & {
  withSnapshot?<T>(
    operation: (options?: Record<string, unknown>) => T,
    options?: Record<string, unknown>,
  ): T;
};

/** Bind authorization conveniences to the backend's native evaluation and snapshot boundary. */
export function authorizationMethods<P extends VerdictProgram>(
  program: P,
  createProgram: (rules: Rule[]) => P,
  rules: Rule[],
  error?: EnforceErrorOption,
  asyncExecution = false,
  sourceNames: readonly string[] = [],
  checkRuntimeBindings: (options?: EvaluationOptions) => void = () => {},
): AuthorizationMethods<P> {
  const names = new Set([...sourceNames, ...rules.map((r) => r.head.name)]);
  let candidateName = "__verdict_filter_candidate";
  while (names.has(candidateName)) candidateName += "_";
  let resultName = "__verdict_filter_result";
  while (names.has(resultName)) resultName += "_";
  let bounded: P | undefined;
  const key = (term: GroundTerm) => buildFactKey({ name: "resource", terms: [term] });
  /** Capture limit flags before querying and preserve native sync/async behavior. */
  const enumerate = (
    actor: GroundTerm | EnumerationPlaceholder,
    action: string | EnumerationPlaceholder,
    resource: GroundTerm | EnumerationPlaceholder,
    options?: EnumerateRequestOptions<P>,
  ): ClientReturn<P, Set<GroundTerm> | EnumerationResult> => {
    const { query, position } = enumerationQuery(actor, action, resource);
    const { limit, overflow } = captureResultBounds(options);
    checkRuntimeBindings(options);
    validateAuthorizationContextFacts(options?.contextFacts);
    const shape = (
      values: Set<GroundTerm>,
      truncated: boolean,
    ): Set<GroundTerm> | EnumerationResult =>
      overflow === "truncate" ? { values, truncated } : values;
    const finish = (rows: BindingsResult): Set<GroundTerm> | EnumerationResult => {
      const unique = new Map<string, GroundTerm>();
      for (const row of rows) {
        if (!row.value) throw new TypeError("Enumeration query returned no value binding");
        unique.set(key(row.value), row.value);
      }
      const values = [...unique.values()];
      if (limit > 0 && values.length > limit) {
        if (overflow === "throw") throw new EnumerationLimitExceededError(position, query, limit);
        return shape(new Set(values.slice(0, limit)), true);
      }
      return shape(new Set(values), false);
    };
    const nonfinite = (error: unknown): Set<GroundTerm> | EnumerationResult => {
      if (error instanceof EngineError && error.code === "unbound-output")
        return shape(new Set(), false);
      throw error;
    };
    try {
      const rows = program.query(query, {
        ...options,
        distinctLimit: limit > 0 ? limit + 1 : 0,
      });
      return (isPromise(rows) ? rows.then(finish, nonfinite) : finish(rows)) as ClientReturn<
        P,
        Set<GroundTerm> | EnumerationResult
      >;
    } catch (error) {
      return nonfinite(error) as ClientReturn<P, Set<GroundTerm> | EnumerationResult>;
    }
  };
  return {
    enforce(actor, action, resource, options) {
      checkRuntimeBindings(options);
      validateAuthorizationContextFacts(options?.contextFacts);
      const finish = (allowed: boolean) => {
        if (!allowed) {
          const denial = options?.error ?? error;
          throw (
            (typeof denial === "function" ? denial(actor, action, resource) : denial) ??
            new AuthorizationDeniedError(actor, action, resource)
          );
        }
      };
      return chain(
        program.check(
          { name: "authorize", terms: [actor, { kind: "constant", value: action }, resource] },
          options,
        ),
        finish,
      ) as ClientReturn<P, void>;
    },
    enumerate: enumerate as EnumerateOperation<P>,
    filter<T>(
      actor: GroundTerm,
      action: string,
      items: readonly T[],
      ...args: [T] extends [GroundTerm]
        ? [options?: FilterRequestOptions<P, T>]
        : [options: FilterRequestOptions<P, T>]
    ) {
      const options = args[0];
      const size = options?.chunkSize ?? 100;
      if (!Number.isSafeInteger(size) || size < 1)
        throw new TypeError("chunkSize must be a positive safe integer");
      checkRuntimeBindings(options);
      validateAuthorizationContextFacts(options?.contextFacts);
      const request = structuredClone({
        contextFacts: options?.contextFacts ?? [],
        runtimeBindings: options?.runtimeBindings,
      });
      if (request.contextFacts.some((f) => f.name === candidateName || f.name === resultName))
        throw new TypeError("Context collides with filter-owned predicates");
      const capturedActor = structuredClone(actor);
      const mapped = items.map((item) =>
        structuredClone(options?.mapResource ? options.mapResource(item) : (item as GroundTerm)),
      );
      const keys = mapped.map(key);
      const unique = [...new Map(mapped.map((term, i) => [keys[i], term])).values()];
      // Keep each array scan homogeneous while retaining the caller's original
      // order and duplicates when constructing the returned items.
      const groups = new Map<string, GroundTerm[]>();
      for (const term of unique) {
        const type = term.kind === "identity" ? `identity:${term.type}` : typeof term.value;
        const group = groups.get(type) ?? [];
        group.push(term);
        groups.set(type, group);
      }
      const candidates = [...groups.values()].flat();
      const run = (snapshotOptions?: Record<string, unknown>) => {
        const allowed = new Set<string>();
        const next = (initialOffset: number, initialSize: number): T[] | Promise<T[]> => {
          let offset = initialOffset;
          let chunkSize = initialSize;
          while (offset < candidates.length) {
            const firstCandidate = candidates[offset];
            const chunk = candidates.slice(offset, offset + chunkSize);
            const boundary = chunk.findIndex(
              (term) =>
                term.kind !== firstCandidate.kind ||
                (term.kind === "identity" &&
                  firstCandidate.kind === "identity" &&
                  term.type !== firstCandidate.type) ||
                (term.kind === "constant" &&
                  firstCandidate.kind === "constant" &&
                  typeof term.value !== typeof firstCandidate.value),
            );
            if (boundary > 0) chunk.length = boundary;
            const first = chunk[0];
            const qualifier =
              first.kind === "identity" &&
              chunk.every((term) => term.kind === "identity" && term.type === first.type)
                ? first.type
                : undefined;
            const collect = (rows: BindingsResult) => {
              for (const row of rows) if (row.resource) allowed.add(key(row.resource));
            };
            try {
              const evaluator = (bounded ??= createProgram(
                boundedAuthorizationRules(rules, candidateName, resultName),
              ));
              const rows = evaluator.query(
                {
                  name: resultName,
                  terms: [
                    capturedActor,
                    { kind: "constant", value: action },
                    { kind: "variable", name: "resource", ...(qualifier ? { qualifier } : {}) },
                  ],
                },
                {
                  ...options,
                  ...snapshotOptions,
                  ...request,
                  distinctLimit: 0,
                  contextFacts: [
                    ...request.contextFacts,
                    ...chunk.map((term) => ({ name: candidateName, terms: [term] }) as Fact),
                  ],
                },
              );
              if (isPromise(rows))
                return rows.then(
                  (rows) => {
                    collect(rows);
                    return next(offset + chunk.length, chunkSize);
                  },
                  (error) => {
                    if (isBudget(error) && chunk.length > 1)
                      return next(offset, Math.max(1, Math.floor(chunk.length / 2)));
                    throw error;
                  },
                );
              collect(rows);
              offset += chunk.length;
            } catch (error) {
              if (!isBudget(error) || chunk.length <= 1) throw error;
              chunkSize = Math.max(1, Math.floor(chunk.length / 2));
            }
          }
          return items.filter((_, i) => allowed.has(keys[i]));
        };
        return next(0, size);
      };
      if (!items.length)
        return chain(
          asyncExecution ? Promise.resolve(false) : false,
          () => [] as T[],
        ) as ClientReturn<P, T[]>;
      const snapshot = program as SnapshotProgram;
      return (snapshot.withSnapshot ? snapshot.withSnapshot(run, options) : run()) as ClientReturn<
        P,
        T[]
      >;
    },
  };
}
/** Preserve synchronous execution; async methods resolve through their native promise. */
function chain<T, U>(value: T | Promise<T>, fn: (value: T) => U): U | Promise<U> {
  return isPromise(value) ? value.then(fn) : fn(value);
}
function isPromise<T>(value: T | Promise<T>): value is Promise<T> {
  return value !== null && typeof value === "object" && "then" in value;
}
/** Only known parameter and SQL-size budgets may cause adaptive retries. */
function isBudget(error: unknown): boolean {
  if (
    error instanceof EngineError &&
    [
      "parameter-limit",
      "parameter-limit-exceeded",
      "sql-size-limit",
      "sql-length-limit",
      "sql-length-limit-exceeded",
    ].includes(error.code)
  )
    return true;
  return (
    error instanceof Error &&
    /too many SQL variables|statement too long|too many parameters|max number of parameters \(\d+\) exceeded/i.test(
      error.message,
    )
  );
}

/**
 * Build one projected authorization query, rejecting ambiguous placeholders before evaluation.
 * @param actor Bound actor or the actor placeholder.
 * @param action Bound action string or the action placeholder.
 * @param resource Bound resource or the resource placeholder.
 * @returns A captured query and its sole unbound position.
 */
export function enumerationQuery(
  actor: GroundTerm | EnumerationPlaceholder,
  action: string | EnumerationPlaceholder,
  resource: GroundTerm | EnumerationPlaceholder,
): { query: Query; position: EnumerationPosition } {
  const positions = ["actor", "action", "resource"] as const;
  const terms: Term[] = [];
  let position: EnumerationPosition | undefined;
  for (const [index, value] of [actor, action, resource].entries()) {
    if (value === null || (typeof value === "object" && value !== null && !("kind" in value))) {
      if (
        value !== null &&
        (Object.keys(value).some((key) => key !== "type") ||
          typeof value.type !== "string" ||
          !value.type)
      )
        throw new TypeError("Typed enumeration placeholders must contain only a nonempty type");
      if (position !== undefined)
        throw new TypeError("Enumeration requires exactly one unbound placeholder");
      position = positions[index];
      if (value !== null) qualifierType(value.type);
      terms.push({
        kind: "variable",
        name: "value",
        ...(value === null ? {} : { qualifier: value.type }),
      });
    } else if (index === 1) {
      if (typeof value !== "string") throw new TypeError("A bound action must be a string");
      terms.push({ kind: "constant", value });
    } else {
      if (
        !value ||
        typeof value !== "object" ||
        (value.kind !== "identity" && value.kind !== "constant")
      )
        throw new TypeError("Bound enumeration arguments must be ground terms or placeholders");
      // Capturing bound terms keeps asynchronous overflow metadata consistent with the evaluated query.
      terms.push(structuredClone(value));
    }
  }
  if (position === undefined)
    throw new TypeError("Enumeration requires exactly one unbound placeholder");
  return { query: { name: "authorize", terms }, position };
}
