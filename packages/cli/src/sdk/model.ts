import { createHash } from "node:crypto";
import type { ProgramDefinition, Query, Rule, Term } from "@useverdict/engine";
import { renderWhere, runtimePredicate, whereColumns } from "@useverdict/engine/internal";
import {
  composeAuthorizationRules,
  createFactSources,
  parseAndCompileProgram,
  parseProgram,
  parseQuery,
} from "@useverdict/language";
import type { ContextDeclaration } from "@useverdict/language";
import { createPostgresCompiler, createPostgresSqlCompiler } from "@useverdict/postgres/compile";
import type { PostgresCompilationOptions } from "@useverdict/postgres/compile";
import type { AotSqlChunkTemplate } from "@useverdict/postgres/adapters";
import {
  assertValidTsIdentifier,
  tsCamelName,
  tsPascalName,
  type Operation,
  type TypeScriptTargetConfig,
} from "./config.js";
import { actionDomain, logicalType, positionalTypes, sample, termType } from "./program.js";
import type { ColumnType } from "./program.js";

type Compiler = ReturnType<typeof createPostgresCompiler>;
type Statement = ReturnType<Compiler["compile"]>["statements"][number];
type SqlFragmentResult = ReturnType<
  ReturnType<typeof createPostgresSqlCompiler>["evaluator"]["createProgram"]
>["compileSql"] extends (...args: never[]) => infer R
  ? R
  : never;

export const OUTER_COLUMN = "verdict_aot_outer.verdict_aot_input";
export const QUOTED_OUTER_COLUMN = '"verdict_aot_outer"."verdict_aot_input"';

export type PlanPhysicalType = "uuid" | "text" | "bigint" | "boolean";

export type PlanEntity = {
  readonly entity: string;
  readonly physicalType: "uuid" | "text";
};

export type PlanLogicalType =
  | { readonly kind: "identity"; readonly entity: string; readonly physicalType: "uuid" | "text" }
  | { readonly kind: "string"; readonly physicalType: "text" }
  | { readonly kind: "integer"; readonly physicalType: "bigint" }
  | { readonly kind: "boolean"; readonly physicalType: "boolean" }
  | { readonly kind: "entity-union"; readonly entities: readonly PlanEntity[] };

export type PlanParameter = {
  readonly name: string;
  readonly policyName: string;
  readonly type: PlanLogicalType;
};

export type PlanContextOption = {
  readonly predicate: string;
  readonly name: string;
  readonly arity: number;
  readonly terms: readonly PlanLogicalType[];
};

export type PlanArgSource =
  | { readonly kind: "actor-id" }
  | { readonly kind: "action" }
  | { readonly kind: "resource-id" }
  | { readonly kind: "candidates" }
  | { readonly kind: "binding"; readonly name: string; readonly policyName: string }
  | { readonly kind: "query-input"; readonly name: string }
  | { readonly kind: "runtime-input"; readonly name: string; readonly policyName: string }
  | {
      readonly kind: "context-array";
      readonly optionName: string;
      readonly argumentPosition: number;
      readonly arrayComponent: "value" | "tag" | "unit";
      readonly tagValue?: string;
    }
  | { readonly kind: "constant"; readonly value: string | null };

export type PlanCall = {
  readonly templateIndex: number;
  readonly args: readonly PlanArgSource[];
  readonly parameterLabels: readonly string[];
  readonly staticFalse?: boolean;
};

export type PlanSqlFragmentCall = {
  readonly fragmentIndex: number;
  readonly args: readonly PlanArgSource[];
  readonly parameterLabels: readonly string[];
};

export type PlanResourceVariant = {
  readonly actor: string;
  readonly action: string;
  readonly calls: {
    readonly authorize?: PlanCall;
    readonly enumerate?: PlanCall;
    readonly filter?: PlanCall;
    readonly "sql.is_authorized"?: PlanSqlFragmentCall;
    readonly "sql.is_authorized_correlated"?: PlanSqlFragmentCall;
    readonly "sql.authorized_ids"?: PlanSqlFragmentCall;
  };
};

export type PlanResource = {
  readonly entity: string;
  readonly name: string;
  readonly idPhysicalType: "uuid" | "text";
  readonly actors: readonly PlanEntity[];
  readonly actions: readonly string[];
  readonly actionActors: Readonly<Record<string, readonly string[]>>;
  readonly operations: readonly Operation[];
  readonly variants: readonly PlanResourceVariant[];
};

export type PlanQueryVariant = {
  readonly inputEntities: readonly string[];
  readonly call: PlanCall;
};

export type PlanQuery = {
  readonly name: string;
  readonly policyName: string;
  readonly mode: "check" | "query";
  readonly inputs: readonly PlanParameter[];
  readonly outputs: readonly PlanParameter[];
  readonly variants: readonly PlanQueryVariant[];
};

export type PlanTemplate = {
  readonly sql: string;
  readonly strippedSql: string;
  readonly parameterOrigins: readonly string[];
  readonly comparisonValidation: boolean;
  readonly stem: string;
  readonly parameterLabels: readonly string[];
};

export type PlanSqlFragmentTemplate = AotSqlChunkTemplate & {
  readonly rawSql: string;
  readonly stem: string;
  readonly parameterLabels: readonly string[];
  readonly outerColumn?: string;
};

export type PlanTableColumn = {
  readonly column: string;
  readonly physicalType: string;
};

export type PlanTableWhereColumn = {
  readonly column: string;
  readonly allowedTypes: readonly string[];
  readonly deterministic: boolean;
};

export type PlanTable = {
  readonly schema: string;
  readonly table: string;
  readonly columns: readonly PlanTableColumn[];
  readonly whereColumns?: readonly PlanTableWhereColumn[];
  readonly whereSql?: string;
};

export type CodegenPlan = {
  readonly version: 1;
  readonly policySha256: string;
  readonly entities: readonly PlanEntity[];
  readonly bindings: readonly PlanParameter[];
  readonly context: readonly PlanContextOption[];
  readonly resources: readonly PlanResource[];
  readonly queries: readonly PlanQuery[];
  readonly templates: readonly PlanTemplate[];
  readonly sqlFragments: readonly PlanSqlFragmentTemplate[];
  readonly tables: readonly PlanTable[];
};

