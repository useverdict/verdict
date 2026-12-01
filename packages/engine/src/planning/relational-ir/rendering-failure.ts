/** A classified relational rendering failure, independent of the SQL dialect. */
export class RelationalFailure extends Error {
  constructor(
    readonly kind: "invalid" | "unsupported",
    readonly code: string,
    reason: string,
  ) {
    super(reason);
  }
}
