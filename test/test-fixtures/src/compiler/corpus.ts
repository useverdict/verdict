import { createHash } from "node:crypto";
import type {
  Bindings,
  Condition,
  Fact,
  GroundTerm,
  Predicate,
  Rule,
  Term,
} from "../../../../packages/engine/src/types.js";
import type {
  CorpusCase,
  CorpusQuery,
  ExpectedAnswer,
  FixtureV1,
  StoreCapabilities,
  TraceEvidence,
} from "../../../../packages/engine/src/planning/experiments/contracts.js";
import type { Immutable } from "../../../../packages/engine/src/planning/goal-ir/types.js";

export type { CorpusCase } from "../../../../packages/engine/src/planning/experiments/contracts.js";
export const CORPUS_VERSION = "finite-ast-corpus-v1";
export const CACHE_MODES = ["uncached", "semantic-only", "SQL-only", "both"] as const;
export const REFERENCE_LIMITS = { maxIterations: 200, maxTuples: 20000 } as const;

/** Construct a tagged literal without invoking production validation or compilation. */
export const c = (value: string | number | boolean): GroundTerm => ({ kind: "constant", value });
/** Construct typed fixture identities; equal raw IDs do not imply equal terms. */
export const identity = (type: string, id: string): GroundTerm => ({ kind: "identity", type, id });
/** Construct a fixture variable with an optional identity-type restriction. */
export const v = (name: string, qualifier?: string): Term =>
  qualifier ? { kind: "variable", name, qualifier } : { kind: "variable", name };
/** Construct an original AST predicate, preserving argument order. */
export const p = (name: string, ...terms: Term[]): Predicate => ({ name, terms });
/** Construct ground input data without any runtime store adapter. */
export const f = (name: string, ...terms: GroundTerm[]): Fact => ({ name, terms });
/** Wrap an AST predicate as a body condition. */
export const pred = (name: string, ...terms: Term[]): Condition => ({
  kind: "predicate",
  predicate: p(name, ...terms),
});
/** Preserve sequential conjunction in the fixture source. */
export const and = (...conditions: Condition[]): Condition => ({ kind: "and", conditions });
/** Preserve independently scoped alternatives in the fixture source. */
export const or = (...conditions: Condition[]): Condition => ({ kind: "or", conditions });
/** Construct correlated negation in the original AST. */
export const not = (condition: Condition): Condition => ({ kind: "not", condition });
/** Build one independently scoped policy clause. */
export const rule = (head: Predicate, body?: Condition): Rule => (body ? { head, body } : { head });

/** Hand expectations use sets only; public raw multiplicities remain a separate question. */
export function expected(value: boolean | Bindings[]): ExpectedAnswer {
  return {
    kind: "success",
    normalization: "typed-set",
    rawMultiplicity: {
      kind: "unavailable",
      reason: "Hand derivation specifies typed sets, not public bag multiplicity.",
    },
    answer:
      typeof value === "boolean"
        ? { kind: "boolean", value }
        : { kind: "bindings", bindings: value },
  };
}
/** Keep unsupported and invalid cases visible in the same required corpus as successes. */
export function rejected(
  kind: "invalid" | "unsupported",
  code: string,
  reason: string,
): ExpectedAnswer {
  return { kind, code, reason, diagnostics: [{ code, reason, nodeIds: [] }] };
}
/** Attach a complete query value and a hand derivation to every cold or hot call. */
export function queryCase(
  id: string,
  query: Predicate,
  value: boolean | Bindings[] | ExpectedAnswer,
  handDerivation: string,
): CorpusQuery {
  const answer = typeof value === "boolean" || Array.isArray(value) ? expected(value) : value;
  const result =
    answer.kind === "success"
      ? answer.answer.kind === "boolean"
        ? "check"
        : answer.answer.kind
      : "check";
  return { id, query, result, expected: answer, handDerivation };
}
/** Freeze declarative fixture data so candidates cannot specialize the workload in place. */
export function freeze<T>(value: T): Immutable<T> {
  if (value && typeof value === "object" && !Object.isFrozen(value)) {
    for (const child of Object.values(value)) freeze(child);
    Object.freeze(value);
  }
  return value as Immutable<T>;
}
/** Default sequences replay each complete query under all cache configurations. */
export function corpusCase(
  id: string,
  rules: Rule[],
  facts: Fact[],
  queries: CorpusQuery[],
  requiredCapabilities: string[] = [],
): CorpusCase {
  return freeze({
    id,
    programId: `${CORPUS_VERSION}:${id}`,
    rules,
    facts,
    queries,
    parameterSequence: queries.map((query) => ({ kind: "query" as const, query })),
    cacheModes: CACHE_MODES,
    requiredCapabilities,
  });
}

