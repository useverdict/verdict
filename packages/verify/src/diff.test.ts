import { expect, it } from "vitest";
import { testSource } from "@useverdict/runtime/node";
import { parseProgram, validateProgramDeclarations } from "@useverdict/language";
import { diffPrograms, diffSources, type PredicateDiffResult } from "./index.js";

/** Replay a regression block against a policy through the concrete runtime. */
const replay = (policy: string, regressionTestSource: string) => {
  const report = testSource(policy + "\n" + regressionTestSource);
  const test = report.tests.at(-1);
  return { passed: test?.passed === true, diagnostics: test?.diagnostics ?? [] };
};

const parseValid = (source: string) => {
  const parsed = parseProgram(source);
  if (!parsed.ok) throw parsed.error;
  const errors = validateProgramDeclarations(parsed.program);
  if (errors.length) throw Error(errors.map((error) => error.message).join("\n"));
  return parsed.program;
};

const leakPolicy = `
declare owner(User, Document);
declare editor(User, Document);
allow(u, "read", d) if owner(u, d);
`;

it("certifies a lossless refactor consolidating allow rules into a helper", async () => {
  const base = `
declare owner(User, Document);
declare editor(User, Document);
allow(u, "read", d) if owner(u, d);
allow(u, "read", d) if editor(u, d);
`;
  const report = await diffSources(
    base,
    `declare owner(User, Document);
declare editor(User, Document);
can_access(u, d) if owner(u, d);
can_access(u, d) if editor(u, d);
allow(u, "read", d) if can_access(u, d);`,
  );
  expect(report.equivalent).toBe(true);
  expect(report.status).toBe("equivalent");
  expect(report.solverStartupMs).toBeGreaterThan(0);
  for (const predicate of report.predicates)
    expect(predicate, predicate.predicate).toMatchObject({
      status: "equivalent",
      widened: { status: "equivalent" },
      narrowed: { status: "equivalent" },
    });
}, 60000);

it("reports a widened authorization leak with minimized facts and implicated head rules", async () => {
  const head = `
declare owner(User, Document);
declare editor(User, Document);
allow(u, "read", d) if owner(u, d);
allow(u, "read", d) if editor(u, d);
`;
  const report = await diffSources(leakPolicy, head);
  expect(report.equivalent).toBe(false);
  expect(report.status).toBe("different");
  const predicate = report.predicates[0] as PredicateDiffResult;
  expect(predicate.predicate).toBe("authorize/3");
  expect(predicate.widened.status).toBe("different");
  expect(predicate.narrowed.status).toBe("equivalent");
  const example = predicate.widened.counterexample!;
  expect(example).toBeDefined();
  expect(example.facts).toEqual(["editor(User:u1, Document:d1);"]);
  expect(example.violatedCall).toBe('authorize(User:u1, "read", Document:d1)');
  expect(example.implicatedHeadRules).toEqual([
    { position: expect.any(Number), summary: "allow/3" },
  ]);
  expect(example.implicatedBaseRules).toBeUndefined();
  expect(example.regressionTestSource).toContain("assert not authorize(");
  // Replaying the extracted facts confirms base denies and head allows.
  expect(replay(leakPolicy, example.regressionTestSource).passed).toBe(true);
  expect(replay(head, example.regressionTestSource).passed).toBe(false);
}, 60000);

