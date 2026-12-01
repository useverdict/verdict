import { createClient, wildcard } from "../src/index.js";
import type {
  EnumerationResult,
  GroundTerm,
  EnforceErrorOption,
  ResultOverflowMode,
} from "../src/index.js";
import type {
  Backend,
  ProgramRuntime,
  RuntimeOptions,
  SqliteProgramEvaluationAsync,
} from "@useverdict/engine";

/** Exactly one placeholder selects a projection; truncation and execution mode select return shape. */
function enumerationTypes(
  sync: Backend<ProgramRuntime, unknown, RuntimeOptions, "read-only">,
  async: Backend<SqliteProgramEvaluationAsync, unknown, RuntimeOptions, "read-only">,
  overflow: ResultOverflowMode,
) {
  const actor = { kind: "identity" as const, type: "User", id: "a" };
  const resource = { kind: "identity" as const, type: "Document", id: "d" };
  const client = createClient({ profile: "authorization", program: "", backend: sync });
  const complete: Set<GroundTerm> = client.enumerate(actor, "read", wildcard("Document"), {
    limit: 10,
  });
  const denial: EnforceErrorOption = new Error("Denied");
  client.enforce(actor, "read", resource, { error: denial });
  const explicit: Set<GroundTerm> = client.enumerate(actor, "read", null, {
    limit: 10,
    overflow: "throw",
  });
  const actors: Set<GroundTerm> = client.enumerate(wildcard("User"), "read", resource);
  const actions: Set<GroundTerm> = client.enumerate(actor, wildcard(), resource);
  const constants: Set<GroundTerm> = client.enumerate(
    actor,
    { type: "string" },
    { kind: "constant", value: "global" },
  );
  const partial: EnumerationResult = client.enumerate(null, "read", resource, {
    limit: 10,
    overflow: "truncate",
  });
  const variable: Set<GroundTerm> | EnumerationResult = client.enumerate(actor, "read", null, {
    limit: 10,
    overflow,
  });
  const optional: Set<GroundTerm> | EnumerationResult = client.enumerate(actor, "read", null, {
    limit: 10,
    overflow: overflow === "truncate" ? "truncate" : undefined,
  });
  // @ts-expect-error truncation returns metadata instead of a bare set
  const wrong: Set<GroundTerm> = client.enumerate(actor, "read", null, {
    limit: 10,
    overflow: "truncate",
  });
  // @ts-expect-error The boolean truncate option has been removed.
  client.enumerate(actor, "read", null, { limit: 10, truncate: true });
  // @ts-expect-error exactly one argument must be unbound; an identity is not a typed placeholder
  client.enumerate(actor, "read", resource);
  // @ts-expect-error two unbound arguments are not supported
  client.enumerate(null, "read", { type: "Document" });
  // @ts-expect-error a type constraint belongs in the unbound argument, not a raw string
  client.enumerate(actor, "read", "Document");
  // @ts-expect-error a partial identity must not be mistaken for a placeholder
  client.enumerate({ type: "User", id: "a" }, "read", resource);
  // @ts-expect-error a bound action remains a string
  client.enumerate(actor, { kind: "constant", value: "read" }, null);
  // @ts-expect-error the previous error factory name is removed
  client.enforce(actor, "read", resource, { onDeny: () => new Error() });
  const asynchronous = createClient({
    profile: "authorization",
    program: "",
    backend: async,
  });
  const awaited: Promise<EnumerationResult> = asynchronous.enumerate(
    actor,
    { type: "string" },
    resource,
    { limit: 10, overflow: "truncate" },
  );
  const awaitedComplete: Promise<Set<GroundTerm>> = asynchronous.enumerate(null, "read", resource);
  void [
    complete,
    explicit,
    actors,
    actions,
    constants,
    partial,
    variable,
    optional,
    wrong,
    awaited,
    awaitedComplete,
  ];
}
void enumerationTypes;
