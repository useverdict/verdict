import { fixtureChecks } from "./assumptions.js";
import { composeAuthorizationRules } from "@useverdict/language";
import type { CompiledScript, CompiledAssertion, CompiledScriptQuery } from "@useverdict/language";
import type {
  ProgramDefinition,
  ProgramEvaluator,
  Fact,
  GroundTerm,
  Query,
} from "@useverdict/engine";
import { buildFactKey, EngineError } from "@useverdict/engine";
import { normalizeInteger, stringifyValues } from "@useverdict/values";

export type Value = string | number | bigint | boolean | { type: string; id: string };
export type QueryResult = { label: string } & (
  | { predicate: string; rows: Value[][] }
  | { bindings: Record<string, Value>[] }
);
export type RunResult = { results: QueryResult[]; assertions?: AssertionResult[] };
export type GroundPredicateValue = { predicate: string; terms: Value[] };
export type AssertionResult = {
  passed: boolean;
  comparison: "nonempty" | "equals" | "contains";
  negated: boolean;
  predicate: string;
  actual: GroundPredicateValue[];
  expected: GroundPredicateValue[];
  text: string;
  position: number;
};
export type TestResult = {
  name: string;
  position: number;
  passed: boolean;
  results: QueryResult[];
  assertions: AssertionResult[];
  warnings: { position: number; message: string }[];
  diagnostics: { position: number; message: string }[];
};
export type TestReport = { passed: boolean; tests: TestResult[] };
export type RuntimeScope = { dependencies: ExecutionDependencies; close: () => void };
export type ExecutionDependencies = {
  /** Copy the current asserted store into an independent scope; the runtime supplies rules and closes it. */
  fork: () => RuntimeScope;
  createProgram: (definition: ProgramDefinition) => Pick<ProgramEvaluator, "query">;
  /** Apply one atomic batch, deleting before inserting; throw after rollback on failure. */
  store: { batch: (inserts: Fact[], deletes: Fact[]) => unknown };
};

/**
 * Execute a compiled file against fresh, caller-owned evaluation and storage dependencies.
 * @param program Validated declarations and ordered queries, assertions, and fact mutations.
 * @param dependencies Matching evaluator and empty writable store; ownership stays with the caller.
 * @returns Ordered query results; throws before returning any results if execution fails.
 */
export function executeProgram(
  program: CompiledScript,
  dependencies: ExecutionDependencies,
): RunResult {
  const record = { results: [] as QueryResult[], assertions: [] as AssertionResult[] };
  executeScope(program, dependencies, record, true);
  return record.assertions.length ? record : { results: record.results };
}

/**
 * Run each local test over inherited root declarations using independent host resources.
 * @param program Compiled root and local test scopes; root imperative statements are ignored.
 * @param createScope Factory for an empty matching store/evaluator and its resource disposer.
 * @returns All test outcomes, continuing independent tests after local failures.
 */
export function executeTests(program: CompiledScript, createScope: () => RuntimeScope): TestReport {
  const tests = program.tests.map((test): TestResult => {
    const record: TestResult = {
      name: test.name,
      position: test.span.start,
      passed: false,
      results: [],
      assertions: [],
      warnings: [],
      diagnostics: [],
    };
    let scope: RuntimeScope | undefined;
    try {
      scope = createScope();
      const facts = [
        ...new Map(
          [...program.facts, ...test.program.facts].map((fact) => [buildFactKey(fact), fact]),
        ).values(),
      ];
      const promoted = { ...test.program, facts, rules: [...program.rules, ...test.program.rules] };
      const checks = fixtureChecks(program.assumptions ?? [], record.warnings);
      executeScope(promoted, scope.dependencies, record, false, [], undefined, checks);
    } catch (error) {
      record.diagnostics.push({
        position: error instanceof ProgramExecutionError ? error.position : test.span.start,
        message: error instanceof Error ? error.message : String(error),
      });
    } finally {
      scope?.close();
    }
    record.passed =
      record.diagnostics.length === 0 && record.assertions.every((assertion) => assertion.passed);
    return record;
  });
  return { passed: tests.every((test) => test.passed), tests };
}