/** The folder policy is transcribed from the original folder policy, not compiled by a candidate. */
export function folderRules(editorFirst = false): Rule[] {
  const roles = editorFirst ? ["editor", "viewer"] : ["viewer", "editor"];
  return [
    rule(
      p("is_ancestor", v("folder", "Folder"), v("descendant", "Folder")),
      pred("is_parent", v("descendant"), v("folder")),
    ),
    rule(
      p("is_ancestor", v("folder", "Folder"), v("descendant", "Folder")),
      and(
        pred("is_parent", v("descendant"), v("mid", "Folder")),
        pred("is_ancestor", v("folder"), v("mid")),
      ),
    ),
    rule(
      p("is_ancestor", v("folder", "Folder"), v("doc", "Document")),
      pred("is_parent", v("doc"), v("folder")),
    ),
    rule(
      p("is_ancestor", v("folder", "Folder"), v("doc", "Document")),
      and(
        pred("is_parent", v("doc"), v("mid", "Folder")),
        pred("is_ancestor", v("folder"), v("mid")),
      ),
    ),
    rule(
      p("has_role", v("user", "User"), v("role"), v("resource")),
      and(
        pred("has_role", v("user"), v("role"), v("folder", "Folder")),
        pred("is_ancestor", v("folder"), v("resource")),
      ),
    ),
    rule(
      p("has_permission", v("user", "User"), c("read"), v("resource")),
      or(...roles.map((role) => pred("has_role", v("user"), c(role), v("resource")))),
    ),
    rule(
      p("has_permission", v("user", "User"), c("write"), v("resource")),
      pred("has_role", v("user"), c("editor"), v("resource")),
    ),
    rule(
      p("allow", v("user", "User"), v("action"), v("resource")),
      pred("has_permission", v("user"), v("action"), v("resource")),
    ),
  ];
}

const alice = identity("User", "alice"),
  bob = identity("User", "bob");
const root = identity("Folder", "folder-a"),
  middle = identity("Folder", "folder-b"),
  leaf = identity("Folder", "folder-c"),
  doc = identity("Document", "deep-doc");
const folderFacts = [
  f("is_parent", doc, leaf),
  f("is_parent", leaf, middle),
  f("is_parent", middle, root),
];
const allow = (user: Term, action: Term, resource: Term) => p("allow", user, action, resource);
const reachRules = [
  rule(p("reach", v("x"), v("y")), pred("edge", v("x"), v("y"))),
  rule(
    p("reach", v("x"), v("z")),
    and(pred("reach", v("x"), v("y")), pred("edge", v("y"), v("z"))),
  ),
];

/** Derive the original diagnostic fixtures by reachability and role permission tables. */
function folders(): CorpusCase[] {
  const cases: CorpusCase[] = [];
  for (const role of ["viewer", "editor"])
    for (const reversed of [false, true]) {
      const id = `folder-${role}-${reversed ? "editor-first" : "viewer-first"}`;
      const actions = role === "editor" ? ["read", "write"] : ["read"];
      const rows = [root, middle, leaf, doc].flatMap((resource) =>
        actions.map((action) => ({ user: alice, action: c(action), resource })),
      );
      cases.push(
        corpusCase(
          id,
          folderRules(reversed),
          [...folderFacts, f("has_role", alice, c(role), root)],
          [
            queryCase(
              "inherited",
              allow(alice, c("read"), doc),
              true,
              "Three parent edges connect deep-doc to folder-a; alice's viewer/editor role permits read.",
            ),
            queryCase(
              "wrong-user",
              allow(bob, c("read"), doc),
              false,
              "No has_role seed names bob.",
            ),
            queryCase(
              "missing-resource",
              allow(alice, c("read"), identity("Document", "missing")),
              false,
              "No parent path or direct role reaches the missing document.",
            ),
            queryCase(
              "all-bindings",
              allow(v("user"), v("action"), v("resource")),
              rows,
              `Only alice has a seed. Each of four reachable resources permits ${actions.join(" and ")}.`,
            ),
            queryCase(
              "actions",
              allow(alice, v("action"), doc),
              actions.map((action) => ({ action: c(action) })),
              "Grounding user and document leaves exactly the role's permission constants.",
            ),
          ],
          ["recursive-closure", "cross-scc", "typed-heads"],
        ),
      );
      const local = [
        rule(
          p("role", v("u"), v("r"), v("x")),
          and(pred("parent", v("x"), v("y")), pred("role", v("u"), v("r"), v("y"))),
        ),
        rule(
          p("allow", v("u"), v("x")),
          or(
            ...(reversed ? ["editor", "viewer"] : ["viewer", "editor"]).map((r) =>
              pred("role", v("u"), c(r), v("x")),
            ),
          ),
        ),
      ];
      cases.push(
        corpusCase(
          `branch-${role}-${reversed ? "editor-first" : "viewer-first"}`,
          local,
          [
            f("parent", c("leaf"), c("middle")),
            f("parent", c("middle"), c("root")),
            f("role", c("alice"), c(role), c("root")),
          ],
          [
            queryCase(
              "leaf",
              p("allow", c("alice"), c("leaf")),
              true,
              "The role propagates root to middle to leaf, independently of alternative order.",
            ),
          ],
          ["distinct-recursive-demands"],
        ),
      );
    }
  cases.push(
    corpusCase(
      "folder-disconnected",
      folderRules(),
      [...folderFacts, f("has_role", alice, c("viewer"), identity("Folder", "unrelated"))],
      [
        queryCase(
          "disconnected",
          allow(alice, c("read"), doc),
          false,
          "The role seed has no ancestor path to deep-doc.",
        ),
      ],
    ),
  );
  for (const depth of [1, 2, 3]) {
    const rules = [
      rule(
        p("is_ancestor", v("folder"), v("descendant")),
        pred("is_parent", v("descendant"), v("folder")),
      ),
      rule(
        p("is_ancestor", v("folder"), v("descendant")),
        and(
          pred("is_parent", v("descendant"), v("mid")),
          pred("is_ancestor", v("folder"), v("mid")),
        ),
      ),
      rule(
        p("has_role", v("user"), v("role"), v("resource")),
        and(
          pred("has_role", v("user"), v("role"), v("folder")),
          pred("is_ancestor", v("folder"), v("resource")),
        ),
      ),
    ];
    const facts = [
      f("has_role", c("alice"), c("viewer"), c("root")),
      ...Array.from({ length: depth }, (_, n) =>
        f("is_parent", c(`child-${n}`), c(n ? `child-${n - 1}` : "root")),
      ),
    ];
    cases.push(
      corpusCase(
        `cross-scc-depth-${depth}`,
        rules,
        facts,
        [
          queryCase(
            "derived-demand",
            p("has_role", c("alice"), c("viewer"), c(`child-${depth - 1}`)),
            true,
            `Ancestor closure contains root to child-${depth - 1}; the role closure consumes that derived relation.`,
          ),
        ],
        ["cross-scc", "derived-demand"],
      ),
    );
  }
  return cases;
}

