import { stringifyValues } from "@useverdict/values";
import { verifyForLowering } from "../goal-ir/specialize.js";
import type { ReachabilityInvocation, SemanticPlan, SemanticTerm } from "../goal-ir/types.js";
import { RelationalFailure } from "./sqlite.js";
import type {
  Column,
  Expression,
  Operator,
  ReachabilityCheck,
  ReachabilitySource,
  RelationalPlan,
} from "./types.js";

export const REACHABILITY_OPERATOR_VERSION = "reachability-check-v1";

export function reachabilityChildren(op: ReachabilityCheck): readonly Operator[] {
  return [
    op.invocation.input,
    ...op.edges.map((edge) => edge.input),
    ...op.terminals.map((terminal) => terminal.input),
  ];
}

/** Select after generic factoring, using source calls rather than demand-cloned definition IDs. */
export function selectReachability(
  plan: RelationalPlan,
  lowerSource: (semantic: SemanticPlan) => RelationalPlan,
  strategy: ReachabilityCheck["strategy"] = "resource-first-v1",
): RelationalPlan {
  const analysis = plan.semantic.authorizationReachability;
  if (!analysis || (plan.semantic.result.kind !== "check" && plan.semantic.result.kind !== "proof"))
    return plan;
  const { diagnostics: errors } = verifyForLowering(plan.semantic);
  if (errors.length) throw new RelationalFailure("invalid", errors[0].code, errors[0].reason);
  const candidates = new Map(
    analysis.candidates.flatMap((candidate) =>
      candidate.kind === "recognized" ? [[candidate.definition, candidate] as const] : [],
    ),
  );
  if (!candidates.size) return plan;
  const source = analysis.source;
  const loweredSource = lowerSource({ ...source, result: { kind: "check" } });
  const sourceMemo = new Map<Operator, Operator>();
  const sourceOperator = (op: Operator): Operator => {
    const cached = sourceMemo.get(op);
    if (cached) return cached;
    const result = {
      ...mapOperatorChildren(op, sourceOperator),
      id: "reachability-source:" + op.id,
    };
    sourceMemo.set(op, result);
    return result;
  };
  const sourceDefinitions = loweredSource.definitions.map((definition) => ({
    ...definition,
    input: sourceOperator(definition.input),
    clauses: definition.clauses.map((clause) => ({
      ...clause,
      input: sourceOperator(clause.input),
    })),
  }));
  const goals = new Map(source.goals.map((goal) => [goal.id, goal]));
  const definitions = new Map(source.definitions.map((definition) => [definition.id, definition]));
  const variables = new Map(source.variables.map((variable) => [variable.id, variable]));
  const selected = new Map<
    string,
    {
      candidate: ReachabilitySource;
      invocations: Extract<ReachabilityInvocation, { kind: "bound" }>[];
    }
  >();
  for (const mapping of analysis.mappings) {
    const invocations = analysis.invocations.filter(
      (invocation): invocation is Extract<ReachabilityInvocation, { kind: "bound" }> =>
        invocation.call === mapping.source && invocation.kind === "bound",
    );
    if (
      !invocations.length ||
      analysis.invocations.some(
        (invocation) => invocation.call === mapping.source && invocation.kind === "fallback",
      )
    )
      continue;
    const candidate = candidates.get(invocations[0].definition);
    if (!candidate) continue;
    // Proof batches retain source call IDs even when membership uses demand clones.
    for (const id of [mapping.execution, mapping.source])
      selected.set(id, { candidate, invocations });
  }
  let serial = 0;
  type Shape = Operator extends infer O
    ? O extends Operator
      ? Omit<O, "id" | "origins">
      : never
    : never;
  const make = (origin: string, shape: Shape): Operator =>
    ({ ...shape, id: `reachability:${serial++}`, origins: [origin] }) as Operator;
  const column = (id: string): Column => ({ id, type: variables.get(id)?.type ?? { kind: "any" } });
  const expression = (term: SemanticTerm): Expression =>
    term.kind === "variable" ? { kind: "column", column: term.variable } : term;
  const unit = (origin: string): Operator =>
    make(origin, { kind: "unit", columns: [], semantics: "set" });
  const project = (
    origin: string,
    input: Operator,
    values: readonly { column: Column; value: Expression }[],
  ): Operator => {
    if (
      values.some(
        ({ value }) =>
          value.kind === "column" && !input.columns.some((column) => column.id === value.column),
      )
    )
      throw new RelationalFailure(
        "unsupported",
        "reachability-projection",
        "Graph inputs cannot independently project a required node or invocation column.",
      );
    return make(origin, {
      kind: "project",
      input,
      values,
      columns: values.map((value) => value.column),
      semantics: "set",
    });
  };
  const bind = (
    origin: string,
    input: Operator,
    target: Expression,
    value: Expression,
  ): Operator => {
    if (target.kind !== "column" || input.columns.some((column) => column.id === target.column))
      return make(origin, {
        kind: "select",
        input,
        columns: input.columns,
        semantics: "set",
        predicate: { kind: "equal", left: target, right: value },
      });
    return project(origin, input, [
      ...input.columns.map((column) => ({
        column,
        value: { kind: "column" as const, column: column.id },
      })),
      { column: column(target.column), value },
    ]);
  };
  const relation = (
    origin: string,
    definition: string,
    args: readonly SemanticTerm[],
    input: Operator,
    stored = false,
  ): Operator => {
    const columns = args.map((_, index) => column(`reachability:${serial}:arg:${index}`));
    const reference = make(origin, {
      kind: stored ? "scan" : "reference",
      definition,
      demand: null,
      specialization: null,
      columns,
      semantics: "set",
    });
    let result = make(origin, {
      kind: "join",
      left: input,
      right: reference,
      columns: [...input.columns, ...columns],
      semantics: "set",
    });
    args.forEach((term, index) => {
      result = bind(origin, result, expression(term), {
        kind: "column",
        column: columns[index].id,
      });
    });
    return result;
  };
  const goal = (id: string, input: Operator): Operator => {
    const node = goals.get(id)!;
    switch (node.kind) {
      case "true":
        return input;
      case "false":
        return make(id, { kind: "empty", columns: input.columns, semantics: "set" });
      case "relation":
        return relation(id, node.reference.definition, node.arguments, input);
      case "type":
        return make(id, {
          kind: "select",
          input,
          columns: input.columns,
          semantics: "set",
          predicate: { kind: "type", value: expression(node.term), type: node.type },
        });
      case "not": {
        const captured = node.requiredBindings.map(column);
        if (captured.some(({ id }) => !input.columns.some((item) => item.id === id)))
          throw new RelationalFailure(
            "unsupported",
            "reachability-projection",
            "A terminal guard is not independently bound.",
          );
        const arguments_ = make(id, {
          kind: "project",
          input: unit(id),
          values: captured.map((column) => ({
            column,
            value: { kind: "column", column: column.id },
          })),
          columns: captured,
          semantics: "set",
        });
        return make(id, {
          kind: "anti",
          input,
          inner: goal(node.goal, arguments_),
          correlation: node.requiredBindings,
          columns: input.columns,
          semantics: "set",
        });
      }
      default:
        throw new RelationalFailure(
          "invalid",
          "reachability-input",
          "Recognized graph input is not a positive normalized arm.",
        );
    }
  };
  // Membership and recovery can reference the same fixed invocation. Share its
  // graph while retaining each reference's output columns and call sites.
  const sharedFixedInputs = new Map<string, Operator & ReachabilityCheck>();
  const build = (
    original: Extract<Operator, { kind: "reference" | "scan" }>,
    selection: typeof selected extends Map<string, infer V> ? V : never,
  ): Operator => {
    const { candidate, invocations } = selection;
    const fixed =
      invocations.every((invocation) =>
        invocation.inputs.every((input) => input.origin.kind !== "relational"),
      ) &&
      new Set(
        invocations.map((invocation) =>
          stringifyValues(invocation.inputs.map((input) => input.origin)),
        ),
      ).size === 1;
    const sharingKey = fixed
      ? stringifyValues({
          definition: candidate.definition,
          inputs: invocations[0].inputs.map(({ position, origin }) => ({ position, origin })),
        })
      : null;
    const shared = sharingKey === null ? undefined : sharedFixedInputs.get(sharingKey);
    if (shared)
      return {
        ...shared,
        id: original.id,
        origins: original.origins,
        columns: original.columns,
        outputs: original.columns.map((column, position) => ({
          column,
          key: shared.invocation.key[position],
        })),
        calls: [...new Set(invocations.map((invocation) => invocation.call))],
      };
    const prefix = `reachability:${serial++}`;
    const definition = definitions.get(candidate.definition)!;
    const key = definition.formals.map((formal, position) => ({
      ...column(formal),
      id: `${prefix}:key:${position}`,
    }));
    const domains = invocations.map((invocation) => {
      let input = unit(invocation.call);
      const calls = new Set(
        invocation.inputs.flatMap((input) =>
          input.origin.kind === "relational" ? [input.origin.call] : [],
        ),
      );
      for (const call of calls) input = goal(call, input);
      return project(
        invocation.call,
        input,
        invocation.inputs.map((entry) => {
          const origin = entry.origin;
          const call = origin.kind === "relational" ? goals.get(origin.call) : undefined;
          if (call && call.kind !== "relation")
            throw new RelationalFailure(
              "invalid",
              "reachability-input",
              "Invocation producer must be a relation call.",
            );
          return {
            column: key[entry.position],
            value:
              origin.kind === "relational"
                ? expression(
                    (call as Extract<typeof call, { kind: "relation" }>).arguments[origin.position],
                  )
                : origin,
          };
        }),
      );
    });
    const domain =
      domains.length === 1
        ? domains[0]
        : make(invocations[0].call, {
            kind: "union",
            inputs: domains,
            columns: key,
            semantics: "set",
          });
    const values = key.map((column) => ({
      column,
      value: { kind: "column" as const, column: column.id },
    }));
    const arm = (
      head: readonly SemanticTerm[],
      ids: readonly string[],
      origin: string,
    ): Operator => {
      let input = domain;
      for (const position of candidate.contextPositions)
        input = bind(origin, input, expression(head[position]), {
          kind: "column",
          column: key[position].id,
        });
      for (const id of ids) input = goal(id, input);
      return input;
    };
    const edges = candidate.edges.map((witness, index) => {
      const from = column(`${prefix}:edge:${index}:from`),
        to = column(`${prefix}:edge:${index}:to`);
      return {
        witness,
        from,
        to,
        input: project(witness.clause, arm(witness.head, witness.goals, witness.clause), [
          ...values,
          { column: from, value: expression(witness.from) },
          { column: to, value: expression(witness.to) },
        ]),
      };
    });
    const terminals = candidate.terminals.map((witness, index) => {
      const node = column(`${prefix}:terminal:${index}:node`);
      if (witness.kind === "stored") {
        const args = definition.formals.map((variable) => ({
          kind: "variable" as const,
          variable,
        }));
        let input = domain;
        for (const position of candidate.contextPositions)
          input = bind(candidate.definition, input, expression(args[position]), {
            kind: "column",
            column: key[position].id,
          });
        input = relation(candidate.definition, candidate.definition, args, input, true);
        return {
          witness,
          node,
          input: project(candidate.definition, input, [
            ...values,
            { column: node, value: expression(args[candidate.nodePosition]) },
          ]),
        };
      }
      return {
        witness,
        node,
        input: project(witness.clause, arm(witness.head, witness.goals, witness.clause), [
          ...values,
          { column: node, value: expression(witness.head[candidate.nodePosition]) },
        ]),
      };
    });
    const node = { ...key[candidate.nodePosition], id: `${prefix}:node` };
    const result: Operator & ReachabilityCheck = {
      ...original,
      kind: "reachability-check",
      version: REACHABILITY_OPERATOR_VERSION,
      strategy,
      source: candidate,
      outputs: original.columns.map((column, position) => ({ column, key: key[position] })),
      calls: [...new Set(invocations.map((invocation) => invocation.call))],
      invocation: {
        input: domain,
        mode: fixed ? "fixed" : "keyed",
        key,
        context: candidate.contextPositions.map((position) => key[position]),
        start: key[candidate.nodePosition],
      },
      node,
      stateKey: fixed ? [node] : [...key, node],
      edges,
      terminals,
    };
    if (sharingKey !== null) sharedFixedInputs.set(sharingKey, result);
    return result;
  };
  const memo = new Map<Operator, Operator>();
  let count = 0;
  const selectedDefinitions = new Set<string>();
  const rewrite = (op: Operator): Operator => {
    const cached = memo.get(op);
    if (cached) return cached;
    let result = op;
    if (op.kind === "reference") {
      const selections = op.origins.flatMap((origin) =>
        selected.has(origin) ? [selected.get(origin)!] : [],
      );
      // Factoring several distinct calls into one reference needs its own joint domain.
      if (
        selections.length &&
        selections.every(
          (selection) =>
            selection.candidate === selections[0].candidate &&
            stringifyValues(selection.invocations) === stringifyValues(selections[0].invocations),
        )
      ) {
        result = build(op, selections[0]);
        selectedDefinitions.add(selections[0].candidate.definition);
        count++;
      }
    } else if (op.kind === "join")
      result = { ...op, left: rewrite(op.left), right: rewrite(op.right) };
    else if (op.kind === "union") result = { ...op, inputs: op.inputs.map(rewrite) };
    else if (op.kind === "anti")
      result = { ...op, input: rewrite(op.input), inner: rewrite(op.inner) };
    else if ("input" in op) result = { ...op, input: rewrite(op.input) };
    memo.set(op, result);
    return result;
  };
  const root = rewrite(plan.root);
  const execution = plan.definitions.map((definition) => ({
    ...definition,
    input: rewrite(definition.input),
    clauses: definition.clauses.map((clause) => ({ ...clause, input: rewrite(clause.input) })),
  }));
  const proof = plan.checkWithProof && {
    ...plan.checkWithProof,
    batches: plan.checkWithProof.batches.map((batch) => ({
      ...batch,
      input: rewrite(batch.input),
    })),
    ...(plan.checkWithProof.groups
      ? {
          groups: plan.checkWithProof.groups.map((group) => ({
            ...group,
            batch: { ...group.batch, input: rewrite(group.batch.input) },
          })),
        }
      : {}),
  };
  if (!count) return plan;
  const inventory = new Map(
    [...sourceDefinitions, ...(plan.proofSource?.definitions ?? []), ...execution].map(
      (definition) => [definition.id, definition],
    ),
  );
  const live = new Set<string>();
  const recoveryReferences = new Set<string>();
  const dependencies = (op: Operator, recovery?: string) => {
    if (op.kind === "reference") {
      if (op.definition === recovery) recoveryReferences.add(op.id);
      else live.add(op.definition);
    }
    for (const child of operatorChildren(op)) dependencies(child, recovery);
  };
  dependencies(root);
  const nodes = new Map(proof?.nodes.map((node) => [node.id, node]));
  const recoveryOwners = new Set(selectedDefinitions);
  for (const mapping of plan.semantic.normalization?.definitions ?? [])
    if (selectedDefinitions.has(mapping.definition)) recoveryOwners.add(mapping.sourceDefinition);
  for (const batch of proof?.batches ?? []) {
    const owner = nodes.get(batch.claims[0]?.node)?.origin;
    dependencies(batch.input, owner && recoveryOwners.has(owner) ? owner : undefined);
  }
  for (const group of proof?.groups ?? []) dependencies(group.batch.input);
  for (const id of live) {
    const definition = inventory.get(id);
    if (!definition)
      throw new RelationalFailure(
        "invalid",
        "missing-definition",
        `Reachability dependency ${id} is unavailable.`,
      );
    dependencies(definition.input);
    definition.clauses.forEach((clause) => dependencies(clause.input));
  }
  const retained = [...live].map((id) => inventory.get(id)!);
  const regions = new Map(
    [...loweredSource.fixedpoints, ...plan.fixedpoints].map((region) => [region.id, region]),
  );
  const fixedpoints = [...regions.values()].filter((region) =>
    region.members.some((member) => live.has(member.definition)),
  );
  const semanticToOperators: Record<string, string[]> = {};
  const seen = new Set<string>();
  const index = (op: Operator) => {
    if (seen.has(op.id)) return;
    seen.add(op.id);
    for (const origin of op.origins) (semanticToOperators[origin] ??= []).push(op.id);
    operatorChildren(op).forEach(index);
  };
  index(root);
  retained.forEach((definition) => {
    index(definition.input);
    definition.clauses.forEach((clause) => index(clause.input));
  });
  proof?.batches.forEach((batch) => index(batch.input));
  proof?.groups?.forEach((group) => index(group.batch.input));
  return {
    ...plan,
    root,
    definitions: retained,
    fixedpoints,
    transitiveClosures: plan.transitiveClosures.filter((closure) => live.has(closure.definition)),
    semanticToOperators,
    ...(proof ? { checkWithProof: proof } : {}),
    proofSource: plan.proofSource ? { ...plan.proofSource, definitions: [] } : undefined,
    reachabilitySource: {
      strategy,
      semantic: source,
      recoveryReferences: [...recoveryReferences],
      definitions: [...sourceDefinitions, ...(plan.proofSource?.definitions ?? [])],
      ...(plan.checkWithProof ? { proof: plan.checkWithProof } : {}),
    },
  };
}

