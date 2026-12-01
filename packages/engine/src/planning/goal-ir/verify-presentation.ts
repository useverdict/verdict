import {
  primitiveQualifierType,
  reservedIdentityTypeMessage,
  sameTermType,
} from "../../type-symbols.js";
import { stringifyValues } from "@useverdict/values";
import type { Diagnostic, SemanticPlan, SemanticTerm, SourceNode, SourceTerm } from "./types.js";

/** Check display descriptors against semantic claims without reconstructing source rules. */
export function verifyPresentation(plan: SemanticPlan): readonly Diagnostic[] {
  const diagnostics: Diagnostic[] = [];
  const report = (code: string, reason: string, ...nodeIds: string[]) =>
    diagnostics.push({ code: `presentation-${code}`, reason, nodeIds });
  const presentation = plan.presentation;
  if (presentation === null) {
    if (plan.specialization.presentation !== null && !plan.proofSource?.presentation)
      report(
        "query-presentation-mismatch",
        "Source-less plans cannot declare presentation identity",
        plan.root,
      );
    return diagnostics;
  }
  if (!presentation || presentation.version !== "source-presentation-v1") {
    report("missing", "Presentation must be a supported descriptor or explicit null", plan.root);
    return diagnostics;
  }
  const goals = new Map(plan.goals.map((g) => [g.id, g]));
  const scopes = new Map(plan.scopes.map((s) => [s.id, s]));
  const variables = new Map(plan.variables.map((v) => [v.id, v]));
  const provenance = new Map(plan.provenance.map((p) => [p.node, p]));
  const clauses = new Map(
    plan.definitions.flatMap((d) => d.clauses.map((c) => [c.id, c] as const)),
  );
  const names = new Map(
    [...clauses].map(([id, c]) => [
      id,
      new Map((c.sourceVariables ?? []).map((v) => [v.variable, v.name])),
    ]),
  );
  const queryNames = new Map<string, string>();
  if (plan.result.kind !== "check")
    for (const output of plan.result.outputs)
      if (output.value.kind === "variable") queryNames.set(output.value.variable, output.name);
  const nodes = new Map<string, SourceNode>();
  const sourceGoals = new Set<string>();
  const byClause = new Map<string, Set<string>>();
  for (const node of presentation.nodes) {
    if (nodes.has(node.id) || sourceGoals.has(node.goal))
      report("duplicate-source", "Source IDs and their semantic goals must be unique", node.id);
    nodes.set(node.id, node);
    sourceGoals.add(node.goal);
    if (node.clause !== null) {
      let owned = byClause.get(node.clause);
      if (!owned) byClause.set(node.clause, (owned = new Set()));
      owned.add(node.id);
    }
  }
  const synthesized = new Map<string, (typeof presentation.synthesized)[number]>();
  const synthesizedByClause = new Map<string, (typeof presentation.synthesized)[number][]>();
  for (const entry of presentation.synthesized) {
    if (synthesized.has(entry.goal))
      report("duplicate-synthesized", "Synthesized goals must have unique ownership", entry.goal);
    synthesized.set(entry.goal, entry);
    if (sourceGoals.has(entry.goal))
      report(
        "synthesized-as-source",
        "A synthesized goal cannot also be a source occurrence",
        entry.goal,
      );
    const clause = clauses.get(entry.clause);
    const goal = goals.get(entry.goal);
    if (
      !clause ||
      !goal ||
      (!clause.sourceVariables.some(
        (binding) => variables.get(binding.variable)?.scope === goal.scope,
      ) &&
        goal.scope !== clause.scope) ||
      provenance.get(entry.goal)?.clause !== entry.clause
    )
      report(
        "synthesized-owner",
        "Synthesized goal does not belong to its declared clause",
        entry.goal,
      );
    let owned = synthesizedByClause.get(entry.clause);
    if (!owned) synthesizedByClause.set(entry.clause, (owned = []));
    owned.push(entry);
  }
  for (const goal of plan.goals)
    if (!sourceGoals.has(goal.id) && !synthesized.has(goal.id))
      report(
        "missing-goal",
        "Every semantic goal needs source or synthesized classification",
        goal.id,
      );

  const checkTerms = (
    source: readonly SourceTerm[],
    semantic: readonly SemanticTerm[],
    scopeId: string,
    clause: string | null,
    owner: string,
  ) => {
    if (source.length !== semantic.length)
      report("term-arity", "Source term positions must match semantic terms", owner);
    for (const [i, term] of source.entries()) {
      const expected = semantic[i];
      if (term.kind === "variable") {
        const variable = variables.get(term.variable);
        const scope = scopes.get(scopeId);
        const expectedName =
          clause === null ? queryNames.get(term.variable) : names.get(clause)?.get(term.variable);
        if (
          expected?.kind !== "variable" ||
          expected.variable !== term.variable ||
          !variable ||
          !scope ||
          ![...scope.variables, ...scope.captures].includes(term.variable) ||
          typeof term.name !== "string" ||
          (clause !== null && expectedName === undefined) ||
          (expectedName !== undefined && term.name !== expectedName)
        )
          report(
            "foreign-display-variable",
            "Display variable must retain its semantic scope and source name",
            owner,
          );
        const qualifier =
          typeof term.qualifier === "string"
            ? (primitiveQualifierType(term.qualifier) ??
              (reservedIdentityTypeMessage(term.qualifier)
                ? undefined
                : { kind: "identity" as const, type: term.qualifier }))
            : undefined;
        if (
          term.qualifier !== null &&
          (typeof term.qualifier !== "string" ||
            (term.qualifier !== "" &&
              (!variable || !qualifier || !sameTermType(variable.type, qualifier))))
        )
          report(
            "qualifier",
            "Source qualifier must agree with its semantic type obligation",
            owner,
          );
        if (clause === null) {
          if ([...queryNames].some(([id, name]) => name === term.name && id !== term.variable))
            report(
              "query-presentation-mismatch",
              "Query names must preserve variable identity",
              owner,
            );
          queryNames.set(term.variable, term.name);
        }
      } else if (!same(term, expected))
        report(
          "term-origin",
          "Source literals and slots must retain exact semantic origins",
          owner,
        );
    }
  };

  for (const node of presentation.nodes) {
    const nodeId = node.id;
    const goal = goals.get(node.goal);
    if (!goal) {
      report("foreign-goal", "Source occurrence refers to a missing semantic goal", node.id);
      continue;
    }
    if (
      node.scope !== goal.scope ||
      provenance.get(goal.id)?.clause !== node.clause ||
      (node.clause !== null && !clauses.has(node.clause)) ||
      (node.clause === null && (node.id !== presentation.root || goal.id !== plan.root))
    )
      report(
        "source-owner",
        "Source occurrence must belong to its semantic clause or query",
        node.id,
      );
    if (node.kind === "call" && goal.kind === "relation") {
      if (node.definition !== goal.reference.definition || node.recipe !== "relation-call-v1")
        report(
          "call",
          "Source call must reference its semantic definition and constructor",
          node.id,
        );
      checkTerms(node.arguments, goal.arguments, node.scope, node.clause, node.id);
    } else if (node.kind === "comparison" && (goal.kind === "compare" || goal.kind === "equal")) {
      if (
        node.operator !== (goal.kind === "equal" ? "eq" : goal.operator) ||
        node.recipe !== "comparison-v1"
      )
        report("comparison", "Source comparison must retain its operator and constructor", node.id);
      checkTerms(
        [node.left, node.right],
        [goal.left, goal.right],
        node.scope,
        node.clause,
        node.id,
      );
    } else if (
      (node.kind === "and" && goal.kind === "and") ||
      (node.kind === "or" && goal.kind === "or")
    ) {
      const expected = goal.kind === "and" ? goal.goals : goal.branches.map((b) => b.goal);
      if (
        node.recipe !== "source-boolean-v1" ||
        !same(
          node.children.map((id) => nodes.get(id)?.goal),
          expected,
        )
      )
        report(
          "reordered-source-children",
          "Source Boolean children must match semantic order exactly",
          node.id,
        );
    } else if (node.kind === "not" && goal.kind === "not") {
      const sourceGoal = nodes.get(node.child)?.goal;
      const qualified = (scopes.get(goal.innerScope)?.variables ?? [])
        .map((id) => variables.get(id)!)
        .filter((variable) => variable.type.kind !== "any");
      const wrapper = goals.get(goal.goal);
      const entries = (
        node.clause === null ? [] : (synthesizedByClause.get(node.clause) ?? [])
      ).filter((entry) => goals.get(entry.goal)?.scope === goal.innerScope);
      const checks = entries.filter((entry) => entry.purpose === "qualifier-check");
      const wrappers = entries.filter((entry) => entry.purpose === "qualifier-wrapper");
      const wrapped =
        qualified.length > 0 &&
        wrapper?.kind === "and" &&
        wrappers.length === 1 &&
        wrappers[0].goal === goal.goal &&
        same(wrapper.goals, [sourceGoal, ...checks.map((entry) => entry.goal)]) &&
        checks.length === qualified.length &&
        checks.every((entry, i) => {
          const check = goals.get(entry.goal);
          return (
            check?.kind === "type" &&
            check.term.kind === "variable" &&
            check.term.variable === qualified[i].id &&
            same(check.type, qualified[i].type)
          );
        });
      if (
        node.recipe !== "source-not-v1" ||
        (qualified.length > 0 ? !wrapped : sourceGoal !== goal.goal || entries.length > 0)
      )
        report(
          "not-child",
          "Source NOT must retain its semantic child and local qualifier checks",
          node.id,
        );
    } else if (node.kind === "unit" && goal.kind === "true") {
      if (node.recipe !== "bodyless-rule-empty-and-v1")
        report("unit", "Bodyless rules require the empty-AND constructor", nodeId);
    } else report("goal-kind", "Source constructor does not match its semantic goal", node.id);
  }

  if (
    !same(
      presentation.definitions.map((d) => d.definition),
      plan.definitions.map((d) => d.id),
    )
  )
    report(
      "definitions",
      "Presentation must cover selected definitions exactly and in order",
      plan.root,
    );
  const semanticDefinitions = new Map(plan.definitions.map((d) => [d.id, d]));
  for (const descriptor of presentation.definitions) {
    const definition = semanticDefinitions.get(descriptor.definition);
    if (!definition) continue;
    const recipe = descriptor.recipe;
    if (
      recipe.kind !== "relation-alternatives-v1" ||
      recipe.noApplicableClause !== "pattern" ||
      recipe.oneDerivedAlternative !== "inline" ||
      recipe.manyAlternatives !== "or" ||
      recipe.recursionCut !== "fixedpoint" ||
      recipe.storedFacts !== "additive"
    )
      report(
        "definition-recipe",
        "Relation presentation requires explicit additive constructor recipes",
        definition.id,
      );
    if (
      !same(
        descriptor.clauses.map((c) => c.clause),
        definition.clauses.map((c) => c.id),
      )
    )
      report(
        "missing-clause-presentation",
        "Clause presentation must cover its definition exactly and in order",
        definition.id,
      );
    const ownedClauses = new Set(definition.clauses.map((c) => c.id));
    for (const display of descriptor.clauses) {
      const clause = clauses.get(display.clause);
      if (!clause || !ownedClauses.has(display.clause)) {
        report("clause-owner", "Clause presentation belongs to another definition", display.clause);
        continue;
      }
      checkTerms(display.head, clause.head, clause.scope, clause.id, clause.id);
      const body = nodes.get(display.body);
      if (!body || body.clause !== clause.id)
        report(
          "clause-body",
          "Clause presentation requires its own source body and inline constructor",
          clause.id,
        );
      const entries = (synthesizedByClause.get(clause.id) ?? []).filter(
        (entry) => goals.get(entry.goal)?.scope === clause.scope,
      );
      const checks = entries.filter((s) => s.purpose === "qualifier-check");
      const wrappers = entries.filter((s) => s.purpose === "qualifier-wrapper");
      const qualified = (scopes.get(clause.scope)?.variables ?? [])
        .map((id) => variables.get(id)!)
        .filter((v) => v && v.type.kind !== "any");
      if (
        display.recipe !==
        (qualified.length ? "inline-body-with-qualifier-wrapper-v1" : "inline-body-v1")
      )
        report(
          "qualifier-wrapper-recipe",
          "Clause presentation recipe must declare whether residual qualifier checks can wrap its source body",
          clause.id,
        );
      if (
        checks.length !== qualified.length ||
        entries.length !== checks.length + wrappers.length ||
        checks.some((entry, i) => {
          const goal = goals.get(entry.goal);
          return (
            goal?.kind !== "type" ||
            goal.term.kind !== "variable" ||
            goal.term.variable !== qualified[i]?.id ||
            !same(goal.type, qualified[i]?.type)
          );
        })
      )
        report(
          "qualifier-checks",
          "Qualifier checks must match every qualified clause variable in declaration order",
          clause.id,
        );
      if (qualified.length === 0) {
        if (wrappers.length || clause.goal !== body?.goal)
          report(
            "clause-body-descendant",
            "Unwrapped clause root must equal its declared source body",
            clause.id,
          );
      } else {
        const wrapper = goals.get(clause.goal);
        if (
          wrappers.length !== 1 ||
          wrappers[0].goal !== clause.goal ||
          wrapper?.kind !== "and" ||
          !same(wrapper.goals, [body?.goal, ...checks.map((s) => s.goal)])
        )
          report(
            "qualifier-wrapper-body-mismatch",
            "Qualifier wrapper must contain exactly the declared body followed by its checks",
            clause.id,
          );
      }
      const visited = new Set<string>();
      const visit = (id: string) => {
        if (visited.has(id)) {
          report(
            "source-cycle",
            "Source body traversal must visit each occurrence exactly once",
            id,
          );
          return;
        }
        visited.add(id);
        const node = nodes.get(id);
        if (!node || node.clause !== clause.id) {
          report("source-owner", "Source child belongs to another clause or is missing", id);
          return;
        }
        sourceChildren(node).forEach(visit);
      };
      visit(display.body);
      const owned = byClause.get(clause.id) ?? new Set();
      if (visited.size !== owned.size || [...owned].some((id) => !visited.has(id)))
        report(
          "body-coverage",
          "Source body traversal must cover exactly all clause source occurrences",
          clause.id,
        );
      const bindingNames = names.get(clause.id)!;
      if (
        display.displayBindings.length !== bindingNames.size ||
        new Set(display.displayBindings.map((b) => b.variable)).size !== bindingNames.size
      )
        report(
          "display-bindings",
          "Display binding recipes must cover each clause variable exactly once",
          clause.id,
        );
      const headPositions = new Map<string, number>();
      clause.head.forEach((term, i) => {
        if (term.kind === "variable") headPositions.set(term.variable, i);
      });
      for (const binding of display.displayBindings) {
        if (
          !bindingNames.has(binding.variable) ||
          bindingNames.get(binding.variable) !== binding.sourceName
        )
          report(
            "foreign-display-variable",
            "Display binding recipes must preserve source names and ownership",
            clause.id,
          );
        const position = headPositions.get(binding.variable) ?? -1;
        if (
          position >= 0
            ? binding.source.kind !== "call-argument" || binding.source.position !== position
            : binding.source.kind !== "local" || binding.source.naming !== "invocation-scoped-v1"
        )
          report(
            "wrong-head-alias-position",
            "Head aliases use the last head position; only body locals receive invocation namespaces",
            clause.id,
          );
      }
    }
  }

  const root = nodes.get(presentation.root);
  const queryTerms =
    root?.kind === "call"
      ? root.arguments
      : root?.kind === "comparison"
        ? [root.left, root.right]
        : null;
  const identity = plan.specialization;
  if (
    !root ||
    root.goal !== plan.root ||
    root.clause !== null ||
    presentation.query.version !== "query-presentation-v1" ||
    !same(queryTerms, presentation.query.arguments) ||
    (plan.result.kind === "proof"
      ? !same(presentation.query, identity.presentation)
      : identity.presentation !== null)
  )
    report(
      "query-presentation-mismatch",
      "Query presentation must match its source root and trace-only cache identity",
      plan.root,
    );
  return diagnostics;
}

function sourceChildren(node: SourceNode): readonly string[] {
  return node.kind === "and" || node.kind === "or"
    ? node.children
    : node.kind === "not"
      ? [node.child]
      : [];
}

function same(a: unknown, b: unknown): boolean {
  return stringifyValues(a) === stringifyValues(b);
}
