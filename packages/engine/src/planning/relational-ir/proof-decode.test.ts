import { expect, it } from "vitest";
import { createProofDecode } from "./decode.js";
import type { SuccessfulTrace, Expression } from "./types.js";

it("decodes backend proof terms without a SQLite identity codec", () => {
  const term: Expression = { kind: "column", column: "actor" };
  const root = { node: 0, terms: [term] };
  const proof: SuccessfulTrace = {
    root,
    nodes: [
      {
        id: 0,
        origin: "source",
        arity: 1,
        claim: { kind: "relation", name: "member", stratum: 0 },
      },
    ],
    batches: [
      {
        input: { kind: "unit", id: "unit", origins: [], columns: [], semantics: "set" },
        claims: [root],
        edges: [],
      },
    ],
  };
  const decode = createProofDecode(proof, ([type, id]) => {
    if (typeof type !== "string" || typeof id !== "string") throw Error("Invalid identity");
    return { kind: "identity", type, id };
  });
  const outcome = decode({
    rows: [{ proof_steps: JSON.stringify([[0, [["User", "u1"]]]]) }],
    output: {
      result: {
        kind: "proof",
        outputs: [],
        evidence: "finite-success-or-coarse-denial",
        recursion: "finite-route",
      },
      bindings: [],
    },
    trace: null,
    values: {},
  });
  expect(outcome.kind).toBe("success");
  if (outcome.kind !== "success" || outcome.answer.kind !== "proof") throw Error("Missing proof");
  expect(outcome.answer.incompleteReason).toBeUndefined();
  expect(outcome.answer.evidence?.nodes[0].claim).toEqual({
    kind: "fact",
    fact: { name: "member", terms: [{ kind: "identity", type: "User", id: "u1" }] },
    factId: null,
  });
});