/** Small relation tables distinguish closure, repeated-variable and empty-seed errors. */
function relations(): CorpusCase[] {
  return [
    corpusCase(
      "constant-head-list",
      [rule(p("permission", v("user"), c("read")), pred("member", v("user")))],
      [f("member", c("alice"))],
      [
        queryCase(
          "action",
          p("permission", c("alice"), v("action")),
          [{ action: c("read") }],
          "member(alice) grounds the rule; the constant head projects read as action.",
        ),
      ],
    ),
    corpusCase(
      "qualified-head-list",
      [rule(p("member", v("user", "User")), pred("registered", v("user")))],
      [f("registered", alice)],
      [
        queryCase(
          "user",
          p("member", v("user")),
          [{ user: alice }],
          "The registered User:alice identity satisfies the User head qualifier and must project into user.",
        ),
      ],
    ),
    corpusCase(
      "direct-typed",
      [],
      [
        f("value", c(1)),
        f("value", c("1")),
        f("value", c(true)),
        f("value", identity("User", "1")),
        f("value", identity("Team", "1")),
      ],
      [
        queryCase(
          "all",
          p("value", v("x")),
          [c(1), c("1"), c(true), identity("User", "1"), identity("Team", "1")].map((x) => ({ x })),
          "Five distinct tagged values remain five rows.",
        ),
        queryCase(
          "absent",
          p("value", c(false)),
          false,
          "false is not one of the five stored values.",
        ),
      ],
    ),
    corpusCase(
      "diamond-self-cycle",
      reachRules,
      [
        f("edge", c("a"), c("b")),
        f("edge", c("a"), c("c")),
        f("edge", c("b"), c("d")),
        f("edge", c("c"), c("d")),
        f("edge", c("d"), c("d")),
      ],
      [
        queryCase(
          "reachable",
          p("reach", c("a"), v("x")),
          ["b", "c", "d"].map((x) => ({ x: c(x) })),
          "a reaches b and c, both reach d; the self-loop adds no second d row.",
        ),
        queryCase(
          "repeated",
          p("reach", v("x"), v("x")),
          [{ x: c("d") }],
          "Only d has a path back to itself.",
        ),
      ],
      ["recursive-closure", "duplicate-paths"],
    ),
    corpusCase(
      "multi-node-cycle",
      reachRules,
      [f("edge", c("a"), c("b")), f("edge", c("b"), c("a"))],
      [
        queryCase(
          "all",
          p("reach", v("x"), v("y")),
          ["a", "b"].flatMap((x) => ["a", "b"].map((y) => ({ x: c(x), y: c(y) }))),
          "The two-node cycle reaches all four ordered pairs.",
        ),
      ],
    ),
    corpusCase(
      "empty-seeds",
      reachRules,
      [],
      [
        queryCase(
          "none",
          p("reach", v("x"), v("y")),
          [],
          "No edge means neither closure clause derives a tuple.",
        ),
      ],
    ),
    corpusCase(
      "mutual-recursion",
      [
        rule(p("a", v("x")), pred("seed", v("x"))),
        rule(p("b", v("x")), pred("a", v("x"))),
        rule(p("a", v("x")), pred("b", v("x"))),
      ],
      [f("seed", c(7))],
      [
        queryCase(
          "b",
          p("b", v("x")),
          [{ x: c(7) }],
          "seed(7) enters a, then b; mutual feedback adds nothing.",
        ),
      ],
      ["mutual-recursion"],
    ),
    corpusCase(
      "nonlinear-recursion",
      [
        reachRules[0],
        rule(
          p("reach", v("x"), v("z")),
          and(pred("reach", v("x"), v("y")), pred("reach", v("y"), v("z"))),
        ),
      ],
      [f("edge", c("a"), c("b")), f("edge", c("b"), c("c"))],
      [
        queryCase(
          "closure",
          p("reach", c("a"), v("x")),
          [{ x: c("b") }, { x: c("c") }],
          "Nonlinear composition adds a→c to a→b; candidate rejection does not satisfy this required answer.",
        ),
      ],
      ["nonlinear-recursion"],
    ),
    corpusCase(
      "shared-recursive-bindings",
      [
        ...reachRules,
        rule(
          p("both", v("x"), v("y")),
          and(pred("reach", c("a"), v("x")), pred("reach", c("z"), v("y"))),
        ),
      ],
      [f("edge", c("a"), c("b")), f("edge", c("z"), c("w"))],
      [
        queryCase(
          "distinct-roots",
          p("both", v("x"), v("y")),
          [{ x: c("b"), y: c("w") }],
          "Separate a and z demands must not overwrite each other.",
        ),
      ],
      ["distinct-recursive-demands"],
    ),
    corpusCase(
      "missing-edb-derived-relation",
      [
        rule(p("derived", v("x")), pred("seed", v("x"))),
        rule(p("allowed", v("x")), or(pred("missing", v("x")), pred("derived", v("x")))),
      ],
      [f("seed", c("alice"))],
      [
        queryCase(
          "derived",
          p("allowed", v("x")),
          [{ x: c("alice") }],
          "missing is empty EDB; derived remains available from seed despite having no physical fact table.",
        ),
      ],
      ["absent-edb", "required-derived-relation"],
    ),
    corpusCase(
      "join-or-parameters",
      [
        rule(
          p("allowed", v("user")),
          and(
            pred("member", v("user"), v("resource")),
            or(pred("active", v("resource")), pred("override", v("resource"))),
          ),
        ),
      ],
      [f("member", c("alice"), c("doc")), f("active", c("doc"))],
      [
        queryCase(
          "alice",
          p("allowed", c("alice")),
          true,
          "member binds resource to doc, then active(doc) satisfies the first alternative.",
        ),
        queryCase("bob", p("allowed", c("bob")), false, "No membership binds bob."),
      ],
    ),
    corpusCase(
      "constant-qualified-heads",
      [rule(p("permission", v("user", "User"), c("read")), pred("registered", v("user")))],
      [
        f("registered", alice),
        f("registered", identity("Team", "alice")),
        f("registered", c("alice")),
      ],
      [
        queryCase(
          "all",
          p("permission", v("user"), v("action")),
          [{ user: alice, action: c("read") }],
          "The User head rejects Team and string values; the constant action still projects as read.",
        ),
      ],
    ),
  ];
}