/** Builds a JSON-serializable `CodegenPlan` IR for a TypeScript AOT target. */
export function buildCodegenPlan(config: TypeScriptTargetConfig, source: string): CodegenPlan {
  const policySha256 = createHash("sha256").update(source).digest("hex");
  const policy = parseAndCompileProgram(source, { sourceProvenance: true });
  if (policy.database !== "postgres") {
    throw new Error('Code generation requires @database("postgres")');
  }
  if (policy.profile === "general" && Object.keys(config.authorize).length > 0) {
    throw new Error("Authorization resources require an authorization policy");
  }
  const parsed = parseProgram(source);
  if (!parsed.ok) throw parsed.error;

  const explicitSchema = new Set(
    parsed.program.factDeclarations.flatMap(({ name, annotations }) =>
      (annotations ?? []).flatMap((annotation) =>
        annotation.kind === "table" && annotation.table.includes(".")
          ? [`${name}:${annotation.table}`]
          : [],
      ),
    ),
  );
  const sources = createFactSources(policy, "postgres").map((item) => ({
    ...item,
    schema:
      config.use_search_path &&
      !explicitSchema.has(`${item.predicate}:${item.schema}.${item.table}`)
        ? ""
        : item.schema,
  }));

  const entityMap = new Map<string, "uuid" | "text">();
  const trackEntity = (entity: string): "uuid" | "text" => {
    const phys = physicalType(logicalType(entity), sources);
    const idPhys = phys === "uuid" ? "uuid" : "text";
    entityMap.set(entity, idPhys);
    return idPhys;
  };
  const toPlanType = (type: ColumnType): PlanLogicalType => {
    if (type.kind === "identity") {
      return { kind: "identity", entity: type.type, physicalType: trackEntity(type.type) };
    }
    if (type.valueType === "number") return { kind: "integer", physicalType: "bigint" };
    if (type.valueType === "boolean") return { kind: "boolean", physicalType: "boolean" };
    return { kind: "string", physicalType: "text" };
  };

  const runtime = new Map(
    parsed.program.scalarDefinitions.flatMap((declaration) =>
      declaration.kind === "declare"
        ? [[declaration.name, logicalType(declaration.type)] as const]
        : [],
    ),
  );

  const context: PlanContextOption[] = policy.contextDeclarations.map((declaration) => {
    const terms = declaration.terms.map((term) => {
      if (term.kind === "identity") return toPlanType(logicalType(term.type));
      if (term.kind === "constant") {
        return toPlanType(logicalType(term.valueType === "number" ? "int" : term.valueType));
      }
      throw new Error(
        `Context predicate ${declaration.predicate} requires concrete column types for AOT generation`,
      );
    });
    const name = assertValidTsIdentifier(
      tsCamelName(declaration.predicate),
      `context option "${declaration.predicate}"`,
    );
    return { predicate: declaration.predicate, name, arity: terms.length, terms };
  });
  assertUnique(
    context.map(({ name }) => name),
    "context option",
  );

  const declarations = policy.factDeclarations.map(({ name, types }) => ({
    name,
    types: types.map((type) => {
      if (type.kind === "literal") return termType(type.value);
      if (type.kind === "identity") return logicalType(type.type);
      if (type.kind === "constant") {
        return logicalType(type.valueType === "number" ? "int" : type.valueType);
      }
      return undefined;
    }),
  }));
  const signatures = positionalTypes(declarations, policy.clauses);
  const defined = new Set([
    ...policy.clauses.map(({ head }) => `${head.name}/${head.terms.length}`),
    ...policy.factDeclarations.map(({ name, arity }) => `${name}/${arity}`),
  ]);

  const rules =
    policy.profile === "authorization"
      ? composeAuthorizationRules(policy.clauses, "authorize")
      : policy.clauses;
  const program: ProgramDefinition = { rules, runtimeConstants: policy.runtimeConstants };
  const maxStorageVariants = config.sql_variants === "shared" ? 0 : config.max_variants;
  const compilerOptions: PostgresCompilationOptions = {
    sources,
    contextDeclarations: policy.contextDeclarations,
    defensiveCollation: config.defensive_collation,
    useSearchPath: config.use_search_path,
    sqlComments: config.sql_comments,
    maxStorageVariants,
  };
  const compiler = createPostgresCompiler(program, compilerOptions);
  const sqlCompiler = createPostgresSqlCompiler(compilerOptions).evaluator.createProgram(program);

  const customSteps = config.queries.map((query) => {
    const parsedQuery = parseQuery(query.query, { runtimeTerms: true });
    if (!defined.has(`${parsedQuery.name}/${parsedQuery.terms.length}`)) {
      throw new Error(`Unknown query predicate ${parsedQuery.name}/${parsedQuery.terms.length}`);
    }
    const domains = new Map<string, ColumnType[]>();
    const varOrder: string[] = [];
    parsedQuery.terms.forEach((term, index) => {
      if (term.kind !== "variable") return;
      const direct = termType(term);
      const inferred = direct
        ? [direct]
        : [...signatures.positions(parsedQuery.name, parsedQuery.terms.length)[index].values()];
      if (inferred.length === 0) {
        throw new Error(`Query ${query.policyName} needs a type qualifier for ${term.name}`);
      }
      const existing = domains.get(term.name);
      if (existing) {
        const intersected = existing.filter((prev) => inferred.some((t) => t.key === prev.key));
        if (intersected.length === 0) {
          throw new Error(`Incompatible types for ${term.name} in ${query.policyName}`);
        }
        domains.set(term.name, intersected);
      } else {
        varOrder.push(term.name);
        domains.set(term.name, inferred);
      }
    });
    const variables = new Map<string, PlanLogicalType>();
    for (const varName of varOrder) {
      const types = domains.get(varName)!;
      if (types.length === 1) {
        variables.set(varName, toPlanType(types[0]));
      } else {
        if (!types.every((t) => t.kind === "identity")) {
          throw new Error(
            `Query ${query.policyName} variable ${varName} requires a concrete type or finite entity union`,
          );
        }
        const entities = types
          .map((t) => ({
            entity: (t as Extract<ColumnType, { kind: "identity" }>).type,
            physicalType: trackEntity((t as Extract<ColumnType, { kind: "identity" }>).type),
          }))
          .sort((a, b) => a.entity.localeCompare(b.entity));
        variables.set(varName, { kind: "entity-union", entities });
      }
    }
    const inputs = query.inputs ? [...query.inputs] : query.mode === "check" ? [...varOrder] : [];
    const outputs = varOrder.filter((name) => !inputs.includes(name));
    if (
      inputs.some((name) => !variables.has(name)) ||
      (query.mode === "check" ? outputs.length > 0 : outputs.length === 0)
    ) {
      throw new Error(`Invalid inputs for query ${query.policyName}`);
    }
    const sampleBound = parsedQuery.terms.map((term) => {
      if (term.kind === "variable" && inputs.includes(term.name)) {
        const t = domains.get(term.name)![0];
        return sample(t);
      }
      return term;
    });
    const dependencies = compiler.runtimeDependencies({
      name: parsedQuery.name,
      terms: sampleBound,
    });
    return { ...query, inputs, outputs, varOrder, domains, variables, parsedQuery, dependencies };
  });

  const sharedRuntime = new Set<string>();
  if (Object.keys(config.authorize).length > 0) {
    for (const name of compiler.runtimeDependencies({
      name: "authorize",
      terms: [variable("a"), variable("b"), variable("c")],
    })) {
      sharedRuntime.add(name);
    }
  }
  for (const [name] of runtime) {
    if (customSteps.filter(({ dependencies }) => dependencies.includes(name)).length > 1) {
      sharedRuntime.add(name);
    }
  }
  const runtimeByPredicate = new Map(
    [...runtime].map(([name, type]) => [runtimePredicate(name), { name, type }]),
  );

  function requireRuntime(name: string): ColumnType {
    const type = runtime.get(name);
    if (!type) throw new Error(`Provide a policy declaration for $${name}`);
    return type;
  }

  const bindings: PlanParameter[] = [...sharedRuntime].sort().map((policyName) => ({
    name: assertValidTsIdentifier(tsCamelName(policyName), `runtime binding "$${policyName}"`),
    policyName,
    type: toPlanType(requireRuntime(policyName)),
  }));
  assertUnique(
    bindings.map(({ name }) => name),
    "runtime binding",
  );

  function runtimeArguments(target: Compiler, query: Query) {
    return Object.fromEntries(
      target.runtimeDependencies(query).map((name) => [name, sample(requireRuntime(name))]),
    );
  }

  const candidatePredicate = freshName(defined, "verdict_aot_candidate");
  const candidateRoot = freshName(defined, "verdict_aot_filter");

  type RawTemplate = {
    sql: string;
    parameterOrigins: readonly string[];
    comparisonValidation: boolean;
    stem: string;
    caller: string;
    parameterLabels: readonly string[];
  };
  type RawFragment = {
    rawSql: string;
    chunks: readonly string[];
    slots: readonly { readonly kind: "parameter" | "column"; readonly index: number }[];
    parameterOrigins: readonly string[];
    physicalType: string;
    column?: string;
    stem: string;
    caller: string;
    parameterLabels: readonly string[];
    outerColumn?: string;
  };

  const rawTemplates: RawTemplate[] = [];
  const templateHashes = new Map<string, number>();
  const rawFragments: RawFragment[] = [];
  const fragmentHashes = new Map<string, number>();

  function resolveOriginArgs(
    parameterOrigins: Statement["parameterOrigins"],
    parameters: Statement["parameters"],
    positions: readonly (PlanArgSource | undefined)[],
    positionLabels: readonly (string | undefined)[],
    runtimeInputs: ReadonlyMap<string, string>,
  ): { args: PlanArgSource[]; origins: string[]; labels: string[] } {
    const origins: string[] = [];
    const labels: string[] = [];
    const args: PlanArgSource[] = parameterOrigins.map((origin, index) => {
      const encoded = parameters[index];
      if (origin.kind === "query-slot") {
        const position = Number(origin.querySlot.split(":").at(-1));
        const binding = positions[position];
        if (binding) {
          origins.push(`query:${position}`);
          labels.push(positionLabels[position] ?? `arg ${position}`);
          return binding;
        }
        origins.push(`constant:${encoded}`);
        labels.push(`constant (${encoded === null ? "null" : encoded})`);
        return { kind: "constant", value: encoded };
      }
      if (origin.kind === "policy-literal") {
        origins.push(`constant:${encoded}`);
        labels.push(`constant (${encoded === null ? "null" : encoded})`);
        return { kind: "constant", value: encoded };
      }
      if (origin.kind === "context-array") {
        origins.push(JSON.stringify(origin));
        const captured = runtimeByPredicate.get(origin.predicate);
        if (captured) {
          labels.push(`$${captured.name} (${typeLabel(captured.type)})`);
          const inputName = runtimeInputs.get(captured.name);
          if (inputName) {
            return { kind: "runtime-input", name: inputName, policyName: captured.name };
          }
          return {
            kind: "binding",
            name: tsCamelName(captured.name),
            policyName: captured.name,
          };
        }
        if (origin.predicate === candidatePredicate) {
          labels.push("candidate IDs");
          return { kind: "candidates" };
        }
        const option = context.find(({ predicate }) => predicate === origin.predicate);
        if (!option) {
          throw new Error(`Unsupported context binding ${origin.predicate}`);
        }
        if (origin.arrayComponent === "unit") {
          labels.push(`${option.predicate} presence`);
          return {
            kind: "context-array",
            optionName: option.name,
            argumentPosition: origin.argumentPosition,
            arrayComponent: "unit",
          };
        }
        const term = option.terms[origin.argumentPosition];
        labels.push(
          `${option.predicate} arg ${origin.argumentPosition + 1} (${planTypeLabel(term)})`,
        );
        return {
          kind: "context-array",
          optionName: option.name,
          argumentPosition: origin.argumentPosition,
          arrayComponent: origin.arrayComponent,
          ...(origin.arrayComponent === "tag" ? { tagValue: planTypeTag(term) } : {}),
        };
      }
      throw new Error(`Unsupported parameter origin ${origin.kind}`);
    });
    return { args, origins, labels };
  }

  function internStatement(
    statement: Statement,
    mode: string,
    stem: string,
    caller: string,
    positions: readonly (PlanArgSource | undefined)[],
    positionLabels: readonly (string | undefined)[],
    runtimeInputs: ReadonlyMap<string, string> = new Map(),
  ): PlanCall {
    const { args, origins, labels } = resolveOriginArgs(
      statement.parameterOrigins,
      statement.parameters,
      positions,
      positionLabels,
      runtimeInputs,
    );
    const hash = createHash("sha256")
      .update(JSON.stringify([statement.sql, origins, mode]))
      .digest("hex");
    let templateIndex = templateHashes.get(hash);
    if (templateIndex === undefined) {
      templateIndex = rawTemplates.length;
      templateHashes.set(hash, templateIndex);
      rawTemplates.push({
        sql: statement.sql,
        parameterOrigins: origins,
        comparisonValidation: statement.sql.includes("invalid_identity_operand"),
        stem,
        caller,
        parameterLabels: labels,
      });
    } else if (
      stem < rawTemplates[templateIndex].stem ||
      (stem === rawTemplates[templateIndex].stem && caller < rawTemplates[templateIndex].caller)
    ) {
      rawTemplates[templateIndex].stem = stem;
      rawTemplates[templateIndex].caller = caller;
      rawTemplates[templateIndex].parameterLabels = labels;
    }
    return { templateIndex, args, parameterLabels: labels };
  }

  function internFragment(
    fragment: SqlFragmentResult,
    kind: "sql.is_authorized" | "sql.is_authorized_correlated" | "sql.authorized_ids",
    stem: string,
    caller: string,
    positions: readonly (PlanArgSource | undefined)[],
    positionLabels: readonly (string | undefined)[],
  ): PlanSqlFragmentCall {
    const { args, origins, labels } = resolveOriginArgs(
      fragment.parameterOrigins,
      fragment.parameters,
      positions,
      positionLabels,
      new Map(),
    );
    const isExists = kind !== "sql.authorized_ids";
    const strippedSql = stripSqlComments(fragment.sql);
    const split = splitSqlChunks(
      strippedSql,
      isExists ? QUOTED_OUTER_COLUMN : undefined,
      origins,
      fragment.physicalType,
      isExists ? undefined : "value",
    );
    const hash = createHash("sha256")
      .update(JSON.stringify([fragment.sql, origins, kind, fragment.physicalType]))
      .digest("hex");
    let fragmentIndex = fragmentHashes.get(hash);
    if (fragmentIndex === undefined) {
      fragmentIndex = rawFragments.length;
      fragmentHashes.set(hash, fragmentIndex);
      rawFragments.push({
        rawSql: fragment.sql,
        ...split,
        stem,
        caller,
        parameterLabels: labels,
        ...(isExists ? { outerColumn: QUOTED_OUTER_COLUMN } : {}),
      });
    } else if (
      stem < rawFragments[fragmentIndex].stem ||
      (stem === rawFragments[fragmentIndex].stem && caller < rawFragments[fragmentIndex].caller)
    ) {
      rawFragments[fragmentIndex].stem = stem;
      rawFragments[fragmentIndex].caller = caller;
      rawFragments[fragmentIndex].parameterLabels = labels;
    }
    return { fragmentIndex, args, parameterLabels: labels };
  }

  const authorizationRules = policy.clauses.filter(
    ({ head }) => (head.name === "allow" || head.name === "deny") && head.terms.length === 3,
  );

  const resources: PlanResource[] = Object.keys(config.authorize)
    .sort()
    .map((entity) => {
      const entry = config.authorize[entity];
      const resourceType = logicalType(entity);
      if (resourceType.kind !== "identity") {
        throw new Error(`Invalid resource entity ${entity}`);
      }
      const idPhysicalType = trackEntity(entity);
      const resourceName = assertValidTsIdentifier(tsCamelName(entity), `resource "${entity}"`);

      const applicable = authorizationRules.filter((rule) => {
        const types = signatures.infer(rule, rule.head.terms[2]);
        return !types.length || types.some(({ key }) => key === resourceType.key);
      });
      const mappedGrant = sources.filter(
        ({ predicate, terms }) =>
          (predicate === "allow" || predicate === "deny") &&
          terms.length === 3 &&
          terms[2].type.kind === "identity" &&
          terms[2].type.type === entity,
      );
      if (!applicable.length && !mappedGrant.length) {
        throw new Error(`Unknown authorization resource ${entity}`);
      }

      const finite = new Set<string>();
      let open = false;
      for (const rule of applicable) {
        if (entry.actions === "*" && rule.head.name !== "allow") continue;
        const domain = actionDomain(rule, policy.clauses, sources, policy.contextDeclarations);
        for (const action of domain.literals) finite.add(action);
        open ||= domain.open;
      }
      for (const { predicate, terms } of mappedGrant) {
        if (entry.actions === "*" && predicate !== "allow") continue;
        const action = terms[1].type;
        if (action.kind === "constant" && typeof action.literal === "string") {
          finite.add(action.literal);
        } else {
          open = true;
        }
      }
      const actions = entry.actions === "*" ? [...finite].sort() : [...entry.actions];
      if (entry.actions === "*" && (open || actions.length === 0)) {
        throw new Error(
          `Cannot discover a finite set of allowed actions for ${entity}; list actions explicitly`,
        );
      }
      for (const action of actions) {
        if (!finite.has(action) && !open) {
          throw new Error(`Unknown action ${entity}.${action}`);
        }
      }

      const allActorsMap = new Map<string, PlanEntity>();
      const actionActorsRecord: Record<string, string[]> = {};
      for (const action of actions) {
        const perAction = new Set<string>();
        for (const rule of applicable) {
          const domain = actionDomain(rule, policy.clauses, sources, policy.contextDeclarations);
          if (!domain.open && !domain.literals.has(action)) continue;
          for (const type of signatures.infer(rule, rule.head.terms[0])) {
            if (type.kind === "identity") {
              perAction.add(type.type);
              allActorsMap.set(type.type, {
                entity: type.type,
                physicalType: trackEntity(type.type),
              });
            }
          }
        }
        for (const { terms } of mappedGrant) {
          const actorTerm = terms[0].type;
          const actionTerm = terms[1].type;
          if (
            actorTerm.kind === "identity" &&
            (typeof actionTerm.literal !== "string" || actionTerm.literal === action)
          ) {
            perAction.add(actorTerm.type);
            allActorsMap.set(actorTerm.type, {
              entity: actorTerm.type,
              physicalType: trackEntity(actorTerm.type),
            });
          }
        }
        actionActorsRecord[action] = [...perAction].sort();
      }
      const actors = [...allActorsMap.values()].sort((a, b) => a.entity.localeCompare(b.entity));
      if (actors.length === 0) {
        throw new Error(`Cannot infer an actor type for ${entity}`);
      }
      for (const action of actions) {
        if (actionActorsRecord[action].length === 0) {
          actionActorsRecord[action] = actors.map((a) => a.entity);
        }
      }

      if (
        config.sql_variants === "specialized" &&
        actors.length * actions.length > config.max_variants
      ) {
        throw new Error(
          `${entity} exceeds max_variants (${config.max_variants}); increase max_variants or use sql_variants: shared`,
        );
      }

      const resourceVar = variable("id", entity);
      const candidateDeclaration: ContextDeclaration = {
        predicate: candidatePredicate,
        terms: [resourceType],
      };
      const filterParams = [variable("actor"), variable("action"), resourceVar];
      const filterRule: Rule = {
        head: { name: candidateRoot, terms: filterParams },
        body: {
          kind: "and",
          conditions: [
            { kind: "predicate", predicate: { name: candidatePredicate, terms: [resourceVar] } },
            { kind: "predicate", predicate: { name: "authorize", terms: filterParams } },
          ],
        },
      };
      const filterCompiler = createPostgresCompiler(
        { ...program, rules: [...rules, filterRule] },
        {
          ...compilerOptions,
          contextDeclarations: [...policy.contextDeclarations, candidateDeclaration],
        },
      );

      const variants: PlanResourceVariant[] = [];
      const isShared = config.sql_variants === "shared";
      // Literal-sensitive actions can reach different recursive or context inputs.
      // Only actions outside the policy literal inventory share a bound slot.
      const literalActions = new Set<string>();
      for (const rule of policy.clauses) {
        for (const term of rule.head.terms)
          if (term.kind === "constant" && typeof term.value === "string")
            literalActions.add(term.value);
        visitActionLiterals(rule.body, literalActions);
      }
      const openActions = isShared ? actions.filter((a) => !literalActions.has(a)) : [];
      const variantActions = isShared
        ? [...actions.filter((a) => literalActions.has(a)), ...(openActions.length ? ["*"] : [])]
        : actions;

      for (const actorEntity of actors) {
        const actorType = logicalType(actorEntity.entity);
        for (const action of variantActions) {
          if (action !== "*" && !actionActorsRecord[action].includes(actorEntity.entity)) {
            continue;
          }
          const sampleAction = action === "*" ? openActions[0] : action;
          const bound = [sample(actorType), { kind: "constant" as const, value: sampleAction }];
          const checkQuery: Query = { name: "authorize", terms: [...bound, sample(resourceType)] };
          const listQuery: Query = { name: "authorize", terms: [...bound, resourceVar] };
          const baseSlug = buildResourceSlug(
            entity,
            actors.length > 1 ? actorEntity.entity : undefined,
            action === "*" ? undefined : action,
          );
          const callerBase = `${entity}\0${action}\0${actorEntity.entity}\0`;
          const checkPositions: (PlanArgSource | undefined)[] = [
            { kind: "actor-id" },
            { kind: "action" },
            { kind: "resource-id" },
          ];
          const listPositions: (PlanArgSource | undefined)[] = [
            { kind: "actor-id" },
            { kind: "action" },
          ];
          const checkLabels = [
            `actor (${actorEntity.entity})`,
            "action (string)",
            `resource (${entity})`,
          ];
          const listLabels = [`actor (${actorEntity.entity})`, "action (string)"];
          const checkParameterized = action === "*" ? [0, 1, 2] : [0, 2];
          const listParameterized = action === "*" ? [0, 1] : [0];

          const calls: {
            authorize?: PlanCall;
            enumerate?: PlanCall;
            filter?: PlanCall;
            "sql.is_authorized"?: PlanSqlFragmentCall;
            "sql.is_authorized_correlated"?: PlanSqlFragmentCall;
            "sql.authorized_ids"?: PlanSqlFragmentCall;
          } = {};

          if (entry.operations.includes("authorize") || entry.operations.includes("enforce")) {
            const stmt = compiler.compile(checkQuery, {
              result: "check",
              runtimeBindings: runtimeArguments(compiler, checkQuery),
              parameterizedPositions: checkParameterized,
            }).statements[0];
            calls.authorize = internStatement(
              stmt,
              "check",
              `${baseSlug}_authorize`,
              `${callerBase}authorize`,
              checkPositions,
              checkLabels,
            );
          }

          if (entry.operations.includes("enumerate")) {
            const stmt = compiler.compile(listQuery, {
              result: "bindings",
              runtimeBindings: runtimeArguments(compiler, listQuery),
              parameterizedPositions: listParameterized,
              distinctLimit: 0,
            }).statements[0];
            calls.enumerate = internStatement(
              stmt,
              "bindings",
              `${baseSlug}_enumerate`,
              `${callerBase}enumerate`,
              listPositions,
              listLabels,
            );
          }

          if (entry.operations.includes("filter")) {
            const filterQuery: Query = { ...listQuery, name: candidateRoot };
            const stmt = filterCompiler.compile(filterQuery, {
              result: "bindings",
              runtimeBindings: runtimeArguments(filterCompiler, filterQuery),
              parameterizedPositions: listParameterized,
              distinctLimit: 0,
            }).statements[0];
            calls.filter = internStatement(
              stmt,
              "bindings",
              `${baseSlug}_filter`,
              `${callerBase}filter`,
              listPositions,
              listLabels,
            );
          }

          if (entry.operations.includes("sql.is_authorized")) {
            const semiJoin = sqlCompiler.compileSql({
              kind: "exists",
              column: OUTER_COLUMN,
              position: 2,
              query: listQuery,
              options: {
                runtimeBindings: runtimeArguments(compiler, listQuery),
                physicalType: idPhysicalType,
                correlated: false,
              },
            });
            calls["sql.is_authorized"] = internFragment(
              semiJoin,
              "sql.is_authorized",
              `${baseSlug}_is_authorized`,
              `${callerBase}sql.is_authorized`,
              listPositions,
              listLabels,
            );
            const correlated = sqlCompiler.compileSql({
              kind: "exists",
              column: OUTER_COLUMN,
              position: 2,
              query: listQuery,
              options: {
                runtimeBindings: runtimeArguments(compiler, listQuery),
                physicalType: idPhysicalType,
                correlated: true,
              },
            });
            calls["sql.is_authorized_correlated"] = internFragment(
              correlated,
              "sql.is_authorized_correlated",
              `${baseSlug}_is_authorized_correlated`,
              `${callerBase}sql.is_authorized_correlated`,
              listPositions,
              listLabels,
            );
          }

          if (entry.operations.includes("sql.authorized_ids")) {
            const frag = sqlCompiler.compileSql({
              kind: "enumerate",
              column: "value",
              position: 2,
              query: listQuery,
              options: {
                runtimeBindings: runtimeArguments(compiler, listQuery),
                physicalType: idPhysicalType,
              },
            });
            calls["sql.authorized_ids"] = internFragment(
              frag,
              "sql.authorized_ids",
              `${baseSlug}_authorized_ids`,
              `${callerBase}sql.authorized_ids`,
              listPositions,
              listLabels,
            );
          }

          for (const variantAction of action === "*" ? openActions : [action])
            variants.push({ actor: actorEntity.entity, action: variantAction, calls });
        }
      }

      return {
        entity,
        name: resourceName,
        idPhysicalType,
        actors,
        actions,
        actionActors: actionActorsRecord,
        operations: [...entry.operations],
        variants,
      };
    });

  const queries: PlanQuery[] = customSteps.map((item) => {
    const queryInputs: PlanParameter[] = item.inputs.map((policyName) => ({
      name: assertValidTsIdentifier(
        tsCamelName(policyName),
        `${item.policyName} input "${policyName}"`,
      ),
      policyName,
      type: item.variables.get(policyName)!,
    }));
    const runtimeInputs = new Map<string, string>();
    for (const dep of [...item.dependencies].sort()) {
      if (sharedRuntime.has(dep)) continue;
      const paramName = assertValidTsIdentifier(
        `runtime${tsPascalName(dep)}`,
        `${item.policyName} runtime input "$${dep}"`,
      );
      queryInputs.push({
        name: paramName,
        policyName: dep,
        type: toPlanType(requireRuntime(dep)),
      });
      runtimeInputs.set(dep, paramName);
    }
    assertUnique(
      queryInputs.map(({ name }) => name),
      `${item.policyName} input`,
    );

    const polymorphicInputs = item.inputs.filter(
      (name) => item.variables.get(name)!.kind === "entity-union",
    );
    let combinations: string[][] = [[]];
    for (const poly of polymorphicInputs) {
      const union = item.variables.get(poly)! as Extract<PlanLogicalType, { kind: "entity-union" }>;
      if (combinations.length * union.entities.length > config.max_variants) {
        throw new Error(`${item.policyName} exceeds max_variants (${config.max_variants})`);
      }
      combinations = combinations.flatMap((prefix) =>
        union.entities.map((e) => [...prefix, e.entity]),
      );
    }

    const variants: PlanQueryVariant[] = [];
    let outputs: PlanParameter[] = [];

    for (const combination of combinations) {
      const boundTerms = item.parsedQuery.terms.map((term) => {
        if (term.kind === "variable" && item.inputs.includes(term.name)) {
          const polyIndex = polymorphicInputs.indexOf(term.name);
          const colType =
            polyIndex >= 0 ? logicalType(combination[polyIndex]) : item.domains.get(term.name)![0];
          return sample(colType);
        }
        return term;
      });
      const request: Query = { name: item.parsedQuery.name, terms: boundTerms };
      const positions: (PlanArgSource | undefined)[] = item.parsedQuery.terms.map((term) => {
        if (term.kind === "runtime") {
          const inputName = runtimeInputs.get(term.name);
          return inputName
            ? { kind: "runtime-input", name: inputName, policyName: term.name }
            : { kind: "binding", name: tsCamelName(term.name), policyName: term.name };
        }
        if (term.kind === "variable" && item.inputs.includes(term.name)) {
          return { kind: "query-input", name: tsCamelName(term.name) };
        }
        return undefined;
      });
      const positionLabels = item.parsedQuery.terms.map((term) => {
        if (term.kind === "runtime") return `$${term.name}`;
        if (term.kind === "variable" && item.inputs.includes(term.name)) {
          const polyIndex = polymorphicInputs.indexOf(term.name);
          const label =
            polyIndex >= 0 ? combination[polyIndex] : planTypeLabel(item.variables.get(term.name)!);
          return `${term.name} (${label})`;
        }
        return undefined;
      });
      const parameterizedPositions = positions.flatMap((pos, index) => (pos ? [index] : []));
      const resultMode = item.mode === "check" ? "check" : "bindings";
      const compiled = compiler.compile(request, {
        result: resultMode,
        runtimeBindings: runtimeArguments(compiler, request),
        parameterizedPositions,
        distinctLimit: resultMode === "bindings" ? 0 : undefined,
      });

      if (variants.length === 0) {
        outputs = compiled.output.bindings.map(({ name }) => ({
          name: assertValidTsIdentifier(tsCamelName(name), `${item.policyName} output "${name}"`),
          policyName: name,
          type: item.variables.get(name)!,
        }));
        assertUnique(
          outputs.map(({ name }) => name),
          `${item.policyName} output`,
        );
      }

      const stemBase = ["query", sqlSlug(item.name), ...combination.map((e) => sqlSlug(e))]
        .join("_")
        .slice(0, 220);
      const caller = `${item.name}\0${combination.join("\0")}`;
      const call = internStatement(
        compiled.statements[0],
        resultMode,
        stemBase,
        caller,
        positions,
        positionLabels,
        runtimeInputs,
      );
      variants.push({ inputEntities: combination, call });
    }

    return {
      name: item.name,
      policyName: item.policyName,
      mode: item.mode,
      inputs: queryInputs,
      outputs,
      variants,
    };
  });

  assertUnique(
    [
      "withTx",
      "verifyTables",
      "bind",
      ...resources.map(({ name }) => name),
      ...queries.map(({ name }) => name),
    ],
    "client method",
  );

  deduplicateStems([...rawTemplates, ...rawFragments]);

  const templates: PlanTemplate[] = rawTemplates.map((t) => ({
    sql: t.sql,
    strippedSql: stripSqlComments(t.sql),
    parameterOrigins: t.parameterOrigins,
    comparisonValidation: t.comparisonValidation,
    stem: t.stem,
    parameterLabels: t.parameterLabels,
  }));

  const sqlFragments: PlanSqlFragmentTemplate[] = rawFragments.map((f) => ({
    rawSql: f.rawSql,
    chunks: f.chunks,
    slots: f.slots,
    parameterOrigins: f.parameterOrigins,
    physicalType: f.physicalType,
    ...(f.column !== undefined ? { column: f.column } : {}),
    stem: f.stem,
    parameterLabels: f.parameterLabels,
    ...(f.outerColumn !== undefined ? { outerColumn: f.outerColumn } : {}),
  }));

  const tables: PlanTable[] = sources.map((src) => ({
    schema: src.schema,
    table: src.table,
    columns: src.terms.map((term) => ({
      column: term.column,
      physicalType: term.physicalType,
    })),
    ...(src.where
      ? {
          whereColumns: whereColumns(src.where).map(({ column, type }) => ({
            column,
            allowedTypes:
              type === "text"
                ? ["text", "varchar"]
                : type === "integer"
                  ? ["int4", "int8"]
                  : type === "boolean"
                    ? ["bool"]
                    : [],
            deterministic: type === "text",
          })),
          whereSql: renderWhere(src.where, "postgres", "", config.defensive_collation),
        }
      : {}),
  }));

  const entities: PlanEntity[] = [...entityMap.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([entity, physicalType]) => ({ entity, physicalType }));

  return {
    version: 1,
    policySha256,
    entities,
    bindings,
    context,
    resources,
    queries,
    templates,
    sqlFragments,
    tables,
  };
}

