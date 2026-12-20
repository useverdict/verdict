import type { TypeScriptTargetConfig } from "./config.js";
import { tsPascalName } from "./config.js";
import type { CodegenPlan, PlanLogicalType, PlanQuery, PlanResource } from "./model.js";
import { TS_FAKE_MARKER, TS_GENERATED_HEADER } from "./ts-emit.js";

function integerTsType(mode: TypeScriptTargetConfig["integer_mode"]): string {
  if (mode === "number") return "number";
  if (mode === "adaptive") return "number | bigint";
  return "bigint";
}

function tsTypeForLogical(type: PlanLogicalType, integerType: string): string {
  switch (type.kind) {
    case "identity":
      return `${tsPascalName(type.entity)}Id`;
    case "string":
      return "string";
    case "integer":
      return integerType;
    case "boolean":
      return "boolean";
    case "entity-union":
      return type.entities.map((e) => `${tsPascalName(e.entity)}Ref`).join(" | ");
  }
}

/** Emits an isolated `fake.gen.ts` test double (never re-exported from `verdict.gen.ts`). */
export function emitTypeScriptFake(plan: CodegenPlan, config: TypeScriptTargetConfig): string {
  const intType = integerTsType(config.integer_mode);
  const hasBindings = plan.bindings.length > 0;
  const hasAnyEnforce = plan.resources.some((r) => r.operations.includes("enforce"));
  const hasAnyAuthorizedIds = plan.resources.some((r) => r.operations.includes("enumerate"));
  const hasAnyFilter = plan.resources.some((r) => r.operations.includes("filter"));
  const hasAnySql = plan.resources.some(
    (r) =>
      r.operations.includes("sql.is_authorized") || r.operations.includes("sql.authorized_ids"),
  );
  const hasAnyReadQuery = plan.queries.some((q) => q.mode === "query");

  const verdictTypeImports = new Set<string>(["CallOptions", "VerdictClient"]);
  if (hasBindings) {
    verdictTypeImports.add("VerdictBindings");
    verdictTypeImports.add("VerdictRoot");
  }
  if (hasAnyEnforce) verdictTypeImports.add("EnforceOptions");
  if (hasAnyAuthorizedIds || hasAnyReadQuery) {
    verdictTypeImports.add("ReadOptions");
    if (hasAnyAuthorizedIds) verdictTypeImports.add("AuthorizedIdsResult");
    if (hasAnyReadQuery) verdictTypeImports.add("QueryReadResult");
  }
  if (hasAnyFilter) verdictTypeImports.add("FilterOptions");
  if (hasAnySql) {
    verdictTypeImports.add("SqlIsAuthorizedOptions");
    verdictTypeImports.add("SqlAuthorizedIdsOptions");
  }
  for (const entity of plan.entities) {
    const pascal = tsPascalName(entity.entity);
    verdictTypeImports.add(`${pascal}Id`);
    const isPoly =
      plan.resources.some(
        (r) => r.actors.length > 1 && r.actors.some((a) => a.entity === entity.entity),
      ) ||
      plan.queries.some((q) =>
        [...q.inputs, ...q.outputs].some(
          (p) =>
            p.type.kind === "entity-union" &&
            p.type.entities.some((e) => e.entity === entity.entity),
        ),
      );
    if (isPoly) verdictTypeImports.add(`${pascal}Ref`);
  }
  for (const res of plan.resources) {
    const pascal = tsPascalName(res.entity);
    verdictTypeImports.add(`${pascal}Action`);
    verdictTypeImports.add(`${pascal}ActorMap`);
  }
  for (const q of plan.queries) {
    if (q.mode === "query" && q.outputs.length > 1) {
      verdictTypeImports.add(`${tsPascalName(q.name)}Row`);
    }
  }

  const lines: string[] = [
    TS_GENERATED_HEADER.trimEnd(),
    TS_FAKE_MARKER.trimEnd(),
    `// Policy SHA-256: ${plan.policySha256}`,
    "",
    'import { AuthorizationDeniedError, QueryLimitExceededError } from "@useverdict/verdict/aot";',
    'import type { SqlFragment } from "@useverdict/verdict/aot";',
    `import type { ${[...verdictTypeImports].sort().join(", ")} } from "./verdict.gen.js";`,
    "",
    "export interface FakeVerdictRecord {",
    '  readonly kind: "bind" | "withTx";',
    "  readonly value: unknown;",
    "}",
    "",
  ];

  // FakeOption type
  lines.push("export type FakeOption = (state: FakeState) => void;", "");

  // FakeState internal structure
  lines.push("interface FakeState {");
  lines.push("  defaultAllow: boolean;");
  lines.push("  readonly rules: Map<string, boolean>;");
  lines.push("  readonly knownResources: Map<string, Set<string>>;");
  for (const res of plan.resources) {
    const pascal = tsPascalName(res.entity);
    const idType = `${pascal}Id`;
    const actorUnion =
      res.actors.length > 1
        ? res.actors.map((a) => `${tsPascalName(a.entity)}Ref`).join(" | ")
        : `${tsPascalName(res.actors[0].entity)}Id`;
    if (res.operations.includes("authorize") || res.operations.includes("enforce")) {
      lines.push(
        `  on${pascal}Authorize?: (actor: ${actorUnion}, action: ${pascal}Action, resource: ${idType}, options?: CallOptions) => boolean | Promise<boolean>;`,
      );
    }
    if (res.operations.includes("enforce")) {
      lines.push(
        `  on${pascal}Enforce?: (actor: ${actorUnion}, action: ${pascal}Action, resource: ${idType}, options?: EnforceOptions) => void | Promise<void>;`,
      );
    }
    if (res.operations.includes("enumerate")) {
      lines.push(
        `  on${pascal}Enumerate?: (actor: ${actorUnion}, action: ${pascal}Action, options?: ReadOptions) => readonly ${idType}[] | Promise<readonly ${idType}[]>;`,
      );
    }
    if (res.operations.includes("filter")) {
      lines.push(
        `  on${pascal}FilterIds?: (actor: ${actorUnion}, action: ${pascal}Action, ids: readonly ${idType}[], options?: FilterOptions) => readonly ${idType}[] | Promise<readonly ${idType}[]>;`,
      );
    }
    if (res.operations.includes("sql.is_authorized")) {
      lines.push(
        `  on${pascal}SqlIsAuthorized?: (actor: ${actorUnion}, action: ${pascal}Action, column: string, options?: SqlIsAuthorizedOptions) => SqlFragment;`,
      );
    }
    if (res.operations.includes("sql.authorized_ids")) {
      lines.push(
        `  on${pascal}SqlAuthorizedIds?: (actor: ${actorUnion}, action: ${pascal}Action, options?: SqlAuthorizedIdsOptions) => SqlFragment;`,
      );
    }
  }
  for (const q of plan.queries) {
    const pascal = tsPascalName(q.name);
    const params = q.inputs.map((i) => `${i.name}: ${tsTypeForLogical(i.type, intType)}`);
    if (q.mode === "check") {
      lines.push(
        `  on${pascal}?: (${[...params, "options?: CallOptions"].join(", ")}) => boolean | Promise<boolean>;`,
      );
    } else {
      const rowType =
        q.outputs.length === 1 ? tsTypeForLogical(q.outputs[0].type, intType) : `${pascal}Row`;
      lines.push(
        `  on${pascal}?: (${[...params, "options?: ReadOptions"].join(", ")}) => readonly ${rowType}[] | Promise<readonly ${rowType}[]>;`,
      );
    }
  }
  lines.push("}", "");

  // Helper key functions
  lines.push(
    "function actorKey(actor: string | { readonly type: string; readonly id: string }, defaultEntity: string): string {",
    '  return typeof actor === "string" ? `${defaultEntity}:${actor}` : `${actor.type}:${actor.id}`;',
    "}",
    "",
    "function ruleKey(resource: string, actor: string, action: string, id: string): string {",
    "  return `${resource}\\0${actor}\\0${action}\\0${id}`;",
    "}",
    "",
    "function fakeFragment(sql: string, physicalType: string, column?: string, startParameter = 1): SqlFragment {",
    "  return {",
    "    sql,",
    "    parameters: [],",
    "    parameterOrigins: [],",
    "    startParameter,",
    "    nextParameter: startParameter,",
    "    physicalType,",
    '    dialect: "postgres",',
    "    column,",
    "  };",
    "}",
    "",
  );

  // Global allowAll / denyAll options
  lines.push(
    "export function allowAll(): FakeOption {",
    "  return (state) => { state.defaultAllow = true; };",
    "}",
    "",
    "export function denyAll(): FakeOption {",
    "  return (state) => { state.defaultAllow = false; };",
    "}",
    "",
  );

  // Per-resource declarative allow<Resource> / deny<Resource> and on<Resource><Op> hooks
  for (const res of plan.resources) {
    const pascal = tsPascalName(res.entity);
    const idType = `${pascal}Id`;
    const defaultActor = res.actors[0].entity;
    const actorUnion =
      res.actors.length > 1
        ? res.actors.map((a) => `${tsPascalName(a.entity)}Ref`).join(" | ")
        : `${tsPascalName(defaultActor)}Id`;

    lines.push(
      `export function allow${pascal}<A extends ${pascal}Action>(actor: ${pascal}ActorMap[A], action: A, resource: ${idType}): FakeOption {`,
      "  return (state) => {",
      `    const ak = actorKey(actor as string | { readonly type: string; readonly id: string }, ${JSON.stringify(defaultActor)});`,
      `    state.rules.set(ruleKey(${JSON.stringify(res.entity)}, ak, action, resource), true);`,
      `    let known = state.knownResources.get(${JSON.stringify(res.entity)});`,
      `    if (!known) state.knownResources.set(${JSON.stringify(res.entity)}, (known = new Set()));`,
      "    known.add(resource);",
      "  };",
      "}",
      "",
      `export function deny${pascal}<A extends ${pascal}Action>(actor: ${pascal}ActorMap[A], action: A, resource: ${idType}): FakeOption {`,
      "  return (state) => {",
      `    const ak = actorKey(actor as string | { readonly type: string; readonly id: string }, ${JSON.stringify(defaultActor)});`,
      `    state.rules.set(ruleKey(${JSON.stringify(res.entity)}, ak, action, resource), false);`,
      "  };",
      "}",
      "",
    );

    if (res.operations.includes("authorize") || res.operations.includes("enforce")) {
      lines.push(
        `export function on${pascal}Authorize(fn: (actor: ${actorUnion}, action: ${pascal}Action, resource: ${idType}, options?: CallOptions) => boolean | Promise<boolean>): FakeOption {`,
        `  return (state) => { state.on${pascal}Authorize = fn; };`,
        "}",
        "",
      );
    }
    if (res.operations.includes("enforce")) {
      lines.push(
        `export function on${pascal}Enforce(fn: (actor: ${actorUnion}, action: ${pascal}Action, resource: ${idType}, options?: EnforceOptions) => void | Promise<void>): FakeOption {`,
        `  return (state) => { state.on${pascal}Enforce = fn; };`,
        "}",
        "",
      );
    }
    if (res.operations.includes("enumerate")) {
      lines.push(
        `export function on${pascal}Enumerate(fn: (actor: ${actorUnion}, action: ${pascal}Action, options?: ReadOptions) => readonly ${idType}[] | Promise<readonly ${idType}[]>): FakeOption {`,
        `  return (state) => { state.on${pascal}Enumerate = fn; };`,
        "}",
        "",
      );
    }
    if (res.operations.includes("filter")) {
      lines.push(
        `export function on${pascal}FilterIds(fn: (actor: ${actorUnion}, action: ${pascal}Action, ids: readonly ${idType}[], options?: FilterOptions) => readonly ${idType}[] | Promise<readonly ${idType}[]>): FakeOption {`,
        `  return (state) => { state.on${pascal}FilterIds = fn; };`,
        "}",
        "",
      );
    }
    if (res.operations.includes("sql.is_authorized")) {
      lines.push(
        `export function on${pascal}SqlIsAuthorized(fn: (actor: ${actorUnion}, action: ${pascal}Action, column: string, options?: SqlIsAuthorizedOptions) => SqlFragment): FakeOption {`,
        `  return (state) => { state.on${pascal}SqlIsAuthorized = fn; };`,
        "}",
        "",
      );
    }
    if (res.operations.includes("sql.authorized_ids")) {
      lines.push(
        `export function on${pascal}SqlAuthorizedIds(fn: (actor: ${actorUnion}, action: ${pascal}Action, options?: SqlAuthorizedIdsOptions) => SqlFragment): FakeOption {`,
        `  return (state) => { state.on${pascal}SqlAuthorizedIds = fn; };`,
        "}",
        "",
      );
    }
  }

  for (const q of plan.queries) {
    const pascal = tsPascalName(q.name);
    const params = q.inputs.map((i) => `${i.name}: ${tsTypeForLogical(i.type, intType)}`);
    if (q.mode === "check") {
      lines.push(
        `export function on${pascal}(fn: (${[...params, "options?: CallOptions"].join(", ")}) => boolean | Promise<boolean>): FakeOption {`,
        `  return (state) => { state.on${pascal} = fn; };`,
        "}",
        "",
      );
    } else {
      const rowType =
        q.outputs.length === 1 ? tsTypeForLogical(q.outputs[0].type, intType) : `${pascal}Row`;
      lines.push(
        `export function on${pascal}(fn: (${[...params, "options?: ReadOptions"].join(", ")}) => readonly ${rowType}[] | Promise<readonly ${rowType}[]>): FakeOption {`,
        `  return (state) => { state.on${pascal} = fn; };`,
        "}",
        "",
      );
    }
  }

  // FakeClient / FakeRoot type with recorded calls
  if (hasBindings) {
    lines.push(
      "export type FakeVerdictClient<Tx = unknown> = VerdictClient<Tx, SqlFragment, SqlFragment, string> & {",
      "  readonly recorded: readonly FakeVerdictRecord[];",
      "  readonly bindings: VerdictBindings;",
      "};",
      'export type FakeVerdictRoot<Tx = unknown> = Omit<VerdictRoot<Tx, SqlFragment, SqlFragment, string>, "bind" | "withTx"> & {',
      "  bind(bindings: VerdictBindings): FakeVerdictClient<Tx>;",
      "  withTx(tx: Tx): FakeVerdictRoot<Tx>;",
      "  readonly recorded: readonly FakeVerdictRecord[];",
      "};",
      "",
    );
  } else {
    lines.push(
      'export type FakeVerdictClient<Tx = unknown> = Omit<VerdictClient<Tx, SqlFragment, SqlFragment, string>, "withTx"> & {',
      "  withTx(tx: Tx): FakeVerdictClient<Tx>;",
      "  readonly recorded: readonly FakeVerdictRecord[];",
      "};",
      "",
    );
  }

  // createFakeVerdict factory
  lines.push(
    `export function createFakeVerdict<Tx = unknown>(...options: readonly FakeOption[]): ${hasBindings ? "FakeVerdictRoot<Tx>" : "FakeVerdictClient<Tx>"} {`,
    "  const state: FakeState = {",
    "    defaultAllow: false,",
    "    rules: new Map(),",
    "    knownResources: new Map(),",
    "  };",
    "  for (const opt of options) opt(state);",
    "  const recorded: FakeVerdictRecord[] = [];",
    "",
    `  const buildClient = (${hasBindings ? "bindings: VerdictBindings" : ""}): FakeVerdictClient<Tx> => {`,
    "    const client: FakeVerdictClient<Tx> = {",
    "      recorded,",
    ...(hasBindings ? ["      bindings,"] : []),
    "      withTx(tx: Tx) {",
    '        recorded.push({ kind: "withTx", value: tx });',
    `        return buildClient(${hasBindings ? "bindings" : ""});`,
    "      },",
    "      async verifyTables() {},",
  );

  for (const res of plan.resources) {
    lines.push(...emitFakeResourceBody(res, "      "));
  }
  for (const q of plan.queries) {
    lines.push(...emitFakeQueryBody(q, "      "));
  }

  lines.push("    };", "    return client;", "  };", "");

  if (hasBindings) {
    lines.push(
      "  const buildRoot = (): FakeVerdictRoot<Tx> => ({",
      "    recorded,",
      "    bind(bindings: VerdictBindings) {",
      '      recorded.push({ kind: "bind", value: bindings });',
      "      return buildClient(bindings);",
      "    },",
      "    withTx(tx: Tx) {",
      '      recorded.push({ kind: "withTx", value: tx });',
      "      return buildRoot();",
      "    },",
      "    async verifyTables() {},",
      "  });",
      "  return buildRoot();",
    );
  } else {
    lines.push("  return buildClient();");
  }
  lines.push("}", "");

  return lines.join("\n");
}

