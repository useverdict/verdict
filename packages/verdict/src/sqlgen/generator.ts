import type { GroundTerm, Query, Term } from "@useverdict/engine";
import type { PostgresPhysicalType } from "@useverdict/engine/internal";
import {
  authorizationPredicate,
  compileProgram,
  composeAuthorizationRules,
  createFactSources,
  parseProgram,
} from "@useverdict/language";
import type { CompiledProgram, ProgramNode } from "@useverdict/language";
import {
  createPostgresStaticCompiler,
  quoteIdentifier,
  sqlTypeName,
} from "@useverdict/postgres/compile";
import type {
  PostgresOuterRow,
  PostgresStaticCompiler,
  PostgresStaticInput,
  PostgresStaticOuterColumn,
} from "@useverdict/postgres/compile";
import { analyzeTemplate, lintTemplate, validateLintOverrides } from "./lint.js";
import type { SqlLintDiagnostic, SqlLintSeverity } from "./lint.js";
import { parseTemplateEntityText, parseTemplateGlobalText, rewriteTemplate } from "./template.js";
import type { TemplateCall, TemplateEntity, TemplateNamed, TemplateOperation } from "./template.js";

/** Configuration for static build-time PostgreSQL SQL generation. */
export type SqlGeneratorConfig = {
  readonly policy: string;
  readonly useSearchPath?: boolean;
  readonly defensiveCollation?: boolean;
  readonly sqlComments?: boolean;
  readonly lint?: Readonly<Record<string, SqlLintSeverity>>;
  readonly allowWarnings?: boolean;
  readonly onWarning?: (warning: SqlLintDiagnostic) => void;
};

/** Per-call options for programmatic static SQL generation. */
export type StaticSqlCallOptions = {
  readonly globals?: Readonly<Record<string, string>>;
  readonly correlated?: boolean;
};

/** Static build-time SQL generator backed by a prepared authorization policy. */
export interface SqlGenerator {
  inlineSql(filename: string, sqlText: string): string;
  isAuthorized(
    actor: string,
    action: string,
    resource: string,
    options?: StaticSqlCallOptions,
  ): string;
  authorizedIds(
    actor: string,
    action: string,
    resource: string,
    options?: StaticSqlCallOptions,
  ): string;
  filterIds(
    actor: string,
    action: string,
    resource: string,
    options?: StaticSqlCallOptions,
  ): string;
}

/**
 * Prepares a Verdict authorization policy for static build-time PostgreSQL SQL generation
 * without connecting to a database.
 */