/** Splits compiled PostgreSQL SQL into static chunks and zero-based parameter/column slots. */
export function splitSqlChunks(
  sql: string,
  outerColumnSql: string | undefined,
  parameterOrigins: readonly string[],
  physicalType: string,
  column?: string,
): AotSqlChunkTemplate {
  const chunks: string[] = [];
  const slots: { readonly kind: "parameter" | "column"; readonly index: number }[] = [];
  let chunkStart = 0;
  let i = 0;

  while (i < sql.length) {
    // Line comment
    if (sql[i] === "-" && sql[i + 1] === "-") {
      const nl = sql.indexOf("\n", i + 2);
      i = nl === -1 ? sql.length : nl + 1;
      continue;
    }
    // Block comment
    if (sql[i] === "/" && sql[i + 1] === "*") {
      const end = sql.indexOf("*/", i + 2);
      i = end === -1 ? sql.length : end + 2;
      continue;
    }
    // Single-quoted literal
    if (sql[i] === "'") {
      i++;
      while (i < sql.length) {
        if (sql[i] === "'" && sql[i + 1] === "'") {
          i += 2;
        } else if (sql[i] === "'") {
          i++;
          break;
        } else {
          i++;
        }
      }
      continue;
    }
    // Exact outer column match before generic double-quoted identifier skipping
    if (outerColumnSql && sql.startsWith(outerColumnSql, i)) {
      chunks.push(sql.slice(chunkStart, i));
      slots.push({ kind: "column", index: 0 });
      i += outerColumnSql.length;
      chunkStart = i;
      continue;
    }
    // Double-quoted identifier
    if (sql[i] === '"') {
      i++;
      while (i < sql.length) {
        if (sql[i] === '"' && sql[i + 1] === '"') {
          i += 2;
        } else if (sql[i] === '"') {
          i++;
          break;
        } else {
          i++;
        }
      }
      continue;
    }
    // Dollar-quoted string or $N parameter
    if (sql[i] === "$") {
      const dollarTag = /^\$([A-Za-z_][A-Za-z0-9_]*)?\$/.exec(sql.slice(i));
      if (dollarTag) {
        const tag = dollarTag[0];
        const end = sql.indexOf(tag, i + tag.length);
        i = end === -1 ? sql.length : end + tag.length;
        continue;
      }
      const paramMatch = /^\$(\d+)/.exec(sql.slice(i));
      const prev = i > 0 ? sql[i - 1] : "";
      if (paramMatch && !/[A-Za-z0-9_$]/.test(prev)) {
        const paramIndex = Number(paramMatch[1]) - 1;
        chunks.push(sql.slice(chunkStart, i));
        slots.push({ kind: "parameter", index: paramIndex });
        i += paramMatch[0].length;
        chunkStart = i;
        continue;
      }
    }
    i++;
  }

  chunks.push(sql.slice(chunkStart));
  return {
    chunks,
    slots,
    parameterOrigins: [...parameterOrigins],
    physicalType,
    ...(column !== undefined ? { column } : {}),
  };
}