/** Use completed graph reachability for negation, with explicit invalid-source witnesses. */
function conditions(): CorpusCase[] {
  const facts = [
    f("edge", c("a"), c("b")),
    f("edge", c("b"), c("c")),
    ...["a", "b", "c", "d"].map((x) => f("node", c(x))),
    f("deny", c("a")),
  ];
  const cases = [
    corpusCase(
      "stratified-negation",
      [
        ...reachRules,
        rule(
          p("safe", v("x")),
          and(pred("node", v("x")), not(pred("reach", c("a"), v("x"))), not(pred("deny", v("x")))),
        ),
      ],
      facts,
      [
        queryCase(
          "safe",
          p("safe", v("x")),
          [{ x: c("d") }],
          "Completed reach excludes b,c; deny excludes a, leaving exactly d.",
        ),
      ],
      ["stratified-negation", "lower-recursive-stratum"],
    ),
    corpusCase(
      "unsafe-negation",
      [rule(p("ok"), not(pred("missing", v("x"))))],
      [],
      [
        queryCase(
          "unsafe",
          p("ok"),
          rejected("invalid", "unsafe-negation", "x has no positive binder."),
          "Negation cannot invent a finite correlated value for x.",
        ),
      ],
    ),
    corpusCase(
      "unstratified-negation",
      [rule(p("a"), not(pred("b"))), rule(p("b"), pred("a"))],
      [],
      [
        queryCase(
          "cycle",
          p("a"),
          rejected("invalid", "unstratified-negation", "a negatively depends on itself through b."),
          "The dependencies require stratum(a)>stratum(b)>=stratum(a), which is impossible.",
        ),
      ],
    ),
    corpusCase(
      "mixed-edb-idb-compatibility",
      [rule(p("p", c("read")), pred("enabled"))],
      [f("enabled"), f("p", c("write"))],
      [
        queryCase(
          "free",
          p("p", v("x")),
          [{ x: c("read") }, { x: c("write") }],
          "enabled() proves p(read); the stored p(write) is an independent proof. Enumeration contains both.",
        ),
        queryCase(
          "derived-ground",
          p("p", c("read")),
          true,
          "The successful rule proves read without a stored read tuple.",
        ),
        queryCase(
          "stored-ground",
          p("p", c("write")),
          true,
          "The stored write tuple remains true when a rule defines the same predicate.",
        ),
      ],
      ["additive-edb-idb"],
    ),
    corpusCase(
      "mixed-edb-idb-failing-rule",
      [rule(p("p", c("read")), pred("enabled"))],
      [f("p", c("read")), f("p", c("write"))],
      [
        queryCase(
          "free",
          p("p", v("x")),
          [{ x: c("read") }, { x: c("write") }],
          "enabled is absent, so the rule adds nothing. Both stored tuples remain independently true.",
        ),
        queryCase(
          "matching-rule-head",
          p("p", c("read")),
          true,
          "A failed rule body cannot override the stored read proof.",
        ),
        queryCase(
          "other-ground",
          p("p", c("write")),
          true,
          "The stored write proof does not depend on head compatibility with the rule.",
        ),
      ],
      ["additive-edb-idb"],
    ),
    corpusCase(
      "mixed-edb-idb-duplicate-proof",
      [rule(p("p", c("read")), pred("enabled")), rule(p("p", c("read")), pred("alternate"))],
      [f("p", c("read")), f("p", c("write")), f("enabled"), f("alternate")],
      [
        queryCase(
          "free",
          p("p", v("x")),
          [{ x: c("read") }, { x: c("write") }],
          "One stored and two rule proofs establish read, but typed-set tuple identity yields one read row. This does not prescribe public bag multiplicity.",
        ),
      ],
      ["additive-edb-idb", "duplicate-paths"],
    ),
    corpusCase(
      "mixed-edb-idb-negation",
      [
        rule(p("p", c("read")), pred("enabled")),
        rule(p("missing", v("x")), and(pred("domain", v("x")), not(pred("p", v("x"))))),
      ],
      [
        f("p", c("write")),
        f("enabled"),
        ...["read", "write", "delete"].map((value) => f("domain", c(value))),
      ],
      [
        queryCase(
          "absence",
          p("missing", v("x")),
          [{ x: c("delete") }],
          "Completed p includes derived read and stored write; only delete has no proof. Negation is absence of proof, not a global monotonicity guarantee.",
        ),
      ],
      ["additive-edb-idb", "stratified-negation"],
    ),
  ];
  for (const [id, op, left, right, value] of [
    ["integer-true", "lt", c(2), c(3), true],
    ["integer-false", "gt", c(2), c(3), false],
    ["mixed-false", "lt", c(2), c("3"), false],
    ["mixed-neq", "neq", c(1), c(true), true],
    ["boolean-eq", "eq", c(false), c(false), true],
    ["string-order", "gte", c("b"), c("a"), true],
    ["identity-eq", "eq", alice, alice, true],
    ["identity-neq", "neq", alice, { kind: "identity", type: "Team", id: "alice" }, true],
    ["identity-scalar-neq", "neq", alice, c("alice"), true],
  ] as const)
    cases.push(
      corpusCase(
        `comparison-${id}`,
        [rule(p("ok"), pred(op, left, right))],
        [],
        [
          queryCase(
            "compare",
            p("ok"),
            value,
            `${op} compares tagged constants ${JSON.stringify(left)} and ${JSON.stringify(right)} without coercion.`,
          ),
        ],
      ),
    );
  for (const [id, term, code] of [
    ["unbound", v("x"), "unbound-comparison"],
    ["identity", alice, "identity-comparison"],
  ] as const)
    cases.push(
      corpusCase(
        `comparison-${id}`,
        [rule(p("ok"), pred("lt", term, c(1)))],
        [],
        [
          queryCase(
            "error",
            p("ok"),
            rejected("invalid", code, "Both comparison operands must be bound constants."),
            "The operand is not a bound constant, so the outcome is invalid rather than false.",
          ),
        ],
      ),
    );
  return cases;
}