/** Execution failure retaining the source location for host diagnostics. */
export class ProgramExecutionError extends Error {
  constructor(
    message: string,
    readonly position: number,
    options?: ErrorOptions,
  ) {
    super(message, options);
    this.name = "ProgramExecutionError";
  }

  /** Preserve the evaluator diagnostic alongside the script source position. */
  get code(): string | undefined {
    return this.cause instanceof EngineError ? this.cause.code : undefined;
  }
}

/** A failed comparison with complete typed values for host reporting. */
export class AssertionFailure extends ProgramExecutionError {
  constructor(readonly assertion: AssertionResult) {
    const comparison =
      assertion.comparison === "nonempty"
        ? assertion.negated
          ? "empty"
          : "nonempty"
        : `${assertion.negated ? "not " : ""}${assertion.comparison} ${stringifyValues(assertion.expected)}`;
    super(
      `Assertion failed: ${assertion.text}\nActual: ${stringifyValues(assertion.actual)}\nExpected: ${comparison}`,
      assertion.position,
    );
    this.name = "AssertionFailure";
  }
}

/** Initialize declarations once, then execute imperative statements in source order. */
function executeScope(
  program: CompiledScript,
  dependencies: ExecutionDependencies,
  record: { results: QueryResult[]; assertions: AssertionResult[] },
  failFast: boolean,
  prefix: string[] = [],
  inheritedBindings?: Readonly<Record<string, GroundTerm>>,
  checks?: ReturnType<typeof fixtureChecks>,
): void {
  const runtimeBindings: Record<string, GroundTerm> = Object.assign(
    Object.create(null),
    inheritedBindings,
  );
  const rules =
    program.profile === "authorization"
      ? composeAuthorizationRules(program.rules, "authorize")
      : program.rules;
  const evaluation = dependencies.createProgram({
    rules: checks ? [...rules, ...checks.rules] : rules,
  });
  dependencies.store.batch(program.facts, []);
  checks?.evaluate(evaluation, runtimeBindings);
  let resultPosition = 0;
  const operations = [
    ...(program.scalarAssignments ?? []),
    ...program.queries,
    ...program.assertions,
    ...program.mutations,
    ...program.queryBlocks,
  ].sort((left, right) => left.span.start - right.span.start);
  for (const operation of operations) {
    try {
      if ("value" in operation) {
        runtimeBindings[operation.name] = operation.value;
        checks?.evaluate(evaluation, runtimeBindings);
        continue;
      }
      if ("inserts" in operation) {
        dependencies.store.batch(
          operation.inserts.map((query) => bindFact(query, runtimeBindings)),
          operation.deletes.map((query) => bindFact(query, runtimeBindings)),
        );
        checks?.evaluate(evaluation, runtimeBindings);
        continue;
      }
      if ("program" in operation) {
        const path = [...prefix, operation.label ?? String(resultPosition)];
        resultPosition++;
        const child = dependencies.fork();
        try {
          executeScope(
            { ...operation.program, rules: [...program.rules, ...operation.program.rules] },
            child.dependencies,
            record,
            failFast,
            path,
            runtimeBindings,
          );
        } finally {
          child.close();
        }
        continue;
      }
      const rows = groundRows(operation.query, evaluation, runtimeBindings);
      if ("comparison" in operation) {
        const result = compareAssertion(operation, rows, runtimeBindings);
        record.assertions.push(result);
        if (!result.passed && failFast) throw new AssertionFailure(result);
      } else {
        const label = [...prefix, operation.label ?? String(resultPosition)].join(".");
        resultPosition++;
        record.results.push(presentQuery(operation, rows, label));
      }
    } catch (cause) {
      if (cause instanceof ProgramExecutionError) throw cause;
      throw new ProgramExecutionError(
        cause instanceof Error ? cause.message : String(cause),
        operation.span.start,
        { cause },
      );
    }
  }
}

