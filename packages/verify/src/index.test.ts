import { expect, it } from "vitest";
import { testSource } from "@useverdict/runtime/node";
import { parseProgram } from "@useverdict/language";
import { verifyProgram, verifySource } from "./index.js";

it("proves and refutes general verifications", async () => {
  const report = await verifySource(
    '@profile("general") declare p(User); q(u) if p(u); verify "pass" { assert q(u) if p(u); } verify "fail" { assert not q(u) if p(u); }',
  );
  expect(report.verifications.map((i) => i.status)).toEqual(["pass", "fail"]);
}, 30000);

it("reports a contractor leak", async () => {
  const report = await verifySource(`
    declare contractor(User);
    declare internal(Document);
    declare attached(Document, Milestone);
    declare review(User, Milestone);
    allow(u, "read", d) if attached(d, m) and review(u, m);
    verify "contractors" { assert not authorize(u: User, _, d: Document) if contractor(u) and internal(d); }
  `);
  expect(report.verifications[0].status).toBe("fail");
  expect(report.verifications[0].assertions[0].counterexample?.facts).toEqual(
    expect.arrayContaining([
      expect.stringMatching(/^attached\(/),
      expect.stringMatching(/^review\(/),
    ]),
  );
  expect(report.verifications[0].assertions[0].counterexample?.regressionTestSource).toContain(
    "assert not authorize(",
  );
}, 30000);

it("uses functional dependencies", async () => {
  const report = await verifySource(`
    @profile("general")
    declare ownership(Document, Organization);
    declare member(User, Organization);
    permitted(u,d) if ownership(d,o) and member(u,o);
    verify "unconstrained" { assert not permitted(u,d) if ownership(d,o) and not member(u,o); }
    verify "isolation" {
      assume o1 = o2 if ownership(d,o1) and ownership(d,o2);
      assert not permitted(u,d) if ownership(d,o) and not member(u,o);
    }
  `);
  expect(report.verifications.map((i) => i.status)).toEqual(["fail", "pass"]);
}, 30000);

it("reports a recursive bound", async () => {
  const report = await verifySource(
    `
    @profile("general")
    declare edge(Node, Node);
    reach(a,b) if edge(a,b);
    reach(a,b) if edge(a,c) and reach(c,b);
    verify "reach" { assert reach(a,b) if edge(a,b); }
  `,
    { recursionBound: 3 },
  );
  expect(report.verifications[0]).toMatchObject({ status: "pass", recursionBound: 3 });
}, 30000);

it("inlines constants and exposes runtime scalar witnesses", async () => {
  const report = await verifySource(`
    @profile("general")
    declare $now: int;
    const $cutoff = 5;
    declare deadline(Document,int);
    expired(d) if deadline(d,t) and t < $now;
    verify "known expired" { assert expired(d) if deadline(d,$cutoff) and $now > $cutoff; }
    verify "unexpected expiry" { assert not expired(d) if deadline(d,$cutoff); }
  `);
  expect(report.verifications.map((i) => i.status)).toEqual(["pass", "fail"]);
  expect(report.verifications[1].assertions[0].counterexample?.runtime.now).toBeDefined();
}, 30000);

it("completes static facts as a closed relation", async () => {
  const report = await verifySource(`
    @profile("general")
    p(User:alice);
    verify "static" { assert p(User:alice); assert not p(User:bob); }
  `);
  expect(report.verifications[0].status).toBe("pass");
}, 30000);

it("normalizes double negation before determining variable scope", async () => {
  const report = await verifySource(`
    @profile("general")
    p(User:a);
    known(User:b);
    out(true) if not not p(x) and known(User:b);
    verify "example" {
      assume not not known(User:b);
      assert not out(true) if not not known(User:b);
    }
  `);
  expect(report.verifications[0].status).toBe("fail");
}, 30000);

it("restricts integer witnesses to the signed int64 domain", async () => {
  const report = await verifySource(`
    @profile("general")
    declare p(int);
    declare $value: int;
    impossible(true) if p(x) and x > 9223372036854775807;
    verify "range" {
      assert not p(x) if x > 9223372036854775807;
      assert not p(x) if x < -9223372036854775808;
      assert not p(x) if x >= 9223372036854775807;
      assert not impossible(true);
      assert not p($value) if $value < -9223372036854775808;
    }
    verify "universal range" {
      assume x <= 9223372036854775807 if p(x) or not p(x);
      assert not p(0);
    }
  `);
  const assertions = report.verifications[0].assertions;
  expect(assertions.map((a) => a.status)).toEqual(["pass", "pass", "fail", "pass", "pass"]);
  expect(assertions[2].counterexample?.facts).toContain("p(9223372036854775807);");
  expect(report.verifications[1].status).toBe("fail");
}, 30000);

it("extracts concrete primitive witnesses from existential rule bodies", async () => {
  const source = `
    @profile("general")
    declare p(int);
    q(true) if p(x) and x > 100;
    verify "example" { assert not q(true); }
  `;
  const report = await verifySource(source);
  const assertion = report.verifications[0].assertions[0];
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
      verify "example" { assert not q(true); }
    `,
    {
      solver: {
        async solve() {
          return { status: "sat" };
        },
      },
    },
  );
  expect(report.verifications[0].assertions[0]).toMatchObject({ status: "fail" });
  expect(report.verifications[0].assertions[0].counterexample).toBeUndefined();
}, 30000);

it("verifies a parsed program directly", async () => {
  const parsed = parseProgram(
    '@profile("general") p(User:a); verify "example" { assert p(User:a); }',
  );
  if (!parsed.ok) throw parsed.error;
  const report = await verifyProgram(parsed.program);
  expect(report.verifications[0].status).toBe("pass");
}, 30000);

it("applies global assumptions to all verifications", async () => {
  const report = await verifySource(
    '@profile("general") declare p(User); assume p(User:a); verify "a" { assert p(User:a); } verify "b" { assert p(User:a); }',
  );
  expect(report.verifications.map((i) => i.status)).toEqual(["pass", "pass"]);
});

it("harvests mutually exclusive table filters", async () => {
  const report = await verifySource(`
    @profile("general") @database("postgres")
    @table("docs", id:"text", role:"text") @where(role == "public") declare public_doc(Id, Role);
    @table("docs", id:"text", role:"text") @where(role == "private") declare private_doc(Id, Role);
    verify "exclusive" { assert not public_doc(i, r) if private_doc(i, r); }
  `);
  expect(report.passed).toBe(true);
});

it("does not fabricate uniqueness for unprojected filter columns", async () => {
  const report = await verifySource(`
    @profile("general") @database("postgres")
    @table("grants", user_id:"text", doc_id:"text") @where(deleted_at == null) declare live_grant(User, Document);
    @table("grants", user_id:"text", doc_id:"text") @where(deleted_at != null) declare dead_grant(User, Document);
    verify "revoked" { assert not live_grant(u, d) if dead_grant(u, d); }
  `);
  expect(report.verifications[0].status).toBe("fail");
});

it("does not treat identical identity filters as exclusive", async () => {
  const parsed = parseProgram(`
    @profile("general") @database("postgres")
    const $owner = User:alice;
    @table("docs", id:"text", owner_id:"text") @where(owner_id == $owner) declare owned_doc(Id, Owner);
    @table("docs", id:"text", owner_id:"text") @where(owner_id == $owner) declare held_doc(Id, Owner);
    verify "owners" { assert not owned_doc(i, o) if held_doc(i, o); }
  `);
  if (!parsed.ok) throw parsed.error;
  const report = await verifyProgram(parsed.program);
  expect(report.verifications[0].status).toBe("fail");
}, 30000);

it("lowers lexicographic string comparisons", async () => {
  const report = await verifySource(`
    @profile("general") declare p(string);
    q(s) if p(s) and s < "b";
    verify "order" { assert not q(s) if p(s) and s >= "b"; }
  `);
  expect(report.passed).toBe(true);
});

it("qualifies truncated recursive violations", async () => {
  const report = await verifySource(
    `
    @profile("general") declare edge(Node,Node);
    reach(a,b) if edge(a,b);
    reach(a,b) if edge(a,c) and reach(c,b);
    verify "reach" { assert reach(a,b) if edge(a,b); }
  `,
    { recursionBound: 0 },
  );
  expect(report.verifications[0].assertions[0]).toMatchObject({ status: "unknown" });
  expect(report.verifications[0].assertions[0].counterexample).toBeUndefined();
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
    verify "reach" { assert reach(Node:a, Node:d); }
  `,
    { recursionBound: 1 },
  );
  expect(report.verifications[0].assertions[0]).toMatchObject({ status: "unknown" });
  expect(report.verifications[0].assertions[0].counterexample).toBeUndefined();
}, 30000);

it("minimizes facts, prunes runtime and identifies winning clauses", async () => {
  const report = await verifySource(`
    @profile("general") declare $unused: int; declare p(User);
    q(u) if p(u);
    q(u) if p(u) and u = User:b;
    verify "witness" { assert not q(User:a); }
  `);
  const example = report.verifications[0].assertions[0].counterexample;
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
    verify "blocked" { assert authorize(u: User, "read", d: Document) if owner(u, d); }
  `);
  const assertion = report.verifications[0].assertions[0]!;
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
      verify "partial" { assert not q(true); }
    `,
    {
      solver: {
        async solve() {
          return { status: "sat", facts: ["p(1);"], values: {} };
        },
      },
    },
  );
  expect(report.verifications[0].assertions[0]).toMatchObject({ status: "fail" });
  expect(report.verifications[0].assertions[0].error).toBeUndefined();
}, 30000);