/** Exercise all collision inputs as complete successive values, never rebinding expected rows. */
function sequences(): CorpusCase[] {
  const sameUser = identity("User", "same"),
    sameDoc = identity("Document", "same");
  const pairQueries = [
    queryCase(
      "equal-raw-ids",
      p("pair", sameUser, sameDoc),
      true,
      "The stored pair has equal raw IDs but distinct identity types.",
    ),
    queryCase(
      "vary-resource",
      p("pair", sameUser, identity("Document", "other")),
      false,
      "Only the document slot changes; no matching pair exists.",
    ),
    queryCase(
      "vary-user",
      p("pair", bob, sameDoc),
      false,
      "Only the user slot changes; no matching pair exists.",
    ),
    queryCase(
      "repeat-original",
      p("pair", sameUser, sameDoc),
      true,
      "Returning to the complete initial values restores the original match.",
    ),
  ];
  const cases = [
    corpusCase("cache-equal-id-to-distinct", [], [f("pair", sameUser, sameDoc)], pairQueries),
    corpusCase(
      "cache-policy-literal",
      [rule(p("allowed", v("u")), pred("pair", v("u"), sameDoc))],
      [f("pair", sameUser, sameDoc), f("pair", bob, sameDoc)],
      [
        queryCase("cold", p("allowed", sameUser), true, "The policy document literal is same."),
        queryCase(
          "hot",
          p("allowed", bob),
          true,
          "Changing the query user must not change the policy document literal.",
        ),
      ],
    ),
    corpusCase(
      "cache-constant-collision",
      [],
      [f("tagged", c("same"), sameUser), f("tagged", c("same"), bob)],
      [
        queryCase(
          "cold",
          p("tagged", c("same"), sameUser),
          true,
          "The string constant and identity happen to share raw text.",
        ),
        queryCase(
          "hot",
          p("tagged", c("same"), bob),
          true,
          "The identity changes while the string constant stays same.",
        ),
        queryCase(
          "vary-constant",
          p("tagged", c("other"), bob),
          false,
          "Changing the constant independently has no stored match.",
        ),
      ],
    ),
    corpusCase(
      "cache-recursive-list",
      reachRules,
      [f("edge", c("a"), c("b")), f("edge", c("b"), c("c")), f("edge", c("z"), c("w"))],
      [
        queryCase(
          "a-list",
          p("reach", c("a"), v("x")),
          [{ x: c("b") }, { x: c("c") }],
          "a reaches b then c.",
        ),
        queryCase(
          "z-list",
          p("reach", c("z"), v("x")),
          [{ x: c("w") }],
          "The second root reaches only w.",
        ),
        queryCase(
          "z-check",
          p("reach", c("z"), c("w")),
          true,
          "Result-mode changes do not reuse list decoding for checks.",
        ),
      ],
    ),
  ];
  const before = queryCase(
    "before",
    p("allowed", c("alice")),
    true,
    "The initial policy derives allowed from member.",
  );
  const after = queryCase(
    "after-policy",
    p("allowed", c("alice")),
    false,
    "The replacement policy requires absent admin facts.",
  );
  const stored = queryCase(
    "after-store",
    p("allowed", c("alice")),
    true,
    "The replacement store supplies admin(alice), enabling the replacement rule.",
  );
  const initialRules = [rule(p("allowed", v("u")), pred("member", v("u")))];
  const replacement = [rule(p("allowed", v("u")), pred("admin", v("u")))];
  cases.push(
    freeze({
      ...corpusCase(
        "policy-schema-lifecycle",
        initialRules,
        [f("member", c("alice"))],
        [before],
        ["policy-key-lifecycle", "schema-lifecycle"],
      ),
      parameterSequence: [
        { kind: "query", query: before },
        { kind: "replace-policy", programId: "replacement-policy-v2", rules: replacement },
        { kind: "query", query: after },
        { kind: "clear-caches", layer: "both" },
        {
          kind: "replace-store",
          capabilities: lifecycleCapabilities,
          facts: [f("admin", c("alice"))],
        },
        { kind: "query", query: stored },
      ],
    }),
  );
  return cases;
}

