import { groundType } from "../goal-ir/compile-program.js";
import { createMaintainedClosureAnalysis } from "../goal-ir/maintained-closure.js";
import {
  operatorChildren,
  reachabilityChildren,
  REACHABILITY_OPERATOR_VERSION,
} from "./reachability.js";
import { stringifyValues } from "@useverdict/values";
import { walkBindingPaths } from "../goal-ir/binding-paths.js";
import type { Diagnostic } from "../goal-ir/types.js";
import { createTransitivityRecognizer } from "./transitivity.js";
import { proofRouteExpressions } from "./proof-route.js";
import type { ProofRouteExecution } from "./acyclic-proof.js";
import type { Expression, Operator, RelationalPlan, SupportReference } from "./types.js";

/** Verifies physical availability, positional union schemas, and retained tuple identity. */
export function verifyRelational(plan: RelationalPlan): readonly Diagnostic[] {
  const errors: Diagnostic[] = [];
  const report = (code: string, node: Operator, reason: string) =>
    errors.push({ code, reason, nodeIds: node.origins });
  const definitions = new Map(
    [
      ...(plan.reachabilitySource?.definitions ?? []),
      ...plan.definitions,
      ...(plan.proofSource?.definitions ?? []),
    ].map((definition) => [definition.id, definition]),
  );
  const liveDefinitions = new Set(
    [...plan.definitions, ...(plan.proofSource?.definitions ?? [])].map(
      (definition) => definition.id,
    ),
  );
  const recoveryReferences = new Set(plan.reachabilitySource?.recoveryReferences ?? []);
  for (const selection of plan.maintainedClosures ?? []) {
    const metadata = plan.semantic.recursionAnalysis;
    const analysis = metadata ? createMaintainedClosureAnalysis(metadata.source) : undefined;
    const expected = analysis?.consumers.find(
      (consumer) => consumer.definition === selection.consumer.definition,
    );
    const graph = analysis?.graphs.find((graph) => graph.key === selection.consumer.graphKey);
    const selectedDefinitions = plan.semantic.definitions
      .filter(
        (definition) =>
          definition.region !== null &&
          definition.predicate.name === selection.consumer.predicate.name &&
          definition.predicate.arity === 2,
      )
      .map((definition) => definition.id);
    if (
      stringifyValues(expected) !== stringifyValues(selection.consumer) ||
      stringifyValues(graph) !== stringifyValues(selection.capability.graph) ||
      stringifyValues(selectedDefinitions) !== stringifyValues(selection.definitions) ||
      selection.capability.state !== "ready" ||
      selection.capability.table !== `verdict_closure_${selection.capability.id}` ||
      !Number.isSafeInteger(selection.capability.id) ||
      selection.capability.id < 1 ||
      !Number.isSafeInteger(selection.capability.generation) ||
      selection.capability.generation < 1
    )
      report(
        "maintained-closure-contract",
        plan.root,
        "Maintained closure selection must retain a compatible verified consumer, graph and generation.",
      );
  }
  const operators = new Map<string, Operator>();
  const literals = new Map(plan.semantic.literals.map((l) => [l.id, l.value]));
  const goals = new Map(plan.semantic.goals.map((g) => [g.id, g]));
  const validOrigins = new Set([
    ...goals.keys(),
    ...plan.semantic.definitions.flatMap((d) => [d.id, ...d.clauses.map((c) => c.id)]),
  ]);
  const demands = new Map(plan.demands.map((d) => [d.id, d]));

  function visit(op: Operator, captures: readonly string[] = []): void {
    operators.set(op.id, op);
    const check = (expression: Expression, available: readonly string[]) => {
      if (expression.kind === "column" && !available.includes(expression.column))
        report("missing-column", op, `Column ${expression.column} is unavailable.`);
    };
    const schema = (node: Operator) => node.columns.map((c) => c.id);
    if (!op.origins.length)
      report("missing-provenance", op, "Every relational operator must retain semantic origins.");
    const expected =
      op.kind === "select" || op.kind === "anti"
        ? op.input.columns
        : op.kind === "join"
          ? [...op.left.columns, ...op.right.columns]
          : null;
    if (expected && stringifyValues(expected) !== stringifyValues(op.columns))
      report("operator-schema", op, "Operator output must retain the complete input schema.");
    if (new Set(schema(op)).size !== op.columns.length)
      report("duplicate-column", op, "An operator repeats a scoped column.");
    switch (op.kind) {
      case "reachability-check": {
        const source = plan.semantic.authorizationReachability;
        const candidate = source?.candidates.find(
          (candidate) => candidate.definition === op.source.definition,
        );
        const same = (left: unknown, right: unknown) =>
          stringifyValues(left) === stringifyValues(right);
        const key = op.invocation.key;
        const definition = source?.source.definitions.find(
          (definition) => definition.id === op.source.definition,
        );
        const expectedState = op.invocation.mode === "fixed" ? [op.node] : [...key, op.node];
        const invocations = source?.invocations.filter((invocation) =>
          op.calls.includes(invocation.call),
        );
        const fixed =
          invocations?.every(
            (invocation) =>
              invocation.kind === "bound" &&
              invocation.inputs.every((input) => input.origin.kind !== "relational"),
          ) &&
          new Set(
            invocations?.map((invocation) =>
              invocation.kind === "bound"
                ? stringifyValues(invocation.inputs.map((input) => input.origin))
                : "fallback",
            ),
          ).size === 1;
        if (
          op.version !== REACHABILITY_OPERATOR_VERSION ||
          (op.strategy !== "resource-first-v1" && op.strategy !== "actor-first-v1") ||
          plan.reachabilitySource?.strategy !== op.strategy ||
          !same(candidate, op.source) ||
          !definition ||
          key.length !== definition.formals.length ||
          op.columns.length !== key.length ||
          op.semantics !== "set" ||
          !same(
            op.outputs.map((output) => output.column),
            op.columns,
          ) ||
          !same(
            op.outputs.map((output) => output.key),
            key,
          ) ||
          !same(op.node.type, key[op.source.nodePosition]?.type) ||
          !op.calls.every(
            (call) =>
              op.origins.includes(call) ||
              source?.mappings.some(
                (mapping) => mapping.source === call && op.origins.includes(mapping.execution),
              ),
          ) ||
          !op.origins.some((origin) => plan.semanticToOperators[origin]?.includes(op.id)) ||
          !same(op.invocation.input.columns, key) ||
          !same(
            op.invocation.context,
            op.source.contextPositions.map((position) => key[position]),
          ) ||
          !same(op.invocation.start, key[op.source.nodePosition]) ||
          !same(op.stateKey, expectedState) ||
          new Set(expectedState.map((column) => column.id)).size !== expectedState.length ||
          !op.calls.length ||
          !invocations?.length ||
          (op.invocation.mode === "fixed" && !fixed) ||
          !op.calls.every((call) =>
            source?.invocations.some(
              (invocation) =>
                invocation.call === call &&
                invocation.kind === "bound" &&
                invocation.definition === op.source.definition,
            ),
          ) ||
          !same(
            op.edges.map((edge) => edge.witness),
            op.source.edges,
          ) ||
          !same(
            op.terminals.map((terminal) => terminal.witness),
            op.source.terminals,
          ) ||
          op.edges.some((edge) => !same(edge.input.columns, [...key, edge.from, edge.to])) ||
          op.terminals.some((terminal) => !same(terminal.input.columns, [...key, terminal.node]))
        )
          report(
            "reachability-contract",
            op,
            "Reachability must retain complete typed invocation keys, output arity, graph arms and source witnesses.",
          );
        // Graph domains must be standalone relations, never correlated recursive subqueries.
        reachabilityChildren(op).forEach((child) => visit(child));
        break;
      }
      case "scan":
      case "reference": {
        const d = definitions.get(op.definition);
        if (
          !d ||
          (op.kind === "reference" &&
            !liveDefinitions.has(op.definition) &&
            !recoveryReferences.has(op.id))
        )
          report(
            "missing-definition",
            op,
            "A relation reference has no execution definition or explicit recovery mapping.",
          );
        else if (d.columns.length !== op.columns.length)
          report("reference-schema", op, "Reference arity does not match its definition.");
        break;
      }
      case "project":
        visit(op.input, captures);
        for (const item of op.values) check(item.value, [...schema(op.input), ...captures]);
        if (stringifyValues(op.values.map((v) => v.column)) !== stringifyValues(op.columns))
          report("projection-schema", op, "Projected values do not match the output schema.");
        break;
      case "select":
        visit(op.input, captures);
        if (op.predicate.kind === "literal-set") {
          const { value, literals: members } = op.predicate;
          check(value, schema(op.input));
          const values = members.map((m) =>
            m.kind === "policy-literal" ? literals.get(m.literal) : undefined,
          );
          const sources = new Set<string>();
          for (const origin of op.origins) {
            const goal = goals.get(origin);
            if (goal?.kind !== "relation") continue;
            const demand = goal.reference.demand && demands.get(goal.reference.demand);
            goal.arguments.forEach((arg, position) => {
              if (arg.kind !== "policy-literal") return;
              if (
                goal.reference.demand &&
                (!demand ||
                  demand.definition !== goal.reference.definition ||
                  !demand.inputs.some(
                    (i) =>
                      i.position === position &&
                      i.source.kind === "policy-literal" &&
                      i.source.literal === arg.literal,
                  ))
              )
                return;
              sources.add(arg.literal);
            });
          }
          if (
            value.kind !== "column" ||
            members.length < 2 ||
            values.some((v) => !v) ||
            new Set(values.map((v) => stringifyValues(v))).size !== members.length ||
            new Set(values.map((v) => v && stringifyValues(groundType(v)))).size !== 1 ||
            members.some((m) => !sources.has(m.literal)) ||
            op.origins.some(
              (id) => !validOrigins.has(id) || !plan.semanticToOperators[id]?.includes(op.id),
            ) ||
            plan.semantic.result.kind === "proof" ||
            plan.proofSource
          )
            report(
              "literal-set-contract",
              op,
              "A literal set requires a bound column and distinct, equally typed policy literals with their original calls and demands.",
            );
          break;
        }
        for (const e of op.predicate.kind === "type"
          ? [op.predicate.value]
          : [op.predicate.left, op.predicate.right])
          check(e, [...schema(op.input), ...captures]);
        break;
      case "join":
        visit(op.left, captures);
        visit(op.right, captures);
        break;
      case "union":
        for (const input of op.inputs) {
          visit(input, captures);
          if (
            input.columns.length !== op.columns.length ||
            input.columns.some(
              (c, i) => stringifyValues(c.type) !== stringifyValues(op.columns[i].type),
            )
          )
            report("union-schema", op, "Union branches disagree on typed columns.");
        }
        break;
      case "anti":
        visit(op.input, captures);
        for (const c of op.correlation)
          if (![...schema(op.input), ...captures].includes(c))
            report("unbound-correlation", op, `Correlation ${c} is unavailable.`);
        visit(op.inner, [...captures, ...op.correlation]);
        break;
      case "exists":
        visit(op.input, captures);
        break;
    }
  }
  for (const d of [...plan.definitions, ...(plan.proofSource?.definitions ?? [])]) {
    visit(d.input);
    if (d.tupleKey.some((c) => !d.columns.some((column) => column.id === c)))
      report("missing-tuple-key", d.input, "A definition lost a tuple identity column.");
  }
  visit(plan.root);
  const strategyRegions = new Set<string>();
  const recognizeTransitivity = createTransitivityRecognizer(plan.semantic);
  const regions = new Map(plan.fixedpoints.map((region) => [region.id, region]));
  const semanticDefinitions = new Map(
    plan.semantic.definitions.map((definition) => [definition.id, definition]),
  );
  for (const strategy of plan.transitiveClosures) {
    visit(strategy.seed);
    const region = regions.get(strategy.region);
    const recognized = region && recognizeTransitivity(region);
    const definition = definitions.get(strategy.definition);
    const semanticDefinition = semanticDefinitions.get(strategy.definition);
    const clauses = new Map(definition?.clauses.map((clause) => [clause.id, clause.input]));
    const step = recognized && clauses.get(recognized.stepClause);
    const selected = operators.get(strategy.seedReference);
    const inputs = definition?.input.kind === "union" ? definition.input.inputs : [];
    const inputSet = new Set(inputs);
    const stored = inputs.filter(
      (input) => input.kind === "scan" && input.definition === strategy.definition,
    );
    const seeds = [...stored, ...(recognized?.seedClauses.map((id) => clauses.get(id)) ?? [])];
    const completeInventory =
      stored.length === (semanticDefinition?.edb === "include" ? 1 : 0) &&
      seeds.every((input) => input !== undefined) &&
      inputs.length === seeds.length + 1 &&
      inputSet.has(strategy.step) &&
      seeds.every((input) => input !== undefined && inputSet.has(input));
    if (
      strategyRegions.has(strategy.region) ||
      !recognized ||
      recognized.definition !== strategy.definition ||
      !definition ||
      !completeInventory ||
      step !== strategy.step ||
      strategy.seed.kind !== "union" ||
      strategy.seed.semantics !== "set" ||
      stringifyValues(strategy.seed.columns) !== stringifyValues(definition.columns) ||
      strategy.seed.inputs.length !== seeds.length ||
      strategy.seed.inputs.some((input, index) => input !== seeds[index]) ||
      selected?.kind !== "reference" ||
      selected.definition !== strategy.definition ||
      !selected.origins.includes(recognized.seedGoal) ||
      !plan.semanticToOperators[recognized.seedGoal]?.includes(strategy.seedReference)
    )
      report(
        "transitivity-strategy",
        strategy.seed,
        "Transitive closure must retain its complete seed, original step and selected semantic reference.",
      );
    strategyRegions.add(strategy.region);
  }
  if (plan.checkWithProof) {
    const trace = plan.checkWithProof;
    const proofSemantic =
      plan.checkWithProof && plan.proofSource ? plan.proofSource.semantic : plan.semantic;
    const descriptors = new Map(trace.nodes.map((node) => [node.id, node]));
    const clauses = new Map(
      proofSemantic.definitions.flatMap((d) => d.clauses.map((c) => [c.id, c] as const)),
    );
    const origins = new Set([
      ...proofSemantic.goals.map((g) => g.id),
      ...clauses.keys(),
      ...definitions.keys(),
    ]);
    if (descriptors.size !== trace.nodes.length)
      report("trace-node", plan.root, "Support descriptors must be unique.");
    for (const descriptor of trace.nodes) {
      if (!origins.has(descriptor.origin))
        report("trace-provenance", plan.root, "Support descriptor lost its semantic origin.");
      if (descriptor.claim.kind === "rule") {
        const claim = descriptor.claim,
          clause = clauses.get(descriptor.origin),
          expectedBindings = clause?.sourceVariables.map((source) => source.name) ?? [],
          sparseSupportRule =
            (plan.semantic.result.kind === "proof" ||
              (!!clause &&
                walkBindingPaths(
                  new Map(proofSemantic.goals.map((goal) => [goal.id, goal])),
                  clause.goal,
                  {
                    bound: new Map(
                      clause.head.flatMap((term) =>
                        term.kind === "variable" ? [[term.variable, []] as const] : [],
                      ),
                    ),
                    pending: [],
                  },
                  () => {},
                ).some(
                  (path) =>
                    path.pending.length > 0 &&
                    clause.sourceVariables.every(
                      (source) =>
                        claim.bindings.includes(source.name) || !path.bound.has(source.variable),
                    ),
                ))) &&
            claim.bindings.every(
              (name, index) =>
                expectedBindings.indexOf(name) >= 0 &&
                (index === 0 ||
                  expectedBindings.indexOf(claim.bindings[index - 1]) <
                    expectedBindings.indexOf(name)),
            );
        if (
          !clause ||
          claim.arity !== clause.head.length ||
          descriptor.arity !== clause.head.length + claim.bindings.length ||
          (!sparseSupportRule &&
            stringifyValues(claim.bindings) !== stringifyValues(expectedBindings)) ||
          !proofSemantic.provenance.some(
            (p) => p.clause === descriptor.origin && p.ruleIndex === claim.ruleIndex,
          )
        )
          report(
            "trace-provenance",
            plan.root,
            "Support rules must retain original rule indices and declared source bindings.",
          );
      }
    }
    const reference = (ref: SupportReference, input: Operator) => {
      const descriptor = descriptors.get(ref.node);
      if (!descriptor || descriptor.arity !== ref.terms.length)
        report(
          "trace-edge",
          input,
          "Support references must identify a descriptor with its complete grounded key.",
        );
      for (const term of ref.terms)
        if (term.kind === "column" && !input.columns.some((column) => column.id === term.column))
          report("trace-column", input, "Support key requires an unavailable binding column.");
      if (descriptor?.claim.kind === "rule") {
        const clause = clauses.get(descriptor.origin);
        if (clause) {
          const selected = descriptor.claim.bindings.map((name) =>
            clause.sourceVariables.find((source) => source.name === name),
          );
          const expected = [
            ...clause.head.map((term) =>
              term.kind === "variable" ? { kind: "column", column: term.variable } : term,
            ),
            ...selected
              .filter((source) => source !== undefined)
              .map((source) => ({
                kind: "column",
                column: source.variable,
              })),
          ];
          if (stringifyValues(ref.terms) !== stringifyValues(expected))
            report(
              "trace-provenance",
              input,
              "Support rule keys must preserve head terms and exact source-variable columns.",
            );
        }
      }
    };
    for (const batch of trace.batches) {
      visit(batch.input);
      batch.claims.forEach((claim) => reference(claim, batch.input));
      batch.edges.forEach((edge) => {
        reference(edge.parent, batch.input);
        reference(edge.child, batch.input);
        if (!Number.isSafeInteger(edge.order) || edge.order < 0)
          report("trace-edge", batch.input, "Support edge order must be a nonnegative integer.");
      });
      for (const guard of [
        ...(batch.unlessStored ? [batch.unlessStored] : []),
        ...(batch.unlessStoredAlso ?? []),
      ]) {
        const definition = definitions.get(guard.definition);
        if (!definition || guard.terms.length !== definition.columns.length)
          report(
            "trace-provenance",
            batch.input,
            "Stored-fact precedence requires the complete typed head.",
          );
        for (const term of guard.terms)
          if (
            term.kind === "column" &&
            !batch.input.columns.some((column) => column.id === term.column)
          )
            report("trace-column", batch.input, "Stored-fact precedence lost a head binding.");
      }
    }
    for (const group of trace.groups ?? []) {
      visit(group.batch.input);
      for (const term of [group.selection, ...group.expressions])
        if (
          term.kind === "column" &&
          !group.batch.input.columns.some((column) => column.id === term.column)
        )
          report("trace-column", group.batch.input, "Proof route requires an unavailable column.");
      if (group.indexes.some((index) => !trace.batches[index]))
        report("trace-provenance", group.batch.input, "Proof group references an unknown route.");
    }
    const routeGroups = new Map(trace.groups?.map((group) => [group.indexes[0], group]) ?? []);
    for (const route of trace.acyclicRoutes ?? []) {
      visit(route.batch.input);
      const checkExpression = (expression: Expression): void => {
        if (
          expression.kind === "column" &&
          !route.batch.input.columns.some((column) => column.id === expression.column)
        )
          report(
            "trace-column",
            route.batch.input,
            "Composed Proof requires an unavailable binding column.",
          );
        if (expression.kind === "term-type") checkExpression(expression.value);
      };
      const checkStep = (step: ProofRouteExecution): void => {
        const original = trace.batches[step.index];
        const group = routeGroups.get(step.index);
        if (
          !Number.isSafeInteger(step.index) ||
          step.index < 0 ||
          !original ||
          step.terms.length !== (group?.expressions ?? proofRouteExpressions(original)).length ||
          !!step.selection !== !!group
        )
          report(
            "trace-provenance",
            route.batch.input,
            "Composed Proof must retain a complete original route binding tuple.",
          );
        for (const term of [...step.terms, ...(step.selection ? [step.selection] : [])])
          checkExpression(term);
        for (const guard of [
          ...(step.batch.unlessStored ? [step.batch.unlessStored] : []),
          ...(step.batch.unlessStoredAlso ?? []),
        ]) {
          const definition = definitions.get(guard.definition);
          if (!definition || guard.terms.length !== definition.columns.length)
            report(
              "trace-provenance",
              route.batch.input,
              "Composed Proof must retain a complete stored-fact precedence guard.",
            );
          guard.terms.forEach(checkExpression);
        }
        for (const task of step.tasks ?? []) {
          const descriptor = descriptors.get(task.node);
          if (!descriptor || task.terms.length !== descriptor.arity)
            report(
              "trace-reference",
              route.batch.input,
              "Composed Proof must retain complete pending support keys.",
            );
          task.terms.forEach(checkExpression);
        }
        step.extraSteps?.forEach(checkStep);
      };
      checkStep(route);
    }
    reference(trace.root, {
      ...plan.root,
      columns: [],
    });
  }
  const mapped = [...operators.values()].filter(
    (op): op is Extract<Operator, { kind: "scan" | "reference" }> =>
      (op.kind === "scan" || op.kind === "reference") && op.literalDemands !== undefined,
  );
  if (mapped.length) {
    const contexts = [plan.semantic, plan.proofSource?.semantic, plan.reachabilitySource?.semantic]
      .filter((semantic) => semantic !== undefined)
      .map((semantic) => ({
        goals: new Map(semantic.goals.map((goal) => [goal.id, goal])),
        demands: new Map(semantic.demands.map((demand) => [demand.id, demand])),
        definitions: new Map(semantic.definitions.map((definition) => [definition.id, definition])),
        literals: new Map(semantic.literals.map((literal) => [literal.id, literal.value])),
        clauses: new Map(
          semantic.definitions.flatMap((definition) =>
            definition.clauses.map((clause) => [clause.scope, clause] as const),
          ),
        ),
        scopes: new Map(semantic.scopes.map((scope) => [scope.id, scope])),
      }));
    const parents = new Map<string, Operator[]>();
    for (const parent of operators.values())
      for (const child of operatorChildren(parent))
        parents.set(child.id, [...(parents.get(child.id) ?? []), parent]);
    for (const op of mapped) {
      const ancestors = new Set<Operator>();
      const pending = [...(parents.get(op.id) ?? [])];
      while (pending.length) {
        const parent = pending.pop()!;
        if (ancestors.has(parent)) continue;
        ancestors.add(parent);
        pending.push(...(parents.get(parent.id) ?? []));
      }
      const alternatives = op.literalDemands!;
      const valid =
        op.demand === null &&
        alternatives.length >= 2 &&
        new Set(alternatives.map((alternative) => alternative.origin)).size ===
          alternatives.length &&
        contexts.some((context) =>
          alternatives.every((alternative) => {
            const call = context.goals.get(alternative.origin);
            const demand = context.demands.get(alternative.demand);
            const definition = context.definitions.get(op.definition);
            const clause = call && context.clauses.get(call.scope);
            if (
              !call ||
              call.kind !== "relation" ||
              !demand ||
              !clause ||
              context.scopes.get(clause.scope)?.captures.length !== 0 ||
              !definition ||
              definition.region !== null ||
              definition.clauses.length !== 0 ||
              call.reference.definition !== op.definition ||
              call.reference.specialization !== op.specialization ||
              call.reference.demand !== alternative.demand ||
              demand.definition !== op.definition ||
              demand.specialization !== op.specialization ||
              !op.origins.includes(call.id) ||
              alternative.bindings.length === 0 ||
              new Set(alternative.bindings.map((binding) => binding.position)).size !==
                alternative.bindings.length
            )
              return false;
            const originalPositions = demand.inputs.flatMap((input) => {
              const argument = call.arguments[input.position];
              return input.source.kind === "policy-literal" &&
                argument?.kind === "policy-literal" &&
                input.source.literal === argument.literal &&
                input.boundBy.length === 0 &&
                context.literals.get(argument.literal)?.kind === "constant"
                ? [input.position]
                : [];
            });
            if (
              stringifyValues(originalPositions) !==
              stringifyValues(alternative.bindings.map((binding) => binding.position))
            )
              return false;
            return alternative.bindings.every((binding) => {
              const argument = call.arguments[binding.position];
              const input = demand.inputs.find((input) => input.position === binding.position);
              const source = op.columns[binding.position];
              if (
                !source ||
                argument?.kind !== "policy-literal" ||
                argument.literal !== binding.literal ||
                input?.source.kind !== "policy-literal" ||
                input.source.literal !== binding.literal ||
                input.boundBy.length !== 0 ||
                context.literals.get(binding.literal)?.kind !== "constant"
              )
                return false;
              const equality = [...ancestors].some(
                (parent) =>
                  parent.kind === "select" &&
                  parent.predicate.kind === "equal" &&
                  parent.predicate.left.kind === "column" &&
                  parent.predicate.right.kind === "column" &&
                  ((parent.predicate.left.column === binding.column &&
                    parent.predicate.right.column === source.id) ||
                    (parent.predicate.right.column === binding.column &&
                      parent.predicate.left.column === source.id)),
              );
              const row = [...operators.values()].some(
                (row) =>
                  row.kind === "project" &&
                  row.origins.includes(clause.id) &&
                  row.values.some(
                    (value) =>
                      value.column.id === binding.column &&
                      value.value.kind === "policy-literal" &&
                      value.value.literal === binding.literal,
                  ),
              );
              return equality && row;
            });
          }),
        );
      if (!valid)
        report(
          "literal-demand-contract",
          op,
          "Shared literal demands must retain original EDB calls and inputs, correlated domain rows and argument equalities.",
        );
    }
  }
  return errors;
}
