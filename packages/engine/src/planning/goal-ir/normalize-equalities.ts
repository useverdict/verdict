import { stringifyValues } from "@useverdict/values";
import { sameTermType } from "../../type-symbols.js";
import { groundType, relationGoals } from "./compile-program.js";
import type { Clause, Goal, SemanticPlan, SemanticTerm, Variable } from "./types.js";

const MAX_ALTERNATIVES = 32;
const MAX_EXPANDED_GOALS = 512;

/**
 * Expose literal heads and shared variable identities to execution optimizations.
 * The implication and shared-body recognizers require those shapes; equivalent
 * body equalities can otherwise prevent recognition. For example:
 *
 * Before:
 *   role(actor, name, document) if
 *     role(actor, "editor", document) and name = "viewer";
 * After:
 *   role(actor, "viewer", document) if role(actor, "editor", document);
 *
 * Substituting relation-produced aliases likewise makes equal arguments use the
 * same variable. Eligible equivalent spellings can then use the same rewrites.
 * This pass belongs before implication recognition and demand specialization;
 * substitution during SQL rendering would be too late for those optimizations.
 *
 * The input must already pass binding and type verification. Substitution can
 * make an operand appear bound earlier, so validating only the normalized plan
 * could accept a source program that violates filter or rule-call binding rules.
 *
 * Conjunction distribution over OR can multiply alternatives exponentially.
 * Expansion budgets leave oversized or unsupported clauses on their existing
 * execution path. Each alternative retains its own substitutions and derivation.
 *
 * Only the execution plan is rewritten. specializeExecutionSource retains the
 * original plan as proofSource for rule structure and source variable names;
 * explanation queries skip this pass.
 */
