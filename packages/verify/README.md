# `@useverdict/verify`

Symbolic invariant verification and policy comparison for [Verdict](https://github.com/useverdict/verdict#readme) policies and programs, powered by a bundled Z3 WebAssembly solver.

Inline `test` blocks check your rules against one concrete set of facts at a time. Inline `invariant` blocks check a property across every valid combination of facts and `$runtime` values. When an invariant holds, verification passes; when it can be violated, `@useverdict/verify` returns a minimized counterexample, the rule clauses that caused it, and a ready-to-paste `test` block.

If you run tests from the command line, `verdict test` in `@useverdict/cli` verifies `invariant` blocks automatically. Use `@useverdict/verify` directly when you want to run verification programmatically from Node.js or custom tooling.

## Installation

```sh
npm install @useverdict/verify @useverdict/language
```

Requires Node.js 24 or later. The Z3 WebAssembly solver is bundled, so no external solver binary is needed.

## Usage

Parse and validate a `.vd` program with `@useverdict/language`, then pass the `ProgramNode` to `verifyProgram`:

```ts
import { parseProgram, validateProgramDeclarations } from "@useverdict/language";
import { verifyProgram } from "@useverdict/verify";

const parsed = parseProgram(`
  declare is_contractor(User);
  declare is_internal(Document);
  declare attached_to_milestone(Document, Milestone);
  declare on_review_team(User, Milestone);

  allow(user, "read", doc) if
    attached_to_milestone(doc, milestone) and
    on_review_team(user, milestone);

  invariant "contractors can never access internal documents" {
    assert not authorize(user: User, _, doc: Document) if
      is_contractor(user) and
      is_internal(doc);
  }
`);

if (!parsed.ok) throw parsed.error;
const errors = validateProgramDeclarations(parsed.program);
if (errors.length) throw new Error(errors.map((e) => e.message).join("\n"));

const report = await verifyProgram(parsed.program);

console.log(report.passed); // false
console.log(report.invariants[0].assertions[0].counterexample?.implicatedRules);
console.log(report.invariants[0].assertions[0].counterexample?.regressionTestSource);
```

In this example, `report.passed` is `false` because nothing stops a contractor from being on a milestone review team that has an internal document attached.

When an assertion fails, `counterexample` includes:

- **`violatedCall`**: The concrete call that broke the invariant (for example, `authorize(User:u1, "read", Document:d1)`).
- **`facts`**: A greedily minimized list of `.vd` facts sufficient to trigger the violation.
- **`runtime`**: Concrete values for any `$runtime` scalars referenced by the invariant or reachable rules, keyed without the leading `$`.
- **`implicatedRules`**: Source offsets (`position`) and `name/arity` summaries for the rule clauses that fired on the counterexample.
- **`regressionTestSource`**: A self-contained `test` block you can paste into the `.vd` file to lock in the regression.

If you do not already hold a parsed `ProgramNode`, call `verifySource(source, options?)` to parse, validate, and verify in a single step:

```ts
import { verifySource } from "@useverdict/verify";

const report = await verifySource(`
  @profile("general")
  ready(true);
  invariant "ready" { assert ready(true); }
`);
console.log(report.passed); // true
```

### Constraining valid states with `assume` and `@table` filters

Declared relations are unconstrained by default—the verifier considers every possible combination of facts. Add `assume` statements inside an `invariant` block to state domain rules that your application enforces, such as each document belonging to a single organization:

```verdict
@profile("general")
declare doc_org(Document, Organization);
declare is_org_member(User, Organization);

can_read(user, doc) if doc_org(doc, org) and is_org_member(user, org);

invariant "cross-organization isolation" {
  assume org1 = org2 if
    doc_org(doc: Document, org1: Organization) and
    doc_org(doc, org2: Organization);

  assert not can_read(user: User, doc: Document) if
    doc_org(doc, org: Organization) and
    not is_org_member(user, org);
}
```

Top-level `assume` statements are rejected by validation (`top-level-assumption`) by default because assumptions are only checked during verification and are not enforced at runtime. To share assumptions across all invariants in a file, opt in explicitly by adding `// @verdict:validate top_level_assumptions=allow` to the file.

When two `@table` declarations map the same table, project the filtered column, and have mutually exclusive `@where` filters (such as `status == "active"` and `status == "archived"` on a projected `status` column), the verifier derives their mutual exclusion automatically. For filters on columns that are not projected by `@table`, state the constraint explicitly with `assume`.

### Comparing two policy versions (`diffPrograms`)

Use `diffPrograms(base, head, options?)` (or `diffSources(baseSource, headSource, options?)`) to verify whether a refactor changes behavior without writing any `invariant` blocks:

```ts
import { diffSources } from "@useverdict/verify";

const report = await diffSources(
  `
    declare is_owner(User, Document);
    declare is_archived(Document);
    allow(u, "edit", d) if is_owner(u, d) and not is_archived(d);
  `,
  `
    declare is_owner(User, Document);
    declare is_archived(Document);
    can_edit(u, d) if is_owner(u, d) and not is_archived(d);
    allow(u, "edit", d) if can_edit(u, d);
  `,
);

console.log(report.equivalent); // true
```

Under `@profile("authorization")`, `diffPrograms` compares `authorize/3` by default. Under `@profile("general")`, pass `{ predicate: "name" }` or `{ predicate: "name/arity" }` to target a single predicate, or omit `predicate` to compare every derived predicate defined in either version. When the two versions diverge, `predicates[i].widened` and `predicates[i].narrowed` report minimized counterexamples, implicated rules on each side, and ready-to-paste regression `test` blocks.

### Result statuses and options

Each invariant and assertion finishes with one of three statuses:

- **`"pass"`**: The solver proved no valid fact state can violate the assertion.
- **`"fail"`**: The solver found a concrete counterexample (attached on `assertion.counterexample`).
- **`"unknown"`**: The solver could not decide the assertion (for example, it hit the 10-second per-query timeout in `Z3Solver`, encountered an unsupported construct, or withheld a bounded-recursion violation that disappeared at fixpoint depth).

Both `verifyProgram(program, options?)` and `verifySource(source, options?)` accept a `VerifyOptions` object:

- **`recursionBound`**: Non-negative integer controlling how many steps recursive rules are unrolled (default `8`). When an invariant reaches a recursive rule, the returned `InvariantResult` includes `recursionBound`. Any violation found under bounded unrolling is re-checked on the minimized fact set at fixpoint depth; if the violation disappears or the recursive relations have not stabilized, the verifier reports `"unknown"` instead of emitting a misleading regression test.
- **`solver`**: Custom `SmtSolver` implementation. When omitted, `verifyProgram` creates a `Z3Solver` for the call and terminates its worker threads before returning.

Use `recursionBound` and `solver` with both comparison functions. Set `predicate` to select the rule to compare.

## API summary

- **`verifyProgram(program, options?)`**: Verifies every `invariant` block in a parsed, validated `ProgramNode`, returning a `VerificationReport`. Programs with no `invariant` blocks return `{ invariants: [], passed: true }` without starting Z3.
- **`verifySource(source, options?)`**: Parses and validates `source` with `@useverdict/language` before calling `verifyProgram`.
- `diffPrograms(base, head, options?)`: Symbolically compares two parsed, validated `ProgramNode` values for widened and narrowed derivations, returning a `DiffReport`.
- `diffSources(baseSource, headSource, options?)`: Convenience wrapper that parses and validates both source strings before calling `diffPrograms`.
- **`Z3Solver`**: Default `SmtSolver` implementation backed by `z3-solver` WebAssembly. Call `close()` when managing an instance directly so worker threads exit cleanly.
- **`SmtSolver`**: Interface for supplying an alternative SMT-LIB2 solver.

## License

Apache-2.0