export function createSqlGenerator(config: SqlGeneratorConfig): SqlGenerator {
  validateLintOverrides(config.lint);
  if (typeof config.policy !== "string") {
    throw new TypeError("policy must be a string");
  }

  const parsed = parseProgram(config.policy);
  if (!parsed.ok) throw parsed.error;

  const compiled = compileProgram(
    parsed.program,
    {},
    undefined,
    config.sqlComments ? config.policy : undefined,
  );
  if (compiled.profile !== "authorization") {
    throw new Error("SQL generation requires the authorization profile");
  }

  const sources = createFactSources(compiled, "postgres");
  const useSearchPath = Boolean(config.useSearchPath);
  const rootPredicate = authorizationPredicate(compiled.clauses);
  const rules = composeAuthorizationRules(compiled.clauses, rootPredicate);
  const compiler = createPostgresStaticCompiler(
    {
      rules,
      contextDeclarations: compiled.contextDeclarations,
      runtimeConstants: compiled.runtimeConstants,
      dataInvariants: compiled.dataInvariants,
    },
    {
      sources,
      contextDeclarations: compiled.contextDeclarations,
      useSearchPath,
      defensiveCollation: config.defensiveCollation,
      sqlComments: config.sqlComments,
    },
  );

  const globals = collectDeclaredGlobals(parsed.program);
  const types = collectPolicyTypes(parsed.program, compiled, globals);
  const lint = config.lint ? { ...config.lint } : undefined;
  const allowWarnings = Boolean(config.allowWarnings);
  const onWarning = config.onWarning;

  function inlineCall(call: TemplateCall, outerRow?: PostgresOuterRow): string {
    return compileStaticCall(compiler, rootPredicate, types, globals, call, outerRow);
  }

  function generate(
    operation: TemplateOperation,
    actorText: string,
    action: string,
    resourceText: string,
    options?: StaticSqlCallOptions,
  ): string {
    const allowUnbound = operation === "authorized_ids";
    let actor: TemplateEntity;
    try {
      actor = parseTemplateEntityText(actorText, allowUnbound, false);
    } catch (error) {
      throw new Error(`actor: ${errorMessage(error)}`);
    }
    let resource: TemplateEntity;
    try {
      resource = parseTemplateEntityText(resourceText, allowUnbound, operation === "filter_ids");
    } catch (error) {
      throw new Error(`resource: ${errorMessage(error)}`);
    }

    const named: TemplateNamed[] = [];
    if (options?.correlated) {
      named.push({
        name: "correlated",
        explicitGlobal: false,
        value: { typ: "", expr: "true", physical: "", qualifier: "", column: false },
      });
    }
    if (options?.globals) {
      for (const name of Object.keys(options.globals).sort()) {
        let value: TemplateEntity;
        try {
          value = parseTemplateGlobalText(options.globals[name]);
        } catch (error) {
          throw new Error(`runtime binding $${name}: ${errorMessage(error)}`);
        }
        named.push({ name, explicitGlobal: true, value });
      }
    }
    return inlineCall({ operation, actor, resource, action, named });
  }

  return Object.freeze({
    inlineSql(filename: string, sqlText: string): string {
      const analysis = analyzeTemplate(sqlText);
      const expanded = rewriteTemplate(filename, sqlText, (call, offset) => {
        const entry = analysis.get(offset);
        const binding = entry?.binding;
        const relation = binding?.relation;
        const resource = call.resource;
        let outerRow: PostgresOuterRow | undefined;
        if (resource.columnName && !resource.qualifier && binding?.ambiguous) {
          throw new Error(
            "qualify the resource column when the query has multiple or unknown sources",
          );
        }
        if (relation && resource.columnName) {
          const { schema, table, alias } = relation;
          const key = resource.columnName;
          if (
            sources.some(
              (source) =>
                source.primaryKey === key &&
                source.table === table &&
                (useSearchPath && source.schema === "public" ? "" : source.schema) === schema &&
                source.terms.some(
                  (term) =>
                    term.column === key &&
                    term.type.kind === "identity" &&
                    term.type.type === resource.typ,
                ),
            )
          ) {
            outerRow = { schema, table, key, qualifier: alias, type: logicalTag(resource.typ) };
          }
          if (!resource.qualifier) {
            resource.qualifier = alias;
            resource.expr = `${quoteIdentifier(alias)}.${resource.expr}`;
          }
        }
        const fragment = inlineCall(call, outerRow);
        if (entry) entry.fragment = fragment;
        return fragment;
      });
      lintTemplate(filename, sqlText, analysis, { lint, allowWarnings, onWarning });
      return expanded;
    },
    isAuthorized(
      actor: string,
      action: string,
      resource: string,
      options?: StaticSqlCallOptions,
    ): string {
      return generate("is_authorized", actor, action, resource, options);
    },
    authorizedIds(
      actor: string,
      action: string,
      resource: string,
      options?: StaticSqlCallOptions,
    ): string {
      return generate("authorized_ids", actor, action, resource, options);
    },
    filterIds(
      actor: string,
      action: string,
      resource: string,
      options?: StaticSqlCallOptions,
    ): string {
      return generate("filter_ids", actor, action, resource, options);
    },
  });
}

