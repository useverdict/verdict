import { validateAuthorizationContextFacts } from "@useverdict/language";
import { quoteSqlCompositionIdentifier } from "@useverdict/engine/internal";
import type {
  SqlCompositionOptions,
  SqlCompositionRequest,
  SqlFragment,
  SqlPhysicalType,
  SqlTraversalDirection,
} from "@useverdict/engine/internal";
import type { EvaluationOptions, GroundTerm } from "@useverdict/engine";
import { enumerationQuery } from "./authorization.js";
import type { EnumerationArguments } from "./authorization.js";

export type {
  PostgresPhysicalType,
  SqlitePhysicalType,
  SqlCompositionOptions,
  SqlFragment,
  SqlTraversalDirection,
} from "@useverdict/engine/internal";

export type SqlColumnReference = {
  readonly kind: "column";
  readonly ref: string;
  readonly type?: string;
  readonly physicalType?: SqlPhysicalType;
};

export type SqlAuthorizedIdsOptions<T extends SqlPhysicalType = SqlPhysicalType> =
  SqlCompositionOptions<T> & { readonly column?: string };
export type SqlIsAuthorizedOptions<T extends SqlPhysicalType = SqlPhysicalType> =
  SqlCompositionOptions<T> & {
    /** Force a correlated EXISTS subquery instead of the default semi-join. */
    readonly correlated?: boolean;
    /** Select traversal direction for recursive resource checks ("auto" | "resource" | "actor"). */
    readonly traversal?: SqlTraversalDirection;
  };
export type SqlAuthorizedIdsArguments = EnumerationArguments;
export type SqlIsAuthorizedArguments =
  | [actor: SqlColumnReference, action: string, resource: GroundTerm]
  | [actor: GroundTerm, action: string, resource: SqlColumnReference]
  | [actor: SqlColumnReference, action: string, resource: SqlColumnReference];

export type CompositionFragment = SqlFragment<
  SqlPhysicalType,
  "postgres" | "sqlite",
  unknown,
  unknown
>;
export type SqlAuthorizedIdsResult<F extends CompositionFragment = CompositionFragment> = F & {
  readonly column: string;
};
export type SqlIsAuthorizedResult<F extends CompositionFragment = CompositionFragment> = F;

export type SqlMethods<F extends CompositionFragment> = {
  /**
   * Compile a distinct set for a SQL column of the selected logical type.
   * Supply a typed placeholder such as `wildcard("Document")`.
   * The fragment includes only values representable by the selected SQL type.
   * @throws TypeError if the placeholder has no logical type qualifier.
   */
  authorizedIds(
    ...args: [...SqlAuthorizedIdsArguments, options?: SqlAuthorizedIdsOptions<F["physicalType"]>]
  ): SqlAuthorizedIdsResult<F>;
  /**
   * Compile an authorization predicate referencing one or two outer SQL columns.
   * Passing `column(...)` for both actor and resource correlates both columns directly.
   */
  isAuthorized(
    ...args: [...SqlIsAuthorizedArguments, options?: SqlIsAuthorizedOptions<F["physicalType"]>]
  ): SqlIsAuthorizedResult<F>;
};

/**
 * Select one outer column for correlated authorization.
 * @param ref Column name with optional table alias or schema and table qualifiers.
 * @param type Logical Verdict qualifier, when the mapped sources are ambiguous.
 * @param physicalType Optional SQL physical type for this column (required per column when correlating two columns with ambiguous mappings).
 * @returns An identifier reference for `client.sql.isAuthorized`.
 */
export function column(
  ref: string,
  type?: string,
  physicalType?: SqlPhysicalType,
): SqlColumnReference {
  quoteSqlCompositionIdentifier(ref, 3);
  if (type !== undefined && (typeof type !== "string" || !type))
    throw new TypeError("SQL column type must be a nonempty qualifier");
  return Object.freeze({
    kind: "column",
    ref,
    ...(type === undefined ? {} : { type }),
    ...(physicalType === undefined ? {} : { physicalType }),
  });
}

/** Attach authorization query conventions to a dialect's non-executing compiler. */
export function sqlMethods<F extends CompositionFragment>(
  compile: (request: SqlCompositionRequest<F["physicalType"]>) => F,
  checkRuntimeBindings: (options?: EvaluationOptions) => void,
): SqlMethods<F> {
  return Object.freeze({
    authorizedIds(
      ...[actor, action, resource, options]: [
        ...SqlAuthorizedIdsArguments,
        options?: SqlAuthorizedIdsOptions<F["physicalType"]>,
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
    isAuthorized(
      ...[actor, action, resource, options]: [
        ...SqlIsAuthorizedArguments,
        options?: SqlIsAuthorizedOptions<F["physicalType"]>,
      ]
    ) {
      checkRuntimeBindings(options);
      validateAuthorizationContextFacts(options?.contextFacts);
      const isColumn = (value: GroundTerm | SqlColumnReference): value is SqlColumnReference =>
        value?.kind === "column";
      const actorColumn = isColumn(actor);
      const resourceColumn = isColumn(resource);
      if ((!actorColumn && !resourceColumn) || typeof action !== "string")
        throw new TypeError(
          "SQL isAuthorized requires at least one outer column and a bound action",
        );
      if (actorColumn && resourceColumn) {
        const validatedActor = column(actor.ref, actor.type, actor.physicalType);
        const validatedResource = column(resource.ref, resource.type, resource.physicalType);
        const actorVar = {
          kind: "variable" as const,
          name: "actor",
          ...(validatedActor.type === undefined ? {} : { qualifier: validatedActor.type }),
        };
        const resourceVar = {
          kind: "variable" as const,
          name: "value",
          ...(validatedResource.type === undefined ? {} : { qualifier: validatedResource.type }),
        };
        const query = {
          name: "authorize",
          terms: [actorVar, { kind: "constant" as const, value: action }, resourceVar],
        };
        return compile({
          kind: "exists",
          query,
          position: 2,
          column: validatedResource.ref,
          ...(validatedResource.physicalType === undefined
            ? {}
            : { columnPhysicalType: validatedResource.physicalType as F["physicalType"] }),
          actorColumn: {
            ref: validatedActor.ref,
            ...(validatedActor.physicalType === undefined
              ? {}
              : { physicalType: validatedActor.physicalType as F["physicalType"] }),
          },
          options,
        });
      }
      const reference = actorColumn ? actor : (resource as SqlColumnReference);
      const validated = column(reference.ref, reference.type, reference.physicalType);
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
        ...(validated.physicalType === undefined
          ? {}
          : { columnPhysicalType: validated.physicalType as F["physicalType"] }),
        options,
      });
    },
  });
}
