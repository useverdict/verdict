import { createInterface } from "node:readline";
import { isDeepStrictEqual } from "node:util";
import { buildFactKey } from "@useverdict/engine";
import type { GroundTerm, Term } from "@useverdict/engine";
import type {
  BundleOperation,
  RuleAst,
  RuleTerm,
  ConditionAst,
  GroundValue,
  GroundFact,
  SemanticBundle,
  BundleRequest,
} from "@useverdict/oracle";
import type { TargetRequestResult } from "@useverdict/conformance";
import * as runtime from "@useverdict/runtime";
import type { Value, ExecutionDependencies } from "@useverdict/runtime";
import type { Fact } from "@useverdict/engine";
import type { CompiledScript } from "@useverdict/language";

import { runSource } from "@useverdict/runtime/node";
import { evaluateWithSqliteSplit } from "./sqlite-split.js";
import {
  groundValueToTerm,
  groundFactToEngineFact,
  termToGroundValue,
  canonicalizeValues,
  toVdQualifier,
} from "./convert.js";

type OwnedFact = { fact: Fact; owners: Set<string | symbol> };
const host = runtime as typeof runtime & {
  policy?: symbol;
  applyMutation?: (
    store: Map<string, OwnedFact>,
    operation: CompiledScript["mutations"][number],
    bindings: Record<string, GroundTerm>,
    backend: ExecutionDependencies["store"],
  ) => void;
};
type Pattern =
  | { kind: "exact"; value: GroundValue }
  | { kind: "wildcard" }
  | { kind: "qualified"; typeName: string }
  | { kind: "named"; name: string; typeName?: string };
type Step =
  | {
      kind: "setPolicy";
      policy: SemanticBundle;
      mutableRules?: { rule: RuleAst; tags: string[] }[];
    }
  | {
      kind: "mutate";
      deletes: { predicate?: string; terms: Pattern[]; tags: string[] }[];
      inserts: (GroundFact & { tags: string[] })[];
    }
  | { kind: "letGlobal"; name: string; value: GroundValue }
  | ({ kind: "evaluate" } & Pick<BundleRequest, "id" | "operations"> & Partial<BundleRequest>);
type Script = { steps: Step[]; renderedScriptVd?: string };

function evaluate(bundle: Script): TargetRequestResult[] {
  const store = new Map<string, OwnedFact>();
  const bindings: Record<string, GroundValue> = Object.create(null);
  const requests: TargetRequestResult[] = [];
  let current: SemanticBundle | undefined;
  const mutable: { rule: RuleAst; owners: Set<string | symbol> }[] = [];
  const untagged = Symbol("untagged");
  const options = { protectedTags: ["_program"], profile: undefined };
  const raw =
    bundle.renderedScriptVd === undefined
      ? undefined
      : runSource(bundle.renderedScriptVd, options).results;
  const { policy, applyMutation } = host;
  if (!policy || !applyMutation) throw new Error("Runtime does not expose tagged mutations");
  let index = 0;
  for (const step of bundle.steps) {
    if (step.kind === "setPolicy") {
      current = step.policy;
      for (const { rule, tags } of step.mutableRules ?? []) {
        if (tags.some((tag) => tag.startsWith("_"))) throw new Error("Reserved mutation tag");
        mutable.push({ rule, owners: new Set<string | symbol>(tags.length ? tags : [untagged]) });
      }
      for (const [key, entry] of store) {
        entry.owners.delete(policy);
        if (!entry.owners.size) store.delete(key);
      }
      for (const item of current.groundFacts) {
        const fact = groundFactToEngineFact(item);
        const key = buildFactKey(fact);
        const entry = store.get(key) ?? { fact, owners: new Set() };
        entry.owners.add(policy);
        store.set(key, entry);
      }
    } else if (step.kind === "letGlobal") bindings[step.name] = step.value;
    else if (step.kind === "mutate") {
      for (const item of [...step.deletes, ...step.inserts]) {
        if (item.tags.some((tag) => tag.startsWith("_"))) throw new Error("Reserved mutation tag");
      }
      for (const deletion of step.deletes) {
        if (deletion.tags.length > 1) throw new Error("Delete accepts at most one tag");
        if (!deletion.predicate) for (const entry of mutable) entry.owners.delete(deletion.tags[0]);
      }
      const inserts = step.inserts.map((item) => ({
        ...groundFactToEngineFact(item),
        tags: item.tags,
      }));
      const deletes = step.deletes.map((item) => ({
        name: item.predicate ?? "",
        tags: item.tags,
        terms: item.terms.map((term, i): Term => {
          if (term.kind === "exact") return groundValueToTerm(term.value);
          return {
            kind: "variable",
            name: term.kind === "named" ? term.name : "#" + i,
            ...("typeName" in term && term.typeName
              ? { qualifier: toVdQualifier(term.typeName) }
              : {}),
          };
        }),
      }));
      applyMutation(
        store,
        { kind: "commit", span: { start: 0, end: 0 }, inserts, deletes },
        {},
        { batch: () => {} },
      );
    } else {
      if (!current) throw new Error("Missing policy");
      const groundFacts = [...store.values()].map(({ fact }) => ({
        predicate: fact.name,
        terms: fact.terms.map(termToGroundValue),
      }));
      const request = {
        id: step.id,
        operations: step.operations,
        contextFacts: step.contextFacts ?? [],
        runtimeBindings: { ...bindings, ...step.runtimeBindings },
      };
      const active = mutable.filter((entry) => entry.owners.size).map((entry) => entry.rule);
      const renderedPolicyVd = [current.renderedPolicyVd, ...active.map(renderMutableRule)].join(
        "\n",
      );
      const [result] = evaluateWithSqliteSplit({
        ...current,
        renderedPolicyVd,
        groundFacts,
        requests: [request],
      });
      for (const { result: op } of result.operations) {
        if (op.kind === "proof")
          op.steps = op.steps.filter((step) => !step.predicate.startsWith("verdict_runtime_"));
      }
      if (raw)
        for (const [i, operation] of step.operations.entries()) {
          const row = raw[index++];
          const expected = result.operations[i].result;
          if (
            row?.label !== step.id + "." + operation.id ||
            !isDeepStrictEqual(
              project(operation, row),
              expected.kind === "proof" ? { kind: "boolean", value: expected.value } : expected,
            )
          )
            throw new Error("Rendered script mismatch at " + step.id + "." + operation.id);
        }
      requests.push(result);
    }
  }
  if (raw && index !== raw.length) throw new Error("Unexpected rendered results");
  return requests;
}

