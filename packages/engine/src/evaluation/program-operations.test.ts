import { EngineError } from "../errors.js";
import { describe, expect, it, vi } from "vitest";
import { compileProgram } from "../planning/goal-ir/index.js";
import type { DecisionInput } from "../planning/experiments/result-paths.js";
import type { Failure, StoreCapabilities } from "../planning/experiments/contracts.js";
import {
  captureBoundQuery,
  captureBoundQueryAsync,
  captureEvaluationInput,
  proveProgramQuery,
  proveProgramQueryAsync,
  type ProgramOperationContext,
} from "./program-operations.js";

const query = { name: "p", terms: [] };
const failures: Failure[] = [
  {
    kind: "invalid",
    code: "custom-input",
    reason: "Invalid input",
    diagnostics: [{ code: "custom-input", reason: "Invalid input", nodeIds: [] }],
    cause: new Error("input cause"),
  },
  { kind: "unsupported", code: "proof-limit", reason: "Proof limit", diagnostics: [] },
  { kind: "incomplete", code: "max-rows-exceeded", reason: "Row limit", diagnostics: [] },
  { kind: "execution-error", code: "decode-failed", reason: "Decode failed", diagnostics: [] },
];

it("retains ordered rule-head and literal diagnostics for context facts", () => {
  expect(() =>
    captureEvaluationInput(query, {
      contextFacts: [
        { name: "eq", terms: [{ kind: "constant", value: 0.5 }] },
        { name: "lt", terms: [{ kind: "constant", value: 2 }] },
      ],
    }),
  ).toThrowError(
    expect.objectContaining({
      kind: "invalid",
      code: "reserved-head",
      reason: "Comparison names cannot be defined by rules.",
      diagnostics: [
        {
          code: "reserved-head",
          reason: "Comparison names cannot be defined by rules.",
          nodeIds: ["clause:0"],
        },
        {
          code: "invalid-constant",
          reason: "Error: Invalid number constant: 0.5 (only integers allowed, no floats)",
          nodeIds: [],
        },
        {
          code: "reserved-head",
          reason: "Comparison names cannot be defined by rules.",
          nodeIds: ["clause:1"],
        },
      ],
    }),
  );
});

describe.each([false, true])("strict Proof operation (async: %s)", (asyncMode) => {
  it.each(failures)("propagates $kind without executing Check", async (failure) => {
    const check = vi.fn((_input: DecisionInput) => ({
      kind: "success" as const,
      normalization: "typed-set" as const,
      rawMultiplicity: { kind: "unavailable" as const, reason: "Check" },
      answer: { kind: "boolean" as const, value: true },
    }));
    const context: ProgramOperationContext = {
      policy: compileProgram({ rules: [], programId: "test" }),
      getCapabilities: () => ({}) as StoreCapabilities,
      check,
      proof: () => failure,
      evaluateQuery: () => failure,
    };
    const category =
      failure.kind === "invalid"
        ? "invalid_input"
        : failure.kind === "unsupported"
          ? "unsupported_evaluation"
          : failure.kind === "incomplete"
            ? "evaluation_budget_exhausted"
            : "execution_failed";
    if (asyncMode)
      await expect(
        proveProgramQueryAsync(
          {
            ...context,
            check: async (input) => check(input),
            proof: async () => failure,
            getCapabilities: async () => context.getCapabilities(),
            evaluateQuery: async () => failure,
          },
          query,
        ),
      ).rejects.toMatchObject({ ...failure, category });
    else
      expect(() => proveProgramQuery(context, query)).toThrow(
        expect.objectContaining({ ...failure, category }),
      );
    expect(() => proveProgramQuery(context, query)).toThrow(EngineError);
    expect(check).not.toHaveBeenCalled();
  });
});

