import type { ProgramDefinition } from "./public-contract.js";
import type { RuntimeOptions } from "./evaluation/program-types.js";

/** Application-visible support guarantees, independent of physical storage metadata. */
export type BackendCapabilities = {
  readonly execution: "sync" | "async";
  readonly facts: "read-only" | "writable";
  readonly transactions: "connection-only" | "caller-owned";
};

/** Storage-specific factory owning compilation state for each captured program. */
export interface Evaluator<Program, Options = RuntimeOptions> {
  /** Creates a program container retaining all supplied rules without writing static facts. */
  createProgram(definition: ProgramDefinition, options?: Options): Program;
}

/** Application-visible distinction between managed stores and read-only sources. */
export type BackendAccess = "writable" | "read-only";

type StorageAccess<Storage, Access extends BackendAccess> = Access extends "writable"
  ? { readonly store: Storage }
  : { readonly source: Storage };

/** Matching evaluation and storage components assembled with their execution bindings. */
export type Backend<
  Program,
  Storage,
  Options = RuntimeOptions,
  Access extends BackendAccess = "writable",
> = {
  readonly evaluator: Evaluator<Program, Options>;
  readonly capabilities: BackendCapabilities & { readonly facts: Access };
} & StorageAccess<Storage, Access>;

/** Configured application boundary; stored facts remain live across program evaluator calls. */
export type Engine<
  Program,
  Storage,
  Options = RuntimeOptions,
  Access extends BackendAccess = "writable",
> = {
  readonly backend: Backend<Program, Storage, Options, Access>;
  readonly capabilities: BackendCapabilities & { readonly facts: Access };
  /** Captures every rule and program caches; does not replace stored static facts. */
  createProgram(definition: ProgramDefinition, options?: Options): Program;
} & StorageAccess<Storage, Access>;

/**
 * Constructs an engine from components already matched by a backend factory.
 * @param backend Matching evaluation, source/store, and execution bindings.
 * @returns An engine exposing only its backend's supported storage access.
 */
export function createEngine<Program, Storage, Options = RuntimeOptions>(
  backend: Backend<Program, Storage, Options, "writable">,
): Engine<Program, Storage, Options, "writable">;
export function createEngine<Program, Storage, Options = RuntimeOptions>(
  backend: Backend<Program, Storage, Options, "read-only">,
): Engine<Program, Storage, Options, "read-only">;
export function createEngine<
  Program,
  Storage,
  Options = RuntimeOptions,
  Access extends BackendAccess = "writable",
>(backend: Backend<Program, Storage, Options, Access>): Engine<Program, Storage, Options, Access> {
  const storage =
    backend.capabilities.facts === "writable"
      ? { store: (backend as Backend<Program, Storage, Options, "writable">).store }
      : { source: (backend as Backend<Program, Storage, Options, "read-only">).source };
  return Object.freeze({
    backend,
    ...storage,
    capabilities: backend.capabilities,
    createProgram: (definition: ProgramDefinition, options?: Options) =>
      backend.evaluator.createProgram(definition, options),
  }) as unknown as Engine<Program, Storage, Options, Access>;
}
