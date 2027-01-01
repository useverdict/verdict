import { globSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join, basename } from "node:path";
import { pathToFileURL } from "node:url";
import { createInterface } from "node:readline";
import ts from "typescript";
import type pg from "pg";
import type {
  BundleOperation,
  BundleRequest,
  GroundValue,
  SemanticBundle,
} from "@useverdict/oracle";
import { uniqueTuples } from "@useverdict/oracle";
import type { SqlFragment } from "@useverdict/verdict/aot";
import type { createNodePostgresAdapter } from "@useverdict/postgres/adapters/node-postgres";
import { canonicalizeValues, domainContains, groundValueType, toVdQualifier } from "./convert.js";
import type { TargetWorkerResponse, TargetOperationResult } from "@useverdict/conformance";
import { PostgresMappedWorker } from "./postgres-mapped.js";

type Mode = "specialized" | "shared";
type Client = {
  bind?: (bindings: Record<string, unknown>) => Client;
  [name: string]: unknown;
};
type Resource = {
  authorize(actor: unknown, action: string, id: string, options: unknown): Promise<boolean>;
  enumerate(actor: unknown, action: string, options: unknown): Promise<string[]>;
  filterIds(actor: unknown, action: string, ids: string[], options: unknown): Promise<string[]>;
  sql: {
    isAuthorized(actor: unknown, action: string, column: string, options: unknown): SqlFragment;
    authorizedIds(actor: unknown, action: string, options: unknown): SqlFragment;
  };
};
export type GeneratedClient = {
  createVerdict(adapter: ReturnType<typeof createNodePostgresAdapter>): {
    withTx(conn: pg.Client): Client;
  };
  execute(
    client: Client,
    request: Pick<BundleRequest, "contextFacts">,
    operation: BundleOperation,
    conn: pg.Client,
  ): Promise<TargetOperationResult>;
};

export async function runAotBatch(postgresUrl?: string) {
  const bundles: SemanticBundle[] = [];
  for await (const line of createInterface({ input: process.stdin, crlfDelay: Infinity })) {
    if (line.trim()) bundles.push((JSON.parse(line) as { bundle: SemanticBundle }).bundle);
  }
  const [chunk] = globSync("packages/cli/dist/generate-*.mjs");
  if (!chunk) throw new Error("Build the CLI before running AOT conformance");
  const { generate } = (await import(pathToFileURL(chunk).href)) as {
    generate(config: { configPath: string }): Promise<void>;
  };
  const worker = new PostgresMappedWorker({ postgresUrl });
  const modes: Mode[] = ["specialized", "shared"];
  const results = modes.map((mode) => ({ mode, responses: [] as TargetWorkerResponse[] }));
  const directory = mkdtempSync("test/conformance-worker/dist/aot-");
  try {
    for (const [index, bundle] of bundles.entries()) {
      for (const { mode, responses } of results) {
        const id = bundle.seed;
        try {
          const path = join(directory, `${index}-${mode}`);
          const configPath = path + ".json";
          const policy = path + ".vd";
          writeFileSync(policy, bundle.renderedPolicyVd);
          const config = configuration(bundle, mode);
          writeFileSync(
            configPath,
            JSON.stringify({
              version: 1,
              policy: basename(policy),
              typescript: { ...config, out: basename(path) },
            }),
          );
          await generate({ configPath });
          for (const file of ["templates.gen", "verdict.gen"]) {
            const source = readFileSync(join(path, file + ".ts"), "utf8");
            const code = ts.transpileModule(source, {
              compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
            }).outputText;
            writeFileSync(join(path, file + ".js"), code);
          }
          const sdk = (await import(
            pathToFileURL(join(path, "verdict.gen.js")).href
          )) as GeneratedClient;
          const requests = await worker.evaluate(bundle, {
            createVerdict: sdk.createVerdict,
            execute: async (client, request, op, conn) => {
              try {
                return await execute(bundle, client, request, op, conn);
              } catch (error) {
                if (
                  error instanceof TypeError &&
                  error.message.startsWith("Unsupported authorization variant for ")
                )
                  return { kind: "unsupported", reason: "aot-variant-unsupported" };
                throw error;
              }
            },
          });
          responses.push({ id, ok: true, requests });
        } catch (error) {
          const message = String(error)
            .replaceAll(pathToFileURL(directory).pathname + "/", "")
            .replaceAll(/\d+-(?:shared|specialized)\.vd: /g, "");
          responses.push({ id, ok: false, error: { code: "EVALUATION_ERROR", message } });
        }
      }
    }
  } finally {
    rmSync(directory, { recursive: true, force: true });
    await worker.close();
  }
  process.stdout.write(JSON.stringify(results) + "\n");
}

