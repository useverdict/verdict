import { expect, it, vi } from "vitest";
import { compileProgram, deriveSemanticCacheIdentity, specialize } from "../goal-ir/index.js";
import { createSqlPreparation, createPreparedRuntimeAsync } from "./execute.js";
import type {
  BackendCapabilities,
  RuntimeDependencies,
  SqlBackendTypes,
  Strategy,
} from "../contracts.js";
import type { SqlRuntimeInput } from "./execute.js";

type NativeBackend = SqlBackendTypes & {
  capabilities: BackendCapabilities;
  encoding: null;
  component: "text";
  columns: string;
  value: string;
};

it("reuses native SQL while rebinding values and selecting the request executor", async () => {
  const { dependencies, input, lower, specializeOnce } = nativeFixture();
  const runtime = createPreparedRuntimeAsync<NativeBackend>(
    createSqlPreparation<NativeBackend>(dependencies),
    { query: async () => [{ allowed: true }] },
  );
  const first = vi.fn(async () => [{ allowed: true }]);
  const second = vi.fn(async () => [{ allowed: false }]);
  expect(await runtime.evaluate(input("one"), { query: first })).toMatchObject({
    kind: "success",
    answer: { value: true },
  });
  expect(await runtime.evaluate(input("two"), { query: second })).toMatchObject({
    kind: "success",
    answer: { value: false },
  });
  expect(first).toHaveBeenCalledWith("SELECT $1", "one");
  expect(second).toHaveBeenCalledWith("SELECT $1", "two");
  expect(specializeOnce).toHaveBeenCalledTimes(1);
  expect(lower).toHaveBeenCalledTimes(1);
});

it("classifies backend encoding identity exceptions before execution", () => {
  const { dependencies, input } = nativeFixture();
  const cause = new Error("encoding state failed");
  const preparation = createSqlPreparation<NativeBackend>({
    ...dependencies,
    backend: {
      ...dependencies.backend,
      encodingKey() {
        throw cause;
      },
    },
  });
  expect(preparation.prepare(input("one"))).toMatchObject({
    kind: "execution-error",
    code: "runtime-dependency-failed",
    cause,
  });
});

function nativeFixture() {
  const policy = compileProgram({ rules: [], programId: "native-test" });
  const strategy: Strategy = {
    candidate: "native",
    renderer: "native-v1",
    recursion: "none",
    rewrites: [],
    applications: [],
    rejectedGuards: [],
  };
  const lower = vi.fn<RuntimeDependencies<NativeBackend>["lower"]>((plan) => ({
    kind: "ok",
    executable: {
      version: plan.version,
      sql: "SELECT $1",
      parameters: [
        {
          kind: "query-slot",
          querySlot: plan.parameters[0].id,
          type: plan.parameters[0].type,
          encodedComponent: "text",
        },
      ],
      output: { result: plan.result, bindings: [] },
      trace: null,
      strategy,
      diagnostics: [],
      decode: ({ rows }) => ({
        kind: "success",
        answer: { kind: "boolean", value: rows[0].allowed === true },
        normalization: "typed-set",
        rawMultiplicity: { kind: "unavailable", reason: "decision" },
      }),
    },
  }));
  const specializeOnce = vi.fn(specialize);
  const dependencies: Omit<RuntimeDependencies<NativeBackend>, "adapter"> = {
    compileProgram,
    specialize: specializeOnce,
    deriveSemanticCacheIdentity,
    lower,
    deriveSqlCacheIdentity: (plan, capabilities) => ({
      kind: "ok",
      identity: {
        contractVersion: plan.version,
        producerVersion: plan.producerVersion,
        programId: plan.programId,
        specialization: plan.specialization,
        candidate: strategy.candidate,
        renderer: strategy.renderer,
        recursion: strategy.recursion,
        rewrites: strategy.rewrites,
        result: plan.result,
        capabilityKey: capabilities.key,
      },
    }),
    backend: {
      prepareEncoding: () => null,
      encodingKey: () => undefined,
      encodeComponent: (term) => ({
        kind: "ok",
        value: term.kind === "identity" ? term.id : String(term.value),
      }),
    },
    cacheMode: "both",
  };
  const input = (value: string): SqlRuntimeInput<NativeBackend> => ({
    policy,
    query: { name: "member", terms: [{ kind: "identity", type: "User", id: value }] },
    result: "check",
    capabilities: { key: "native", limits: { maxParameters: 10, maxSqlBytes: 1000 } },
  });
  return { dependencies, input, lower, specializeOnce };
}
