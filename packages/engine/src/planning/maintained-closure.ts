import { stringifyValues } from "@useverdict/values";
import type { ClauseProgram, PredicateKey } from "./query-types.js";
import type { Clause } from "./clause-ir/normalize.js";
import { linearStep, strictClosure } from "./clause-ir/walk.js";
import { buildDefinitions } from "./clause-ir/definitions.js";

export type MaintainedClosureGraph = {
  readonly key: string;
  readonly descriptor: {
    readonly version: "structural-closure-graph-v1";
    readonly edge: PredicateKey;
    readonly direction: "argument-0-to-1";
    readonly filters: readonly [];
    readonly equality: "complete-tagged-term";
    readonly paths: "positive-length";
  };
};

export type MaintainedClosureConsumer = {
  readonly definition: string;
  readonly predicate: PredicateKey;
  readonly edgeDefinition: string;
  readonly graphKey: string;
  readonly clauses: readonly Clause[];
  readonly membership: "closure-or-stored-or-closure-join-stored-v1";
  readonly storedSeed: {
    readonly definition: string;
    readonly prefixPositions: readonly [0, 0];
    readonly joinPositions: readonly [1, 0];
    readonly terminalPositions: readonly [1, 1];
    readonly precedence: "stored-first";
  };
  readonly dependencies: readonly PredicateKey[];
};

export type MaintainedClosureAnalysis = {
  readonly version: "maintained-closure-v1";
  readonly graphs: readonly MaintainedClosureGraph[];
  readonly consumers: readonly MaintainedClosureConsumer[];
};

/** Identify positive-length closure consumers using their original edge signature. */
export function createMaintainedClosureAnalysis(policy: ClauseProgram): MaintainedClosureAnalysis {
  const defs = buildDefinitions({ rules: policy.rules, unrestrictedArity: true });
  const graphs = new Map<string, MaintainedClosureGraph>();
  const consumers: MaintainedClosureConsumer[] = [];
  for (const [id, def] of defs) {
    const step = linearStep(def);
    if (!step || !strictClosure(def, step)) continue;
    const edge = defs.get(step.edge)!;
    if (edge.clauses.some((c) => c.joins.length || c.tests.length || c.unbound.length)) continue;
    const predicate = { name: edge.name, arity: edge.arity };
    const descriptor: MaintainedClosureGraph["descriptor"] = {
      version: "structural-closure-graph-v1",
      edge: predicate,
      direction: "argument-0-to-1",
      filters: [],
      equality: "complete-tagged-term",
      paths: "positive-length",
    };
    const key = stringifyValues(descriptor);
    graphs.set(key, { key, descriptor });
    consumers.push({
      definition: id,
      predicate: { name: def.name, arity: def.arity },
      edgeDefinition: step.edge,
      graphKey: key,
      clauses: def.clauses,
      membership: "closure-or-stored-or-closure-join-stored-v1",
      storedSeed: {
        definition: id,
        prefixPositions: [0, 0],
        joinPositions: [1, 0],
        terminalPositions: [1, 1],
        precedence: "stored-first",
      },
      dependencies: [predicate],
    });
  }
  return { version: "maintained-closure-v1", graphs: [...graphs.values()], consumers };
}
