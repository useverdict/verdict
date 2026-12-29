import type { ProgramNode, VerifyStatement } from "@useverdict/language";
import { Lowering, type LoweringOptions } from "./lowering.js";
import type { SmtSolver } from "./solver.js";

/** Check active assumptions without refuting an assertion or extracting a witness. */
export async function checkAssumptions(
  program: ProgramNode,
  solver: SmtSolver,
  local: VerifyStatement[] = [],
  bound = 8,
  options: LoweringOptions = {},
): Promise<{ status: "fail" | "unknown"; error: string; recursionBound?: number } | undefined> {
  if (!program.assumptions?.length && !local.length) return;
  try {
    const lowering = new Lowering(program, bound, options);
    const result = await solver.solve(lowering.build(local), undefined, false);
    if (result.status === "sat") return;
    if (result.status === "unsat" && lowering.recursive)
      return {
        status: "unknown",
        recursionBound: bound,
        error: `The assumptions could not be satisfied within recursion depth ${bound}. A deeper search may find a valid fact state.`,
      };
    if (result.status === "unsat")
      return {
        status: "fail",
        error:
          "The assumptions are contradictory. No valid fact state satisfies all active assumptions.",
      };
    return {
      status: "unknown",
      error: "The solver could not determine whether the assumptions are consistent.",
    };
  } catch (error) {
    return { status: "unknown", error: "Could not check assumptions: " + String(error) };
  }
}