it("reports a narrowed authorization regression with implicated base and head deny rules", async () => {
  const head = `
declare owner(User, Document);
declare internal(Document);
allow(u, "read", d) if owner(u, d);
deny(u, "read", d) if internal(d);
`;
  const report = await diffSources(leakPolicy, head);
  expect(report.status).toBe("different");
  const predicate = report.predicates[0] as PredicateDiffResult;
  expect(predicate.widened.status).toBe("equivalent");
  expect(predicate.narrowed.status).toBe("different");
  const example = predicate.narrowed.counterexample!;
  expect(example).toBeDefined();
  expect(example.facts).toEqual(
    expect.arrayContaining(["owner(User:u1, Document:d1);", "internal(Document:d1);"]),
  );
  expect(example.implicatedBaseRules).toEqual([
    { position: expect.any(Number), summary: "allow/3" },
  ]);
  expect(example.implicatedHeadRules).toEqual([
    { position: expect.any(Number), summary: "deny/3" },
  ]);
  expect(example.regressionTestSource).toContain("assert authorize(");
  // Replaying the extracted facts confirms base allows and head denies.
  expect(replay(leakPolicy, example.regressionTestSource).passed).toBe(true);
  expect(replay(head, example.regressionTestSource).passed).toBe(false);
}, 60000);

it("reports widened and narrowed counterexamples simultaneously", async () => {
  const base = `declare owner(User, Document);
declare editor(User, Document);
allow(u, "read", d) if owner(u, d);`;
  const head = `declare owner(User, Document);
declare editor(User, Document);
allow(u, "read", d) if editor(u, d);`;
  const report = await diffSources(base, head);
  expect(report.status).toBe("different");
  const predicate = report.predicates[0] as PredicateDiffResult;
  expect(predicate.widened.status).toBe("different");
  expect(predicate.narrowed.status).toBe("different");
  const widened = predicate.widened.counterexample!;
  const narrowed = predicate.narrowed.counterexample!;
  expect(widened.facts).toEqual(["editor(User:u1, Document:d1);"]);
  expect(narrowed.facts).toEqual(["owner(User:u1, Document:d1);"]);
  // Each regression block fails against the head policy that diverged and
  // passes against the base policy it was extracted from.
  expect(replay(head, widened.regressionTestSource).passed).toBe(false);
  expect(replay(base, widened.regressionTestSource).passed).toBe(true);
  expect(replay(head, narrowed.regressionTestSource).passed).toBe(false);
  expect(replay(base, narrowed.regressionTestSource).passed).toBe(true);
}, 60000);

it("compares an explicit predicate and every derived predicate under the general profile", async () => {
  const base = `@profile("general")
p(User:alice);
admin(User:alice);
admin(User:bob);
q(x) if p(x);
`;
  const head = `@profile("general")
p(User:alice);
admin(User:alice);
admin(User:bob);
q(x) if p(x) or admin(x);
`;
  const explicit = await diffSources(base, head, { predicate: "q" });
  expect(explicit.status).toBe("different");
  expect(explicit.predicates).toHaveLength(1);
  expect(explicit.predicates[0]!.predicate).toBe("q/1");
  const widened = explicit.predicates[0]!.widened.counterexample!;
  expect(widened.violatedCall).toBe('q(User:"bob")');
  expect(replay(base, widened.regressionTestSource).passed).toBe(true);
  expect(replay(head, widened.regressionTestSource).passed).toBe(false);
  const all = await diffSources(base, head);
  expect(all.predicates.map((p) => p.predicate)).toEqual(["admin/1", "p/1", "q/1"]);
  expect(all.status).toBe("different");
}, 60000);

it("respects file-scoped assumptions from either program during the diff", async () => {
  const base = `@profile("general")
declare p(User);
declare q(User);
assume p(x) if q(x);
assume q(x) if p(x);
helper(x) if q(x);
`;
  const head = `@profile("general")
declare p(User);
declare q(User);
helper(x) if p(x);
`;
  const constrained = await diffSources(base, head);
  expect(constrained.status).toBe("equivalent");
  const unconstrained = await diffSources(
    base.replace("assume p(x) if q(x);", "").replace("assume q(x) if p(x);", ""),
    head,
  );
  expect(unconstrained.status).toBe("different");
  expect(unconstrained.predicates[0]!.narrowed.counterexample?.facts).toEqual(["q(User:u1);"]);
}, 60000);