function compileStaticCall(
  compiler: PostgresStaticCompiler,
  rootPredicate: "allow" | "authorize",
  types: ReadonlySet<string>,
  globals: ReadonlyMap<string, string>,
  call: TemplateCall,
  outerRow?: PostgresOuterRow,
): string {
  if (typeof call.action !== "string" || call.action.includes("\0")) {
    throw new Error("action must be a valid string without NUL bytes");
  }
  const actionTerm: GroundTerm = { kind: "constant", value: call.action };

  const actorFree = call.actor.expr === "";
  const resourceFree = call.resource.expr === "";
  if (call.operation === "authorized_ids") {
    if (actorFree === resourceFree) {
      throw new Error("verdict.authorized_ids requires one bare type and one bound entity");
    }
  } else if (actorFree || resourceFree) {
    throw new Error(`verdict.${call.operation} requires two bound entities`);
  }

  type Argument = {
    readonly label: "actor" | "resource";
    readonly origin: string;
    readonly position: 0 | 2;
    readonly entity: TemplateEntity;
    readonly outer: boolean;
    readonly array: boolean;
    tag: string;
  };

  const actor: Argument = {
    label: "actor",
    origin: "query:0",
    position: 0,
    entity: call.actor,
    outer: call.operation === "is_authorized" && call.actor.column,
    array: false,
    tag: "",
  };
  const resource: Argument = {
    label: "resource",
    origin: call.operation === "filter_ids" ? "candidate-array:value" : "query:2",
    position: 2,
    entity: call.resource,
    outer: call.operation === "is_authorized" && call.resource.column,
    array: call.operation === "filter_ids",
    tag: "",
  };

  const queryTerms: [Term, Term, Term] = [
    { kind: "variable", name: "actor" },
    actionTerm,
    { kind: "variable", name: "resource" },
  ];
  const dependencyTerms: [Term, Term, Term] = [
    { kind: "variable", name: "actor" },
    actionTerm,
    { kind: "variable", name: "resource" },
  ];
  const parameterizedPositions: number[] = [];

  for (const arg of [actor, resource]) {
    arg.tag = logicalTag(arg.entity.typ);
    if (!types.has(arg.tag) || arg.tag === "any" || arg.tag === "primitive") {
      throw new Error(
        `${arg.label}: unknown concrete policy type ${JSON.stringify(typeName(arg.tag))}`,
      );
    }
    const qualifier = qualifierForTag(arg.tag);
    dependencyTerms[arg.position] = {
      kind: "variable",
      name: arg.position === 0 ? "actor" : "resource",
      qualifier,
    };
    if (arg.array) {
      queryTerms[arg.position] = { kind: "variable", name: "candidate", qualifier };
    } else if (arg.outer || arg.entity.expr === "") {
      const name = arg.position === 0 && actor.outer && resource.outer ? "actor" : "value";
      queryTerms[arg.position] = { kind: "variable", name, qualifier };
    } else {
      queryTerms[arg.position] = sampleGroundTerm(arg.tag);
      parameterizedPositions.push(arg.position);
    }
  }

  const dependencyQuery: Query = { name: rootPredicate, terms: dependencyTerms };
  const physicalTypes = compiler.physicalTypes(dependencyQuery);

  const staticInputs: Record<string, PostgresStaticInput> = {};
  const runtime: Record<string, GroundTerm> = {};
  let correlated = false;
  let correlatedSet = false;

  for (const named of call.named) {
    if (
      named.name === "correlated" &&
      !named.explicitGlobal &&
      named.value.typ === "" &&
      (named.value.expr === "true" || named.value.expr === "false")
    ) {
      if (call.operation !== "is_authorized") {
        throw new Error("correlated applies only to verdict.is_authorized");
      }
      if (correlatedSet) {
        throw new Error("duplicate correlated option");
      }
      correlatedSet = true;
      correlated = named.value.expr === "true";
      continue;
    }
    const tag = globals.get(named.name);
    if (!tag) {
      throw new Error(`undeclared runtime binding $${named.name}`);
    }
    if (named.name in runtime) {
      throw new Error(`duplicate runtime binding $${named.name}`);
    }
    if (named.value.typ !== "" && logicalTag(named.value.typ) !== tag) {
      throw new Error(`runtime binding $${named.name} requires ${typeName(tag)}`);
    }
    if (named.value.expr === "true" || named.value.expr === "false") {
      throw new Error(`runtime binding $${named.name} requires a SQL bind or qualified column`);
    }
    let physical: PostgresPhysicalType;
    try {
      physical = resolvePhysicalType(tag, named.value.physical, physicalTypes.get(tag));
    } catch (error) {
      throw new Error(`runtime binding $${named.name}: ${errorMessage(error)}`);
    }
    runtime[named.name] = sampleGroundTerm(tag);
    staticInputs[`runtime:${named.name}`] = bindStaticEntity(named.value, physical, false);
  }

  const bothOuter = actor.outer && resource.outer;
  // Semi-joins enumerate IDs without the current row. A proven resource
  // key needs the correlated lowering even when the caller omitted the option.
  correlated = correlated || bothOuter || !!outerRow;

  let outer: (PostgresStaticOuterColumn & { readonly position: number }) | undefined;
  let outerActor: PostgresStaticOuterColumn | undefined;
  let projection: { readonly physical: PostgresPhysicalType } | undefined;
  let candidates:
    | { readonly sql: string; readonly physical: PostgresPhysicalType; readonly qualifier?: string }
    | undefined;

  for (const arg of [actor, resource]) {
    let physical: PostgresPhysicalType;
    try {
      physical = resolvePhysicalType(arg.tag, arg.entity.physical, physicalTypes.get(arg.tag));
    } catch (error) {
      throw new Error(`${arg.label}: ${errorMessage(error)}`);
    }
    if (arg.outer) {
      staticInputs[arg.origin] = {
        sql: arg.entity.expr,
        physical,
        ...(arg.entity.qualifier ? { qualifier: arg.entity.qualifier } : {}),
      };
      const col: PostgresStaticOuterColumn = {
        reference: arg.entity.expr,
        physical,
        ...(arg.entity.qualifier ? { qualifier: arg.entity.qualifier } : {}),
      };
      if (bothOuter && arg.position === 0) {
        outerActor = col;
      } else {
        outer = { ...col, position: arg.position };
      }
    } else if (arg.array) {
      const bound = bindStaticEntity(arg.entity, physical, true);
      candidates = {
        sql: bound.sql,
        physical: bound.physical,
        ...(bound.qualifier ? { qualifier: bound.qualifier } : {}),
      };
    } else if (arg.entity.expr === "") {
      projection = { physical };
    } else {
      staticInputs[arg.origin] = bindStaticEntity(arg.entity, physical, false);
    }
  }

  const mode =
    call.operation === "is_authorized" && !actor.outer && !resource.outer ? "check" : "bindings";

  return compiler.compile({
    query: { name: rootPredicate, terms: queryTerms },
    dependencyQuery,
    mode,
    parameterizedPositions,
    policyLiterals: { 1: actionTerm },
    staticInputs,
    runtime,
    correlated,
    outerRow,
    outer,
    outerActor,
    projection,
    candidates,
  });
}

