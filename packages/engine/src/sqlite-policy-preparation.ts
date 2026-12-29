import type { ProgramDefinition } from "./public-contract.js";
import type { RuntimeOptions } from "./evaluation/program-types.js";
import type { PolicyPreparation } from "./query-preparation.js";
import { createPolicyPreparation } from "./query-preparation.js";
import { deriveSemanticCacheIdentity } from "./planning/query.js";
import { createSqliteLowering } from "./planning/sqlite-lowering.js";

/**
 * Assemble SQLite preparation independently of connections and operation leases.
 * @param definition Complete captured policy input.
 * @param options Retention and optional production maintained-closure configuration.
 * @returns Policy-scoped production preparation used by live evaluators and inspection.
 */
export function createSqlitePolicyPreparation(
  definition: ProgramDefinition,
  options?: RuntimeOptions,
): PolicyPreparation {
  return createPolicyPreparation(
    definition,
    {
      deriveSemanticCacheIdentity,
      ...createSqliteLowering(definition),
      cacheMode: "both",
    },
    options,
  );
}