/** Strips SQL line and block comments outside of quoted strings and identifiers. */
export function stripSqlComments(sql: string): string {
  let out = "";
  let i = 0;
  while (i < sql.length) {
    if (sql[i] === "-" && sql[i + 1] === "-") {
      const nl = sql.indexOf("\n", i + 2);
      if (nl === -1) break;
      out += "\n";
      i = nl + 1;
      continue;
    }
    if (sql[i] === "/" && sql[i + 1] === "*") {
      const end = sql.indexOf("*/", i + 2);
      out += " ";
      i = end === -1 ? sql.length : end + 2;
      continue;
    }
    if (sql[i] === "'") {
      const start = i++;
      while (i < sql.length) {
        if (sql[i] === "'" && sql[i + 1] === "'") i += 2;
        else if (sql[i] === "'") {
          i++;
          break;
        } else i++;
      }
      out += sql.slice(start, i);
      continue;
    }
    if (sql[i] === '"') {
      const start = i++;
      while (i < sql.length) {
        if (sql[i] === '"' && sql[i + 1] === '"') i += 2;
        else if (sql[i] === '"') {
          i++;
          break;
        } else i++;
      }
      out += sql.slice(start, i);
      continue;
    }
    if (sql[i] === "$") {
      const dollarTag = /^\$([A-Za-z_][A-Za-z0-9_]*)?\$/.exec(sql.slice(i));
      if (dollarTag) {
        const tag = dollarTag[0];
        const end = sql.indexOf(tag, i + tag.length);
        const stop = end === -1 ? sql.length : end + tag.length;
        out += sql.slice(i, stop);
        i = stop;
        continue;
      }
    }
    out += sql[i++];
  }
  return out
    .split("\n")
    .map((line) => line.trimEnd())
    .filter((line) => line.length > 0)
    .join("\n")
    .trim();
}

