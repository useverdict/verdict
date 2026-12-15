import { validateAuthorizationContextFacts } from "@useverdict/language";
import { quoteSqlCompositionIdentifier } from "@useverdict/engine/internal";
import type {
  SqlCompositionOptions,
  SqlCompositionRequest,
  SqlFragment,
  SqlPhysicalType,
} from "@useverdict/engine/internal";
import type { EvaluationOptions, GroundTerm } from "@useverdict/engine";
import { enumerationQuery } from "./authorization.js";
import type { EnumerationArguments } from "./authorization.js";

export type {
  PostgresPhysicalType,
  SqlitePhysicalType,
  SqlCompositionOptions,
  SqlFragment,
} from "@useverdict/engine/internal";

export type SqlColumnReference = {
  readonly kind: "column";
  readonly ref: string;
  readonly type?: string;
};

export type SqlEnumerateOptions<T extends SqlPhysicalType = SqlPhysicalType> =
  SqlCompositionOptions<T> & { readonly column?: string };
export type SqlExistsOptions<T extends SqlPhysicalType = SqlPhysicalType> = NonNullable<
  SqlCompositionRequest<T>["options"]
>;
export type SqlEnumerateArguments = EnumerationArguments;
export type SqlExistsArguments =
  | [actor: SqlColumnReference, action: string, resource: GroundTerm]
  | [actor: GroundTerm, action: string, resource: SqlColumnReference];

export type CompositionFragment = SqlFragment<
  SqlPhysicalType,
  "postgres" | "sqlite",
  unknown,
  unknown
>;
export type SqlEnumerateResult<F extends CompositionFragment = CompositionFragment> = F & {
  readonly column: string;
};
export type SqlExistsResult<F extends CompositionFragment = CompositionFragment> = F;

export type SqlMethods<F extends CompositionFragment> = {
  /**
   * Compile a distinct set for a SQL column of the selected logical type.
   * Supply a typed placeholder such as `wildcard("Document")`.
   * The fragment includes only values representable by the selected SQL type.
   * @throws TypeError if the placeholder has no logical type qualifier.
   */
  enumerate(
    ...args: [...SqlEnumerateArguments, options?: SqlEnumerateOptions<F["physicalType"]>]
  ): SqlEnumerateResult<F>;
  exists(
    ...args: [...SqlExistsArguments, options?: SqlExistsOptions<F["physicalType"]>]
  ): SqlExistsResult<F>;
};

/**
 * Select one outer column for correlated authorization.
 * @param ref Column name with optional table alias or schema and table qualifiers.
 * @param type Logical Verdict qualifier, when the mapped sources are ambiguous.
 * @returns An identifier reference for `client.sql.exists`.
 */
export function column(ref: string, type?: string): SqlColumnReference {
  quoteSqlCompositionIdentifier(ref, 3);
  if (type !== undefined && (typeof type !== "string" || !type))
    throw new TypeError("SQL column type must be a nonempty qualifier");
  return Object.freeze({ kind: "column", ref, ...(type === undefined ? {} : { type }) });
}

/** Attach authorization query conventions to a dialect's non-executing compiler. */
export function sqlMethods<F extends CompositionFragment>(
  compile: (request: SqlCompositionRequest<F["physicalType"]>) => F,
  checkRuntimeBindings: (options?: EvaluationOptions) => void,
): SqlMethods<F> {
  return Object.freeze({
    enumerate(
      ...[actor, action, resource, options]: [
        ...SqlEnumerateArguments,
        options?: SqlEnumerateOptions<F["physicalType"]>,
      ]
    ) {
      checkRuntimeBindings(options);
      validateAuthorizationContextFacts(options?.contextFacts);
      const { query, position } = enumerationQuery(actor, action, resource);
      const alias = options?.column === undefined ? "value" : options.column;
      return {
        ...compile({
          kind: "enumerate",
          query,
          position: ["actor", "action", "resource"].indexOf(position),
          column: alias,
          options,
        }),
        column: alias,
      };
    },
    exists(
      ...[actor, action, resource, options]: [
        ...SqlExistsArguments,
        options?: SqlExistsOptions<F["physicalType"]>,
      ]
    ) {
      checkRuntimeBindings(options);
      validateAuthorizationContextFacts(options?.contextFacts);
      const isColumn = (value: GroundTerm | SqlColumnReference): value is SqlColumnReference =>
        value?.kind === "column";
      const actorColumn = isColumn(actor);
      const resourceColumn = isColumn(resource);
      if (actorColumn === resourceColumn || typeof action !== "string")
        throw new TypeError("SQL exists requires one outer column and a bound action");
      const reference = actorColumn ? actor : (resource as SqlColumnReference);
      const validated = column(reference.ref, reference.type);
      const placeholder = validated.type === undefined ? null : { type: validated.type };
      const { query } = enumerationQuery(
        actorColumn ? placeholder : actor,
        action,
        resourceColumn ? placeholder : resource,
      );
      return compile({
        kind: "exists",
        query,
        position: actorColumn ? 0 : 2,
        column: validated.ref,
        options,
      });
    },
  });
}
