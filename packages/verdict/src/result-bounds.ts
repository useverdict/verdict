/** Select completeness metadata for a bounded result or require a complete result. */
export type ResultOverflowMode = "truncate" | "throw";
/** Results are uncapped by default; a positive limit uses SQL LIMIT semantics unless overflow overrides it. */
export type ResultBoundOptions = {
  readonly limit?: number;
  readonly overflow?: ResultOverflowMode;
};

/** Capture and validate query/enumeration bounds before evaluation.
 * @param options Per-call result limit and overflow treatment.
 * @returns Stable flags with room for an overflow sentinel; non-positive limits are disabled.
 */
export function captureResultBounds(options?: ResultBoundOptions): {
  limit: number;
  overflow?: ResultOverflowMode;
} {
  const limit = options?.limit === undefined ? 0 : options.limit;
  const overflow = options?.overflow;
  if (!Number.isSafeInteger(limit) || limit >= Number.MAX_SAFE_INTEGER)
    throw new TypeError("limit must be a safe integer below Number.MAX_SAFE_INTEGER");
  if (overflow !== undefined && overflow !== "truncate" && overflow !== "throw")
    throw new TypeError('overflow must be "truncate" or "throw"');
  if (overflow !== undefined && limit < 1)
    throw new TypeError("overflow requires an enabled limit");
  return { limit, overflow };
}