describe.each([false, true])("evaluation snapshot propagation (async: %s)", (asyncMode) => {
  function context(): ProgramOperationContext {
    return {
      policy: compileProgram({ rules: [], programId: "test" }),
      getCapabilities: () => ({}) as StoreCapabilities,
      check: () => ({
        kind: "success",
        normalization: "typed-set",
        rawMultiplicity: { kind: "unavailable", reason: "Check" },
        answer: { kind: "boolean", value: false },
        snapshot: { kind: "transaction" },
      }),
      proof: () => ({
        kind: "success",
        normalization: "typed-set",
        rawMultiplicity: { kind: "unavailable", reason: "Proof" },
        answer: { kind: "proof", value: false, evidence: null },
        snapshot: { kind: "transaction" },
      }),
      evaluateQuery: () => failures[0],
    };
  }
  function asynchronous(value: ProgramOperationContext) {
    return {
      ...value,
      check: async (input: DecisionInput) => value.check(input),
      proof: async (input: DecisionInput) => value.proof(input),
      getCapabilities: async () => value.getCapabilities(),
      evaluateQuery: async () => failures[0],
    };
  }

  it("formats Proof using the execution's transaction snapshot", async () => {
    const value = context();
    const result = asyncMode
      ? await proveProgramQueryAsync(asynchronous(value), query)
      : proveProgramQuery(value, query);
    expect(result.context.executionScope).toEqual({ kind: "transaction" });
  });

  it("retains the last successful captured operation's snapshot even for a false Check", async () => {
    const value = context();
    const proof = () => ({
      kind: "success" as const,
      normalization: "typed-set" as const,
      rawMultiplicity: { kind: "unavailable" as const, reason: "Proof" },
      answer: { kind: "proof" as const, value: false, evidence: null },
    });
    const selected = { ...value, proof };
    const request = asyncMode
      ? await captureBoundQueryAsync(asynchronous(selected), query)
      : captureBoundQuery(selected, query);
    expect(await request.check()).toBe(false);
    expect(request.executionScope).toEqual({ kind: "transaction" });
    await request.proof();
    expect(request.executionScope).toEqual({ kind: "statement" });
  });
});
it.each(["check", "proof", "capture"] as const)(
  "captures %s inputs before waiting for lease readiness",
  async (mode) => {
    const { checkProgramQueryAsync, captureBoundQueryAsync } =
      await import("./program-operations.js");
    const { runtimePredicate } = await import("../runtime-context.js");
    const { constant } = await import("../types.js");
    let ready!: () => void;
    const pendingLease = new Promise<void>((resolve) => {
      ready = resolve;
    });
    const runtimeBindings = { current_unix_time: constant(100) };
    const observed: DecisionInput[] = [];
    const policy = compileProgram({
      programId: "lease-capture",
      rules: [
        {
          head: { name: "p", terms: [constant("original")] },
          body: {
            kind: "predicate",
            predicate: {
              name: "eq",
              terms: [
                { kind: "runtime", name: "current_unix_time" },
                { kind: "variable", name: "time" },
              ],
            },
          },
        },
      ],
    });
    const success = {
      kind: "success" as const,
      normalization: "typed-set" as const,
      rawMultiplicity: { kind: "unavailable" as const, reason: "operation capture" },
    };
    const context = {
      policy,
      getCapabilities: vi.fn(async () => ({ key: "capture" }) as StoreCapabilities),
      acquireOperationLease: () => ({ ready: pendingLease, release: vi.fn() }),
      check: async (input: DecisionInput) => {
        observed.push(input);
        return { ...success, answer: { kind: "boolean" as const, value: false } };
      },
      proof: async (input: DecisionInput) => {
        observed.push(input);
        return { ...success, answer: { kind: "proof" as const, value: false, evidence: null } };
      },
    };
    const query = { name: "p", terms: [constant("original")] };
    const contextFacts = [{ name: "local", terms: [constant("original")] }];
    const result =
      mode === "check"
        ? checkProgramQueryAsync(context, query, { contextFacts, runtimeBindings })
        : mode === "proof"
          ? proveProgramQueryAsync(context, query, { contextFacts, runtimeBindings })
          : captureBoundQueryAsync(context, query, { contextFacts, runtimeBindings });
    expect(context.getCapabilities).not.toHaveBeenCalled();
    query.terms[0] = constant("mutated");
    contextFacts[0].terms[0] = constant("mutated");
    runtimeBindings.current_unix_time = constant(200);
    ready();
    const completed = await result;
    if (typeof completed === "object" && "check" in completed) {
      await completed.check();
      await completed.proof();
    }
    expect(observed).toHaveLength(mode === "capture" ? 2 : 1);
    for (const input of observed) {
      expect(input.query).toEqual({ name: "p", terms: [constant("original")] });
      expect(input.capabilities.contextFacts).toEqual([
        { name: "local", terms: [constant("original")] },
        { name: runtimePredicate("current_unix_time"), terms: [constant(100)] },
      ]);
    }
  },
);