it("qualifies bounded-recursion truncation artifacts and reports the recursion bound", async () => {
  const identical = `@profile("general")
declare edge(Node, Node);
edge(Node:a, Node:b);
edge(Node:b, Node:c);
reach(x, y) if edge(x, y);
reach(x, y) if edge(x, z) and reach(z, y);
`;
  const equivalent = await diffSources(identical, identical, { recursionBound: 3 });
  expect(equivalent.status).toBe("equivalent");
  const reach = equivalent.predicates.find((p) => p.predicate === "reach/2")!;
  expect(reach.recursionBound).toBe(3);

  // At depth 0 the head program cannot derive any transitive tuple, so the
  // widened refutation finds a divergence that vanishes at fixpoint depth.
  const truncated = await diffSources(
    `@profile("general")
declare edge(Node, Node);
edge(Node:a, Node:b);
edge(Node:b, Node:c);
reach(x, y) if edge(x, y);
`,
    `@profile("general")
declare edge(Node, Node);
edge(Node:a, Node:b);
edge(Node:b, Node:c);
reach(x, y) if edge(x, y);
reach(x, y) if edge(x, z) and reach(z, y);
`,
    { recursionBound: 0 },
  );
  const truncatedReach = truncated.predicates.find((p) => p.predicate === "reach/2")!;
  expect(truncatedReach.recursionBound).toBe(0);
  const narrowed = truncatedReach.narrowed;
  expect(narrowed.status).toBe("unknown");
  expect(narrowed.counterexample).toBeUndefined();
  expect(narrowed.error).toContain("truncation artifact");
  expect(truncated.predicates[0]!.widened.status).toBe("equivalent");
  expect(truncated.status).toBe("unknown");
}, 60000);

it("detects static-only predicate changes accurately", async () => {
  const base = '@profile("general")\np(User:a);\n';
  const head = '@profile("general")\np(User:b);\n';
  const report = await diffSources(base, head);
  expect(report.status).toBe("different");
  const predicate = report.predicates[0] as PredicateDiffResult;
  expect(predicate.predicate).toBe("p/1");
  expect(predicate.widened.counterexample?.violatedCall).toBe('p(User:"b")');
  expect(predicate.widened.counterexample?.facts).toEqual([]);
  expect(predicate.narrowed.counterexample?.violatedCall).toBe('p(User:"a")');
  // Head gains User:b and loses User:a; each regression fails against the head.
  expect(replay(head, predicate.widened.counterexample!.regressionTestSource).passed).toBe(false);
  expect(replay(head, predicate.narrowed.counterexample!.regressionTestSource).passed).toBe(false);
  expect(replay(base, predicate.widened.counterexample!.regressionTestSource).passed).toBe(true);
  expect(replay(base, predicate.narrowed.counterexample!.regressionTestSource).passed).toBe(true);
  const sameTuples = await diffSources(
    '@profile("general")\np(User:a);\np(User:b);\n',
    '@profile("general")\np(User:b);\np(User:a);\n',
  );
  expect(sameTuples.equivalent).toBe(true);
}, 60000);

it("verifies parsed programs directly and rejects incompatible inputs", async () => {
  const report = await diffPrograms(
    parseValid('declare owner(User, Document);\nallow(u, "read", d) if owner(u, d);\n'),
    parseValid('declare owner(User, Document);\nallow(u, "read", d) if owner(u, d);\n'),
  );
  expect(report).toMatchObject({ equivalent: true, status: "equivalent" });

  await expect(
    diffSources(
      '@profile("general")\np(User:a);\n',
      'declare owner(User);\nallow(u: User, "read", d: Document) if owner(u);\n',
    ),
  ).rejects.toThrow(/mismatched profiles/i);
  await expect(
    diffSources(
      '@profile("general")\np(User:a);\npp(1);\n',
      '@profile("general")\np(User:b);\npp(2);\n',
      { predicate: "missing" },
    ),
  ).rejects.toThrow(/not defined in either program/i);
  await expect(
    diffSources(
      '@profile("general")\np(User:a);\np("s", 1);\n',
      '@profile("general")\np(User:b);\np("t", 2);\n',
      { predicate: "p" },
    ),
  ).rejects.toThrow(/ambiguous.*p\/1.*p\/2|ambiguous.*p\/2.*p\/1/i);
  await expect(
    diffSources(
      '@profile("general")\np(User:a);\np(1);\n',
      '@profile("general")\np(User:b);\np(2);\n',
      { predicate: "p" },
    ),
  ).rejects.toThrow(/ambiguous|mixed predicate types/i);
}, 60000);

