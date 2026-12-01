import type { Fact } from "../types.js";

export type BatchResult = {
  inserted: number;
  deleted: number;
};

export type MutationDelta = {
  readonly inserted: readonly Fact[];
  readonly deleted: readonly Fact[];
};

export type BatchMutationResult = BatchResult & { readonly delta: MutationDelta };