function emitFakeResourceBody(res: PlanResource, indent: string): string[] {
  const pascal = tsPascalName(res.entity);
  const idType = `${pascal}Id`;
  const defaultActor = res.actors[0].entity;
  const hasSqlExists = res.operations.includes("sql.is_authorized");
  const hasSqlEnum = res.operations.includes("sql.authorized_ids");
  const lines: string[] = [`${indent}${res.name}: {`];

  const evalDecision = (actorExpr: string, actionExpr: string, resExpr: string) =>
    `state.on${pascal}Authorize ? await state.on${pascal}Authorize(${actorExpr} as never, ${actionExpr}, ${resExpr}, options) : (state.rules.get(ruleKey(${JSON.stringify(res.entity)}, actorKey(${actorExpr} as never, ${JSON.stringify(defaultActor)}), ${actionExpr}, ${resExpr})) ?? state.defaultAllow)`;

  if (res.operations.includes("authorize")) {
    lines.push(`${indent}  async authorize(actor, action, resource, options) {`);
    lines.push(`${indent}    return ${evalDecision("actor", "action", "resource")};`);
    lines.push(`${indent}  },`);
  }

  if (res.operations.includes("enforce")) {
    lines.push(`${indent}  async enforce(actor, action, resource, options) {`);
    lines.push(`${indent}    if (state.on${pascal}Enforce) {`);
    lines.push(
      `${indent}      await state.on${pascal}Enforce(actor as never, action, resource, options);`,
    );
    lines.push(`${indent}      return;`);
    lines.push(`${indent}    }`);
    lines.push(`${indent}    const allowed = ${evalDecision("actor", "action", "resource")};`);
    lines.push(`${indent}    if (allowed) return;`);
    lines.push(
      `${indent}    const actorTerm = typeof actor === "string" ? { kind: "identity" as const, type: ${JSON.stringify(defaultActor)}, id: actor } : { kind: "identity" as const, type: (actor as { readonly type: string; readonly id: string }).type, id: (actor as { readonly type: string; readonly id: string }).id };`,
    );
    lines.push(
      `${indent}    const resourceTerm = { kind: "identity" as const, type: ${JSON.stringify(res.entity)}, id: resource };`,
    );
    lines.push(
      `${indent}    throw (typeof options?.error === "function" ? options.error(actorTerm, action, resourceTerm) : options?.error) ?? new AuthorizationDeniedError(actorTerm, action, resourceTerm);`,
    );
    lines.push(`${indent}  },`);
  }

  if (res.operations.includes("enumerate")) {
    lines.push(`${indent}  async enumerate(actor, action, options) {`);
    lines.push(`${indent}    let all: ${idType}[];`);
    lines.push(`${indent}    if (state.on${pascal}Enumerate) {`);
    lines.push(
      `${indent}      all = [...(await state.on${pascal}Enumerate(actor as never, action, options))];`,
    );
    lines.push(`${indent}    } else {`);
    lines.push(
      `${indent}      const known = [...(state.knownResources.get(${JSON.stringify(res.entity)}) ?? [])].sort() as ${idType}[];`,
    );
    lines.push(`${indent}      all = [];`);
    lines.push(`${indent}      for (const id of known) {`);
    lines.push(`${indent}        if (${evalDecision("actor", "action", "id")}) all.push(id);`);
    lines.push(`${indent}      }`);
    lines.push(`${indent}    }`);
    lines.push(`${indent}    const limit = options?.limit ?? 0;`);
    lines.push(`${indent}    const truncated = limit > 0 && all.length > limit;`);
    lines.push(
      `${indent}    if (truncated && options?.overflow !== "truncate") throw new QueryLimitExceededError(limit);`,
    );
    lines.push(`${indent}    const sliced = limit > 0 ? all.slice(0, limit) : all;`);
    lines.push(
      `${indent}    return (options?.overflow === "truncate" ? { ids: sliced, truncated } : sliced) as never;`,
    );
    lines.push(`${indent}  },`);
  }

  if (res.operations.includes("filter")) {
    lines.push(`${indent}  async filterIds(actor, action, ids, options) {`);
    lines.push(`${indent}    if (state.on${pascal}FilterIds) {`);
    lines.push(
      `${indent}      return [...(await state.on${pascal}FilterIds(actor as never, action, ids, options))];`,
    );
    lines.push(`${indent}    }`);
    lines.push(`${indent}    const out: ${idType}[] = [];`);
    lines.push(`${indent}    for (const id of ids) {`);
    lines.push(`${indent}      if (${evalDecision("actor", "action", "id")}) out.push(id);`);
    lines.push(`${indent}    }`);
    lines.push(`${indent}    return out;`);
    lines.push(`${indent}  },`);
    lines.push(`${indent}  async filter(actor, action, items, getId, options) {`);
    lines.push(`${indent}    if (items.length === 0) return [];`);
    lines.push(
      `${indent}    const allowed = new Set(await this.filterIds(actor, action, items.map(getId), options));`,
    );
    lines.push(`${indent}    return items.filter((item) => allowed.has(getId(item)));`);
    lines.push(`${indent}  },`);
  }

  if (hasSqlExists || hasSqlEnum) {
    lines.push(`${indent}  sql: {`);
    if (hasSqlExists) {
      lines.push(`${indent}    isAuthorized(actor, action, column, options) {`);
      lines.push(`${indent}      if (state.on${pascal}SqlIsAuthorized) {`);
      lines.push(
        `${indent}        return state.on${pascal}SqlIsAuthorized(actor as never, action, column, options);`,
      );
      lines.push(`${indent}      }`);
      lines.push(
        `${indent}      return fakeFragment(state.defaultAllow ? "TRUE" : "FALSE", ${JSON.stringify(res.idPhysicalType)}, undefined, options?.startParameter);`,
      );
      lines.push(`${indent}    },`);
    }
    if (hasSqlEnum) {
      lines.push(`${indent}    authorizedIds(actor, action, options) {`);
      lines.push(`${indent}      if (state.on${pascal}SqlAuthorizedIds) {`);
      lines.push(
        `${indent}        return state.on${pascal}SqlAuthorizedIds(actor as never, action, options);`,
      );
      lines.push(`${indent}      }`);
      lines.push(
        `${indent}      return fakeFragment(${JSON.stringify(`SELECT NULL::${res.idPhysicalType} AS "value" WHERE FALSE`)}, ${JSON.stringify(res.idPhysicalType)}, "value", options?.startParameter);`,
      );
      lines.push(`${indent}    },`);
    }
    lines.push(`${indent}  },`);
  }

  lines.push(`${indent}},`);
  return lines;
}