it("rejects shared declarations, scalars, and constants that cannot be shared", async () => {
  await expect(diffSources("declare owner(User);\n", "declare owner(int);\n")).rejects.toThrow(
    /shared predicate 'owner\/1' has incompatible declarations/i,
  );
  await expect(
    diffSources(
      '@profile("general")\ndeclare $now: int;\n',
      '@profile("general")\ndeclare $now: string;\n',
    ),
  ).rejects.toThrow(/\$now.*incompatible/i);
  await expect(
    diffSources(
      '@profile("general")\nconst $cutoff = 5;\n',
      '@profile("general")\nconst $cutoff = 6;\n',
    ),
  ).rejects.toThrow(/\$cutoff.*incompatible/i);
});

it("shares $runtime scalars and includes their assignments in counterexamples", async () => {
  const base = `@profile("general")
declare $now: int;
declare deadline(Document, int);
due(d) if deadline(d, t) and t < $now;
`;
  const head = `@profile("general")
declare $now: int;
declare deadline(Document, int);
due(d) if deadline(d, t) and t <= $now;
`;
  const report = await diffSources(base, head);
  expect(report.status).toBe("different");
  const widened = report.predicates[0]!.widened.counterexample!;
  expect(widened.runtime.now).toBeDefined();
  expect(widened.regressionTestSource).toContain("let $now = ");
  // The widened witness satisfies t == $now: head derives, base does not.
  const replayed = testSource(head + "\n" + widened.regressionTestSource);
  expect(replayed.tests.at(-1)?.passed).toBe(false);
}, 60000);

it("keeps one-sided declarations per side instead of sharing unilateral relations", async () => {
  // base treats `p` as a free declared relation while head derives `p` from `q`:
  // the head derivation must not silently absorb base's declared `p` relation.
  const base = `
declare p(User);
declare doc(Document);
allow(u, "read", d) if p(u) and doc(d);
`;
  const head = `
declare q(User);
declare doc(Document);
p(u) if q(u);
allow(u, "read", d) if p(u) and doc(d);
`;
  const report = await diffSources(base, head);
  expect(report.status).toBe("different");
  const predicate = report.predicates[0] as PredicateDiffResult;
  expect(predicate.predicate).toBe("authorize/3");
  expect(predicate.widened.status).toBe("different");
  expect(predicate.narrowed.status).toBe("different");
}, 60000);

it("rejects shared declarations whose argument types differ", async () => {
  await expect(
    diffSources("declare owner(User, Document);\n", "declare owner(Admin, Document);\n"),
  ).rejects.toThrow(/shared predicate 'owner\/2' has incompatible declarations/i);
  await expect(
    diffSources(
      '@profile("general")\ndeclare deadline(Document, int);\n',
      '@profile("general")\ndeclare deadline(Document, string);\n',
    ),
  ).rejects.toThrow(/shared predicate 'deadline\/2' has incompatible declarations/i);
}, 60000);