function hasGlobal(body: NonNullable<SemanticBundle["rules"]["allows"][number]["body"]>): boolean {
  if ("items" in body) return body.items.some(hasGlobal);
  const terms = body.kind === "cmp" ? [body.left, body.right] : body.terms;
  return terms.some((term) => term.kind === "global");
}

function configuration(bundle: SemanticBundle, mode: Mode) {
  const operations = bundle.requests.flatMap((r) => r.operations);
  const resources = new Set(
    operations.flatMap((op) => {
      if (op.kind === "enumerate" || op.kind === "sql.enumerate") return [op.resourceType];
      if (op.kind === "authorize") return [groundValueType(op.resource)];
      if (op.kind === "filter") return op.candidates.map(groundValueType);
      if (op.kind === "sql.exists") return op.candidateDomain.map(groundValueType);
      return [];
    }),
  );
  const allowedTypes = new Set(
    bundle.rules.allows.flatMap((rule) => {
      const term = rule.head.terms[2];
      return term?.kind === "var" && term.typeName ? [term.typeName] : [];
    }),
  );
  if (allowedTypes.size)
    for (const type of resources) if (!allowedTypes.has(type)) resources.delete(type);
  // Open action domains (e.g. runtime action bindings) require explicit
  // actions in the generation config. Use the workload's requested domain.
  const requestedActions = [
    ...new Set(operations.flatMap((op) => ("action" in op ? [op.action] : []))),
  ];
  const open = bundle.rules.allows.some(
    (rule) => rule.head.terms[1]?.kind === "var" && rule.body && hasGlobal(rule.body),
  );
  const authorize = Object.fromEntries(
    [...resources].map((type) => [
      type,
      {
        actions: open ? requestedActions : "*",
        operations: ["authorize", "filter", "enumerate", "sql.is_authorized", "sql.authorized_ids"],
      },
    ]),
  );
  const queries = operations.flatMap((op, i) => {
    if (op.kind !== "query") return [];
    const inputs: string[] = [];
    const terms = op.args.map((arg, j) => {
      if ("free" in arg) return arg.free + (arg.typeName ? ": " + toVdQualifier(arg.typeName) : "");
      // The workload specifies the string domain at generation time. Keep
      // these literals visible to specialization of recursive rule heads.
      if (arg.bound.kind === "string") return JSON.stringify(arg.bound.value);
      const name = "input" + j;
      inputs.push(name);
      return name + ": " + toVdQualifier(groundValueType(arg.bound));
    });
    return [
      {
        name: "query" + i,
        query: `${op.predicate}(${terms.join(", ")})`,
        inputs,
        mode: op.args.every((arg) => "bound" in arg) ? "check" : "query",
      },
    ];
  });
  return { authorize, queries, use_search_path: true, sql_variants: mode };
}

function raw(value: GroundValue) {
  if (value.kind === "identity") return value.id;
  if (value.kind === "int") return BigInt(value.value);
  if (value.kind === "timestamptz") throw new Error("Unsupported timestamp");
  return value.value;
}

function camel(name: string) {
  return name
    .replace(/_([a-z0-9])/g, (_, letter: string) => letter.toUpperCase())
    .replace(/^./, (letter) => letter.toLowerCase());
}

