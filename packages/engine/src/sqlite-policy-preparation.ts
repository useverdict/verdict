import type { ProgramDefinition } from "./public-contract.js";
import type { RuntimeOptions } from "./evaluation/program-types.js";
import type { PolicyPreparation } from "./query-preparation.js";
import { createPolicyPreparation } from "./query-preparation.js";
import { deriveSemanticCacheIdentity } from "./planning/goal-ir/index.js";
import { createRelationalLowering } from "./planning/relational-lowering.js";
import { withMappedContextRequest } from "./planning/relational-ir/sqlite-mapped-context.js";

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
  const preparation = createPolicyPreparation(
    definition,
    {
      deriveSemanticCacheIdentity,
      ...createRelationalLowering("B0", {
        sqlite: { inlinePolicyLiterals: options?.inlinePolicyLiterals },
        enumeration: "public-bag",
        authorizationReachability: "resource-first-v1",
        ...(options?.maintainedClosure ? { maintainedClosure: options.maintainedClosure } : {}),
      }),
      cacheMode: "both",
    },
    options,
  );
  const { stages } = preparation;
  return {
    ...preparation,
    stages: {
      ...stages,
      prepare(input) {
        return withMappedContextRequest(input.capabilities, (capabilities) =>
          stages.prepare(capabilities === input.capabilities ? input : { ...input, capabilities }),
        );
      },
      executable(semantic) {
        return withMappedContextRequest(semantic.input.capabilities, (capabilities) =>
          stages.executable(
            capabilities === semantic.input.capabilities
              ? semantic
              : { ...semantic, input: { ...semantic.input, capabilities } },
          ),
        );
      },
    },
  };
}