function emitFakeQueryBody(q: PlanQuery, indent: string): string[] {
  const pascal = tsPascalName(q.name);
  const params = q.inputs.map((i) => i.name);
  const lines: string[] = [];
  if (q.mode === "check") {
    lines.push(`${indent}async ${q.name}(${[...params, "options"].join(", ")}) {`);
    lines.push(
      `${indent}  if (state.on${pascal}) return state.on${pascal}(${[...params, "options"].join(", ")});`,
    );
    lines.push(`${indent}  return state.defaultAllow;`);
    lines.push(`${indent}},`);
  } else {
    lines.push(`${indent}async ${q.name}(${[...params, "options"].join(", ")}) {`);
    lines.push(
      `${indent}  const all = state.on${pascal} ? [...(await state.on${pascal}(${[...params, "options"].join(", ")}))] : [];`,
    );
    lines.push(`${indent}  const limit = options?.limit ?? 0;`);
    lines.push(`${indent}  const truncated = limit > 0 && all.length > limit;`);
    lines.push(
      `${indent}  if (truncated && options?.overflow !== "truncate") throw new QueryLimitExceededError(limit);`,
    );
    lines.push(`${indent}  const values = limit > 0 ? all.slice(0, limit) : all;`);
    lines.push(
      `${indent}  return (options?.overflow === "truncate" ? { values, truncated } : values) as never;`,
    );
    lines.push(`${indent}},`);
  }
  return lines;
}
