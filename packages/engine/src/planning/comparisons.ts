const comparisons = new Set(["eq", "neq", "gt", "gte", "lt", "lte"]);

/** Returns whether the name denotes an engine comparison instead of a rule predicate. */
export function isComparisonPredicate(name: string): boolean {
  return comparisons.has(name);
}