/** Compile structured rules independently of the supplied script text. */
function renderMutableRule(rule: RuleAst): string {
  const term = (value: RuleTerm): string => {
    if (value.kind === "global") return "$" + value.name;
    if (value.kind === "var") return value.name;
    if (value.kind === "wildcard")
      return value.typeName ? "_:" + toVdQualifier(value.typeName) : "_";
    const literal = groundValueToTerm(value.value);
    return literal.kind === "identity"
      ? literal.type + ":" + JSON.stringify(literal.id)
      : typeof literal.value === "string"
        ? JSON.stringify(literal.value)
        : String(literal.value);
  };
  const predicate = (item: RuleAst["head"]) =>
    item.predicate + "(" + item.terms.map(term).join(", ") + ")";
  const operators = { eq: "=", neq: "!=", lt: "<", lte: "<=", gt: ">", gte: ">=" };
  const condition = (item: ConditionAst): string => {
    if (item.kind === "atom" || item.kind === "not")
      return (item.kind === "not" ? "not " : "") + predicate(item);
    if (item.kind === "cmp")
      return term(item.left) + " " + operators[item.op] + " " + term(item.right);
    return "(" + item.items.map(condition).join(" " + item.kind + " ") + ")";
  };
  return predicate(rule.head) + (rule.body ? " if " + condition(rule.body) : "") + ";";
}

function ground(value: Value): GroundValue {
  const term: GroundTerm =
    typeof value === "object" ? { kind: "identity", ...value } : { kind: "constant", value };
  return termToGroundValue(term);
}

/** The rendered filter enumerates resources, so restrict its projection to the candidate domain. */
function project(operation: BundleOperation, row: ReturnType<typeof runSource>["results"][number]) {
  if ("rows" in row) {
    if (operation.kind === "query") return { kind: "tuples", tuples: row.rows.length ? [[]] : [] };
    return { kind: "boolean", value: row.rows.length > 0 };
  }
  if (operation.kind === "query")
    return {
      kind: "tuples",
      tuples: row.bindings.map((binding) => Object.values(binding).map(ground)),
    };
  const values = canonicalizeValues(row.bindings.map((binding) => ground(binding.resource)));
  return {
    kind: "values",
    values:
      operation.kind === "filter"
        ? operation.candidates.filter((candidate) =>
            values.some((value) => isDeepStrictEqual(candidate, value)),
          )
        : values,
  };
}

for await (const line of createInterface({ input: process.stdin })) {
  const { id, scriptBundle } = JSON.parse(line);
  try {
    console.log(JSON.stringify({ id, ok: true, requests: evaluate(scriptBundle) }));
  } catch (error) {
    console.log(
      JSON.stringify({ id, ok: false, error: { code: "SCRIPT", message: String(error) } }),
    );
  }
}
