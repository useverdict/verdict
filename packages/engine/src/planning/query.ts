import { stringifyValues, isIntegerValue } from "@useverdict/values";
import { validateConstantValue } from "../types.js";
import { validateGroundTerm } from "../store/encoding.js";
import type { Condition, GroundTerm, Rule, Term } from "../types.js";
import { expandRuntimeRules } from "../runtime-context.js";
import { qualifierType, sameTermType, validateIdentityType } from "../type-symbols.js";
import { specializeClauses } from "./clause-ir/specialize.js";
import type { SqlCompositionShape } from "../sql-composition.js";
import type { PlanRequest } from "./build-sql-plan.js";
import { logicalTag } from "./storage.js";
import { isComparisonPredicate } from "./clause-ir/normalize.js";
import { buildDefinitions, inputs } from "./clause-ir/definitions.js";
import { compilerStage } from "./compiler-stages.js";
import { diagnoseRuleHead } from "./input-validation.js";
import type { BackendCapabilities, DeriveSemanticCacheIdentity } from "./contracts.js";
import type {
  CompileProgram,
  ClauseProgram,
  Diagnostic,
  GroundType,
  Immutable,
  PlanOutcome,
  PreparedQuery,
  ProgramLiteral,
  QuerySlot,
  ResultRequirements,
  SlotTerm,
  SpecializationIdentity,
  SpecializeInput,
  Variable,
} from "./query-types.js";

const owned = new WeakSet<ClauseProgram>();
export const compileProgram: CompileProgram = ({ rules, programId }) =>
  compilerStage("policy.capture", () => {
    const diagnostics: Diagnostic[] = [];
    const literals: ProgramLiteral[] = [];
    const captured = structuredClone(expandRuntimeRules(rules)) as Rule[];
    const definitions = buildDefinitions({ rules: captured, unrestrictedArity: true });
    for (const [index, rule] of captured.entries()) {
      diagnoseRuleHead(rule.head.name, index, diagnostics);
      diagnoseQualifiers(rule, index, diagnostics);
      for (const term of rule.head.terms) validateTerm(term);
    }
    for (const def of definitions.values())
      for (const clause of def.clauses) {
        for (const input of [...clause.joins, ...clause.tests]) {
          for (const term of input.predicate.terms) validateTerm(term);
        }
      }
    function validateTerm(term: Term): void {
      if (term.kind === "constant" || term.kind === "identity") {
        validateGroundTerm(term);
        literals.push({ id: `literal:${literals.length}`, value: term });
      } else if (term.kind === "variable") qualifierType(term.qualifier);
    }
    for (const [id, def] of definitions) {
      if (
        !def.clauses.some((c) =>
          c.tests.some((t) => t.negated && !isComparisonPredicate(t.predicate.name)),
        )
      )
        continue;
      const selected = specializeClauses(definitions, id, []);
      for (const clause of selected.definitions.get(id)!.clauses) {
        if (
          clause.tests.some(
            (t) =>
              t.relation &&
              (t.relation === id || selected.components.get(id)?.includes(t.relation)),
          )
        )
          diagnostics.push({
            code: "unstratified-negation",
            reason: "Negation requires a completed dependency stratum.",
            nodeIds: [id],
          });
      }
    }
    const policy: ClauseProgram = {
      version: 1,
      producerVersion: "clauses-v1",
      programId,
      rules: captured,
      definitions: [...definitions.values()],
      literals,
      diagnostics,
    };
    owned.add(policy);
    return policy;
  });
/** Declare a scope before visiting its negations. Captures share their
 * enclosing binding, while each negation owns its newly introduced names. */
function diagnoseQualifiers(rule: Rule, index: number, diagnostics: Diagnostic[]): void {
  type Binding = { type?: GroundType; primitive?: boolean };
  function check(scope: Map<string, Binding>, body?: Condition, head: Term[] = []) {
    const nested: Condition[] = [];
    function visit(condition: Condition) {
      if (condition.kind === "not") nested.push(condition.condition);
      else if (condition.kind === "predicate") head.push(...condition.predicate.terms);
      else condition.conditions.forEach(visit);
    }
    if (body) visit(body);
    for (const term of head) {
      if (term.kind !== "variable") continue;
      const binding = scope.get(term.name) ?? {};
      scope.set(term.name, binding);
      if (!term.qualifier || term.qualifier === "any") continue;
      const primitive = term.qualifier === "primitive";
      const type = primitive ? undefined : qualifierType(term.qualifier);
      if (
        (primitive && binding.type?.kind === "identity") ||
        (binding.primitive && type?.kind === "identity") ||
        (binding.type && type && !sameTermType(binding.type, type))
      ) {
        diagnostics.push({
          code: "conflicting-variable-types",
          reason: `Variable ${term.name} has incompatible qualifiers`,
          nodeIds: [`clause:${index}`],
        });
      } else if (primitive) binding.primitive = true;
      else if (type && type.kind !== "any") binding.type = type;
    }
    for (const child of nested) check(new Map(scope), child);
  }
  check(new Map(), rule.body, rule.head.terms.slice());
}

