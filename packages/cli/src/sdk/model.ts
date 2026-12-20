import { createHash } from "node:crypto";
import type { ProgramDefinition, Query, Rule, Term } from "@useverdict/engine";
import { runtimePredicate } from "@useverdict/engine/internal";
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
import type { Operation, SDKConfig } from "./config.js";
import {
  actionDomain,
  field,
  goString,
  logicalType,
  positionalTypes,
  sample,
  termType,
} from "./policy.js";
import type { ColumnType } from "./policy.js";

type Compiler = ReturnType<typeof createPostgresCompiler>;
type Statement = ReturnType<Compiler["compile"]>["statements"][number];
export type Template = { sql: string; origins: readonly string[] };
export type Parameter = { name: string; type: ColumnType };
export type Call = { index: number; args: readonly string[] };
export type Variant = {
  actor: ColumnType;
  action: string;
  calls: Partial<Record<Operation, Call>>;
};
export type Resource = {
  name: string;
  type: ColumnType;
  actors: readonly ColumnType[];
  actions: readonly string[];
  operations: readonly Operation[];
  variants: readonly Variant[];
};
export type CustomQuery = {
  name: string;
  inputs: readonly Parameter[];
  outputs: readonly Parameter[];
  result: "check" | "query";
  call: Call;
};
export type Context = {
  predicate: string;
  name: string;
  types: readonly ColumnType[];
};
export type Model = {
  config: SDKConfig["go"];
  bindings: readonly Parameter[];
  context: readonly Context[];
  resources: readonly Resource[];
  queries: readonly CustomQuery[];
  sources: PostgresCompilationOptions["sources"];
  templates: readonly Template[];
};

export const outerColumn = "verdict_aot_outer.verdict_aot_input";

