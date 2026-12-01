import type { MaintainedClosureSelection } from "./maintained-closure.js";
import type { EncodedComponent, TermColumns } from "../experiments/contracts.js";
import type { Expression, Operator, SuccessfulTrace, SupportReference } from "./types.js";
import { proofRouteExpressions } from "./proof-route.js";

type Batch = SuccessfulTrace["batches"][number];
type Execution = import("./acyclic-proof.js").ProofRouteExecution;
type Terms = Map<string, TermColumns>;
type Fragment = {
  readonly from: readonly string[];
  readonly where: readonly string[];
  readonly terms: Terms;
};

export class ProofCompoundLimit extends Error {}

export function renderCheckWithProof(
  trace: SuccessfulTrace,
  helpers: {
    readonly components: readonly EncodedComponent[];
    readonly integer: (term: TermColumns) => string;
    readonly fragments: (input: Operator) => readonly Fragment[];
    readonly membership?: Operator;
    readonly maintainedClosures?: readonly MaintainedClosureSelection[];
    readonly closureGuard?: (selection: MaintainedClosureSelection) => string;
    readonly closurePath?: (
      selection: MaintainedClosureSelection,
      source: TermColumns,
      target: TermColumns,
    ) => string;
    readonly singleTableFacts: boolean;
    readonly binaryJson: boolean;
    readonly recoveryFragments?: (
      input: Operator,
      head: readonly Expression[],
      bound: readonly TermColumns[],
      deferredDefinitions: readonly string[],
    ) => readonly Fragment[];
    readonly expression: (expression: Expression, available: Terms) => TermColumns;
    readonly ctes: string[];
    readonly maxCompoundTerms: number;
    readonly boundedUnion: (selects: readonly string[]) => string;
    readonly stored?: (
      definition: string,
      terms: readonly Expression[],
      available: Terms,
    ) => string;
  },
): { sql: string; columns: string[]; expressions: readonly Expression[][] } {
  const { components } = helpers;
  const compact = components[0] === "typeCode";
  const json = helpers.binaryJson ? "jsonb" : "json";
  const nodes = new Map(trace.nodes.map((node) => [node.id, node]));
  const tupleNodes = new Set(trace.batches.map((batch) => batch.claims[0]?.node));
  const expressions = trace.batches.map(proofRouteExpressions);
  const reachable = new Set([trace.root.node]);
  for (const node of reachable)
    for (const batch of trace.batches)
      if (batch.claims[0]?.node === node)
        for (const edge of batch.edges)
          if (tupleNodes.has(edge.child.node)) reachable.add(edge.child.node);
  const grouped = new Set(trace.groups?.flatMap((group) => group.indexes) ?? []);
  const groups = new Map(trace.groups?.map((group) => [group.indexes[0], group]) ?? []);
  const executions = trace.batches
    .flatMap<Execution>((batch, index) => {
      const group = groups.get(index);
      if (group)
        return [
          { batch: group.batch, index, selection: group.selection, terms: group.expressions },
        ];
      if (grouped.has(index)) return [];
      return [{ batch, index, selection: undefined, terms: expressions[index] }];
    })
    .filter(({ batch }) => reachable.has(batch.claims[0]?.node));
  const encoded = (terms: readonly Expression[], available: Terms): string =>
    `${json}_array(${terms
      .map((term) => {
        const value = helpers.expression(term, available);
        return `${json}_array(${components.map((component) => (component === "val" ? `CASE WHEN ${helpers.integer(value)} THEN CAST(CAST(${value.val} AS INTEGER) AS TEXT) ELSE ${value.val} END` : value[component]!)).join(", ")})`;
      })
      .join(", ")})`;
  const key = (node: number, tuple: string): string =>
    `('|' || hex(${json}_array(${node}, ${json}(${tuple}))) || '|')`;
  const children = (batch: Batch) =>
    batch.edges.filter((edge) => tupleNodes.has(edge.child.node)).map((edge) => edge.child);
  const tasksFor = (execution: Execution): readonly SupportReference[] =>
    execution.tasks ?? children(execution.batch);
  const dependencies = new Map<number, Set<number>>();
  for (const { batch } of executions) {
    const head = batch.claims[0].node;
    const targets = dependencies.get(head) ?? new Set<number>();
    for (const child of children(batch)) targets.add(child.node);
    dependencies.set(head, targets);
  }
  const isIncomplete = (batch: Batch) =>
    batch.claims.some(
      (claim) =>
        nodes.get(claim.node)?.claim.kind === "not" &&
        !batch.edges.some((edge) => edge.parent.node === claim.node),
    );
  const storedFilter = (batch: Batch, fragment: Fragment) =>
    helpers.stored
      ? [
          ...(batch.unlessStored ? [batch.unlessStored] : []),
          ...(batch.unlessStoredAlso ?? []),
        ].map((guard) => `NOT (${helpers.stored!(guard.definition, guard.terms, fragment.terms)})`)
      : [];
  const step = (execution: (typeof executions)[number], fragment: Fragment) =>
    `${json}_array(${execution.selection ? helpers.expression(execution.selection, fragment.terms).val : execution.index}, ${json}(${encoded(execution.terms, fragment.terms)}))`;
  const roots = executions.filter(({ batch }) => batch.claims[0].node === trace.root.node);
  const originalRoots = trace.acyclicRoutes ?? roots;
  const storedBatches = new Map<number, number>();
  const storedDefinitions = new Set<string>();
  trace.batches.forEach((batch, index) => {
    if (
      batch.input.kind === "scan" &&
      nodes.get(batch.claims[1]?.node)?.claim.kind === "relation"
    ) {
      storedBatches.set(batch.claims[0].node, index);
      storedDefinitions.add(batch.input.definition);
    }
  });
  const storedInput = (input: Operator): Operator | undefined => {
    switch (input.kind) {
      case "reachability-check":
        return undefined;
      case "reference":
        return storedDefinitions.has(input.definition) ? { ...input, kind: "scan" } : undefined;
      case "select":
      case "project":
      case "exists":
      case "anti": {
        const child = storedInput(input.input);
        return child ? { ...input, input: child } : undefined;
      }
      case "join": {
        const left = storedInput(input.left),
          right = storedInput(input.right);
        return left && right ? { ...input, left, right } : undefined;
      }
      case "union": {
        const inputs = input.inputs.map(storedInput);
        return inputs.every((child): child is Operator => child !== undefined)
          ? { ...input, inputs }
          : undefined;
      }
      default:
        return input;
    }
  };
  const storedRoots = originalRoots.flatMap<Execution>((execution) => {
    const tasks = tasksFor(execution);
    if (!tasks.length) return [];
    const input = storedInput(execution.batch.input);
    if (!input || tasks.some((task) => !storedBatches.has(task.node))) return [];
    return [
      {
        ...execution,
        batch: { ...execution.batch, input },
        stored: tasks.map((task) => ({ index: storedBatches.get(task.node)!, terms: task.terms })),
      },
    ];
  });
  const rootExecutions = [
    ...originalRoots.filter((execution) => tasksFor(execution).length === 0),
    ...storedRoots,
    ...originalRoots.filter((execution) => tasksFor(execution).length > 0),
  ];
  const executionFilters = (execution: Execution, fragment: Fragment): string[] => [
    ...storedFilter(execution.batch, fragment),
    ...(execution.extraSteps ?? []).flatMap((child) => storedFilter(child.batch, fragment)),
  ];
  const executionIncomplete = (execution: Execution): boolean =>
    isIncomplete(execution.batch) ||
    (execution.extraSteps ?? []).some((child) => isIncomplete(child.batch));
  const executionSteps = (execution: Execution, fragment: Fragment): string[] => [
    step(execution, fragment),
    ...(execution.extraSteps ?? []).map((child) => step(child, fragment)),
    ...(execution.stored ?? []).map(
      (task) => `${json}_array(${task.index}, ${json}(${encoded(task.terms, fragment.terms)}))`,
    ),
  ];
  const seedMembership =
    helpers.membership && trace.root.terms.every((term) => term.kind !== "column");
  if (rootExecutions.every((execution) => tasksFor(execution).length === 0)) {
    const direct = rootExecutions.flatMap((execution) =>
      helpers.fragments(execution.batch.input).map((fragment) => {
        const where = [
          ...fragment.where,
          ...executionFilters(execution, fragment),
          ...execution.batch.claims[0].terms.flatMap((term, position) => {
            const left = helpers.expression(term, fragment.terms);
            const right = helpers.expression(trace.root.terms[position], new Map());
            return components.map((component) => `${left[component]!} IS ${right[component]!}`);
          }),
        ];
        const steps = `${json}_array(${executionSteps(execution, fragment).join(", ")})`;
        return `SELECT ${helpers.binaryJson ? `json(${steps})` : steps} AS "proof_steps", ${executionIncomplete(execution) ? "1" : "0"} AS "proof_incomplete"${fragment.from.length ? ` FROM ${fragment.from.join(", ")}` : ""}${where.length ? ` WHERE ${where.map((condition) => `(${condition})`).join(" AND ")}` : ""}`;
      }),
    );
    const anyIncomplete = rootExecutions.some(executionIncomplete);
    return {
      sql: direct.length
        ? `${helpers.boundedUnion(direct)}${anyIncomplete ? ' ORDER BY "proof_incomplete" ASC' : ""} LIMIT 1`
        : 'SELECT NULL AS "proof_steps", 0 AS "proof_incomplete" WHERE 0',
      columns: ["proof_steps", "proof_incomplete"],
      expressions,
    };
  }
  const descendants = new Set(dependencies.get(trace.root.node) ?? []);
  for (const node of descendants)
    for (const child of dependencies.get(node) ?? []) descendants.add(child);
  const selectRootOnce =
    executions.every(({ batch }) => !isIncomplete(batch)) && !descendants.has(trace.root.node);
  // Membership admits the requested tuple; source recovery must complete every queued support.
  const seeds = seedMembership
    ? helpers
        .fragments(helpers.membership!)
        .map(
          (fragment) =>
            `SELECT ${json}_array(${json}_array(${trace.root.node}, ${json}(${encoded(trace.root.terms, fragment.terms)}), '')) AS "pending", ${json}_array() AS "steps", 0 AS "incomplete", 0 AS "depth"${fragment.from.length ? ` FROM ${fragment.from.join(", ")}` : ""}${fragment.where.length ? ` WHERE ${fragment.where.map((condition) => `(${condition})`).join(" AND ")}` : ""}`,
        )
    : rootExecutions.flatMap((execution) =>
        helpers.fragments(execution.batch.input).map((fragment) => {
          const head = execution.batch.claims[0];
          const ancestors = key(head.node, encoded(head.terms, fragment.terms));
          const where = [
            ...fragment.where,
            ...executionFilters(execution, fragment),
            ...head.terms.flatMap((term, position) => {
              const left = helpers.expression(term, fragment.terms);
              const right = helpers.expression(trace.root.terms[position], new Map());
              return components.map((component) => `${left[component]!} IS ${right[component]!}`);
            }),
          ];
          let pending = `${json}_array()`;
          for (const task of execution.stored ? [] : tasksFor(execution)) {
            const tuple = encoded(task.terms, fragment.terms);
            where.push(`instr(${ancestors}, ${key(task.node, tuple)}) = 0`);
            pending = `${json}_insert(${pending}, '$[#]', ${json}_array(${task.node}, ${json}(${tuple}), ${ancestors}))`;
          }
          const steps = executionSteps(execution, fragment);
          return `SELECT ${pending} AS "pending", ${json}_array(${steps.join(", ")}) AS "steps", ${executionIncomplete(execution) ? "1" : "0"} AS "incomplete", 1 AS "depth"${fragment.from.length ? ` FROM ${fragment.from.join(", ")}` : ""}${where.length ? ` WHERE ${where.map((condition) => `(${condition})`).join(" AND ")}` : ""}`;
        }),
      );
  helpers.ctes.push(
    `"proof_root" AS (${helpers.boundedUnion(seeds)}${selectRootOnce ? " LIMIT 1" : ""})`,
  );
  const recoveryNodes = new Set(
    seedMembership
      ? [trace.root.node]
      : rootExecutions.flatMap((execution) =>
          execution.stored ? [] : tasksFor(execution).map((task) => task.node),
        ),
  );
  for (const node of recoveryNodes)
    for (const execution of executions)
      if (execution.batch.claims[0]?.node === node)
        for (const task of tasksFor(execution)) recoveryNodes.add(task.node);
  const pendingComponent = (position: number, component: string, part: number) => {
    const cell = `${json}_extract("w"."pending", '$[0][1][${position}][${part}]')`;
    return component === "val"
      ? `CASE WHEN ${json}_extract("w"."pending", '$[0][1][${position}][${compact ? 0 : 2}]') = ${compact ? "3" : "'int'"} THEN CAST(${cell} AS INTEGER) ELSE ${cell} END`
      : cell;
  };
  const arms = ['SELECT * FROM "proof_root"'];
  const closures = new Map(
    (helpers.maintainedClosures ?? []).map((selection) => [
      selection.consumer.definition,
      selection,
    ]),
  );
  const path = `${json}_extract("w"."pending", '$[0][3][0]')`;
  const pathLength = `json_array_length(${path})`;
  const next = (component: string) => {
    const part = component === "typeCode" ? 0 : 1;
    const value = `${json}_extract(${path}, '$[' || (${pathLength}-2) || '][${part}]')`;
    return part === 0
      ? value
      : `CASE WHEN ${json}_extract(${path}, '$[' || (${pathLength}-2) || '][0]')=3 THEN CAST(${value} AS INTEGER) ELSE ${value} END`;
  };
  for (const [definition, selection] of closures) {
    const tuple = trace.batches.find(
      (batch) => batch.input.kind === "scan" && batch.input.definition === definition,
    )?.claims[0];
    if (!tuple || !recoveryNodes.has(tuple.node)) continue;
    const bound = [0, 1].map(
      (position) =>
        Object.fromEntries(
          components.map((component, part) => [
            component,
            pendingComponent(position, component, part),
          ]),
        ) as unknown as TermColumns,
    );
    const available = new Map(
      tuple.terms.flatMap((term, i) =>
        term.kind === "column" ? [[term.column, bound[i]] as const] : [],
      ),
    );
    const stored = helpers.stored?.(definition, tuple.terms, available) ?? "0";
    arms.push(
      `SELECT ${json}_set("w"."pending", '$[0][3]', ${json}(${helpers.closurePath!(selection, bound[0], bound[1])})), "w"."steps", "w"."incomplete", "w"."depth"+1 FROM "proof_search" AS "w" WHERE ${json}_extract("w"."pending", '$[0][0]')=${tuple.node} AND json_type("w"."pending", '$[0][3]') IS NULL AND ${helpers.closureGuard!(selection)} AND NOT (${stored})`,
    );
  }
  executions.forEach((execution) => {
    const { batch } = execution;
    const head = batch.claims[0];
    if (!head || !recoveryNodes.has(head.node)) return;
    const tasks = children(batch);
    const closure = closures.get(nodes.get(head.node)!.origin);
    const recipe = closure?.consumer.clauses.find((clause) =>
      batch.claims.some((claim) => nodes.get(claim.node)?.origin === clause.clause),
    );
    const incomplete = isIncomplete(batch);
    const bound = head.terms.map(
      (_, position) =>
        Object.fromEntries(
          components.map((component, part) => [
            component,
            pendingComponent(position, component, part),
          ]),
        ) as unknown as TermColumns,
    );
    const deferredDefinitions = tasks.map((task) => nodes.get(task.node)!.origin);
    for (const fragment of helpers.recoveryFragments?.(
      batch.input,
      head.terms,
      bound,
      deferredDefinitions,
    ) ?? helpers.fragments(batch.input)) {
      const headTuple = encoded(head.terms, fragment.terms);
      const ancestors = `(${json}_extract("w"."pending", '$[0][2]') || ${key(head.node, headTuple)})`;
      const where = [
        ...fragment.where,
        ...storedFilter(batch, fragment),
        `json_array_length("w"."pending") > 0`,
        `${json}_extract("w"."pending", '$[0][0]') = ${head.node}`,
        ...head.terms.flatMap((term, position) => {
          const value = helpers.expression(term, fragment.terms);
          return components.map(
            (component, part) =>
              `${value[component]!} IS ${pendingComponent(position, component, part)}`,
          );
        }),
      ];
      if (closure && recipe && recipe.kind !== "fixed-seed") {
        const enabled = helpers.closureGuard!(closure);
        const storedTerminal = `${json}_extract("w"."pending", '$[0][3][1]')`;
        if (recipe.kind === "direct")
          where.push(`NOT (${enabled}) OR (${pathLength}=2 AND ${storedTerminal}=0)`);
        else {
          const intermediate = helpers.expression(
            { kind: "column", column: recipe.intermediate },
            fragment.terms,
          );
          where.push(
            `NOT (${enabled}) OR ((${pathLength}>2 OR (${pathLength}=2 AND ${storedTerminal}=1)) AND ${components.map((component) => `${intermediate[component]} IS ${next(component)}`).join(" AND ")})`,
          );
        }
      }
      let pending = `${json}_remove("w"."pending", '$[0]')`;
      for (const task of tasks) {
        const tuple = encoded(task.terms, fragment.terms);
        where.push(`instr(${ancestors}, ${key(task.node, tuple)}) = 0`);
        const continuation =
          closure && recipe?.kind === "step" && task.node === head.node
            ? `, CASE WHEN ${helpers.closureGuard!(closure)} THEN ${json}_array(${json}_remove(${path}, '$[#-1]'),${json}_extract("w"."pending", '$[0][3][1]')) END`
            : "";
        pending = `${json}_insert(${pending}, '$[#]', ${json}_array(${task.node}, ${json}(${tuple}), ${ancestors}${continuation}))`;
      }
      // The unified fact probe needs the pending tuple before choosing its typed index lookup.
      const sources =
        helpers.singleTableFacts && fragment.from.length === 1
          ? ` CROSS JOIN ${fragment.from[0]}`
          : fragment.from.length
            ? `, ${fragment.from.join(", ")}`
            : "";
      arms.push(
        `SELECT ${pending} AS "pending", ${json}_insert("w"."steps", '$[#]', ${step(execution, fragment)}) AS "steps", ${incomplete ? "1" : '"w"."incomplete"'} AS "incomplete", "w"."depth" + 1 AS "depth" FROM "proof_search" AS "w"${sources} WHERE ${where.map((condition) => `(${condition})`).join(" AND ")}`,
      );
    }
  });
  if (arms.length > helpers.maxCompoundTerms)
    throw new ProofCompoundLimit("Check with proof exceeds the SQLite compound SELECT limit.");
  helpers.ctes.push(
    `"proof_search" ("pending", "steps", "incomplete", "depth") AS ${closures.size ? "NOT MATERIALIZED " : ""}(${arms.join(" UNION ALL ")} ORDER BY 3 ASC, 4 DESC)`,
  );
  let result = `SELECT ${helpers.binaryJson ? 'json("steps")' : '"steps"'} AS "proof_steps", "incomplete" AS "proof_incomplete" FROM "proof_search" WHERE json_array_length("pending") = 0 LIMIT 1`;
  if (closures.size) {
    helpers.ctes.push(`"closure_proof_result" AS (${result})`);
    result = `SELECT * FROM "closure_proof_result" UNION ALL SELECT ${json}('closure-evidence-integrity-failure'),0 WHERE EXISTS(SELECT 1 FROM "proof_root") AND NOT EXISTS(SELECT 1 FROM "closure_proof_result")`;
  }
  return { sql: result, columns: ["proof_steps", "proof_incomplete"], expressions };
}
