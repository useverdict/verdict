import { parseProgram, validateProgramDeclarations } from "@useverdict/language";
import type { ProgramNode, TermNode } from "@useverdict/language";
import { Lowering, predicates, variable } from "./lowering.js";
import { Z3Solver, type SmtSolver } from "./solver.js";
import { checkAssumptions } from "./assumptions.js";
export { checkAssumptions } from "./assumptions.js";
export { Z3Solver, type SmtSolver } from "./solver.js";
export { diffPrograms, diffSources } from "./diff.js";
export type {
  DiffOptions,
  DiffReport,
  DiffStatus,
  PredicateDiffResult,
  DiffDirectionResult,
  DiffCounterexample,
  ImplicatedRule,
} from "./diff.js";

/** Verification status for a single verify block or assertion. */
export type Status = "pass" | "fail" | "unknown";

/** Concrete fact assignment witnessing an assertion failure. */
export interface Counterexample {
  /** Base facts in `.vd` syntax extracted from the solver model, greedily minimized. */
  facts: string[];
  /** Runtime scalar assignments keyed by scalar name without the leading `$`. */
  runtime: Record<string, string>;
  /** Violated predicate call rendered with concrete counterexample arguments. */
  violatedCall: string;
  /** Ready-to-paste inline `test` block reproducing the counterexample. */
  regressionTestSource: string;
  /** Clauses of the violated derived rule that fire on the minimized counterexample. */
  implicatedRules?: { position: number; summary: string }[];
}

/** Verification outcome for a single `assert` statement inside a `verify` block. */
export interface AssertionResult {
  position: number;
  status: Status;
  durationMs: number;
  counterexample?: Counterexample;
  error?: string;
}

/** Verification outcome for a named `verify` block. */
export interface VerifyResult {
  name: string;
  position: number;
  status: Status;
  durationMs: number;
  /** Set when the block reaches recursive rules unrolled to this depth bound. */
  recursionBound?: number;
  assertions: AssertionResult[];
}

/** Aggregate result returned by {@link verifyProgram} and {@link verifySource}. */
export interface VerificationReport {
  verifications: VerifyResult[];
  passed: boolean;
  /** Time spent initializing the bundled Z3 solver, omitted when no blocks run or a custom solver is supplied. */
  solverStartupMs?: number;
}

/** Configuration options for {@link verifyProgram} and {@link verifySource}. */
export interface VerifyOptions {
  /** Custom SMT-LIB2 solver instance. Defaults to a per-call {@link Z3Solver}. */
  solver?: SmtSolver;
  /** Maximum unrolling depth for recursive rules (default `8`). */
  recursionBound?: number;
}

/**
 * Symbolically verify every `verify` block in a parsed, validated Verdict {@link ProgramNode}.
 * Returns immediately with `passed: true` without starting Z3 when the program contains no verify blocks.
 */