export const lifecycleCapabilities: StoreCapabilities = freeze({
  identityCodec: { encoding: "compact-v1", allocationVersion: 1, nextCode: 16, entries: [] },
  key: "corpus-lifecycle-schema-v2",
  sqlite: { version: "fixture-supplied", sourceId: "fixture-supplied" },
  schemaRevision: "2",
  layout: {
    kind: "split-table",
    tables: [
      {
        predicate: { name: "admin", arity: 1 },
        table: "admin",
        factIdColumn: null,
        terms: [{ typeCode: "a0_type_code", val: "a0_val" }],
      },
    ],
  },
  recursiveCte: {
    supported: true,
    maxRecursiveReferences: 1,
    recursiveReferenceInSubquery: false,
    mutualRecursion: false,
    compoundRecursiveTerms: true,
  },
  limits: { maxParameters: 999, maxCompoundTerms: 100, maxSqlBytes: 1_000_000 },
});

/** A hand-built finite proof anchors folder proof claims and their supporting facts. */
function folderProof(): CorpusCase {
  const facts = [...folderFacts, f("has_role", alice, c("viewer"), root)];
  const nodes: TraceEvidence["nodes"][number][] = facts.map((fact, n) => ({
    id: `f${n}`,
    claim: { kind: "fact", fact, factId: null },
    status: "matched",
    supports: [],
  }));
  nodes.push(
    {
      id: "ancestor-b",
      status: "matched",
      claim: {
        kind: "rule",
        ruleIndex: 0,
        head: f("is_ancestor", root, middle),
        bindings: { folder: root, descendant: middle },
      },
      supports: ["f2"],
    },
    {
      id: "ancestor-c",
      status: "matched",
      claim: {
        kind: "rule",
        ruleIndex: 1,
        head: f("is_ancestor", root, leaf),
        bindings: { folder: root, descendant: leaf, mid: middle },
      },
      supports: ["f1", "ancestor-b"],
    },
    {
      id: "ancestor-doc",
      status: "matched",
      claim: {
        kind: "rule",
        ruleIndex: 3,
        head: f("is_ancestor", root, doc),
        bindings: { folder: root, doc, mid: leaf },
      },
      supports: ["f0", "ancestor-c"],
    },
    {
      id: "role",
      status: "matched",
      claim: {
        kind: "rule",
        ruleIndex: 4,
        head: f("has_role", alice, c("viewer"), doc),
        bindings: { user: alice, role: c("viewer"), folder: root, resource: doc },
      },
      supports: ["f3", "ancestor-doc"],
    },
    {
      id: "permission",
      status: "matched",
      claim: {
        kind: "rule",
        ruleIndex: 5,
        head: f("has_permission", alice, c("read"), doc),
        bindings: { user: alice, resource: doc },
      },
      supports: ["role"],
    },
    {
      id: "allow",
      status: "matched",
      claim: {
        kind: "rule",
        ruleIndex: 7,
        head: f("allow", alice, c("read"), doc),
        bindings: { user: alice, action: c("read"), resource: doc },
      },
      supports: ["permission"],
    },
  );
  const answer: ExpectedAnswer = {
    kind: "success",
    normalization: "typed-set",
    rawMultiplicity: {
      kind: "unavailable",
      reason: "Finite proof witnesses do not define bag multiplicity.",
    },
    answer: { kind: "proof", value: true, evidence: { roots: ["allow"], nodes } },
  };
  return corpusCase(
    "folder-proof",
    folderRules(),
    facts,
    [
      queryCase(
        "support",
        allow(alice, c("read"), doc),
        answer,
        "Three parent facts and the viewer role seed support ancestor, inherited-role, permission, and allow claims in this finite graph.",
      ),
    ],
    ["finite-proof"],
  );
}

