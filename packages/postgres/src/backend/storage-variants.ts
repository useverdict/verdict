import type { ContextDeclaration } from "@useverdict/engine";
import type {
  Column,
  Expression,
  Operator,
  PostgresPhysicalType,
  RelationalPlan,
  SemanticPlan,
} from "@useverdict/engine/internal";
import { isRuntimePredicate, RUNTIME_PREDICATE_PREFIX } from "@useverdict/engine/internal";
import { PostgresBackendError, typeTag } from "./config.js";
import type { PostgresFactSource } from "./config.js";
import { arrayPhysicalType, declaredContextTags } from "./context-array.js";
import { groundTag, mappedSources, matchesContextFact } from "./fact-sources.js";
import type { ContextFact } from "./fact-sources.js";
import { mergeStorage } from "./columns.js";
import type { Storage } from "./columns.js";

/**
 * Splits non-recursive helper definitions whose union arms have heterogeneous
 * physical storage layouts (for example `uuid` vs `text`) into per-layout
 * variants so positive consumers keep native column comparisons instead of
 * falling back to boxed JSONB.
 */
export function splitStorageVariants(
  plan: RelationalPlan,
  sources: readonly PostgresFactSource[],
  contextFacts: readonly ContextFact[] = [],
  contextDeclarations: readonly ContextDeclaration[] = [],
  maxVariants = 64,
  contextUuidTags?: ReadonlySet<string>,
  staticInputs?: Readonly<Record<string, { readonly physical: PostgresPhysicalType }>>,
): RelationalPlan {
  if (maxVariants <= 0) return plan;

  const semantics = new Map(plan.semantic.definitions.map((d) => [d.id, d]));
  const definitions = new Map(plan.definitions.map((d) => [d.id, d]));
  const defLayouts = new Map<string, readonly Storage[]>();
  const variantsByDef = new Map<
    string,
    readonly { readonly id: string; readonly layout: readonly Storage[] }[]
  >();
  const nextDefinitions: RelationalPlan["definitions"][number][] = [];
  const nextSemanticDefs: SemanticPlan["definitions"][number][] = [...plan.semantic.definitions];

  const inferScanLayout = (defId: string, columns: readonly Column[]): readonly Storage[] => {
    const sem = semantics.get(defId);
    if (!sem || sem.edb === "unresolved") return columns.map(() => null);
    if (staticInputs && isRuntimePredicate(sem.predicate.name)) {
      const runtimeName = sem.predicate.name.slice(RUNTIME_PREDICATE_PREFIX.length);
      const staticInput = staticInputs[`runtime:${runtimeName}`];
      if (staticInput) return [staticInput.physical];
    }
    const mapped = mappedSources(sem, sources);
    const declared = declaredContextTags(sem, contextDeclarations);
    const groups: (readonly (string | null)[])[] = [];
    if (declared) groups.push(declared);
    else {
      const seen = new Set<string>();
      for (const fact of contextFacts) {
        if (matchesContextFact(sem, fact)) {
          const tags = fact.terms.map(groundTag);
          const key = JSON.stringify(tags);
          if (!seen.has(key)) {
            seen.add(key);
            groups.push(tags);
          }
        }
      }
    }
    return columns.map((_, i) =>
      [
        ...mapped.map((s) => s.terms[i].physicalType),
        ...groups.map((tags) => arrayPhysicalType(tags[i], contextUuidTags)),
      ].reduce<Storage>(mergeStorage, undefined),
    );
  };

  const inferExprStorage = (expr: Expression, scope: ReadonlyMap<string, Storage>): Storage => {
    switch (expr.kind) {
      case "column":
        return scope.get(expr.column);
      case "proof-route":
        return "bigint";
      case "ground-type":
      case "term-type":
        return "text";
      case "query-slot": {
        const slot = plan.semantic.parameters.find((p) => p.id === expr.slot);
        if (!slot) return null;
        const staticInput = staticInputs?.[`query:${slot.argumentPosition}`];
        if (staticInput) return staticInput.physical;
        return slot.type.kind === "constant" && slot.type.valueType === "number"
          ? "bigint"
          : slot.type.kind === "constant" && slot.type.valueType === "boolean"
            ? "boolean"
            : "text";
      }
      case "policy-literal": {
        const lit = plan.semantic.literals.find((l) => l.id === expr.literal);
        if (!lit) return null;
        return arrayPhysicalType(groundTag(lit.value));
      }
    }
  };

  const inferLayout = (
    op: Operator,
    captures: ReadonlyMap<string, Storage> = new Map(),
  ): readonly Storage[] => {
    const scope = (input: Operator, inherited = captures) => {
      const l = inferLayout(input, inherited);
      return new Map([...inherited, ...input.columns.map((c, i) => [c.id, l[i]] as const)]);
    };
    switch (op.kind) {
      case "empty":
      case "exists":
      case "unit":
        return op.columns.map(() => undefined);
      case "scan":
        return inferScanLayout(op.definition, op.columns);
      case "reference":
        return defLayouts.get(op.definition) ?? op.columns.map(() => null);
      case "select":
      case "anti": {
        const s = scope(op.input);
        return op.columns.map((c) => s.get(c.id));
      }
      case "join": {
        const left = scope(op.left);
        const all = scope(op.right, left);
        return op.columns.map((c) => all.get(c.id));
      }
      case "project": {
        const s = scope(op.input);
        return op.values.map(({ value }) => inferExprStorage(value, s));
      }
      case "union": {
        const inputs = op.inputs.map((inp) => inferLayout(inp, captures));
        return op.columns.map((_, i) =>
          inputs.reduce<Storage>((acc, l) => mergeStorage(acc, l[i]), undefined),
        );
      }
      case "reachability-check": {
        const inv = scope(op.invocation.input);
        return op.outputs.map(({ key }) => inv.get(key.id));
      }
    }
  };

  const variantUnions = new WeakSet<Operator>();

  const expandPositiveRefs = (op: Operator, inNegation: boolean): Operator => {
    switch (op.kind) {
      case "reference": {
        if (inNegation) return op;
        const variants = variantsByDef.get(op.definition);
        if (!variants || variants.length <= 1) return op;
        const unionOp: Operator = {
          ...op,
          kind: "union",
          inputs: variants.map((v, idx) => ({
            ...op,
            id: `${op.id}__sv${idx}`,
            definition: v.id,
          })),
        };
        variantUnions.add(unionOp);
        return unionOp;
      }
      case "select":
        return { ...op, input: expandPositiveRefs(op.input, inNegation) };
      case "project":
        return { ...op, input: expandPositiveRefs(op.input, inNegation) };
      case "exists":
        return { ...op, input: expandPositiveRefs(op.input, inNegation) };
      case "join":
        return {
          ...op,
          left: expandPositiveRefs(op.left, inNegation),
          right: expandPositiveRefs(op.right, inNegation),
        };
      case "union":
        return {
          ...op,
          inputs: op.inputs.map((inp) => expandPositiveRefs(inp, inNegation)),
        };
      case "anti":
        return {
          ...op,
          input: expandPositiveRefs(op.input, inNegation),
          // Keep merged definition inside antijoins so negation denies any arm.
          inner: expandPositiveRefs(op.inner, true),
        };
      default:
        return op;
    }
  };

  let changed = false;
  let variantCounter = 0;

  // Order definitions bottom-up (dependencies before consumers) so leaf scan
  // layouts are known before helpers and helpers are split before their callers.
  const orderedDefs: RelationalPlan["definitions"][number][] = [];
  const visited = new Set<string>();
  const collectDeps = (op: Operator, out: Set<string>): void => {
    switch (op.kind) {
      case "reference":
      case "scan":
        out.add(op.definition);
        break;
      case "select":
      case "project":
      case "exists":
        collectDeps(op.input, out);
        break;
      case "join":
        collectDeps(op.left, out);
        collectDeps(op.right, out);
        break;
      case "union":
        for (const inp of op.inputs) collectDeps(inp, out);
        break;
      case "anti":
        collectDeps(op.input, out);
        collectDeps(op.inner, out);
        break;
      case "reachability-check":
        collectDeps(op.invocation.input, out);
        for (const e of op.edges) collectDeps(e.input, out);
        for (const t of op.terminals) collectDeps(t.input, out);
        break;
    }
  };
  const visitDef = (id: string): void => {
    if (visited.has(id)) return;
    visited.add(id);
    const def = definitions.get(id);
    if (!def) return;
    const deps = new Set<string>();
    collectDeps(def.input, deps);
    for (const c of def.clauses) collectDeps(c.input, deps);
    for (const dep of deps) visitDef(dep);
    orderedDefs.push(def);
  };
  for (const def of plan.definitions) visitDef(def.id);

  // Distribute positive joins/filters/projections ONLY over variant-synthesized unions
  // (never pre-existing OR/multi-clause unions whose branch column IDs differ).
  const distributeJoinUnions = (op: Operator, label: string): Operator => {
    const markVariantUnion = (u: Operator): Operator => {
      variantUnions.add(u);
      return u;
    };
    switch (op.kind) {
      case "join": {
        const left = distributeJoinUnions(op.left, label);
        const right = distributeJoinUnions(op.right, label);
        const leftSplit =
          left.kind === "union" && variantUnions.has(left) && left.inputs.length > 1;
        const rightSplit =
          right.kind === "union" && variantUnions.has(right) && right.inputs.length > 1;
        if (leftSplit && rightSplit) {
          if (left.inputs.length * right.inputs.length > maxVariants) {
            throw new PostgresBackendError(
              "storage-variant-limit",
              `Predicate ${label} exceeds maxStorageVariants (${maxVariants}) while distributing joined storage variants.`,
            );
          }
          const combined: Operator[] = [];
          let idx = 0;
          for (const lBranch of left.inputs) {
            for (const rBranch of right.inputs) {
              combined.push({
                ...op,
                id: `${op.id}__jlr${idx++}`,
                left: lBranch,
                right: rBranch,
              });
            }
          }
          return markVariantUnion({ ...op, kind: "union", inputs: combined });
        }
        if (leftSplit) {
          return markVariantUnion({
            ...op,
            kind: "union",
            inputs: left.inputs.map((branch, idx) => ({
              ...op,
              id: `${op.id}__jl${idx}`,
              left: branch,
              right,
            })),
          });
        }
        if (rightSplit) {
          return markVariantUnion({
            ...op,
            kind: "union",
            inputs: right.inputs.map((branch, idx) => ({
              ...op,
              id: `${op.id}__jr${idx}`,
              left,
              right: branch,
            })),
          });
        }
        return left === op.left && right === op.right ? op : { ...op, left, right };
      }
      case "select": {
        const input = distributeJoinUnions(op.input, label);
        if (input.kind === "union" && variantUnions.has(input) && input.inputs.length > 1) {
          return markVariantUnion({
            ...op,
            kind: "union",
            inputs: input.inputs.map((branch, idx) => ({
              ...op,
              id: `${op.id}__sl${idx}`,
              input: branch,
            })),
          });
        }
        return input === op.input ? op : { ...op, input };
      }
      case "project": {
        const input = distributeJoinUnions(op.input, label);
        if (input.kind === "union" && variantUnions.has(input) && input.inputs.length > 1) {
          return markVariantUnion({
            ...op,
            kind: "union",
            inputs: input.inputs.map((branch, idx) => ({
              ...op,
              id: `${op.id}__pr${idx}`,
              input: branch,
            })),
          });
        }
        return input === op.input ? op : { ...op, input };
      }
      case "union": {
        const inputs = op.inputs.map((inp) => distributeJoinUnions(inp, label));
        if (inputs.every((inp, i) => inp === op.inputs[i])) return op;
        const next: Operator = { ...op, inputs };
        if (variantUnions.has(op)) variantUnions.add(next);
        return next;
      }
      case "exists": {
        const input = distributeJoinUnions(op.input, label);
        return input === op.input ? op : { ...op, input };
      }
      case "anti": {
        const input = distributeJoinUnions(op.input, label);
        return input === op.input ? op : { ...op, input };
      }
      default:
        return op;
    }
  };

  for (const def of orderedDefs) {
    if (def.region !== null) {
      nextDefinitions.push(def);
      defLayouts.set(
        def.id,
        def.columns.map(() => null),
      );
      continue;
    }

    const sem = semantics.get(def.id);
    const label = sem ? `${sem.predicate.name}/${sem.predicate.arity}` : def.id;
    const expanded = expandPositiveRefs(def.input, false);
    const rewrittenInput =
      expanded === def.input ? def.input : distributeJoinUnions(expanded, label);
    const updatedDef = rewrittenInput === def.input ? def : { ...def, input: rewrittenInput };

    // Collect top-level union arms (re-projecting union columns when unwrapping select/project)
    // to detect heterogeneous physical layouts across branches.
    const unwrapUnion = (
      op: Operator,
    ): { arms: readonly Operator[]; wrap: (arm: Operator, idx: number) => Operator } => {
      if (op.kind === "union") return { arms: op.inputs, wrap: (arm) => arm };
      if ((op.kind === "select" || op.kind === "project") && op.input.kind === "union") {
        const union = op.input;
        return {
          arms: union.inputs,
          wrap: (arm, idx) => {
            const aligned: Operator = arm.columns.every((col, i) => col.id === union.columns[i]?.id)
              ? arm
              : {
                  ...union,
                  kind: "project",
                  id: `${union.id}__align_${idx}`,
                  input: arm,
                  values: union.columns.map((col, i) => ({
                    column: col,
                    value: { kind: "column", column: arm.columns[i].id },
                  })),
                };
            return { ...op, input: aligned };
          },
        };
      }
      return { arms: [op], wrap: (arm) => arm };
    };
    const { arms: rawArms, wrap } = unwrapUnion(rewrittenInput);
    const groups = new Map<string, { layout: readonly Storage[]; inputs: Operator[] }>();
    rawArms.forEach((rawArm, idx) => {
      const arm = wrap(rawArm, idx);
      const layout = inferLayout(arm);
      const key = JSON.stringify(layout);
      const existing = groups.get(key);
      if (existing) existing.inputs.push(arm);
      else groups.set(key, { layout, inputs: [arm] });
    });

    if (groups.size > maxVariants) {
      const sem = semantics.get(def.id);
      const label = sem ? `${sem.predicate.name}/${sem.predicate.arity}` : def.id;
      throw new PostgresBackendError(
        "storage-variant-limit",
        `Predicate ${label} exceeds maxStorageVariants (${maxVariants}) while specializing SQL storage; increase maxStorageVariants or set it to 0 for shared mode.`,
      );
    }

    const groupList = [...groups.values()];
    if (groupList.length === 1) {
      defLayouts.set(def.id, groupList[0].layout);
      nextDefinitions.push(updatedDef);
      continue;
    }

    // Multiple distinct layouts: emit one specialized definition per layout group
    // and retain the original merged definition for any negative/root consumers.
    changed = true;
    const mergedLayout = def.columns.map((_, i) =>
      groupList.reduce<Storage>((acc, g) => mergeStorage(acc, g.layout[i]), undefined),
    );
    defLayouts.set(def.id, mergedLayout);
    const variants: { readonly id: string; readonly layout: readonly Storage[] }[] = [];
    const baseSem = semantics.get(def.id);

    for (const group of groupList) {
      variantCounter++;
      const variantId = `${def.id}__sv_${variantCounter}`;
      const variantInput: Operator =
        group.inputs.length === 1
          ? group.inputs[0]
          : {
              ...rewrittenInput,
              kind: "union",
              id: `${rewrittenInput.id}__sv_${variantCounter}`,
              inputs: group.inputs,
            };
      nextDefinitions.push({
        ...updatedDef,
        id: variantId,
        input: variantInput,
      });
      if (baseSem) {
        const variantSem = { ...baseSem, id: variantId };
        nextSemanticDefs.push(variantSem);
        semantics.set(variantId, variantSem);
      }
      defLayouts.set(variantId, group.layout);
      variants.push({ id: variantId, layout: group.layout });
    }
    variantsByDef.set(def.id, variants);
    nextDefinitions.push(updatedDef);
  }

  if (!changed) return plan;

  const expandedRoot = expandPositiveRefs(plan.root, false);
  const nextRoot =
    expandedRoot === plan.root ? plan.root : distributeJoinUnions(expandedRoot, "root");

  // Prune unspecialized definitions that are no longer referenced.
  const referenced = new Set<string>();
  const collectRefs = (op: Operator): void => {
    switch (op.kind) {
      case "reference":
      case "scan":
        referenced.add(op.definition);
        break;
      case "select":
      case "project":
      case "exists":
        collectRefs(op.input);
        break;
      case "join":
        collectRefs(op.left);
        collectRefs(op.right);
        break;
      case "union":
        for (const inp of op.inputs) collectRefs(inp);
        break;
      case "anti":
        collectRefs(op.input);
        collectRefs(op.inner);
        break;
      case "reachability-check":
        collectRefs(op.invocation.input);
        for (const e of op.edges) collectRefs(e.input);
        for (const t of op.terminals) collectRefs(t.input);
        break;
    }
  };
  collectRefs(nextRoot);
  const defMap = new Map(nextDefinitions.map((d) => [d.id, d]));
  const queue = [...referenced];
  while (queue.length) {
    const id = queue.pop()!;
    const d = defMap.get(id);
    if (!d) continue;
    const before = referenced.size;
    collectRefs(d.input);
    for (const c of d.clauses) collectRefs(c.input);
    if (referenced.size > before) {
      for (const r of referenced) {
        if (!queue.includes(r) && r !== id && defMap.has(r)) queue.push(r);
      }
    }
  }

  const liveDefs = nextDefinitions.filter((d) => referenced.has(d.id));
  const liveIds = new Set(liveDefs.map((d) => d.id));
  const liveSemanticDefs = nextSemanticDefs.filter(
    (d) => liveIds.has(d.id) || definitions.has(d.id) || referenced.has(d.id),
  );

  return {
    ...plan,
    root: nextRoot,
    definitions: liveDefs,
    semantic: {
      ...plan.semantic,
      definitions: liveSemanticDefs,
    },
  };
}

/** Reports the reachable physical storage types per logical tag for type inference. */
export function reachablePhysicalTypes(
  sources: readonly PostgresFactSource[],
): ReadonlyMap<string, ReadonlySet<PostgresFactSource["terms"][number]["physicalType"]>> {
  const result = new Map<string, Set<PostgresFactSource["terms"][number]["physicalType"]>>();
  for (const source of sources) {
    for (const term of source.terms) {
      const tag = typeTag(term.type);
      let set = result.get(tag);
      if (!set) {
        set = new Set();
        result.set(tag, set);
      }
      set.add(term.physicalType);
    }
  }
  return result;
}