/** Preserve complete ground arguments before applying any presentation projection. */
function groundRows(
  query: Query,
  evaluation: Pick<ProgramEvaluator, "query">,
  runtimeBindings: Readonly<Record<string, GroundTerm>>,
): GroundTerm[][] {
  return evaluation
    .query(query, { runtimeBindings })
    .map((row) =>
      query.terms.map((term) =>
        term.kind === "variable"
          ? requiredBinding(row, term.name)
          : term.kind === "runtime"
            ? resolveScalar(term.name, runtimeBindings)
            : term,
      ),
    );
}

/** Resolve scalar terms in a template whose remaining arguments were validated as ground. */
function bindFact(query: Query, runtimeBindings: Readonly<Record<string, GroundTerm>>): Fact {
  return {
    name: query.name,
    terms: query.terms.map((term) => {
      if (term.kind === "runtime") return resolveScalar(term.name, runtimeBindings);
      if (term.kind === "variable") throw new Error("Expected a ground fact");
      return term;
    }),
  };
}

function resolveScalar(name: string, bindings: Readonly<Record<string, GroundTerm>>): GroundTerm {
  if (!Object.hasOwn(bindings, name))
    throw new EngineError("invalid_input", `Missing runtime bindings: ${name}.`, {
      code: "missing-runtime-bindings",
    });
  return bindings[name];
}

/** Select tuples or demanded binding records without changing logical membership. */
function presentQuery(
  operation: CompiledScriptQuery,
  rows: GroundTerm[][],
  label: string,
): QueryResult {
  if (!operation.projection.length)
    return {
      label,
      predicate: operation.query.name,
      rows: uniqueSorted(rows.map((row) => row.map(toValue))),
    };
  const positions = operation.projection.map((name) => {
    const index = operation.query.terms.findIndex(
      (term) => term.kind === "variable" && term.name === name,
    );
    if (index < 0) throw new Error(`Demanded variable '${name}' has no query position`);
    return { name, index };
  });
  return {
    label,
    bindings: uniqueSorted(
      rows.map((row) =>
        Object.fromEntries(positions.map(({ name, index }) => [name, toValue(row[index])])),
      ),
    ),
  };
}

/** Compare complete typed predicate sets; negation applies to the comparison result. */
function compareAssertion(
  operation: CompiledAssertion,
  rows: GroundTerm[][],
  runtimeBindings: Readonly<Record<string, GroundTerm>>,
): AssertionResult {
  const actual = uniqueSorted(
    rows.map((row) => ({ predicate: operation.query.name, terms: row.map(toValue) })),
  );
  const expected = uniqueSorted(
    operation.expected
      .map((query) => bindFact(query, runtimeBindings))
      .map((fact) => ({ predicate: fact.name, terms: fact.terms.map(toValue) })),
  );
  const membership = new Set(actual.map((value) => stringifyValues(value)));
  const contains = expected.every((value) => membership.has(stringifyValues(value)));
  const matches =
    operation.comparison === "nonempty"
      ? actual.length > 0
      : operation.comparison === "equals"
        ? actual.length === expected.length && contains
        : contains;
  return {
    passed: operation.negated ? !matches : matches,
    comparison: operation.comparison,
    negated: operation.negated,
    predicate: operation.query.name,
    actual,
    expected,
    text: operation.text,
    position: operation.span.start,
  };
}

/** Require a complete engine binding rather than silently serializing a missing argument. */
function requiredBinding(row: Record<string, GroundTerm>, name: string): GroundTerm {
  const value = row[name];
  if (!Object.hasOwn(row, name) || !value) throw new Error(`Missing query binding '${name}'`);
  return value;
}

/** Convert a ground engine term to the runner value contract without parsing source notation. */
function toValue(term: GroundTerm): Value {
  if (term.kind === "identity") return { type: term.type, id: term.id };
  return typeof term.value === "number" || typeof term.value === "bigint"
    ? normalizeInteger(term.value)
    : term.value;
}

/** Deduplicate typed values after projection, with deterministic serialization order. */
function uniqueSorted<T>(rows: T[]): T[] {
  return [...new Map(rows.map((row) => [stringifyValues(row), row])).entries()]
    .sort(([left], [right]) => (left < right ? -1 : left > right ? 1 : 0))
    .map(([, row]) => row);
}