/** Hand-derived failure graphs keep absent conjuncts distinct from present supporting facts. */
function negationProofs(): CorpusCase[] {
  const member = f("member", c("alice")),
    deny = f("deny", c("alice"));
  const query = p("allowed", c("alice"));
  const absent: TraceEvidence["nodes"][number] = {
    id: "absent-active",
    status: "failed",
    claim: { kind: "absence", query: p("active", c("alice")), completedStratum: 0 },
    supports: [],
  };
  const memberNode: TraceEvidence["nodes"][number] = {
    id: "member",
    status: "matched",
    claim: { kind: "fact", fact: member, factId: null },
    supports: [],
  };
  const failed: TraceEvidence = {
    roots: ["allowed-absent"],
    nodes: [
      memberNode,
      absent,
      {
        id: "failed-and",
        status: "failed",
        claim: { kind: "and" },
        supports: ["member", "absent-active"],
      },
      {
        id: "allowed-absent",
        status: "failed",
        claim: { kind: "absence", query, completedStratum: 0 },
        supports: ["failed-and"],
      },
    ],
  };
  const negated: TraceEvidence = {
    roots: ["allowed"],
    nodes: [
      memberNode,
      absent,
      {
        id: "deny",
        status: "matched",
        claim: { kind: "fact", fact: deny, factId: null },
        supports: [],
      },
      {
        id: "failed-and",
        status: "failed",
        claim: { kind: "and" },
        supports: ["deny", "absent-active"],
      },
      { id: "not", status: "matched", claim: { kind: "not" }, supports: ["failed-and"] },
      { id: "outer-and", status: "matched", claim: { kind: "and" }, supports: ["member", "not"] },
      {
        id: "allowed",
        status: "matched",
        claim: {
          kind: "rule",
          ruleIndex: 0,
          head: f("allowed", c("alice")),
          bindings: { x: c("alice") },
        },
        supports: ["outer-and"],
      },
    ],
  };
  /** Attach hand-calculated truth and evidence, never a reference-derived answer. */
  function proofAnswer(value: boolean, evidence: TraceEvidence): ExpectedAnswer {
    return {
      kind: "success",
      normalization: "typed-set",
      rawMultiplicity: {
        kind: "unavailable",
        reason: "Finite proof witnesses do not define bag multiplicity.",
      },
      answer: { kind: "proof", value, evidence },
    };
  }
  return [
    corpusCase(
      "failed-conjunction-proof",
      [rule(p("allowed", v("x")), and(pred("member", v("x")), pred("active", v("x"))))],
      [member],
      [
        queryCase(
          "missing-conjunct",
          query,
          proofAnswer(false, failed),
          "member(alice) is present, but active(alice) has no proof. The conjunction fails, so allowed(alice) has no proof; its evidence retains the member fact and identifies the absent active conjunct.",
        ),
      ],
      ["finite-proof", "failure-evidence"],
    ),
    corpusCase(
      "negated-conjunction-proof",
      [
        rule(
          p("allowed", v("x")),
          and(pred("member", v("x")), not(and(pred("deny", v("x")), pred("active", v("x"))))),
        ),
      ],
      [member, deny],
      [
        queryCase(
          "present-deny-absent-active",
          query,
          proofAnswer(true, negated),
          "member(alice) and deny(alice) are present. The inner conjunction fails only because active(alice) has no proof; its negation succeeds and supports allowed(alice). Claiming deny(alice) absent would be false evidence.",
        ),
      ],
      ["finite-proof", "stratified-negation", "failure-evidence"],
    ),
  ];
}

