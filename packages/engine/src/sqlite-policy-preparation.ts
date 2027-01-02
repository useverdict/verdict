import type { ProgramDefinition } from "./public-contract.js";
import type { RuntimeOptions } from "./evaluation/program-types.js";
import type { ProgramPreparation } from "./query-preparation.js";
import { createProgramPreparation } from "./query-preparation.js";
import { deriveSemanticCacheIdentity } from "./planning/query.js";
import { createSqliteLowering } from "./planning/sqlite-lowering.js";

/**
 * Assemble SQLite preparation independently of connections and operation leases.
 * @param definition Complete captured policy input.
 * @param options Preparation cache options.
 * @returns Policy-scoped production preparation used by live evaluators and inspection.
 */
export function createSqliteProgramPreparation(
  definition: ProgramDefinition,
  options?: RuntimeOptions,
): ProgramPreparation {
  return createProgramPreparation(
    definition,
    {
      deriveSemanticCacheIdentity,
      ...createSqliteLowering(definition),
      cacheMode: "both",
    },
    options,
  );
}

/** @deprecated Use createSqliteProgramPreparation instead. */
export const createSqlitePolicyPreparation: typeof createSqliteProgramPreparation =
  createSqliteProgramPreparation;