export function isOwnedProgram(policy: ClauseProgram): boolean {
  return owned.has(policy);
}

export function specialize(
  policy: ClauseProgram,
  input: SpecializeInput,
  _capabilities?: BackendCapabilities,
  sourceOnly = false,
): PlanOutcome {
  const identity = deriveSemanticCacheIdentity(policy, input);
  if (identity.kind !== "ok") return { ...identity, nodeIds: [] };
  const shape = identity.identity.specialization;
  const root = `${shape.query.name}/${shape.query.arity}`;
  const definitions = new Map(policy.definitions.map((d) => [`${d.name}/${d.arity}`, d]));
  const clauses = definitions.has(root)
    ? specializeClauses(definitions, root, planArguments(shape))
    : undefined;
  const output = clauses?.definitions.get(root);
  if (!sourceOnly)
    for (const def of clauses?.order ?? []) {
      const demand = clauses!.demands.get(def.id!)!;
      for (const c of def.clauses) {
        if (
          (def.id === root ||
            (input.result === "bindings" &&
              def.clauses.some((c) => c.unbound.length) &&
              !def.clauses.some((c) => c.tests.some((t) => t.predicate.name === "eq")))) &&
          c.unbound.some(
            (i) =>
              !demand[i]?.literal &&
              demand[i]?.slot === undefined &&
              !demand[i]?.outer &&
              input.correlatedArgument !== i &&
              !def.name.startsWith("_vd_or_") &&
              !def.name.startsWith("__verdict") &&
              !c.head.terms.some((t) => t.kind === "variable" && t.name.startsWith("#")),
          )
        )
          return {
            kind: "invalid",
            code: "unbound-output",
            reason: "A rule requires a bound argument.",
            nodeIds: [],
          };
        if (
          def.id === root &&
          c.tests.some(
            (t) =>
              !t.negated &&
              t.predicate.name !== "eq" &&
              isComparisonPredicate(t.predicate.name) &&
              t.predicate.terms.some(
                (term) =>
                  term.kind === "variable" &&
                  !c.joins.some((j) =>
                    j.predicate.terms.some((v) => v.kind === "variable" && v.name === term.name),
                  ) &&
                  !c.equalities.some((a) => a.name === term.name) &&
                  !c.head.terms.some((x) => x.kind === "variable" && x.name === term.name),
              ),
          )
        )
          return {
            kind: "invalid",
            code: "unbound-comparison",
            reason: "Comparison requires bound operands.",
            nodeIds: [],
          };
      }
    }
  if (
    isComparisonPredicate(shape.query.name) &&
    shape.query.name !== "eq" &&
    shape.arguments.some((a) => a.kind === "variable")
  )
    return {
      kind: "invalid",
      code: "unbound-comparison",
      reason: "Comparison requires bound operands.",
      nodeIds: [],
    };
  if (
    isComparisonPredicate(shape.query.name) &&
    !["eq", "neq"].includes(shape.query.name) &&
    shape.slots.some((s) => s.type.kind === "identity")
  )
    return {
      kind: "invalid",
      code: "identity-comparison",
      reason: "Identity terms cannot be compared as constants.",
      nodeIds: [],
    };
  if (
    !sourceOnly &&
    input.result === "bindings" &&
    output?.clauses.some(
      (c) =>
        c.unbound.some((i) => shape.arguments[i]?.kind === "variable") ||
        c.joins.some((join, index) => {
          const helper = clauses?.definitions.get(join.relation!);
          if (
            !helper?.clauses.some(
              (entry) => entry.unbound.length && entry.tests.some((t) => t.predicate.name === "eq"),
            )
          )
            return false;
          if (
            c.tests.some(
              (t) =>
                t.index < join.index &&
                t.predicate.name === "eq" &&
                t.predicate.terms.some((v) => v.kind !== "variable"),
            )
          )
            return false;
          return join.predicate.terms.every(
            (t) =>
              t.kind === "variable" &&
              !c.joins
                .slice(0, index)
                .some((j) =>
                  j.predicate.terms.some((v) => v.kind === "variable" && v.name === t.name),
                ) &&
              !c.equalities.some((a) => a.name === t.name),
          );
        }),
    )
  )
    return {
      kind: "invalid",
      code: "unbound-output",
      reason: "A query output must be supplied by a rule or a bound argument.",
      nodeIds: [],
    };
  const plan: PreparedQuery = {
    ...policy,
    clauses,
    root,
    parameters: shape.slots,
    specialization: shape,
    specializationKey: shape.key,
    result: shape.result,
  };
  return { kind: "ok", plan };
}