export function normalizeEqualities(plan: SemanticPlan): SemanticPlan {
  if (plan.demandProgram || plan.normalization || !plan.goals.some((goal) => goal.kind === "equal"))
    return plan;
  const originals = new Map(plan.goals.map((goal) => [goal.id, goal]));
  const variables = new Map(plan.variables.map((variable) => [variable.id, variable]));
  const literals = new Map(plan.literals.map((literal) => [literal.id, literal.value]));
  const scopes = [...plan.scopes];
  const newVariables = [...plan.variables];
  const goals = new Map(originals);
  const provenance = [...plan.provenance];
  const sourceProvenance = new Map(plan.provenance.map((entry) => [entry.node, entry]));
  const clauseMappings: NonNullable<SemanticPlan["normalization"]>["clauses"][number][] = [];
  const goalMappings: NonNullable<SemanticPlan["normalization"]>["goals"][number][] = [];
  let changed = false;

  function alternatives(id: string): Goal[][] | null {
    const goal = originals.get(id)!;
    if (goal.kind === "not") return null;
    if (goal.kind === "or") {
      const branches: Goal[][] = [];
      for (const branch of goal.branches) {
        const scope = plan.scopes.find((scope) => scope.id === branch.scope)!;
        if (
          scope.variables.length ||
          branch.exports.some(
            (binding) =>
              binding.value.kind !== "variable" || binding.value.variable !== binding.target,
          )
        )
          return null;
        const child = alternatives(branch.goal);
        if (!child || branches.length + child.length > MAX_ALTERNATIVES) return null;
        if (
          [...branches, ...child].reduce((total, branch) => total + branch.length, 0) >
          MAX_EXPANDED_GOALS
        )
          return null;
        branches.push(...child);
      }
      return branches.length ? branches : null;
    }
    if (goal.kind !== "and") return [[goal]];
    let result: Goal[][] = [[]];
    for (const id of goal.goals) {
      const child = alternatives(id);
      if (!child || result.length * child.length > MAX_ALTERNATIVES) return null;
      const next = result.flatMap((prefix) => child.map((suffix) => [...prefix, ...suffix]));
      if (next.reduce((total, branch) => total + branch.length, 0) > MAX_EXPANDED_GOALS)
        return null;
      result = next;
    }
    return result;
  }

  function normalize(clause: Clause): readonly Clause[] {
    const paths = alternatives(clause.goal);
    if (!paths || !paths.some((path) => path.some((goal) => goal.kind === "equal")))
      return [clause];
    const solutions = paths.map((path) => {
      const replacements = new Map<string, SemanticTerm>();
      const resolve = (term: SemanticTerm): SemanticTerm => {
        while (term.kind === "variable" && replacements.has(term.variable))
          term = replacements.get(term.variable)!;
        return term;
      };
      let impossible = path.some((goal) => goal.kind === "false");
      for (const goal of path) {
        if (goal.kind !== "equal") continue;
        const left = resolve(goal.left),
          right = resolve(goal.right);
        if (left.kind === "variable") {
          if (right.kind !== "variable" || right.variable !== left.variable)
            replacements.set(left.variable, right);
        } else if (right.kind === "variable") replacements.set(right.variable, left);
        else if (left.kind === "policy-literal" && right.kind === "policy-literal") {
          if (
            stringifyValues(literals.get(left.literal)) !==
            stringifyValues(literals.get(right.literal))
          )
            impossible = true;
        } else return null;
      }
      const produced = new Set(
        path.flatMap((goal) =>
          goal.kind === "relation"
            ? goal.arguments
                .map(resolve)
                .flatMap((term) => (term.kind === "variable" ? [term.variable] : []))
            : [],
        ),
      );
      // Caller-dependent or purely existential aliases need the runtime binding
      // machinery. Removing their equality would discard that relationship.
      for (const goal of path) {
        if (goal.kind !== "equal") continue;
        for (const operand of [goal.left, goal.right]) {
          const value = resolve(operand);
          if (value.kind === "variable" && !produced.has(value.variable)) return null;
        }
      }
      return { replacements, resolve, impossible };
    });
    if (solutions.some((solution) => solution === null)) return [clause];
    // Retain dependencies on impossible alternatives so region ownership stays valid.
    return paths.map((path, index) => {
      const { replacements, resolve, impossible } = solutions[index]!;
      const id = `normalize:${clause.id}:${index}`;
      const scope = `scope:${id}`;
      const local = new Map<string, SemanticTerm>();
      const declarations: Variable[] = [];
      const names: Clause["sourceVariables"][number][] = [];
      const term = (value: SemanticTerm): SemanticTerm => {
        const resolved = resolve(value);
        if (resolved.kind !== "variable") return resolved;
        let selected = local.get(resolved.variable);
        if (!selected) {
          const variable = variables.get(resolved.variable)!;
          const variableId = `${scope}:${declarations.length}`;
          selected = { kind: "variable", variable: variableId };
          local.set(resolved.variable, selected);
          declarations.push({ ...variable, id: variableId, scope });
          names.push({
            variable: variableId,
            name: clause.sourceVariables.find((source) => source.variable === resolved.variable)!
              .name,
          });
        }
        return selected;
      };
      const head = clause.head.map(term);
      const children: string[] = [];
      const add = (goal: Goal) => {
        const node = { ...goal, id: `${id}:goal:${children.length}`, scope };
        goals.set(node.id, node);
        if (originals.has(goal.id))
          goalMappings.push({
            goal: node.id,
            sourceGoal: goal.id,
            sourceOccurrences:
              plan.presentation?.nodes
                .filter((source) => source.goal === goal.id)
                .map((source) => source.id) ?? [],
          });
        provenance.push({
          node: node.id,
          ruleIndex: sourceProvenance.get(clause.goal)?.ruleIndex ?? null,
          clause: id,
          role: "body",
        });
        children.push(node.id);
      };
      for (const goal of path) {
        if (goal.kind === "relation")
          add({
            ...goal,
            arguments: goal.arguments.map(term),
            reference: { ...goal.reference, demand: null },
          });
        else if (goal.kind === "type") add({ ...goal, term: term(goal.term) });
        else if (goal.kind === "compare") {
          const left = term(goal.left),
            right = term(goal.right);
          add({
            ...goal,
            left,
            right,
            requiredBindings: [
              ...new Set(
                [left, right].flatMap((value) =>
                  value.kind === "variable" ? [value.variable] : [],
                ),
              ),
            ],
          });
        }
      }
      for (const [variableId] of replacements) {
        const variable = variables.get(variableId)!;
        if (variable.type.kind === "any") continue;
        const resolved = resolve({ kind: "variable", variable: variableId });
        const resolvedType =
          resolved.kind === "variable"
            ? variables.get(resolved.variable)!.type
            : resolved.kind === "policy-literal"
              ? groundType(literals.get(resolved.literal)!)
              : null;
        if (!resolvedType || !sameTermType(variable.type, resolvedType))
          add({ id: "", scope, kind: "type", term: term(resolved), type: variable.type });
      }
      if (impossible) add({ id: "", scope, kind: "false" });
      if (!children.length) add({ id: "", scope, kind: "true" });
      let root = children[0];
      if (children.length > 1) {
        root = `${id}:body`;
        goals.set(root, { id: root, scope, kind: "and", goals: children });
        provenance.push({
          node: root,
          ruleIndex: sourceProvenance.get(clause.goal)?.ruleIndex ?? null,
          clause: id,
          role: "body",
        });
      }
      clauseMappings.push({
        clause: id,
        sourceClause: clause.id,
        scope,
        bindings: clause.sourceVariables.map((binding) => ({
          name: binding.name,
          source: binding.variable,
          value: term({ kind: "variable", variable: binding.variable }),
        })),
      });
      scopes.push({
        id: scope,
        parent: null,
        variables: declarations.map((variable) => variable.id),
        captures: [],
      });
      newVariables.push(...declarations);
      changed = true;
      return { id, scope, head, goal: root, sourceVariables: names };
    });
  }
  const definitions = plan.definitions.map((definition) => ({
    ...definition,
    clauses: definition.clauses.flatMap(normalize),
  }));
  if (!changed) return plan;
  const reachable = new Set<string>();
  function visit(id: string) {
    if (reachable.has(id)) return;
    reachable.add(id);
    const goal = goals.get(id)!;
    if (goal.kind === "and") goal.goals.forEach(visit);
    else if (goal.kind === "or") goal.branches.forEach((branch) => visit(branch.goal));
    else if (goal.kind === "not") visit(goal.goal);
  }
  visit(plan.root);
  definitions.forEach((definition) => definition.clauses.forEach((clause) => visit(clause.goal)));
  for (const id of reachable)
    if (originals.has(id))
      goalMappings.push({
        goal: id,
        sourceGoal: id,
        sourceOccurrences:
          plan.presentation?.nodes
            .filter((source) => source.goal === id)
            .map((source) => source.id) ?? [],
      });
  const regions = plan.regions.map((region) => ({
    ...region,
    members: region.members.map((member) => {
      const definition = definitions.find((definition) => definition.id === member.definition)!;
      const members = new Set(region.members.map((member) => member.definition));
      const steps = new Set(
        definition.clauses
          .filter((clause) =>
            relationGoals(goals, clause.goal).some((goal) =>
              members.has(goal.reference.definition),
            ),
          )
          .map((clause) => clause.id),
      );
      return {
        ...member,
        seedClauses: definition.clauses
          .filter((clause) => !steps.has(clause.id))
          .map((clause) => clause.id),
        stepClauses: [...steps],
      };
    }),
  }));
  const ids = new Map(
    definitions.map((definition) => [definition.id, `normalized:${definition.id}`]),
  );
  const reference = (value: Extract<Goal, { kind: "relation" }>["reference"]) => ({
    ...value,
    definition: ids.get(value.definition)!,
  });
  return {
    ...plan,
    scopes,
    variables: newVariables,
    definitions: definitions.map((definition) => ({ ...definition, id: ids.get(definition.id)! })),
    regions: regions.map((region) => ({
      ...region,
      members: region.members.map((member) => ({
        ...member,
        definition: ids.get(member.definition)!,
      })),
      externalDependencies: region.externalDependencies.map((dependency) => ({
        ...dependency,
        reference: reference(dependency.reference),
      })),
    })),
    goals: [...goals.values()]
      .filter((goal) => reachable.has(goal.id))
      .map((goal) =>
        goal.kind === "relation"
          ? { ...goal, reference: reference(goal.reference) }
          : goal.kind === "not"
            ? { ...goal, completedDependencies: goal.completedDependencies.map(reference) }
            : goal,
      ),
    provenance: provenance.filter((entry) => reachable.has(entry.node)),
    presentation: null,
    normalization: {
      strategy: "equalities-v1",
      clauses: clauseMappings,
      goals: goalMappings,
      definitions: [...ids].map(([sourceDefinition, definition]) => ({
        sourceDefinition,
        definition,
      })),
    },
  };
}