it("withholds a violation while a fact is still propagating around a cycle", async () => {
  const report = await verifySource(
    `
    @profile("general")
    p(User:a);
    p(u) if r(u);
    q(u) if p(u);
    r(u) if q(u);
    verify "cycle" { assert r(User:a); }
  `,
    { recursionBound: 0 },
  );
  expect(report.verifications[0].status).toBe("unknown");
});

it("excludes a matching row under a negated wildcard guard", async () => {
  const report = await verifySource(`
    @profile("general")
    p(User:a);
    q(User:a,Doc:x);
    verify "guard" { assert not p(u) if p(u) and not q(u,_); }
  `);
  expect(report.passed).toBe(true);
});

it.each([
  ["global", "declare p(User); assume p(User:a); assume not p(User:a);", "", "p(User:a)"],
  ["local", "declare p(User);", "assume p(User:a); assume not p(User:a);", "p(User:a)"],
  ["mixed", "declare p(User); assume p(User:a);", "assume not p(User:a);", "p(User:a)"],
  ["fact", "p(User:a); assume not p(User:a);", "", "p(User:a)"],
  ["rule", "q(User:a); p(x) if q(x); assume not p(User:a);", "", "p(User:a)"],
  [
    "table filters",
    `@database("postgres")
    @table("docs", id:"text", role:"text") @where(role == "public") declare p(Id, Role);
    @table("docs", id:"text", role:"text") @where(role == "private") declare q(Id, Role);
    assume p(Id:a, Role:r); assume q(Id:a, Role:r);`,
    "",
    "p(Id:a, Role:r)",
  ],
])(
  "rejects contradictory %s assumptions",
  async (_, policy, local, assertion) => {
    const report = await verifySource(
      `@profile("general") ${policy} verify "scope" { ${local} assert ${assertion}; }`,
    );
    expect(report.passed).toBe(false);
    expect(report.verifications[0]).toMatchObject({
      status: "fail",
      assertions: [{ status: "fail", error: expect.stringMatching(/contradictory/) }],
    });
  },
  30000,
);