it("compares one-sided derived targets against an empty or declared side", async () => {
  // head adds a helper under @profile("general"): base has neither clauses nor a
  // declaration for it, so its side lowers to the empty derived predicate.
  const base = `@profile("general")
declare owner(User);
p(u) if owner(u);
`;
  const added = `@profile("general")
declare owner(User);
helper(u) if owner(u);
p(u) if helper(u);
`;
  const report = await diffSources(base, added);
  expect(report.predicates.map((r) => r.predicate)).toEqual(["helper/1", "p/1"]);
  const helper = report.predicates[0] as PredicateDiffResult;
  expect(helper.status).toBe("different");
  expect(helper.widened.status).toBe("different");
  expect(helper.widened.counterexample?.violatedCall).toBe("helper(User:u1)");
  expect(helper.narrowed.status).toBe("equivalent");
  expect((report.predicates[1] as PredicateDiffResult).status).toBe("equivalent");

  // A helper declared (but not derived) on the base side compares against the
  // shared declared relation instead of crashing or lowering to `false`.
  const declared = await diffSources(
    `@profile("general")
declare owner(User);
declare helper(User);
p(u) if owner(u);
`,
    added,
  );
  expect(declared.predicates.map((r) => r.predicate)).toEqual(["helper/1", "p/1"]);
  const declaredHelper = declared.predicates[0] as PredicateDiffResult;
  expect(declaredHelper.status).toBe("different");
  expect(declaredHelper.widened.status).toBe("different");
  expect(declaredHelper.narrowed.status).toBe("different");
  expect((declared.predicates[1] as PredicateDiffResult).status).toBe("equivalent");
}, 60000);

it("renames overloaded predicates by arity so declared arities stay shared", async () => {
  // `p/2` is declared (shared relation) while `p/1` is derived: the body reference
  // to `p/2` must keep its shared relation instead of being renamed to `p/1`'s namespace.
  const source = `@profile("general")
declare p(User, Document);
p(u) if p(u, d);
`;
  const report = await diffSources(source, source);
  expect(report.status).toBe("equivalent");
  expect(report.predicates).toHaveLength(1);
  expect(report.predicates[0]!.predicate).toBe("p/1");
}, 60000);

it("renames deny inside file-scoped assumptions so they constrain that side", async () => {
  const declarations = `
declare owner(User, Document);
declare editor(User, Document);
declare redacted(Document);
`;
  const base =
    declarations +
    `
allow(u, "read", d) if owner(u, d);
deny(u, "read", d) if editor(u, d);
assume not deny(u, "read", d) if redacted(d);
`;
  const head =
    declarations +
    `
allow(u, "read", d) if owner(u, d);
deny(u, "read", d) if editor(u, d) and not redacted(d);
`;
  // The base assumption `redacted ⟹ not deny` already implies the head's extra
  // `not redacted` guard, so both sides agree on all valid states.
  const constrained = await diffSources(base, head);
  expect(constrained.status).toBe("equivalent");
  // Without the assumption the head authorizes redacted editor-owned documents
  // that base's unguarded editor deny rejects, widening authorization.
  const unconstrained = await diffSources(
    base.replace('assume not deny(u, "read", d) if redacted(d);\n', ""),
    head,
  );
  expect(unconstrained.status).toBe("different");
  expect(unconstrained.predicates[0]!.widened.status).toBe("different");
  expect(unconstrained.predicates[0]!.narrowed.status).toBe("equivalent");
}, 60000);

it("renames authorize inside file-scoped assumptions so they constrain that side", async () => {
  const base = `declare owner(User, Document);
declare internal(Document);
allow(u, "read", d) if owner(u, d);
assume not authorize(u, "read", d) if internal(d);
`;
  const head = `
declare owner(User, Document);
declare internal(Document);
allow(u, "read", d) if owner(u, d);
deny(u, "read", d) if internal(d);
`;
  // The base assumption `internal ⟹ not authorize` excludes every state the head's
  // new deny rule excludes, so the head rule adds nothing on valid states.
  const constrained = await diffSources(base, head);
  expect(constrained.status).toBe("equivalent");
  // Without it the head narrows authorization on internal documents.
  const unconstrained = await diffSources(
    base.replace('assume not authorize(u, "read", d) if internal(d);\n', ""),
    head,
  );
  expect(unconstrained.status).toBe("different");
  expect(unconstrained.predicates[0]!.narrowed.status).toBe("different");
}, 60000);

