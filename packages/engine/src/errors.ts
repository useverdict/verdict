import type { Failure } from "./planning/experiments/contracts.js";

/** Stable failure categories shared by default and independently composed engines. */
export type EngineErrorCategory =
  | "invalid_input"
  | "unsupported_evaluation"
  | "evaluation_budget_exhausted"
  | "execution_failed";

export type EngineErrorOptions = {
  /** Composition-specific diagnostic code; transports use category instead. */
  code?: string;
  diagnostics?: Failure["diagnostics"];
  cause?: unknown;
};

const kinds = {
  invalid_input: "invalid",
  unsupported_evaluation: "unsupported",
  evaluation_budget_exhausted: "incomplete",
  execution_failed: "execution-error",
} as const;

/** Known evaluation failure. Messages for non-execution failures are suitable for API callers. */
export class EngineError extends Error implements Failure {
  readonly kind: Failure["kind"];
  readonly code: string;
  readonly reason: string;
  readonly diagnostics: Failure["diagnostics"];

  constructor(
    readonly category: EngineErrorCategory,
    message: string,
    options: EngineErrorOptions = {},
  ) {
    super(message, { cause: options.cause });
    this.name = "EngineError";
    this.kind = kinds[category];
    this.code = options.code ?? category;
    this.reason = message;
    this.diagnostics = options.diagnostics ?? [];
  }

  /** Convert a component failure without discarding diagnostic codes or causes. */
  static fromFailure(failure: Failure): EngineError {
    const category = {
      invalid: "invalid_input",
      unsupported: "unsupported_evaluation",
      incomplete: "evaluation_budget_exhausted",
      "execution-error": "execution_failed",
    } as const;
    return new EngineError(category[failure.kind], failure.reason, failure);
  }
}