export function physicalType(
  type: ColumnType,
  sources: PostgresCompilationOptions["sources"],
): PlanPhysicalType {
  if (type.kind === "constant" && type.valueType === "number") return "bigint";
  if (type.kind === "constant" && type.valueType === "boolean") return "boolean";
  const matches = sources.flatMap(({ terms }) =>
    terms.filter((term) =>
      type.kind === "identity"
        ? term.type.kind === "identity" && term.type.type === type.type
        : term.type.kind === "constant" && term.type.valueType === "string",
    ),
  );
  return matches.length > 0 && matches.every(({ physicalType: pt }) => pt === "uuid")
    ? "uuid"
    : "text";
}

function sqlSlug(name: string): string {
  return name
    .replace(/([A-Z]+)([A-Z][a-z])/g, "$1_$2")
    .replace(/([a-z0-9])([A-Z])/g, "$1_$2")
    .split(/[^A-Za-z0-9]+/)
    .filter(Boolean)
    .join("_")
    .toLowerCase()
    .slice(0, 100);
}

function buildResourceSlug(entity: string, actor?: string, action?: string): string {
  const parts = [sqlSlug(entity)];
  if (actor) parts.push(sqlSlug(actor));
  if (action) parts.push(sqlSlug(action));
  return parts.join("_").slice(0, 220);
}

