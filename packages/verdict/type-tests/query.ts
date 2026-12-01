import { createClient } from "../src/index.js";
import type {
  BindingsResult,
  Query,
  TruncatedQueryResult,
  ResultOverflowMode,
} from "../src/index.js";
import type {
  Backend,
  ProgramRuntime,
  RuntimeOptions,
  SqliteProgramEvaluationAsync,
} from "@useverdict/engine";

/** Query flags select completeness metadata without losing native evaluation mode. */
function queryTypes(
  sync: Backend<ProgramRuntime, unknown, RuntimeOptions, "read-only">,
  async: Backend<SqliteProgramEvaluationAsync, unknown, RuntimeOptions, "read-only">,
  overflow: ResultOverflowMode,
) {
  const client = createClient({ profile: "general", program: "", backend: sync });
  const query: Query = { name: "data", terms: [{ kind: "variable", name: "value" }] };
  const ordinary: BindingsResult = client.query(query);
  const bounded: BindingsResult = client.query(query, { limit: 10, overflow: "throw" });
  const sample: TruncatedQueryResult = client.query(query, { limit: 10, overflow: "truncate" });
  const dynamic: BindingsResult | TruncatedQueryResult = client.query(query, {
    limit: 10,
    overflow,
  });
  const optional: BindingsResult | TruncatedQueryResult = client.query(query, {
    limit: 10,
    overflow: overflow === "truncate" ? "truncate" : undefined,
  });
  // @ts-expect-error The boolean truncate option has been removed.
  client.query(query, { limit: 10, truncate: true });
  // @ts-expect-error raw engine row limits are not a client option
  client.query(query, { distinctLimit: 10 });
  // @ts-expect-error metadata results are not raw arrays
  const wrong: BindingsResult = client.query(query, { limit: 10, overflow: "truncate" });
  const asynchronous = createClient({
    profile: "authorization",
    program: "",
    backend: async,
  });
  const awaited: Promise<TruncatedQueryResult> = asynchronous.query(query, {
    limit: 10,
    overflow: "truncate",
  });
  const awaitedOrdinary: Promise<BindingsResult> = asynchronous.query(query);
  void [ordinary, bounded, sample, dynamic, optional, wrong, awaited, awaitedOrdinary];
}
void queryTypes;