function collectDeclaredGlobals(program: ProgramNode): Map<string, string> {
  const globals = new Map<string, string>();
  for (const def of program.scalarDefinitions) {
    if (def.kind === "declare") {
      globals.set(def.name, logicalTag(def.type));
    }
  }
  return globals;
}

function collectPolicyTypes(
  program: ProgramNode,
  compiled: CompiledProgram,
  globals: ReadonlyMap<string, string>,
): Set<string> {
  const types = new Set<string>();
  const remember = (tag: string | undefined): void => {
    if (tag && tag !== "any" && tag !== "primitive") types.add(tag);
  };

  for (const tag of globals.values()) remember(tag);

  for (const decl of compiled.factDeclarations) {
    for (const t of decl.types) {
      if (t.kind === "identity") remember(`identity:${t.type}`);
      else if (t.kind === "constant") remember(constantTag(t.valueType));
      else if (t.kind === "literal") remember(groundTermTag(t.value));
    }
  }

  for (const ctx of compiled.contextDeclarations) {
    for (const t of ctx.terms) {
      if (t.kind === "identity") remember(`identity:${t.type}`);
      else if (t.kind === "constant") remember(constantTag(t.valueType));
    }
  }

  for (const source of compiled.sources) {
    for (const t of source.terms) {
      if (t.type.kind === "identity") remember(`identity:${t.type.type}`);
      else if (t.type.kind === "constant") remember(constantTag(t.type.valueType));
    }
  }

  const rememberTerm = (term: Term): void => {
    if (term.kind === "identity") remember(`identity:${term.type}`);
    else if (term.kind === "constant") remember(groundTermTag(term));
    else if (term.kind === "variable" && term.qualifier) remember(logicalTag(term.qualifier));
    else if (term.kind === "runtime" && term.qualifier) remember(logicalTag(term.qualifier));
  };

  for (const rule of compiled.clauses) {
    for (const term of rule.head.terms) rememberTerm(term);
    visitCondition(rule.body, rememberTerm);
  }

  for (const def of program.scalarDefinitions) {
    if (def.kind === "const" && def.value) {
      if (def.value.kind === "identity") remember(`identity:${def.value.typeName}`);
      else remember(def.value.kind);
    }
  }

  return types;
}

