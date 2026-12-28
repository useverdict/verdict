import { expect, it } from "vitest";
import { testSource } from "@useverdict/runtime/node";
import { parseProgram } from "@useverdict/language";
import { verifyProgram, verifySource } from "./index.js";

it("proves and refutes general invariants", async () => {
  const report = await verifySource(
    '@profile("general") declare p(User); q(u) if p(u); invariant "pass" { assert q(u) if p(u); } invariant "fail" { assert not q(u) if p(u); }',
  );
  expect(report.invariants.map((i) => i.status)).toEqual(["pass", "fail"]);
}, 30000);

it("reports a contractor leak", async () => {
  const report = await verifySource(`
    declare contractor(User);
    declare internal(Document);
    declare attached(Document, Milestone);
    declare review(User, Milestone);
    allow(u, "read", d) if attached(d, m) and review(u, m);
    invariant "contractors" { assert not authorize(u: User, _, d: Document) if contractor(u) and internal(d); }
  `);
  expect(report.invariants[0].status).toBe("fail");
  expect(report.invariants[0].assertions[0].counterexample?.facts).toEqual(
    expect.arrayContaining([
      expect.stringMatching(/^attached\(/),
      expect.stringMatching(/^review\(/),
    ]),
  );
  expect(report.invariants[0].assertions[0].counterexample?.regressionTestSource).toContain(
    "assert not authorize(",
  );
}, 30000);

it("uses functional dependencies", async () => {
  const report = await verifySource(`
    @profile("general")
    declare ownership(Document, Organization);
    declare member(User, Organization);
    permitted(u,d) if ownership(d,o) and member(u,o);
    invariant "unconstrained" { assert not permitted(u,d) if ownership(d,o) and not member(u,o); }
    invariant "isolation" {
      assume o1 = o2 if ownership(d,o1) and ownership(d,o2);
      assert not permitted(u,d) if ownership(d,o) and not member(u,o);
    }
  `);
  expect(report.invariants.map((i) => i.status)).toEqual(["fail", "pass"]);
}, 30000);

it("reports a recursive bound", async () => {
  const report = await verifySource(
    `
    @profile("general")
    declare edge(Node, Node);
    reach(a,b) if edge(a,b);
    reach(a,b) if edge(a,c) and reach(c,b);
    invariant "reach" { assert reach(a,b) if edge(a,b); }
  `,
    { recursionBound: 3 },
  );
  expect(report.invariants[0]).toMatchObject({ status: "pass", recursionBound: 3 });
}, 30000);

it("inlines constants and exposes runtime scalar witnesses", async () => {
  const report = await verifySource(`
    @profile("general")
    declare $now: int;
    const $cutoff = 5;
    declare deadline(Document,int);
    expired(d) if deadline(d,t) and t < $now;
    invariant "known expired" { assert expired(d) if deadline(d,$cutoff) and $now > $cutoff; }
    invariant "unexpected expiry" { assert not expired(d) if deadline(d,$cutoff); }
  `);
  expect(report.invariants.map((i) => i.status)).toEqual(["pass", "fail"]);
  expect(report.invariants[1].assertions[0].counterexample?.runtime.now).toBeDefined();
}, 30000);

it("completes static facts as a closed relation", async () => {
  const report = await verifySource(`
    @profile("general")
    p(User:alice);
    invariant "static" { assert p(User:alice); assert not p(User:bob); }
  `);
  expect(report.invariants[0].status).toBe("pass");
}, 30000);

it("normalizes double negation before determining variable scope", async () => {
  const report = await verifySource(`
    @profile("general")
    p(User:a);
    known(User:b);
    out(true) if not not p(x) and known(User:b);
    invariant "example" {
      assume not not known(User:b);
      assert not out(true) if not not known(User:b);
    }
  `);
  expect(report.invariants[0].status).toBe("fail");
}, 30000);

it("restricts integer witnesses to the signed int64 domain", async () => {
  const report = await verifySource(`
    @profile("general")
    declare p(int);
    declare $value: int;
    impossible(true) if p(x) and x > 9223372036854775807;
    invariant "range" {
      assert not p(x) if x > 9223372036854775807;
      assert not p(x) if x < -9223372036854775808;
      assert not p(x) if x >= 9223372036854775807;
      assert not impossible(true);
      assert not p($value) if $value < -9223372036854775808;
    }
    invariant "universal range" {
      assume x <= 9223372036854775807 if p(x) or not p(x);
      assert not p(0);
    }
  `);
  const assertions = report.invariants[0].assertions;
  expect(assertions.map((a) => a.status)).toEqual(["pass", "pass", "fail", "pass", "pass"]);
  expect(assertions[2].counterexample?.facts).toContain("p(9223372036854775807);");
  expect(report.invariants[1].status).toBe("fail");
}, 30000);

it("extracts concrete primitive witnesses from existential rule bodies", async () => {
  const source = `
    @profile("general")
    declare p(int);
    q(true) if p(x) and x > 100;
    invariant "example" { assert not q(true); }
  `;
  const report = await verifySource(source);
  const assertion = report.invariants[0].assertions[0];
  expect(assertion.status).toBe("fail");
  expect(
    assertion.counterexample?.facts.some((fact) => {
      const match = /^p\((-?\d+)\);$/.exec(fact);
      return match !== null && BigInt(match[1]) > 100n;
    }),
  ).toBe(true);
  const replay = testSource(source + "\n" + assertion.counterexample!.regressionTestSource);
  expect(replay.tests.at(-1)).toMatchObject({
    passed: false,
    assertions: [{ passed: false }],
    diagnostics: [],
  });
}, 30000);

it("withholds a counterexample when the solver omits witness facts", async () => {
  const report = await verifySource(
    `
      @profile("general")
      declare p(int);
      q(true) if p(x) and x > 100;
      invariant "example" { assert not q(true); }
    `,
    {
      solver: {
        async solve() {
          return { status: "sat" };
        },
      },
    },
  );
  expect(report.invariants[0].assertions[0]).toMatchObject({ status: "fail" });
  expect(report.invariants[0].assertions[0].counterexample).toBeUndefined();
}, 30000);

it("verifies a parsed program directly", async () => {
  const parsed = parseProgram(
    '@profile("general") p(User:a); invariant "example" { assert p(User:a); }',
  );
  if (!parsed.ok) throw parsed.error;
  const report = await verifyProgram(parsed.program);
  expect(report.invariants[0].status).toBe("pass");
}, 30000);

it("applies global assumptions to all invariants", async () => {
  const report = await verifySource(
    '// @verdict:validate top_level_assumptions=allow\n@profile("general") declare p(User); assume p(User:a); invariant "a" { assert p(User:a); } invariant "b" { assert p(User:a); }',
  );
  expect(report.invariants.map((i) => i.status)).toEqual(["pass", "pass"]);
});

it("rejects top-level assumptions by default but honors them in a parsed program", async () => {
  const source =
    '@profile("general") declare p(User); assume p(User:a); invariant "a" { assert p(User:a); }';
  await expect(verifySource(source)).rejects.toThrow(
    "Top-level 'assume' statements are disabled by default",
  );
  const parsed = parseProgram(source);
  if (!parsed.ok) throw parsed.error;
  expect(parsed.program.assumptions).toHaveLength(1);
  const report = await verifyProgram(parsed.program);
  expect(report.invariants.map((i) => i.status)).toEqual(["pass"]);
}, 30000);

it("harvests mutually exclusive table filters", async () => {
  const report = await verifySource(`
    @profile("general") @database("postgres")
    @table("docs", id:"text", role:"text") @where(role == "public") declare public_doc(Id, Role);
    @table("docs", id:"text", role:"text") @where(role == "private") declare private_doc(Id, Role);
    invariant "exclusive" { assert not public_doc(i, r) if private_doc(i, r); }
  `);
  expect(report.passed).toBe(true);
});

it("does not fabricate uniqueness for unprojected filter columns", async () => {
  const report = await verifySource(`
    @profile("general") @database("postgres")
    @table("grants", user_id:"text", doc_id:"text") @where(deleted_at == null) declare live_grant(User, Document);
    @table("grants", user_id:"text", doc_id:"text") @where(deleted_at != null) declare dead_grant(User, Document);
    invariant "revoked" { assert not live_grant(u, d) if dead_grant(u, d); }
  `);
  expect(report.invariants[0].status).toBe("fail");
});

it("does not treat identical identity filters as exclusive", async () => {
  const parsed = parseProgram(`
    @profile("general") @database("postgres")
    const $owner = User:alice;
    @table("docs", id:"text", owner_id:"text") @where(owner_id == $owner) declare owned_doc(Id, Owner);
    @table("docs", id:"text", owner_id:"text") @where(owner_id == $owner) declare held_doc(Id, Owner);
    invariant "owners" { assert not owned_doc(i, o) if held_doc(i, o); }
  `);
  if (!parsed.ok) throw parsed.error;
  const report = await verifyProgram(parsed.program);
  expect(report.invariants[0].status).toBe("fail");
}, 30000);

it("lowers lexicographic string comparisons", async () => {
  const report = await verifySource(`
    @profile("general") declare p(string);
    q(s) if p(s) and s < "b";
    invariant "order" { assert not q(s) if p(s) and s >= "b"; }
  `);
  expect(report.passed).toBe(true);
});

it("qualifies truncated recursive violations", async () => {
  const report = await verifySource(
    `
    @profile("general") declare edge(Node,Node);
    reach(a,b) if edge(a,b);
    reach(a,b) if edge(a,c) and reach(c,b);
    invariant "reach" { assert reach(a,b) if edge(a,b); }
  `,
    { recursionBound: 0 },
  );
  expect(report.invariants[0].assertions[0]).toMatchObject({ status: "unknown" });
  expect(report.invariants[0].assertions[0].counterexample).toBeUndefined();
});

it("qualifies recursive violations against static ground facts", async () => {
  const report = await verifySource(
    `
    @profile("general") declare edge(Node,Node);
    edge(Node:a, Node:b);
    edge(Node:b, Node:c);
    edge(Node:c, Node:d);
    reach(a,b) if edge(a,b);
    reach(a,b) if edge(a,c) and reach(c,b);
    invariant "reach" { assert reach(Node:a, Node:d); }
  `,
    { recursionBound: 1 },
  );
  expect(report.invariants[0].assertions[0]).toMatchObject({ status: "unknown" });
  expect(report.invariants[0].assertions[0].counterexample).toBeUndefined();
}, 30000);

it("minimizes facts, prunes runtime and identifies winning clauses", async () => {
  const report = await verifySource(`
    @profile("general") declare $unused: int; declare p(User);
    q(u) if p(u);
    q(u) if p(u) and u = User:b;
    invariant "witness" { assert not q(User:a); }
  `);
  const example = report.invariants[0].assertions[0].counterexample;
  expect(example?.facts).toEqual(['p(User:"a");']);
  expect(example?.runtime).toEqual({});
  expect(example?.implicatedRules).toHaveLength(1);
});

it("implicates deny rules on positive authorization failures", async () => {
  const report = await verifySource(`
    @profile("authorization")
    declare owner(User, Document);
    declare internal(Document);
    allow(u, "read", d) if owner(u, d);
    deny(u, "read", d) if internal(d);
    invariant "blocked" { assert authorize(u: User, "read", d: Document) if owner(u, d); }
  `);
  const assertion = report.invariants[0].assertions[0]!;
  expect(assertion.status).toBe("fail");
  const summaries = (assertion.counterexample?.implicatedRules ?? []).map((rule) => rule.summary);
  expect(summaries).toContain("deny/3");
  expect(summaries).not.toContain("allow/3");
}, 30000);

it("skips witness values a partial solver omits", async () => {
  const report = await verifySource(
    `
      @profile("general")
      declare p(int);
      q(true) if p(x);
      invariant "partial" { assert not q(true); }
    `,
    {
      solver: {
        async solve() {
          return { status: "sat", facts: ["p(1);"], values: {} };
        },
      },
    },
  );
  expect(report.invariants[0].assertions[0]).toMatchObject({ status: "fail" });
  expect(report.invariants[0].assertions[0].error).toBeUndefined();
}, 30000);

it("withholds a violation while a fact is still propagating around a cycle", async () => {
  const report = await verifySource(
    `
    @profile("general")
    p(User:a);
    p(u) if r(u);
    q(u) if p(u);
    r(u) if q(u);
    invariant "cycle" { assert r(User:a); }
  `,
    { recursionBound: 0 },
  );
  expect(report.invariants[0].status).toBe("unknown");
});

it("excludes a matching row under a negated wildcard guard", async () => {
  const report = await verifySource(`
    @profile("general")
    p(User:a);
    q(User:a,Doc:x);
    invariant "guard" { assert not p(u) if p(u) and not q(u,_); }
  `);
  expect(report.passed).toBe(true);
});