it("merges the two sides' signatures element-wise for empty policies", async () => {
  // base has no allow/deny rules, so its authorize signature is unresolved except
  // for the action; the head's resolved argument types must fill the undefined slots.
  const report = await diffSources(
    "declare owner(User, Document);\n",
    'declare owner(User, Document);\nallow(u, "read", d) if owner(u, d);\n',
  );
  expect(report.status).toBe("different");
  const predicate = report.predicates[0] as PredicateDiffResult;
  expect(predicate.predicate).toBe("authorize/3");
  expect(predicate.widened.status).toBe("different");
  expect(predicate.widened.counterexample?.violatedCall).toBe(
    'authorize(User:u1, "read", Document:d1)',
  );
  expect(predicate.widened.counterexample?.facts).toEqual(["owner(User:u1, Document:d1);"]);
  expect(predicate.narrowed.status).toBe("equivalent");
}, 60000);

it("withholds a widening while a fact is still propagating around a cycle", async () => {
  const report = await diffSources(
    `
    @profile("general")
    p(User:a);
    p(u) if r(u);
    s(u) if p(u);
    q(u) if s(u);
    r(u) if q(u);
  `,
    '@profile("general") r(User:a);',
    { predicate: "r", recursionBound: 0 },
  );
  expect(report.status).toBe("unknown");
});

it.each([
  ["one side", "assume p(User:a); assume not p(User:a);", ""],
  ["both sides", "assume p(User:a);", "assume not p(User:a);"],
])(
  "rejects contradictory assumptions on %s",
  async (_, base, head) => {
    const policy = '@profile("general") declare p(User); q(x) if p(x);';
    const report = await diffPrograms(parseValid(policy + base), parseValid(policy + head));
    expect(report).toMatchObject({
      equivalent: false,
      status: "unknown",
      error: expect.stringMatching(/contradictory/),
      predicates: [
        { status: "unknown", widened: { status: "unknown" }, narrowed: { status: "unknown" } },
      ],
    });
  },
  30000,
);

it("stops when diff assumption consistency is unknown", async () => {
  const program = parseValid(
    '@profile("general") declare p(User); q(x) if p(x); assume p(User:a);',
  );
  const report = await diffPrograms(program, program, {
    solver: {
      async solve() {
        return { status: "unknown" };
      },
    },
  });
  expect(report).toMatchObject({
    equivalent: false,
    status: "unknown",
    predicates: [{ status: "unknown" }],
    error: expect.stringMatching(/assumptions/),
  });
});

it("checks table exclusions across the two policies", async () => {
  const policy = `@profile("general") @database("postgres")
    @table("docs", id:"text", role:"text") @where(role == "public") declare p(Id, Role);
    @table("docs", id:"text", role:"text") @where(role == "private") declare q(Id, Role);
    visible(i,r) if p(i,r);`;
  const report = await diffSources(
    policy + "assume p(Id:a, Role:r);",
    policy + "assume q(Id:a, Role:r);",
  );
  expect(report).toMatchObject({
    equivalent: false,
    status: "unknown",
    error: expect.stringMatching(/contradictory/),
  });
}, 30000);

it("qualifies recursive assumption consistency before comparing policies", async () => {
  const program = parseValid(`@profile("general")
declare seed(User);
declare edge(User, User);
reach(x) if seed(x);
reach(y) if reach(x) and edge(x, y);
assume reach(User:b);
assume not seed(User:b);`);
  const shallow = await diffPrograms(program, program, { predicate: "reach", recursionBound: 1 });
  expect(shallow).toMatchObject({
    equivalent: false,
    status: "unknown",
    error: expect.stringMatching(/depth 1/),
    predicates: [{ status: "unknown", recursionBound: 1 }],
  });
  expect(shallow.error).not.toContain("contradictory");
  const deeper = await diffPrograms(program, program, { predicate: "reach", recursionBound: 2 });
  expect(deeper).toMatchObject({
    equivalent: true,
    status: "equivalent",
    predicates: [{ recursionBound: 2 }],
  });
}, 30000);