function deduplicateStems(items: { stem: string; caller: string }[]): void {
  const groups = new Map<string, number[]>();
  const used = new Set<string>();
  items.forEach((item, index) => {
    const group = groups.get(item.stem) ?? [];
    group.push(index);
    groups.set(item.stem, group);
    used.add(item.stem);
  });
  for (const stem of [...groups.keys()].sort()) {
    const indices = groups.get(stem)!;
    if (indices.length <= 1) continue;
    indices.sort((a, b) => items[a].caller.localeCompare(items[b].caller));
    let suffix = 2;
    for (const index of indices.slice(1)) {
      let candidate = `${stem}_${suffix++}`;
      while (used.has(candidate)) candidate = `${stem}_${suffix++}`;
      items[index].stem = candidate;
      used.add(candidate);
    }
  }
}

function typeLabel(type: ColumnType): string {
  if (type.kind === "identity") return type.type;
  return type.valueType === "number" ? "int" : type.valueType;
}

function planTypeLabel(type: PlanLogicalType): string {
  if (type.kind === "identity") return type.entity;
  if (type.kind === "entity-union") return type.entities.map((e) => e.entity).join(" | ");
  return type.kind;
}

function planTypeTag(type: PlanLogicalType): string {
  if (type.kind === "identity") return `identity:${type.entity}`;
  if (type.kind === "integer") return "integer";
  if (type.kind === "boolean") return "boolean";
  return "string";
}

function variable(name: string, qualifier?: string): Term {
  return { kind: "variable", name, qualifier };
}

function freshName(defined: Set<string>, stem: string): string {
  let name = stem;
  while ([...defined].some((signature) => signature.startsWith(name + "/"))) name += "_";
  defined.add(name + "/3");
  return name;
}

function assertUnique(names: readonly string[], subject: string): void {
  if (new Set(names).size !== names.length) {
    throw new Error(`Duplicate TypeScript ${subject} name`);
  }
}

/** Include literals in nested comparisons as well as direct action heads. */
function visitActionLiterals(body: Rule["body"], literals: Set<string>): void {
  if (!body) return;
  if (body.kind === "predicate") {
    for (const term of body.predicate.terms)
      if (term.kind === "constant" && typeof term.value === "string") literals.add(term.value);
  } else if (body.kind === "not") visitActionLiterals(body.condition, literals);
  else for (const child of body.conditions) visitActionLiterals(child, literals);
}
