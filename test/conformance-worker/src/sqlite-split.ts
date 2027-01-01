import { Statements } from "./telemetry.js";
import { output, proofResult } from "./protocol.js";
import type { TargetRequestResult, TargetOperationResult } from "@useverdict/conformance";
import { createSqliteEngine } from "@useverdict/engine";
import { NodeSqliteAdapter } from "@useverdict/engine/sqlite";
import type { GroundTerm } from "@useverdict/engine";
import type { BundleOperation, GroundValue, SemanticBundle } from "@useverdict/oracle";
import { createClient } from "@useverdict/verdict";
import { isLevel1SupportedByTs } from "./capabilities.js";
import {
  bindingsToTuples,
  buildEngineQuery,
  buildEvaluationOptions,
  canonicalizeValues,
  domainContains,
  groundFactToEngineFact,
  groundValueToTerm,
  groundValueType,
  termToGroundValue,
  toVdQualifier,
} from "./convert.js";

/**
 * `@useverdict/engine`'s writable split-table SQLite fact store (`SqliteSplitFactStore`) does not
 * expose `client.sql` SQL fragment composition (which exists only on read-only mapped SQL backends
 * such as `@useverdict/postgres` and `@useverdict/sqlite`). On `sqlite-split`, `sql.exists` and
 * `sql.enumerate` are therefore evaluated through the same compiled split-store client (`filter`
 * and `enumerate` intersected with `candidateDomain`), while `postgres-1to1` compiles and executes
 * real `client.sql.isAuthorized` and `client.sql.authorizedIds` SQL fragments against PostgreSQL.
 */
export const SQLITE_SPLIT_SQL_COMPOSITION_NOTE =
  "SqliteSplitFactStore lacks client.sql composition; sql.exists/sql.enumerate evaluate via the compiled split-store client over candidateDomain (real client.sql.* runs on postgres-1to1).";

/**
 * Evaluate a Level 1 (`level === "deductive"`) SemanticBundle using `@useverdict/engine`
 * `createSqliteEngine({ adapter: new NodeSqliteAdapter(), layout: "split" })` and `@useverdict/verdict`
 * `createClient`.
 *
 * Reuses ONE compiled client/program evaluator across `bundle.requests[0..m]` to exercise
 * cold-to-hot cache rebinding across varying `runtimeBindings` and `contextFacts`.
 */
export function evaluateWithSqliteSplit(bundle: SemanticBundle): TargetRequestResult[] {
  const support = isLevel1SupportedByTs(bundle, "sqlite-split");
  if (!support.supported) {
    throw new Error(`Unsupported Level 1 bundle for sqlite-split: ${support.reason}`);
  }

  const adapter = new NodeSqliteAdapter(":memory:");
  const statements = new Statements();
  const query = adapter.query.bind(adapter);
  adapter.query = (sql, ...params) => {
    if (
      /^\s*(SELECT|WITH)\b/i.test(sql) &&
      !/sqlite_version\(|sqlite_master|WITH RECURSIVE r\(x\)/i.test(sql)
    )
      statements.record(sql, params);
    return query(sql, ...params);
  };
  try {
    const engine = createSqliteEngine({ adapter, layout: "split" });

    if (bundle.groundFacts.length > 0) {
      engine.store.batch(bundle.groundFacts.map(groundFactToEngineFact), []);
    }

    const client = createClient({
      // Deductive bundles use the split store even when the policy names a dialect.
      program: bundle.renderedPolicyVd.replace(/^@database\("(?:postgres|sqlite)"\)\s*/u, ""),
      profile: "authorization",
      backend: engine.backend,
    });

    statements.reset();
    return bundle.requests.map((request) => {
      const evalOpts = buildEvaluationOptions(request);
      return {
        id: request.id,
        operations: request.operations.map((operation) =>
          output(
            operation.id,
            evaluateOperation(client, operation, evalOpts),
            statements.sqlite(query),
          ),
        ),
      };
    });
  } finally {
    adapter.close();
  }
}

type SqliteSplitClient = ReturnType<
  typeof createClient<
    ReturnType<ReturnType<typeof createSqliteEngine<NodeSqliteAdapter>>["createProgram"]>,
    ReturnType<typeof createSqliteEngine<NodeSqliteAdapter>>["store"],
    Parameters<ReturnType<typeof createSqliteEngine<NodeSqliteAdapter>>["createProgram"]>[1],
    "writable",
    "authorization"
  >
>;

function evaluateOperation(
  client: SqliteSplitClient,
  operation: BundleOperation,
  evalOpts: ReturnType<typeof buildEvaluationOptions>,
): TargetOperationResult {
  switch (operation.kind) {
    case "prove":
      return proofResult(
        client.prove(
          { name: operation.predicate, terms: operation.terms.map(groundValueToTerm) },
          evalOpts,
        ),
      );
    case "authorize": {
      const value = client.authorize(
        groundValueToTerm(operation.actor),
        operation.action,
        groundValueToTerm(operation.resource),
        evalOpts,
      );
      return { kind: "boolean", value };
    }

    case "enumerate": {
      const values = client.enumerate(
        groundValueToTerm(operation.actor),
        operation.action,
        { type: toVdQualifier(operation.resourceType) },
        evalOpts,
      );
      return {
        kind: "values",
        values: canonicalizeValues([...values].map(termToGroundValue)),
      };
    }

    case "filter": {
      const candidates = operation.candidates.map(groundValueToTerm);
      const allowed = client.filter(
        groundValueToTerm(operation.actor),
        operation.action,
        candidates,
        evalOpts,
      );
      return {
        kind: "values",
        values: allowed.map(termToGroundValue),
      };
    }

    case "sql.exists": {
      if (operation.pairs) return { kind: "unsupported", reason: "paired-exists-unsupported" };
      // SqliteSplitFactStore does not expose client.sql; evaluate over unique candidateDomain
      // using the same compiled split-store client.
      const uniqueCandidates = canonicalizeValues(operation.candidateDomain);
      const allowed = client.filter(
        groundValueToTerm(operation.actor),
        operation.action,
        uniqueCandidates.map(groundValueToTerm),
        evalOpts,
      );
      return {
        kind: "values",
        values: canonicalizeValues(allowed.map(termToGroundValue)),
      };
    }

    case "sql.enumerate": {
      // Intersect compiled split-store enumeration with candidateDomain for resourceType.
      const enumerated = client.enumerate(
        groundValueToTerm(operation.actor),
        operation.action,
        { type: toVdQualifier(operation.resourceType) },
        evalOpts,
      );
      const domainForType = operation.candidateDomain.filter(
        (candidate) => groundValueType(candidate) === operation.resourceType,
      );
      const matched: GroundValue[] = [];
      for (const term of enumerated) {
        const value = termToGroundValue(term as GroundTerm);
        if (domainContains(domainForType, value)) matched.push(value);
      }
      return {
        kind: "values",
        values: canonicalizeValues(matched),
      };
    }

    case "query": {
      const { query, freeVarNames } = buildEngineQuery(operation);
      const rows = client.query(query, evalOpts);
      return {
        kind: "tuples",
        tuples: bindingsToTuples(rows, freeVarNames),
      };
    }
  }
}
