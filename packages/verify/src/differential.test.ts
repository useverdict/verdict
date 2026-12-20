import { expect, it } from "vitest";
import { testSource } from "@useverdict/runtime/node";
import { verifySource } from "./index.js";

/**
 * Closed-world differential oracle: each policy is a finite fact set shared by the
 * concrete runtime (SQLite evaluation inside an isolated `test` scope) and the symbolic
 * verifier. Every call is asserted concretely and verified in both polarities, so a
 * false `PASS` or false `FAIL` diverging between SQLite execution and the SMT lowering
 * is caught. `pin` assigns a `$runtime` scalar in the concrete test and guards both
 * symbolic assertions.
 */
const matrix: { name: string; policy: string; calls: string[]; pin?: string }[] = [
  {
    name: "static facts, negation, and double negation",
    policy: `@profile("general")
p(User:a);
negated(x) if not p(x);
double(x) if not not p(x);`,
    calls: ["p(User:a)", "p(User:b)", "negated(User:a)", "negated(User:b)", "double(User:b)"],
  },
  {
    name: "disjunction",
    policy: `@profile("general")
p(User:a);
k(User:b);
either(x) if p(x) or k(x);`,
    calls: ["either(User:a)", "either(User:b)", "either(User:c)"],
  },
  {
    name: "signed int64 boundaries",
    policy: `@profile("general")
high(9223372036854775807);
low(-9223372036854775808);
atHigh(x) if high(x) and x >= 9223372036854775807;
aboveHigh(x) if high(x) and x > 9223372036854775807;
atLow(x) if low(x) and x <= -9223372036854775808;
belowLow(x) if low(x) and x < -9223372036854775808;`,
    calls: [
      "atHigh(9223372036854775807)",
      "aboveHigh(9223372036854775807)",
      "atLow(-9223372036854775808)",
      "belowLow(-9223372036854775808)",
    ],
  },
  {
    name: "string ordering",
    policy: `@profile("general")
word("a");
word("c");
early(x) if word(x) and x < "b";
late(x) if word(x) and x >= "b";
after(x) if word(x) and x > "b";
atLatest(x) if word(x) and x <= "b";`,
    calls: ['early("a")', 'early("c")', 'late("c")', 'after("c")', 'atLatest("a")'],
  },
  {
    name: "runtime scalars",
    policy: `@profile("general")
declare $now: int;
deadline(Document:report, 50);
deadline(Document:future, 200);
expired(d) if deadline(d, t) and t < $now;`,
    pin: "$now = 100",
    calls: ["expired(Document:report)", "expired(Document:future)"],
  },
  {
    name: "authorization allow and deny",
    policy: `owner(Document:report, User:alice);
classified(Document:secret);
allow(u, "read", d) if owner(d, u);
deny(u, "read", d) if classified(d);`,
    calls: [
      'authorize(User:alice, "read", Document:report)',
      'authorize(User:alice, "read", Document:secret)',
    ],
  },
  {
    name: "bounded recursion",
    policy: `@profile("general")
edge(Node:a, Node:b);
edge(Node:b, Node:c);
reach(x, y) if edge(x, y);
reach(x, y) if edge(x, z) and reach(z, y);`,
    calls: ["reach(Node:a, Node:c)", "reach(Node:c, Node:a)"],
  },
];

it.each(matrix)(
  "matches SQLite evaluation for $name",
  async ({ policy, calls, pin }) => {
    for (const call of calls) {
      const concrete = testSource(
        `${policy}\ntest "concrete" {${pin ? ` let ${pin};` : ""} assert ${call}; }`,
      ).tests[0]!;
      expect(concrete.diagnostics, call).toEqual([]);
      const guard = pin ? ` if ${pin}` : "";
      const report = await verifySource(
        `${policy}\ninvariant "positive" { assert ${call}${guard}; }\ninvariant "negative" { assert not ${call}${guard}; }`,
      );
      expect(
        report.invariants.map((invariant) => invariant.status),
        call,
      ).toEqual(concrete.passed ? ["pass", "fail"] : ["fail", "pass"]);
    }
  },
  120000,
);

/**
 * Counterexample roundtrip: each policy has a concrete fixture satisfying the denied
 * call, so the negated invariant must fail (never falsely pass) and every emitted
 * `regressionTestSource` must reproduce the failure when replayed through the runtime.
 */
const leaks = [
  {
    name: "authorization leak",
    policy: `declare contractor(User);
declare internal(Document);
declare attached(Document, Milestone);
declare review(User, Milestone);
allow(u, "read", d) if attached(d, m) and review(u, m);`,
    fixture: `test "leak" {
  contractor(User:mallory);
  internal(Document:secret);
  attached(Document:secret, Milestone:launch);
  review(User:mallory, Milestone:launch);
  assert authorize(User:mallory, "read", Document:secret);
}`,
    invariant: `invariant "no contractor access" { assert not authorize(u: User, _, d: Document) if contractor(u) and internal(d); }`,
  },
  {
    name: "existential primitive rule",
    policy: `@profile("general")
declare p(int);
witness(true) if p(x) and x > 100;`,
    fixture: `test "witness" {
  p(150);
  assert witness(true);
}`,
    invariant: `invariant "no witness" { assert not witness(true); }`,
  },
  {
    name: "runtime timestamp rule",
    policy: `@profile("general")
declare $now: int;
declare deadline(Document, int);
expired(d) if deadline(d, t) and t < $now;`,
    fixture: `test "expired" {
  let $now = 100;
  deadline(Document:report, 50);
  assert expired(Document:report);
}`,
    invariant: `invariant "not expired" { assert not expired(Document:report); }`,
  },
  {
    name: "general profile rule",
    policy: `@profile("general")
member(User:alice, Org:acme);
owner(Document:doc, Org:acme);
permitted(u, d) if owner(d, o) and member(u, o);`,
    fixture: `test "permitted" { assert permitted(User:alice, Document:doc); }`,
    invariant: `invariant "not permitted" { assert not permitted(User:alice, Document:doc); }`,
  },
];

it.each(leaks)(
  "replays the $name counterexample",
  async ({ policy, fixture, invariant }) => {
    const concrete = testSource(`${policy}\n${fixture}`);
    expect(concrete.tests.at(-1)).toMatchObject({ passed: true, diagnostics: [] });
    const report = await verifySource(`${policy}\n${invariant}`);
    const assertion = report.invariants[0]!.assertions[0]!;
    expect(assertion.status).toBe("fail");
    const example = assertion.counterexample!;
    expect(example).toBeDefined();
    const replay = testSource(policy + "\n" + example.regressionTestSource);
    expect(replay.tests.at(-1)).toMatchObject({ passed: false, diagnostics: [] });
  },
  120000,
);