async function execute(
  bundle: SemanticBundle,
  client: Client,
  request: Pick<BundleRequest, "contextFacts">,
  op: BundleOperation,
  conn: pg.Client,
): Promise<TargetOperationResult> {
  const options: Record<string, unknown[]> = {};
  for (const fact of request.contextFacts) {
    const terms = fact.terms.map(raw);
    (options[camel(fact.predicate)] ??= []).push(terms.length === 1 ? terms[0] : terms);
  }
  if (op.kind === "prove") return { kind: "unsupported", reason: "prove-unsupported" };
  if (op.kind === "query") {
    const index = bundle.requests.flatMap((r) => r.operations).indexOf(op);
    const method = client["query" + index] as (...args: unknown[]) => Promise<unknown>;
    const inputs = op.args.flatMap((arg) =>
      "bound" in arg && arg.bound.kind !== "string" ? [raw(arg.bound)] : [],
    );
    const free = [...new Set(op.args.flatMap((arg) => ("free" in arg ? [arg.free] : [])))];
    const rows = await method(...inputs, options);
    if (!free.length) return { kind: "tuples", tuples: rows ? [[]] : [] };
    const types = bundle.declarations.predicates.find((p) => p.name === op.predicate)!.argTypes;
    const tuples = (rows as unknown[]).map((row) =>
      free.map((name) => {
        const value = free.length === 1 ? row : (row as Record<string, unknown>)[camel(name)];
        const type = types[op.args.findIndex((arg) => "free" in arg && arg.free === name)]!;
        if (type === "int") return { kind: "int" as const, value: String(value) };
        if (type === "string") return { kind: "string" as const, value: String(value) };
        if (type === "bool") return { kind: "bool" as const, value: Boolean(value) };
        return { kind: "identity" as const, entityType: type, id: String(value) };
      }),
    );
    return { kind: "tuples", tuples: uniqueTuples(tuples) };
  }
  const resourceFor = (type: string) => client[camel(type)] as Resource | undefined;
  const value = (type: string, id: string): GroundValue => ({
    kind: "identity",
    entityType: type,
    id,
  });
  // The generated resource surface is finite. A type outside that domain
  // has an empty authorization relation, even when it appears in a batch.
  const unavailable = { kind: "values" as const, values: [] };
  const actor =
    bundle.declarations.entities.filter((type) =>
      bundle.rules.allows.some(
        (rule) => rule.head.terms[0]?.kind === "var" && rule.head.terms[0].typeName === type,
      ),
    ).length > 1
      ? { type: groundValueType(op.actor), id: raw(op.actor) }
      : raw(op.actor);

  const action = op.action;
  if (op.kind === "filter") {
    const allowed = new Map<string, Set<string>>();
    for (const type of new Set(op.candidates.map(groundValueType))) {
      const resource = resourceFor(type);
      if (!resource) continue;
      const ids = op.candidates
        .filter((v) => groundValueType(v) === type)
        .map((v) => String(raw(v)));
      allowed.set(type, new Set(await resource.filterIds(actor, action, ids, options)));
    }
    if (!allowed.size) return unavailable;
    return {
      kind: "values",
      values: op.candidates.filter((v) => allowed.get(groundValueType(v))?.has(String(raw(v)))),
    };
  }
  if (op.kind === "sql.exists") {
    if (op.pairs) return { kind: "unsupported", reason: "paired-exists-unsupported" };
    const matched: GroundValue[] = [];
    let executed = false;
    for (const type of new Set(op.candidateDomain.map(groundValueType))) {
      const resource = resourceFor(type);
      if (!resource) continue;
      const fragment = resource.sql.isAuthorized(actor, action, "c.id", {
        ...options,
        correlated: op.correlated,
        startParameter: 2,
      });
      // The generated client can resolve an absent action at dispatch time.
      // A constant false fragment has no candidate rows to read.
      executed = true;
      if (fragment.sql === "FALSE" && fragment.parameters.length === 0) continue;
      const ids = canonicalizeValues(
        op.candidateDomain.filter((v) => groundValueType(v) === type),
      ).map(raw);
      const sql = `SELECT c.id FROM unnest($1::${fragment.physicalType}[]) AS c(id) WHERE ${fragment.sql}`;
      const rows = await conn.query(sql, [ids, ...fragment.parameters]);
      matched.push(...rows.rows.map((row) => value(type, row.id)));
    }
    return executed ? { kind: "values", values: canonicalizeValues(matched) } : unavailable;
  }
  const type = op.kind === "authorize" ? groundValueType(op.resource) : op.resourceType;
  const resource = resourceFor(type);
  if (!resource) return op.kind === "authorize" ? { kind: "boolean", value: false } : unavailable;
  switch (op.kind) {
    case "authorize":
      return {
        kind: "boolean",
        value: await resource.authorize(actor, action, String(raw(op.resource)), options),
      };
    case "enumerate":
      return {
        kind: "values",
        values: canonicalizeValues(
          (await resource.enumerate(actor, action, options)).map((id) => value(type, id)),
        ),
      };
    case "sql.enumerate": {
      const fragment = resource.sql.authorizedIds(actor, action, options);
      if (
        fragment.parameters.length === 0 &&
        /^SELECT NULL::[a-z0-9]+ AS "?value"? WHERE FALSE$/i.test(fragment.sql)
      )
        return unavailable;
      const result = await conn.query(fragment.sql, [...fragment.parameters]);
      return {
        kind: "values",
        values: canonicalizeValues(
          result.rows
            .map((row) => value(type, row[fragment.column!]))
            .filter((v) => domainContains(op.candidateDomain, v)),
        ),
      };
    }
  }
}