function visitCondition(
  body: CompiledProgram["clauses"][number]["body"],
  fn: (term: Term) => void,
): void {
  if (!body) return;
  if (body.kind === "predicate") {
    for (const term of body.predicate.terms) fn(term);
  } else if (body.kind === "not") {
    visitCondition(body.condition, fn);
  } else {
    for (const child of body.conditions) visitCondition(child, fn);
  }
}

function resolvePhysicalType(
  tag: string,
  cast: string,
  mapped: ReadonlySet<PostgresPhysicalType> | undefined,
): PostgresPhysicalType {
  if (cast !== "") {
    const physical = canonicalPhysicalType(cast);
    if (
      (tag === "integer" &&
        (physical === "integer" ||
          physical === "bigint" ||
          physical === "timestamptz:s" ||
          physical === "timestamptz:ms")) ||
      (tag === "boolean" && physical === "boolean") ||
      (tag === "string" && physical === "text") ||
      (tag.startsWith("identity:") && (physical === "text" || physical === "uuid"))
    ) {
      return physical;
    }
    throw new Error(
      `PostgreSQL cast ${JSON.stringify(cast)} does not match policy type ${typeName(tag)}`,
    );
  }

  if (!mapped || mapped.size === 0) {
    if (tag === "integer") return "bigint";
    if (tag === "boolean") return "boolean";
    return "text";
  }
  if (mapped.size === 1) {
    return mapped.values().next().value!;
  }
  const sorted = [...mapped].sort().join(", ");
  throw new Error(
    `policy type ${typeName(tag)} has mixed PostgreSQL storage (${sorted}); specify an explicit ::<pg_type> cast`,
  );
}

function bindStaticEntity(
  entity: TemplateEntity,
  physical: PostgresPhysicalType,
  isArray: boolean,
): PostgresStaticInput {
  let sql = entity.expr;
  let effectivePhysical: PostgresPhysicalType = physical;
  let explicitCast = entity.physical;

  if (
    !entity.column &&
    (effectivePhysical === "timestamptz:s" || effectivePhysical === "timestamptz:ms")
  ) {
    effectivePhysical = "bigint";
    explicitCast = "bigint";
  }
  if (!entity.column || explicitCast !== "" || isArray) {
    const castPhysical =
      explicitCast !== "" ? canonicalPhysicalType(explicitCast) : effectivePhysical;
    sql += `::${sqlTypeName(castPhysical as PostgresPhysicalType)}`;
    if (isArray) sql += "[]";
  }
  return {
    sql,
    physical: effectivePhysical,
    ...(entity.qualifier ? { qualifier: entity.qualifier } : {}),
  };
}

function canonicalPhysicalType(name: string): string {
  switch (name.toLowerCase()) {
    case "varchar":
      return "text";
    case "int4":
      return "integer";
    case "int8":
      return "bigint";
    case "bool":
      return "boolean";
    default:
      return name.toLowerCase();
  }
}

function logicalTag(type: string): string {
  switch (type) {
    case "int":
    case "integer":
      return "integer";
    case "string":
    case "str":
      return "string";
    case "boolean":
    case "bool":
      return "boolean";
    case "any":
    case "*":
      return "any";
    case "primitive":
      return "primitive";
    default:
      return `identity:${type}`;
  }
}

function qualifierForTag(tag: string): string {
  if (tag === "integer") return "int";
  if (tag === "string") return "string";
  if (tag === "boolean") return "boolean";
  return typeName(tag);
}

function constantTag(valueType: "number" | "string" | "boolean"): string {
  return valueType === "number" ? "integer" : valueType;
}

function groundTermTag(term: GroundTerm): string {
  if (term.kind === "identity") return `identity:${term.type}`;
  if (typeof term.value === "number" || typeof term.value === "bigint") return "integer";
  if (typeof term.value === "boolean") return "boolean";
  return "string";
}

function sampleGroundTerm(tag: string): GroundTerm {
  if (tag === "integer") return { kind: "constant", value: 0 };
  if (tag === "boolean") return { kind: "constant", value: false };
  if (tag === "string") return { kind: "constant", value: "" };
  return { kind: "identity", type: typeName(tag), id: "verdict_static" };
}

function typeName(tag: string): string {
  return tag.startsWith("identity:") ? tag.slice("identity:".length) : tag;
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