/** Dependency analysis can inspect rules before the caller binds all inputs. */
export const specializeSource: typeof specialize = (policy, input, capabilities) =>
  specialize(policy, input, capabilities, true);

export function groundType(term: Immutable<GroundTerm>): GroundType {
  if (term.kind === "identity") validateIdentityType(term.type);
  return term.kind === "identity"
    ? { kind: "identity", type: term.type }
    : {
        kind: "constant",
        valueType: (isIntegerValue(term.value) ? "number" : typeof term.value) as
          | "string"
          | "number"
          | "boolean",
      };
}

export function deriveSemanticCacheIdentity(
  policy: ClauseProgram,
  input: SpecializeInput,
  _capabilities?: BackendCapabilities,
): ReturnType<DeriveSemanticCacheIdentity> {
  if (policy.diagnostics.length) {
    const diagnostic = policy.diagnostics[0];
    return {
      kind: "invalid",
      code: diagnostic.code,
      reason: diagnostic.reason,
      diagnostics: policy.diagnostics,
    };
  }
  try {
    const specialization = queryIdentity(policy, input);
    return {
      kind: "ok",
      identity: {
        contractVersion: policy.version,
        producerVersion: policy.producerVersion,
        programId: policy.programId,
        specialization,
      },
    };
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    return {
      kind: "invalid",
      code: "invalid-query",
      reason,
      diagnostics: [{ code: "invalid-query", reason, nodeIds: [] }],
    };
  }
}

/** Name slots by position and variables by scoped query identity, never by raw values. */
function queryIdentity(policy: ClauseProgram, input: SpecializeInput): SpecializationIdentity {
  const slots: QuerySlot[] = [];
  const names = new Map<string, Variable>();
  const args: SlotTerm[] = Array.from(input.query.terms, (term, position) => {
    if (term.kind === "runtime")
      throw Error("Runtime terms belong in policy rules, not query arguments.");
    if (term.kind !== "variable") {
      if (term.kind === "constant") validateConstantValue(term.value);
      const id = `query-slot:${position}`;
      slots.push({ id, argumentPosition: position, type: groundType(term) });
      return { kind: "query-slot", slot: id };
    }
    const type = qualifierType(term.qualifier);
    const existing = names.get(term.name);
    if (existing) {
      if (type.kind !== "any" && existing.type.kind !== "any" && !sameTermType(existing.type, type))
        throw new Error("Repeated query variable has incompatible qualifiers");
      if (term.qualifier && existing.type.kind === "any")
        names.set(term.name, { ...existing, type });
      return { kind: "variable", variable: existing.id };
    }
    const variable: Variable = {
      id: `scope:query:v${names.size}`,
      scope: "scope:query",
      type,
    };
    names.set(term.name, variable);
    return { kind: "variable", variable: variable.id };
  });
  const outputs = [...names].map(([name, variable]) => ({
    name,
    value: { kind: "variable" as const, variable: variable.id },
    type: variable.type,
  }));
  const result: ResultRequirements =
    input.result === "check"
      ? { kind: "check" }
      : input.result === "bindings"
        ? { kind: "bindings", outputs }
        : {
            kind: "proof",
            outputs,
            evidence: "finite-success-or-coarse-denial",
            recursion: "finite-route",
          };
  const action = input.query.terms[1];
  let actionClass: string | null | undefined;
  if (
    args.length === 3 &&
    action?.kind === "constant" &&
    typeof action.value === "string" &&
    policy.definitions.some(
      (d) =>
        ["allow", "deny", "authorize"].includes(d.name) &&
        d.clauses.some((c) => c.head.terms[1]?.kind === "constant"),
    ) &&
    (["authorize", "allow", "deny"].includes(input.query.name) ||
      input.query.name.startsWith("__verdict_filter_result") ||
      input.query.name.startsWith("verdict_aot_filter"))
  ) {
    const known = policy.literals.some(
      (l) => l.value.kind === "constant" && l.value.value === action.value,
    );
    if (!known) actionClass = null;
    else if (!input.parameterizedPositions?.includes(1)) actionClass = action.value;
  }
  const shape = {
    ...(actionClass !== undefined ? { actionClass } : {}),
    query: { name: input.query.name, arity: args.length },
    ...(input.setOutput ? { setOutput: true } : {}),
    arguments: args,
    variables: [...names.values()],
    slots,
    assumptions: literalAssumptions(policy, input, slots),
    result,
    capabilityKey: null,
  };
  return { key: stringifyValues(shape), ...shape };
}