export async function verifyProgram(
  program: ProgramNode,
  options: VerifyOptions = {},
): Promise<VerificationReport> {
  if (
    options.recursionBound !== undefined &&
    (!Number.isSafeInteger(options.recursionBound) || options.recursionBound < 0)
  )
    throw Error("Invalid recursion bound");
  const verifications: VerifyResult[] = [];
  if (!program.verifications?.length) return { verifications, passed: true };
  const startup = performance.now();
  const owned = options.solver ? undefined : new Z3Solver();
  const solver = options.solver ?? owned!;
  let solverStartupMs: number | undefined;
  try {
    if (owned) {
      await owned.ready();
      solverStartupMs = performance.now() - startup;
    }
    for (const block of program.verifications) {
      const start = performance.now();
      const assertions: AssertionResult[] = [];

      const local = block.statements.filter((s) => s.kind === "assume");
      const bound = options.recursionBound ?? 8;
      const issue = await checkAssumptions(program, solver, local, bound);
      let recursionBound = issue?.recursionBound;
      for (const assertion of block.statements.filter((s) => s.kind === "assert")) {
        if (issue) {
          assertions.push({
            position: assertion.span.start,
            durationMs: 0,
            status: issue.status,
            error: issue.error,
          });
          continue;
        }
        const started = performance.now();
        try {
          const lowering = new Lowering(program, bound);
          const statements = [...local, assertion];
          const result = await solver.solve(
            lowering.build(statements, assertion),
            lowering.declarations,
          );
          if (lowering.recursive) recursionBound = bound;
          let status: Status =
            result.status === "unsat" ? "pass" : result.status === "sat" ? "fail" : "unknown";
          let counterexample: Counterexample | undefined;
          let reason: string | undefined;
          if (result.status === "sat" && result.values && result.facts) {
            const witness = { facts: [...result.facts], values: result.values };
            // Greedy closed-world minimization: with the assertion's free variables and
            // `$runtime` scalars fixed to the extracted witnesses, drop every candidate
            // base fact whose removal still leaves the refutation satisfiable.
            for (let i = 0; i < witness.facts.length; ) {
              const reduced = witness.facts.filter((_, index) => index !== i);
              // A fresh lowering per probe: a reused instance would leak dropped synthetic
              // identities (as `distinct` axioms) and stale clause literals into later probes.
              const probe = new Lowering(program, bound);
              const result = await solver.solve(
                probe.build(statements, assertion, {
                  facts: reduced,
                  values: witness.values,
                }),
                probe.declarations,
              );
              if (result.status === "sat") witness.facts.splice(i, 1);
              else i++;
            }
            // Bounded-recursion qualification: a recursive violation found under shallow
            // unrolling may be a truncation artifact, so re-check it on the minimized
            // finite fact set at fixpoint depth before reporting a counterexample. Static
            // ground facts participate in every derivation, so the fixpoint depth must
            // cover the program's own facts alongside the minimized witness.
            if (lowering.recursive) {
              const staticFacts = program.clauses.filter((c) => !c.body).length;
              const fixpoint = Math.max(bound + 1, witness.facts.length + staticFacts + 1);
              const qualified = new Lowering(program, fixpoint);
              const check = await solver.solve(
                qualified.build(
                  statements,
                  assertion,
                  {
                    facts: witness.facts,
                    values: witness.values,
                  },
                  true,
                ),
                qualified.declarations,
              );
              if (check.status !== "sat") {
                status = "unknown";
                reason =
                  `counterexample withheld: the recursive violation found at bound ${bound} ` +
                  `could not be confirmed at a fixed point by depth ${fixpoint} ` +
                  `and may be a bounded-unrolling truncation artifact`;
              }
            }
            const predicate = predicates(assertion.constraint)[0];
            if (status === "fail" && predicate) {
              const render = (term: TermNode): string | undefined => {
                const v = variable(term);
                if (v) return result.values!["v_" + v];
                if (term.kind === "runtime") {
                  const definition = program.scalarDefinitions.find((d) => d.name === term.name);
                  return definition?.kind === "const"
                    ? render(definition.value)
                    : (result.values!["runtime_" + term.name] ?? "$" + term.name);
                }
                if (term.kind === "identity") return term.typeName + ":" + JSON.stringify(term.id);
                if (term.kind === "integer") return String(term.value);
                if (term.kind === "string" || term.kind === "boolean")
                  return JSON.stringify(term.value);
                return undefined;
              };
              const args = predicate.args.map(render);
              if (args.every((a) => a !== undefined)) {
                const violatedCall = predicate.name + "(" + args.join(", ") + ")";
                // Only runtime scalars referenced by the block or reachable rules
                // are meaningful in a counterexample; unreferenced ones are pruned.
                const runtime = lowering.runtime(result.values);
                const negated = assertion.constraint.kind === "not";
                const implicatedRules: NonNullable<Counterexample["implicatedRules"]> = [];
                // A fresh lowering for the closed counterexample: the minimization probes
                // already accumulated identities and literals that would over-constrain it.
                const pinned = new Lowering(program, bound);
                const closed = pinned.build(statements, assertion, witness);
                for (const rule of pinned.implicatedChecks(predicate, negated)) {
                  const fired = await solver.solve(closed + "\n" + rule.query, pinned.declarations);
                  if (fired.status === "sat")
                    implicatedRules.push({ position: rule.position, summary: rule.summary });
                }
                const lines = [
                  ...Object.entries(runtime).map(([k, v]) => "let $" + k + " = " + v + ";"),
                  ...witness.facts,
                  "assert " +
                    (assertion.constraint.kind === "not" ? "not " : "") +
                    violatedCall +
                    ";",
                ];
                counterexample = {
                  facts: witness.facts,
                  runtime,
                  violatedCall,
                  regressionTestSource:
                    "test " +
                    JSON.stringify("regression: " + block.name) +
                    " {\n  " +
                    lines.join("\n  ") +
                    "\n}",
                  implicatedRules,
                };
              }
            }
          }
          assertions.push({
            position: assertion.span.start,
            status,
            durationMs: performance.now() - started,
            counterexample,
            ...(reason ? { error: reason } : {}),
          });
        } catch (error) {
          assertions.push({
            position: assertion.span.start,
            status: "unknown",
            durationMs: performance.now() - started,
            error: String(error),
          });
        }
      }
      verifications.push({
        name: block.name,
        position: block.span.start,
        status: assertions.some((a) => a.status === "fail")
          ? "fail"
          : assertions.length > 0 && assertions.every((a) => a.status === "pass")
            ? "pass"
            : "unknown",
        durationMs: performance.now() - start,
        recursionBound,
        assertions,
      });
    }
  } finally {
    await owned?.close();
  }
  return {
    verifications,
    passed: verifications.every((i) => i.status === "pass"),
    solverStartupMs,
  };
}

/**
 * Parse, validate, and verify every `verify` block in a Verdict source string.
 * Convenience wrapper over {@link verifyProgram}.
 */
export async function verifySource(
  source: string,
  options?: VerifyOptions,
): Promise<VerificationReport> {
  const parsed = parseProgram(source);
  if (!parsed.ok) throw parsed.error;
  const errors = validateProgramDeclarations(parsed.program);
  if (errors.length) throw Error(errors.map((e) => e.message).join("\n"));
  return verifyProgram(parsed.program, options);
}