export function modelSdk(config: SDKConfig["go"], source: string): Model {
  const policy = parseAndCompileProgram(source, { sourceProvenance: true });
  if (policy.database !== "postgres")
    throw new Error('SDK generation requires @database("postgres")');
  if (policy.profile === "general" && Object.keys(config.authorize).length)
    throw new Error("Authorization resources require an authorization policy");
  const parsed = parseProgram(source);
  if (!parsed.ok) throw parsed.error;
  const explicit = new Set(
    parsed.program.factDeclarations.flatMap(({ name, annotations }) =>
      (annotations ?? []).flatMap((annotation) =>
        annotation.kind === "table" && annotation.table.includes(".")
          ? [`${name}:${annotation.table}`]
          : [],
      ),
    ),
  );
  const sources = createFactSources(policy, "postgres").map((source) => ({
    ...source,
    schema:
      config.use_search_path &&
      !explicit.has(`${source.predicate}:${source.schema}.${source.table}`)
        ? ""
        : source.schema,
  }));
  const runtime = new Map(
    parsed.program.scalarDefinitions.flatMap((declaration) =>
      declaration.kind === "declare"
        ? [[declaration.name, logicalType(declaration.type)] as const]
        : [],
    ),
  );
  const context = policy.contextDeclarations.map((declaration): Context => {
    const types = declaration.terms.map((term) => {
      if (term.kind === "identity") return logicalType(term.type);
      if (term.kind === "constant")
        return logicalType(term.valueType === "number" ? "int" : term.valueType);
      throw new Error(
        `Context predicate ${declaration.predicate} requires concrete column types for Go generation`,
      );
    });
    return { predicate: declaration.predicate, name: field(declaration.predicate), types };
  });
  unique(
    context.map(({ name }) => name),
    "context option",
  );
  const declarations = policy.factDeclarations.map(({ name, types }) => ({
    name,
    types: types.map((type) => {
      if (type.kind === "literal") return termType(type.value);
      if (type.kind === "identity") return logicalType(type.type);
      if (type.kind === "constant")
        return logicalType(type.valueType === "number" ? "int" : type.valueType);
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
  const options = { sources, contextDeclarations: policy.contextDeclarations };
  const compiler = createPostgresCompiler(program, options);
  const sqlCompiler = createPostgresSqlCompiler(options).evaluator.createProgram(program);

  const customSteps = config.queries.map((query) => {
    const parsed = parseQuery(query.query, { runtimeTerms: true });
    if (!defined.has(`${parsed.name}/${parsed.terms.length}`))
      throw new Error(`Unknown query predicate ${parsed.name}/${parsed.terms.length}`);
    const variables = new Map<string, ColumnType>();
    parsed.terms.forEach((term, index) => {
      if (term.kind !== "variable") return;
      const inferred = signatures.positions(parsed.name, parsed.terms.length)[index];
      const type = termType(term) ?? (inferred.size === 1 ? [...inferred.values()][0] : undefined);
      if (!type) throw new Error(`Query ${query.name} needs a type qualifier for ${term.name}`);
      const previous = variables.get(term.name);
      if (previous && previous.key !== type.key)
        throw new Error(`Incompatible types for ${term.name} in ${query.name}`);
      variables.set(term.name, type);
    });
    const inputs = query.inputs ?? (query.mode === "check" ? [...variables.keys()] : []);
    const outputs = [...variables.keys()].filter((name) => !inputs.includes(name));
    if (
      inputs.some((name) => !variables.has(name)) ||
      (query.mode === "check" ? outputs.length > 0 : outputs.length === 0)
    )
      throw new Error(`Invalid inputs for query ${query.name}`);
    const bound = parsed.terms.map((term) =>
      term.kind === "variable" && inputs.includes(term.name)
        ? sample(variables.get(term.name)!)
        : term,
    );
    const request = { name: parsed.name, terms: bound };
    return {
      ...query,
      inputs,
      outputs,
      vars: variables,
      parsed,
      request,
      dependencies: compiler.runtimeDependencies(request),
    };
  });

  const shared = new Set<string>();
  if (Object.keys(config.authorize).length) {
    for (const name of compiler.runtimeDependencies({
      name: "authorize",
      terms: [variable("a"), variable("b"), variable("c")],
    }))
      shared.add(name);
  }
  for (const [name] of runtime)
    if (customSteps.filter(({ dependencies }) => dependencies.includes(name)).length > 1)
      shared.add(name);
  const runtimeByPredicate = new Map(
    [...runtime].map(([name, type]) => [runtimePredicate(name), { name, type }]),
  );
  const bindings = [...shared]
    .sort()
    .map((name) => ({ name: field(name), type: requireRuntime(name) }));
  unique(
    bindings.map(({ name }) => name),
    "runtime binding",
  );
  const templates: Template[] = [];
  const hashes = new Map<string, number>();

  function requireRuntime(name: string) {
    const type = runtime.get(name);
    if (!type) throw new Error(`Provide a policy declaration for $${name}`);
    return type;
  }

  function runtimeArguments(target: Compiler, query: Query) {
    return Object.fromEntries(
      target.runtimeDependencies(query).map((name) => [name, sample(requireRuntime(name))]),
    );
  }

  function intern(
    statement: Statement,
    mode: string,
    positions: readonly (string | undefined)[],
    runtimeInputs: ReadonlyMap<string, string> = new Map(),
  ): Call {
    const origins: string[] = [];
    const args = statement.parameterOrigins.map((origin, index) => {
      const encoded = statement.parameters[index];
      if (origin.kind === "query-slot") {
        const position = Number(origin.querySlot.split(":").at(-1));
        const binding = positions[position];
        origins.push(binding ? `query:${position}` : `constant:${encoded}`);
        return binding ?? (encoded === null ? "nil" : goString(encoded));
      }
      if (origin.kind === "policy-literal") {
        origins.push(`constant:${encoded}`);
        return encoded === null ? "nil" : goString(encoded);
      }
      if (origin.kind === "context-array") {
        origins.push(JSON.stringify(origin));
        const captured = runtimeByPredicate.get(origin.predicate);
        if (captured)
          return `encodeArray([]string{${runtimeInputs.get(captured.name) ?? `value${field(captured.name)}`}})`;
        if (origin.predicate === candidatePredicate) return "encodeArray(candidates)";
        const option = context.find(({ predicate }) => predicate === origin.predicate);
        if (!option || origin.arrayComponent !== "value")
          throw new Error(`Unsupported context binding ${origin.predicate}`);
        return `encodeArray(call.${option.name}[${origin.argumentPosition}])`;
      }
      throw new Error(`Unsupported parameter origin ${origin.kind}`);
    });
    const hash = createHash("sha256")
      .update(JSON.stringify([statement.sql, origins, mode]))
      .digest("hex");
    let index = hashes.get(hash);
    if (index === undefined) {
      index = templates.length;
      hashes.set(hash, index);
      templates.push({ sql: statement.sql, origins });
    }
    return { index, args };
  }

  const candidatePredicate = freshName(defined, "verdict_aot_candidate");
  const candidateRoot = freshName(defined, "verdict_aot_filter");
  const authorizationRules = policy.clauses.filter(
    ({ head }) => (head.name === "allow" || head.name === "deny") && head.terms.length === 3,
  );
  const resources: Resource[] = Object.entries(config.authorize).map(([entity, entry]) => {
    const resourceType = logicalType(entity);
    if (resourceType.kind !== "identity") throw new Error(`Invalid resource entity ${entity}`);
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
    if (!applicable.length && !mappedGrant.length)
      throw new Error(`Unknown authorization resource ${entity}`);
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
      if (action.kind === "constant" && typeof action.literal === "string")
        finite.add(action.literal);
      else open = true;
    }
    const actions = entry.actions === "*" ? [...finite].sort() : entry.actions;
    if (entry.actions === "*" && (open || !actions.length))
      throw new Error(
        `Cannot discover a finite set of allowed actions for ${entity}; list actions explicitly`,
      );
    unique(actions.map(field), `${entity} action`);

    const actors = new Map<string, ColumnType>();
    const variants: Variant[] = [];
    const resource = variable("id", entity);
    const candidateDeclaration: ContextDeclaration = {
      predicate: candidatePredicate,
      terms: [resourceType],
    };
    const params = [variable("actor"), variable("action"), resource];
    const filterRule: Rule = {
      head: { name: candidateRoot, terms: params },
      body: {
        kind: "and",
        conditions: [
          { kind: "predicate", predicate: { name: candidatePredicate, terms: [resource] } },
          { kind: "predicate", predicate: { name: "authorize", terms: params } },
        ],
      },
    };
    const filter = createPostgresCompiler(
      { ...program, rules: [...rules, filterRule] },
      { ...options, contextDeclarations: [...policy.contextDeclarations, candidateDeclaration] },
    );
    for (const rule of applicable) {
      const term = rule.head.terms[1];
      if (
        term.kind === "constant" &&
        (typeof term.value !== "string" || !actions.includes(term.value))
      )
        continue;
      for (const type of signatures.infer(rule, rule.head.terms[0]))
        if (type.kind === "identity") actors.set(type.key, type);
    }
    for (const { terms } of mappedGrant) {
      const type = terms[0].type;
      const choice = terms[1].type;
      if (
        type.kind === "identity" &&
        (typeof choice.literal !== "string" || actions.includes(choice.literal))
      ) {
        const actor = logicalType(type.type);
        actors.set(actor.key, actor);
      }
    }
    if (!actors.size) throw new Error(`Cannot infer an actor type for ${entity}`);
    for (const action of actions) {
      if (!finite.has(action) && !open) throw new Error(`Unknown action ${entity}.${action}`);
      for (const actor of actors.values()) {
        const bound = [sample(actor), { kind: "constant" as const, value: action }];
        const checkQuery = { name: "authorize", terms: [...bound, sample(resourceType)] };
        const listQuery = { name: "authorize", terms: [...bound, resource] };
        const calls: Variant["calls"] = {};
        const compile = (
          target: Compiler,
          query: Query,
          result: "check" | "bindings",
          parameters: readonly (string | undefined)[],
          distinctLimit?: number,
        ) =>
          intern(
            target.compile(query, {
              result,
              runtimeBindings: runtimeArguments(target, query),
              distinctLimit,
            }).statements[0],
            result,
            parameters,
          );
        if (entry.operations.includes("can") || entry.operations.includes("enforce")) {
          calls.can = compile(compiler, checkQuery, "check", [
            "actorID",
            "string(action)",
            "resourceID",
          ]);
        }
        if (entry.operations.includes("enumerate"))
          calls.enumerate = compile(
            compiler,
            listQuery,
            "bindings",
            ["actorID", "string(action)"],
            0,
          );
        if (entry.operations.includes("filter"))
          calls.filter = compile(
            filter,
            { ...listQuery, name: candidateRoot },
            "bindings",
            ["actorID", "string(action)"],
            0,
          );
        for (const operation of ["sql.exists", "sql.enumerate"] as const) {
          if (!entry.operations.includes(operation)) continue;
          const kind = operation === "sql.exists" ? "exists" : "enumerate";
          const column = kind === "exists" ? outerColumn : "value";
          const fragment = sqlCompiler.compileSql({
            kind,
            column,
            position: 2,
            query: listQuery,
            options: {
              runtimeBindings: runtimeArguments(compiler, listQuery),
              physicalType: physicalType(resourceType, sources),
            },
          });
          calls[operation] = intern(fragment, operation, ["actorID", "string(action)"]);
        }
        variants.push({ actor, action, calls });
      }
    }
    return {
      name: field(entity),
      type: resourceType,
      actors: [...actors.values()],
      actions,
      operations: entry.operations,
      variants,
    };
  });

  const queries: CustomQuery[] = customSteps.map((item) => {
    const inputs = item.inputs.map((name) => ({ name, type: item.vars.get(name)! }));
    const runtimeInputs = new Map<string, string>();
    for (const name of item.dependencies) {
      if (shared.has(name)) continue;
      const parameter = `runtime${field(name)}`;
      inputs.push({ name: parameter, type: requireRuntime(name) });
      runtimeInputs.set(name, `value${field(parameter)}`);
    }
    unique(
      inputs.map(({ name }) => field(name)),
      `${item.name} input`,
    );
    const positions = item.parsed.terms.map((term) => {
      if (term.kind === "runtime")
        return runtimeInputs.get(term.name) ?? `value${field(term.name)}`;
      if (term.kind === "variable" && item.inputs.includes(term.name))
        return `value${field(term.name)}`;
    });
    const parameterizedPositions = positions.flatMap((position, index) =>
      position ? [index] : [],
    );
    const result = item.mode === "check" ? "check" : "bindings";
    const compiled = compiler.compile(item.request, {
      result,
      runtimeBindings: runtimeArguments(compiler, item.request),
      parameterizedPositions,
    });
    const outputs = compiled.output.bindings.map(({ name }) => ({
      name: field(name),
      type: item.vars.get(name)!,
    }));
    unique(
      outputs.map(({ name }) => name),
      `${item.name} output field`,
    );
    return {
      name: item.name,
      result: item.mode,
      inputs,
      outputs,
      call: intern(compiled.statements[0], result, positions, runtimeInputs),
    };
  });
  unique(
    [
      "WithTx",
      "VerifyTables",
      ...resources.map(({ name }) => name),
      ...queries.map(({ name }) => name),
    ],
    "client method",
  );
  return { config, bindings, context, sources, resources, queries, templates };
}

export function physicalType(
  type: ColumnType,
  sources: Model["sources"],
): "uuid" | "text" | "bigint" | "boolean" {
  if (type.kind === "constant" && type.valueType === "number") return "bigint";
  if (type.kind === "constant" && type.valueType === "boolean") return "boolean";
  const matches = sources.flatMap(({ terms }) =>
    terms.filter((term) =>
      type.kind === "identity"
        ? term.type.kind === "identity" && term.type.type === type.type
        : term.type.kind === "constant" && term.type.valueType === "string",
    ),
  );
  return matches.length && matches.every(({ physicalType }) => physicalType === "uuid")
    ? "uuid"
    : "text";
}

function variable(name: string, qualifier?: string): Term {
  return { kind: "variable", name, qualifier };
}

function freshName(defined: Set<string>, stem: string) {
  let name = stem;
  while ([...defined].some((signature) => signature.startsWith(name + "/"))) name += "_";
  defined.add(name + "/3");
  return name;
}

function unique(names: readonly string[], subject: string) {
  if (new Set(names).size !== names.length) throw new Error(`Duplicate Go ${subject} name`);
}