it("stops before refuting assertions when assumption consistency is unknown", async () => {
  const report = await verifySource(
    '@profile("general") declare p(User); assume p(User:a); verify "scope" { assert p(User:a); }',
    {
      solver: {
        async solve() {
          return { status: "unknown" };
        },
      },
    },
  );
  expect(report.verifications[0].assertions[0]).toMatchObject({
    status: "unknown",
    error: expect.stringMatching(/assumptions/),
  });
});

it("checks assumptions once per block and skips the check for an assumption-free block", async () => {
  const queries: string[] = [];
  const report = await verifySource(
    `@profile("general") declare p(User);
    verify "plain" { assert p(User:a); }
    verify "constrained" { assume p(User:a); assert p(User:a); assert p(User:a); }`,
    {
      solver: {
        async solve(input) {
          queries.push(input);
          return { status: queries.length === 2 ? "sat" : "unsat" };
        },
      },
    },
  );
  expect(report.passed).toBe(true);
  expect(queries).toHaveLength(4);
});

it("qualifies recursive assumption consistency at the requested depth", async () => {
  const parsed = parseProgram(`@profile("general")
declare seed(User);
declare edge(User, User);
reach(x) if seed(x);
reach(y) if reach(x) and edge(x, y);
assume reach(User:b);
assume not seed(User:b);
verify "reach" { assert reach(User:b); }`);
  if (!parsed.ok) throw parsed.error;
  const shallow = await verifyProgram(parsed.program, { recursionBound: 1 });
  expect(shallow).toMatchObject({
    passed: false,
    verifications: [
      {
        status: "unknown",
        recursionBound: 1,
        assertions: [{ status: "unknown", error: expect.stringMatching(/depth 1/) }],
      },
    ],
  });
  expect(shallow.verifications[0].assertions[0].error).not.toContain("contradictory");
  const deeper = await verifyProgram(parsed.program, { recursionBound: 2 });
  expect(deeper).toMatchObject({
    passed: true,
    verifications: [{ status: "pass", recursionBound: 2 }],
  });
}, 30000);