function unification(): CorpusCase[] {
  return [
    corpusCase(
      "unification-branch-continuation",
      [
        rule(
          p("choice", v("x")),
          and(
            or(pred("eq", v("x"), v("y")), pred("eq", v("x"), v("z"))),
            pred("left", v("y")),
            pred("right", v("z")),
          ),
        ),
      ],
      [f("left", c("read")), f("right", c("write"))],
      [
        queryCase(
          "bindings",
          p("choice", v("action")),
          [{ action: c("read") }, { action: c("write") }],
          "The first alternative links x to read through y; the second links x to write through z.",
        ),
        queryCase("read", p("choice", c("read")), true, "The first alias alternative admits read."),
      ],
    ),
    corpusCase(
      "unification-transitive-type-conflict",
      [rule(p("ok"), and(pred("eq", v("x", "int"), v("y")), pred("eq", v("y"), v("z", "string"))))],
      [],
      [
        queryCase(
          "existential",
          p("ok"),
          false,
          "Equality links x, y, and z into one class; int and string qualifiers cannot describe the same value.",
        ),
      ],
    ),
    corpusCase(
      "unification-recursive-alias",
      [
        rule(p("reach", v("x")), pred("seed", v("x"))),
        rule(p("reach", v("x")), and(pred("eq", v("x"), v("y")), pred("reach", v("y")))),
        rule(p("result", v("x")), and(pred("eq", v("x"), v("y")), pred("reach", v("y")))),
      ],
      [f("seed", alice)],
      [
        queryCase(
          "bindings",
          p("result", v("actor")),
          [{ actor: alice }],
          "The seed establishes one concrete identity; recursive equality propagates the same identity without adding tuples.",
        ),
        queryCase(
          "alice",
          p("result", alice),
          true,
          "The delayed alias reaches the seeded User identity.",
        ),
      ],
    ),
  ];
}

export const CORPUS: readonly CorpusCase[] = freeze([
  ...folders(),
  inheritedFolderPermission(),
  ...relations(),
  ...conditions(),
  ...unification(),
  ...sequences(),
  folderProof(),
  ...negationProofs(),
]);

function inheritedFolderPermission(): CorpusCase {
  const rules = [
    rule(
      p("is_ancestor", v("folder"), v("descendant")),
      pred("is_parent", v("descendant"), v("folder")),
    ),
    rule(
      p("is_ancestor", v("folder"), v("descendant")),
      and(pred("is_parent", v("descendant"), v("mid")), pred("is_ancestor", v("folder"), v("mid"))),
    ),
    rule(
      p("has_role", v("user"), v("role"), v("resource")),
      and(
        pred("has_role", v("user"), v("role"), v("folder")),
        pred("is_ancestor", v("folder"), v("resource")),
      ),
    ),
    rule(
      p("has_permission", v("user"), c("read"), v("resource")),
      pred("has_role", v("user"), c("viewer"), v("resource")),
    ),
    rule(
      p("allow", v("user"), v("action"), v("resource")),
      pred("has_permission", v("user"), v("action"), v("resource")),
    ),
  ];
  const facts = [
    f("is_parent", identity("Folder", "sub"), identity("Folder", "root")),
    f("is_parent", identity("Folder", "deep"), identity("Folder", "sub")),
    f("is_parent", doc, identity("Folder", "deep")),
    f("has_role", alice, c("viewer"), identity("Folder", "root")),
  ];
  return corpusCase(
    "inherited-folder-permission",
    rules,
    facts,
    [
      queryCase(
        "viewer-can-read-descendant",
        allow(alice, c("read"), doc),
        true,
        "Alice inherits the viewer role from root through sub and deep to the document, granting read access.",
      ),
      queryCase(
        "user-without-role-cannot-read",
        allow(bob, c("read"), doc),
        false,
        "All role derivations preserve alice; no bob seed exists.",
      ),
    ],
    ["cross-scc", "recursive-role-inheritance"],
  );
}
export const COMPATIBILITY_QUESTIONS = freeze([
  {
    id: "mixed-edb-idb-compatibility",
    required: true,
    status: "resolved-additive",
    reason:
      "Stored facts and successful rule derivations are alternative proofs; rules never shadow stored tuples. Ground checks and typed-set enumeration use the same completed relation.",
  },
  {
    id: "public-bag-multiplicity",
    required: true,
    status: "unresolved",
    reason:
      "Typed-set comparisons cannot certify public bag multiplicity; harness reports raw candidate multiplicity separately.",
  },
]);

/** Hash immutable source inputs and expectations separately for harness pinning. */
export function hashInputs(value: unknown): string {
  return createHash("sha256").update(JSON.stringify(value)).digest("hex");
}
/** Build the frozen experiment envelope without invoking candidate code. */
export function fixtureBundle(
  id: string,
  cases: readonly CorpusCase[],
  seed: string,
  dimensions: Record<string, number | string | boolean> = {},
): FixtureV1 {
  return freeze({
    version: 1,
    id,
    generator: { version: CORPUS_VERSION, seed },
    dimensions,
    cases,
    hashes: {
      fixture: hashInputs({ generator: CORPUS_VERSION, seed, dimensions, cases }),
      sequence: hashInputs(cases.map((c) => c.parameterSequence)),
      expected: hashInputs(
        cases.map((c) => ({
          queries: c.queries.map((q) => q.expected),
          sequence: c.parameterSequence
            .filter((op) => op.kind === "query")
            .map((op) => op.query.expected),
        })),
      ),
    },
  });
}
export const CORPUS_FIXTURE = fixtureBundle("compiler-ir-semantic", CORPUS, "hand-derived-v1");
export const CORPUS_HASH_INPUTS = freeze({
  generator: CORPUS_VERSION,
  seed: "hand-derived-v1",
  cases: CORPUS,
});