export function operatorChildren(op: Operator): readonly Operator[] {
  if (op.kind === "reachability-check") return reachabilityChildren(op);
  if (op.kind === "join") return [op.left, op.right];
  if (op.kind === "union") return op.inputs;
  if (op.kind === "anti") return [op.input, op.inner];
  if ("input" in op) return [op.input];
  return [];
}

export function mapReachabilityChildren<T extends ReachabilityCheck>(
  op: T,
  map: (input: Operator) => Operator,
): T {
  return {
    ...op,
    invocation: { ...op.invocation, input: map(op.invocation.input) },
    edges: op.edges.map((edge) => ({ ...edge, input: map(edge.input) })),
    terminals: op.terminals.map((terminal) => ({ ...terminal, input: map(terminal.input) })),
  };
}

export function mapOperatorChildren(op: Operator, map: (input: Operator) => Operator): Operator {
  if (op.kind === "reachability-check") return mapReachabilityChildren(op, map);
  if (op.kind === "join") return { ...op, left: map(op.left), right: map(op.right) };
  if (op.kind === "union") return { ...op, inputs: op.inputs.map(map) };
  if (op.kind === "anti") return { ...op, input: map(op.input), inner: map(op.inner) };
  if ("input" in op) return { ...op, input: map(op.input) };
  return op;
}
