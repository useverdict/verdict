# `@useverdict/verify`

Symbolic invariant verification for [Verdict](https://github.com/useverdict/verdict#readme) policies and programs, powered by a bundled Z3 WebAssembly solver.

Concrete `test` blocks verify individual fact fixtures. Inline `invariant` blocks check universal properties across every valid fact state and runtime scalar value, returning either a proof or a minimized counterexample with implicated rule locations and a ready-to-paste regression `test` block.

## Installation

```sh
npm install @useverdict/verify
```

Requires Node.js 24 or later. No external solver binary is required.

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

When an assertion fails, `counterexample` contains the violating call, a greedily minimized set of `.vd` facts, referenced runtime scalar assignments, `implicatedRules` pointing to the rule clauses that fired, and `regressionTestSource`, a concrete `test` block you can paste back into the `.vd` file.

For one-off scripts or tests where you do not already hold a parsed `ProgramNode`, use `verifySource(source, options?)` to parse, validate, and verify in one call.

### Constraining valid states with `assume` and `@table` filters

Declared relations are unconstrained by default. Add `assume` statements inside an `invariant` block to express domain constraints such as single-organization ownership:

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

Top-level `assume` statements parse but produce a validation error (`top-level-assumption`) by default because assumptions are not enforced at runtime. To opt into file-scoped assumptions explicitly, add `// @verdict:validate top_level_assumptions=allow` to the file.

When two `@table` declarations map the same table and project the filtered column itself with mutually exclusive `@where` filters (such as `status == "active"` vs. `status == "archived"` on a projected `status` column), the verifier harvests their mutual exclusion automatically. For filters on unprojected columns, state the constraint explicitly with `assume`.

### Options

Both `verifyProgram(program, options?)` and `verifySource(source, options?)` accept a `VerifyOptions` object:

- `recursionBound`: Non-negative integer controlling how many steps recursive rules are unrolled (default `8`). When an invariant reaches a recursive rule, the returned `InvariantResult` includes `recursionBound`, and violations that disappear at finite fixpoint depth are withheld as `unknown` rather than emitting a misleading regression test.
- `solver`: Custom `SmtSolver` implementation. When omitted, `verifyProgram` initializes a `Z3Solver` instance for the call and terminates its worker threads before returning.

## API summary

- `verifyProgram(program, options?)`: Symbolically verifies every `invariant` block in a parsed, validated `ProgramNode`, returning a `VerificationReport`. Programs without `invariant` blocks return `{ invariants: [], passed: true }` without starting Z3.
- `verifySource(source, options?)`: Convenience wrapper that parses and validates `source` with `@useverdict/language` before calling `verifyProgram`.
- `Z3Solver`: Default `SmtSolver` implementation backed by `z3-solver` WebAssembly. Call `close()` when managing an instance directly so worker threads exit cleanly.
- `SmtSolver`: Interface for plugging in an alternative SMT-LIB2 solver.

## License

Apache-2.0