/** Only policy-owned literals may create a value class. All other values stay in slots. */
function literalAssumptions(
  policy: ClauseProgram,
  input: SpecializeInput,
  slots: QuerySlot[],
): SpecializationIdentity["assumptions"] {
  const definitions = new Map(policy.definitions.map((d) => [`${d.name}/${d.arity}`, d]));
  const root = definitions.get(`${input.query.name}/${input.query.terms.length}`);
  if (!root) return [];
  for (const slot of slots) {
    const i = slot.argumentPosition;
    if (input.correlatedArgument === i || input.parameterizedPositions?.includes(i)) continue;
    const arg = input.query.terms[i];
    // Blood uses the empty string for an open demand. Keep its value in the
    // bind slot and let the final equality distinguish it from other strings.
    if (arg.kind !== "constant" || arg.value === "") continue;
    const seen = new Set<string>();
    const literals: GroundTerm[] = [];
    let open = false;
    function collect(id: string, position: number): void {
      const key = `${id}:${position}`;
      if (seen.has(key)) return;
      seen.add(key);
      const clauses = definitions.get(id)?.clauses ?? [];
      // Keep mixed literal and assigned heads open until binding resolves the assignment.
      if (
        clauses.some((c) => c.head.terms[position].kind === "constant") &&
        clauses.some((c) => {
          const head = c.head.terms[position];
          return head.kind === "variable" && c.equalities.some((a) => a.name === head.name);
        })
      )
        open = true;
      for (const clause of clauses) {
        const term = clause.head.terms[position];
        if (term.kind === "constant") literals.push(term);
        if (term.kind !== "variable") continue;
        const forwarded = (t: Term) => t.kind === "variable" && t.name === term.name;
        for (const call of inputs(clause)) {
          const { name, terms } = call.predicate;
          for (const [j, t] of terms.entries()) {
            if (forwarded(t)) collect(`${name}/${terms.length}`, j);
          }
        }
        for (const filter of clause.literalFilters) {
          if (filter.term.name === term.name) literals.push(...filter.values);
        }
        for (const assignment of clause.equalities) {
          if (assignment.name === term.name && assignment.term.kind === "constant")
            literals.push(assignment.term);
          else if (assignment.name === term.name || forwarded(assignment.term)) open = true;
        }
        for (const { predicate } of clause.tests) {
          const { name, terms } = predicate;
          if (!isComparisonPredicate(name) || !terms.some(forwarded)) continue;
          const other = terms.find((t) => !forwarded(t));
          if ((name === "eq" || name === "neq") && other?.kind === "constant") literals.push(other);
          else open = true;
        }
      }
    }
    collect(`${root.name}/${root.arity}`, i);
    if (!literals.length || open) continue;
    const known = literals.find(
      (t) =>
        t.kind === "constant" &&
        (t.value === arg.value ||
          (isIntegerValue(t.value) &&
            isIntegerValue(arg.value) &&
            BigInt(t.value) === BigInt(arg.value))),
    );
    return known
      ? [{ kind: "slot-value", slot: slot.id, value: known }]
      : [{ kind: "slot-other-value", slot: slot.id }];
  }
  return [];
}

/** Resolve positions from the captured shape without retaining request values. */
export function planArguments(
  shape: SpecializationIdentity,
  composition?: SqlCompositionShape,
): PlanRequest["arguments"][number][] {
  return shape.arguments.map((term, i) => {
    if (term.kind === "variable") {
      const output =
        shape.result.kind === "check"
          ? undefined
          : shape.result.outputs.find(
              (o) => o.value.kind === "variable" && o.value.variable === term.variable,
            );
      const tag = output && output.type.kind !== "any" ? logicalTag(output.type) : undefined;
      if (composition?.kind === "exists" && composition.position === i)
        return {
          outer: composition.column.split(".").map((part) => part.slice(1, -1)),
          tag,
          physical: composition.physicalType,
        };
      return { variable: output?.name ?? term.variable, tag };
    }
    if (term.kind !== "query-slot") throw new Error("Invalid query argument");
    const slot = shape.slots.find((s) => s.id === term.slot)!;
    const tag = logicalTag(slot.type);
    if (
      composition?.kind === "exists" &&
      (composition.position === i || (i === 0 && composition.actorColumn))
    ) {
      const column = composition.position === i ? composition.column : composition.actorColumn!;
      return {
        outer: column.split(".").map((part) => part.slice(1, -1)),
        tag,
        physical:
          i === composition.position ? composition.physicalType : composition.actorPhysicalType,
      };
    }
    if (i === 1 && typeof shape.actionClass === "string" && shape.result.kind !== "proof")
      return { literal: { kind: "constant", value: shape.actionClass }, tag };
    const assumption = shape.assumptions.find((a) => "slot" in a && a.slot === term.slot);
    if (assumption?.kind === "slot-value" && shape.result.kind !== "proof")
      return { literal: assumption.value, tag };
    if (assumption?.kind === "slot-other-value" || (i === 1 && shape.actionClass === null))
      return { slot: i, tag, otherLiteral: true };
    return { slot: i, tag };
  });
}
