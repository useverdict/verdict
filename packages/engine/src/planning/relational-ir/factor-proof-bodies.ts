import { stringifyValues } from "@useverdict/values";
import type { Clause, SemanticPlan, SemanticTerm } from "../goal-ir/types.js";
import type { ProgramImplicationRoute } from "../goal-ir/program-implications.js";
import { proofRouteExpressions } from "./proof-route.js";
import type { Column, Expression, Operator, SuccessfulTrace, SupportReference } from "./types.js";

type OperatorInput = Operator extends infer O
  ? O extends Operator
    ? Omit<O, "id" | "origins">
    : never
  : never;
type Batch = SuccessfulTrace["batches"][number];
type Candidate = {
  clause: Clause;
  index: number;
  batch: Batch;
  literals: string[];
};

/** Share positive source recovery without changing membership tuples or source descriptors. */
export function factorProofBodies(
  semantic: SemanticPlan,
  trace: SuccessfulTrace,
  make: (origins: readonly string[], input: OperatorInput) => Operator,
  implications: ReadonlyMap<string, readonly ProgramImplicationRoute[]>,
): SuccessfulTrace {
  const goals = new Map(semantic.goals.map((goal) => [goal.id, goal]));
  const variables = new Map(semantic.variables.map((variable) => [variable.id, variable]));
  const scopes = new Map(semantic.scopes.map((scope) => [scope.id, scope]));
  const values = new Map(semantic.literals.map((literal) => [literal.id, literal.value]));
  const demands = new Map(semantic.demands.map((demand) => [demand.id, demand]));
  const definitions = new Map(
    semantic.definitions.map((definition) => [definition.id, definition]),
  );
  const nodes = new Map(trace.nodes.map((node) => [node.id, node]));
  const tupleNodes = new Set(trace.batches.map((batch) => batch.claims[0]?.node));
  const excluded = new Set(trace.groups?.flatMap((group) => group.indexes) ?? []);
  const batchesByClause = new Map<string, number[]>();
  trace.batches.forEach((batch, index) => {
    for (const claim of batch.claims) {
      const node = nodes.get(claim.node)!;
      if (node.claim.kind !== "rule") continue;
      const indexes = batchesByClause.get(node.origin) ?? [];
      indexes.push(index);
      batchesByClause.set(node.origin, indexes);
    }
  });
  const groups = [...(trace.groups ?? [])];
  for (const definition of semantic.definitions) {
    if (implications.has(definition.id)) continue;
    const candidates = new Map<string, Candidate[]>();
    const positions = definition.clauses.flatMap((clause) =>
      clause.head.flatMap((term, literalPosition) =>
        term.kind === "policy-literal" ? [{ clause, literalPosition }] : [],
      ),
    );
    for (const { clause, literalPosition } of positions) {
      const indexes = batchesByClause.get(clause.id);
      if (indexes?.length !== 1 || excluded.has(indexes[0])) continue;
      const action = clause.head[literalPosition];
      if (
        clause.head.length < 1 ||
        clause.head.length > 3 ||
        action.kind !== "policy-literal" ||
        clause.head.some(
          (term, position) =>
            position !== literalPosition &&
            term.kind !== "variable" &&
            term.kind !== "policy-literal",
        ) ||
        values.get(action.literal)?.kind !== "constant" ||
        scopes.get(clause.scope)?.captures.length
      )
        continue;
      const localVariables = new Map<string, number>();
      const localNodes = new Map<string, number>();
      const actionLiterals = new Set([action.literal]);
      let recursiveCalls = 0;
      const collect = (id: string): boolean => {
        const goal = goals.get(id);
        if (!goal || goal.scope !== clause.scope) return false;
        localNodes.set(id, localNodes.size);
        if (goal.kind === "and") return goal.goals.every(collect);
        if (goal.kind === "type") return true;
        if (goal.kind !== "relation") return false;
        if (
          definition.region &&
          definitions.get(goal.reference.definition)?.region === definition.region
        )
          recursiveCalls++;
        if (
          goal.reference.definition === definition.id &&
          goal.arguments[literalPosition]?.kind === "policy-literal"
        )
          actionLiterals.add(goal.arguments[literalPosition].literal);
        return true;
      };
      if (!collect(clause.goal) || recursiveCalls > 1) continue;
      const literalIds: string[] = [];
      const literalIndexes = new Map<string, number>();
      const literal = (id: string): unknown => {
        if (!literalIndexes.has(id)) {
          literalIndexes.set(id, literalIds.length);
          literalIds.push(id);
        }
        return [
          "literal",
          literalIndexes.get(id),
          actionLiterals.has(id) ? "action" : values.get(id),
        ];
      };
      const variable = (id: string): unknown => {
        if (variables.get(id)?.scope !== clause.scope) return ["external", id];
        if (!localVariables.has(id)) localVariables.set(id, localVariables.size);
        return ["variable", localVariables.get(id), variables.get(id)!.type];
      };
      const term = (value: SemanticTerm): unknown =>
        value.kind === "variable"
          ? variable(value.variable)
          : value.kind === "policy-literal"
            ? literal(value.literal)
            : value;
      const node = (id: string): unknown =>
        localNodes.has(id) ? ["local", localNodes.get(id)] : ["external", id];
      const producers = (ids: readonly string[]): unknown =>
        ids.map((id) => {
          const producer = goals.get(id);
          return producer?.kind === "relation" && producer.reference.definition === definition.id
            ? ["external", id]
            : node(id);
        });
      const demand = (id: string | null): unknown => {
        if (id === null) return null;
        const d = demands.get(id);
        if (!d) return ["missing", id];
        return [
          d.definition,
          d.specialization,
          d.inputs.map((input) => [input.position, term(input.source), producers(input.boundBy)]),
          d.consumers.map(node),
          d.propagation.map((edge) => [edge.from, producers(edge.through)]),
          d.unionWith.length ? [d.id, ...d.unionWith].sort() : [],
        ];
      };
      const goalShape = (id: string): unknown => {
        const goal = goals.get(id)!;
        if (goal.kind === "and") return ["and", goal.goals.map(goalShape)];
        if (goal.kind === "type") return ["type", term(goal.term), goal.type];
        if (goal.kind !== "relation") throw Error("Unsupported proof body");
        return [
          "relation",
          goal.reference.definition,
          goal.reference.specialization,
          goal.arguments.map(term),
          demand(goal.reference.demand),
        ];
      };
      const head = clause.head.map(term);
      const body = goalShape(clause.goal);
      const physicalColumns = new Map<string, number>();
      const col = (id: string): unknown => {
        if (variables.has(id)) return variable(id);
        if (!physicalColumns.has(id)) physicalColumns.set(id, physicalColumns.size);
        return ["column", physicalColumns.get(id)];
      };
      const expression = (value: Expression): unknown =>
        value.kind === "column"
          ? col(value.column)
          : value.kind === "policy-literal"
            ? literal(value.literal)
            : value.kind === "term-type"
              ? ["term-type", expression(value.value)]
              : value;
      let supported = true;
      const operator = (op: Operator): unknown => {
        const columns = op.columns.map((column) => [col(column.id), column.type]);
        const base = [op.kind, op.semantics, columns];
        switch (op.kind) {
          case "unit":
            return base;
          case "scan":
          case "reference":
            return [...base, op.definition, op.specialization, demand(op.demand)];
          case "select":
            if (op.predicate.kind === "compare" || op.predicate.kind === "literal-set") {
              supported = false;
              return null;
            }
            return [
              ...base,
              operator(op.input),
              op.predicate.kind === "type"
                ? ["type", expression(op.predicate.value), op.predicate.type]
                : ["equal", expression(op.predicate.left), expression(op.predicate.right)],
            ];
          case "project":
            return [
              ...base,
              operator(op.input),
              op.values.map((value) => [col(value.column.id), expression(value.value)]),
            ];
          case "join":
            if (!["unit", "scan", "reference"].includes(op.right.kind)) supported = false;
            return [...base, operator(op.left), operator(op.right)];
          default:
            supported = false;
            return null;
        }
      };
      const batch = trace.batches[indexes[0]];
      const input = operator(batch.input);
      const reference = (ref: SupportReference): unknown => {
        const descriptor = nodes.get(ref.node)!;
        return [
          descriptor.origin === clause.id && descriptor.claim.kind === "rule"
            ? ["rule", descriptor.claim.arity, descriptor.claim.bindings.length]
            : tupleNodes.has(ref.node)
              ? ref.node
              : [node(descriptor.origin), descriptor.claim],
          ref.terms.map(expression),
        ];
      };
      const guard = (value: NonNullable<Batch["unlessStored"]>): unknown => [
        value.definition,
        value.terms.map(expression),
      ];
      const key = stringifyValues([
        literalPosition,
        head,
        body,
        input,
        batch.claims.map(reference),
        batch.edges.map((edge) => [reference(edge.parent), reference(edge.child), edge.order]),
        batch.unlessStored && guard(batch.unlessStored),
        batch.unlessStoredAlso?.map(guard),
        proofRouteExpressions(batch).map(expression),
      ]);
      if (!supported) continue;
      const group = candidates.get(key) ?? [];
      group.push({ clause, batch, index: indexes[0], literals: literalIds });
      candidates.set(key, group);
    }
    for (const matched of candidates.values()) {
      const candidatesForBody = matched.filter((candidate) => !excluded.has(candidate.index));
      if (candidatesForBody.length < 2) continue;
      for (const candidate of candidatesForBody) excluded.add(candidate.index);
      const first = candidatesForBody[0];
      const origins = candidatesForBody.map((candidate) => candidate.clause.id);
      const columns: Column[] = first.literals.map((_, index) => ({
        id: `${first.clause.id}:shared-proof-literal:${index}`,
        type: { kind: "any" },
      }));
      const selection: Column = {
        id: `${first.clause.id}:shared-proof-route`,
        type: { kind: "any" },
      };
      const domainColumns = [...columns, selection];
      const domain = make(origins, {
        kind: "union",
        semantics: "bag",
        columns: domainColumns,
        inputs: candidatesForBody.map((candidate) =>
          make([candidate.clause.id], {
            kind: "project",
            semantics: "bag",
            columns: domainColumns,
            input: make([candidate.clause.id], { kind: "unit", semantics: "bag", columns: [] }),
            values: [
              ...candidate.literals.map((id, index) => ({
                column: columns[index],
                value: { kind: "policy-literal" as const, literal: id },
              })),
              {
                column: selection,
                value: { kind: "proof-route" as const, index: candidate.index },
              },
            ],
          }),
        ),
      });
      const literalColumns = new Map(first.literals.map((id, index) => [id, columns[index].id]));
      const rename = (value: Expression): Expression =>
        value.kind === "policy-literal"
          ? { kind: "column", column: literalColumns.get(value.literal)! }
          : value.kind === "term-type"
            ? { ...value, value: rename(value.value) }
            : value;
      const clone = (peers: readonly Operator[], withDomain: boolean): Operator => {
        const op = peers[0];
        const origins = [...new Set(peers.flatMap((peer) => peer.origins))];
        const columns = withDomain ? [...op.columns, ...domainColumns] : op.columns;
        switch (op.kind) {
          case "select": {
            const input = clone(
              peers.map((peer) => (peer as typeof op).input),
              withDomain,
            );
            return make(origins, {
              ...op,
              columns: input.columns,
              input,
              predicate:
                op.predicate.kind === "type"
                  ? { ...op.predicate, value: rename(op.predicate.value) }
                  : op.predicate.kind === "equal"
                    ? {
                        ...op.predicate,
                        left: rename(op.predicate.left),
                        right: rename(op.predicate.right),
                      }
                    : op.predicate,
            });
          }
          case "project":
            return make(origins, {
              ...op,
              columns,
              input: clone(
                peers.map((peer) => (peer as typeof op).input),
                withDomain,
              ),
              values: [
                ...op.values.map((value) => ({ ...value, value: rename(value.value) })),
                ...(withDomain
                  ? domainColumns.map((column) => ({
                      column,
                      value: { kind: "column" as const, column: column.id },
                    }))
                  : []),
              ],
            });
          case "join": {
            const left = clone(
              peers.map((peer) => (peer as typeof op).left),
              withDomain,
            );
            const right = clone(
              peers.map((peer) => (peer as typeof op).right),
              false,
            );
            return make(origins, {
              ...op,
              columns: [...left.columns, ...right.columns],
              left,
              right,
            });
          }
          default: {
            const source = make(origins, op);
            return withDomain
              ? make(origins, {
                  kind: "join",
                  left: source,
                  right: domain,
                  columns,
                  semantics: "bag",
                })
              : source;
          }
        }
      };
      const reference = (ref: SupportReference): SupportReference => ({
        ...ref,
        terms: ref.terms.map(rename),
      });
      const guard = (value: NonNullable<Batch["unlessStored"]>) => ({
        ...value,
        terms: value.terms.map(rename),
      });
      groups.push({
        indexes: candidatesForBody.map((candidate) => candidate.index),
        selection: { kind: "column", column: selection.id },
        expressions: proofRouteExpressions(first.batch).map(rename),
        batch: {
          ...first.batch,
          input: clone(
            candidatesForBody.map((candidate) => candidate.batch.input),
            true,
          ),
          claims: first.batch.claims.map(reference),
          edges: first.batch.edges.map((edge) => ({
            ...edge,
            parent: reference(edge.parent),
            child: reference(edge.child),
          })),
          ...(first.batch.unlessStored ? { unlessStored: guard(first.batch.unlessStored) } : {}),
          ...(first.batch.unlessStoredAlso
            ? { unlessStoredAlso: first.batch.unlessStoredAlso.map(guard) }
            : {}),
        },
      });
    }
  }
  return groups.length ? { ...trace, groups } : trace;
}
