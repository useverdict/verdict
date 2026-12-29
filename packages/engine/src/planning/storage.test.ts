import { expect, it } from "vitest";
import { buildDefinitions } from "./clause-ir/definitions.js";
import { planStorage } from "./storage.js";
import type { FactSource } from "../fact-source.js";

const x = { kind: "variable", name: "x" } as const;
const source = (physicalType: string): FactSource => ({
  predicate: "users",
  table: "users",
  terms: [{ column: "id", physicalType, type: { kind: "identity", type: "User" } }],
});
const head = { name: "visible", terms: [x] };
const rules = [
  { head, body: { kind: "predicate", predicate: { name: "users", terms: [x] } } as const },
  { head, body: { kind: "predicate", predicate: head } as const },
];

it("propagates a native column through a recursive projection", () => {
  const definitions = buildDefinitions({ rules, sources: [source("uuid")] });
  expect(planStorage(definitions).get("visible/1")).toEqual([
    { tag: "identity:User", physical: "uuid" },
  ]);
});

it("retains a static tag across heterogeneous physical columns", () => {
  const definitions = buildDefinitions({ rules, sources: [source("uuid"), source("text")] });
  expect(planStorage(definitions).get("visible/1")).toEqual([
    { tag: "identity:User", physical: null },
  ]);
});
