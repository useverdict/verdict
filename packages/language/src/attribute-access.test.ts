import { describe, expect, it } from "vitest";
import { NodeSqliteAdapter } from "@useverdict/engine/sqlite";
import { SqliteFactStore } from "@useverdict/engine";
import { createSqliteProgramEvaluation } from "@useverdict/engine/internal";
import {
  parseAndCompileProgramRules,
  parseProgram,
  parseQuery,
  validateProgramDeclarations,
} from "./index.js";

describe("attribute access", () => {
  it("preserves multivalued lookups, explicit bindings, branch scope and negation", () => {
    const rules = parseAndCompileProgramRules(
      `
      declare has_attribute(User, string, *);
      declare known(User);
      declare minimum(int);
      declare accepted(string);
      both(user) if user.email = "a" and user.email = "b";
      same(user) if email = user.email and email = "a" and email = "b";
      unequal(user) if user.email != "a";
      branch(user) if user.email = "a" or known(user);
      bound(user) if minimum(minimum) and user.age > minimum;
      compared(user, other) if user.age > other.age;
      argument(user) if accepted(user.email);
      hygienic(user, attribute_value_0) if user.age = attribute_value_0;
    `,
      { negation: "unrestricted" },
    );
    const adapter = new NodeSqliteAdapter();
    try {
      const store = new SqliteFactStore(adapter);
      for (const source of [
        'has_attribute(User:alice, "email", "a")',
        'has_attribute(User:alice, "email", "b")',
        'has_attribute(User:alice, "age", 15)',
        'has_attribute(User:alice, "age", 20)',
        'has_attribute(User:bob, "age", 18)',
        "known(User:carol)",
        "minimum(19)",
        'accepted("b")',
      ]) {
        const query = parseQuery(source);
        store.insert(query as Parameters<typeof store.insert>[0]);
      }
      const evaluation = createSqliteProgramEvaluation(
        { rules },
        {
          adapter,
          getCapabilities: () => store.getCapabilities(),
        },
      );
      for (const [source, result] of [
        ["both(User:alice)", true],
        ["both(User:carol)", false],
        ["same(User:alice)", false],
        ["unequal(User:alice)", true],
        ["branch(User:carol)", true],
        ["bound(User:alice)", true],
        ["compared(User:alice, User:bob)", true],
        ["argument(User:alice)", true],
        ["hygienic(User:alice, 20)", true],
        ["hygienic(User:alice, 30)", false],
      ] as const) {
        let actual: boolean;
        try {
          actual = evaluation.check(parseQuery(source) as Parameters<typeof evaluation.check>[0]);
        } catch (cause) {
          throw new Error(source, { cause });
        }
        expect(actual, source).toBe(result);
      }
    } finally {
      adapter.close();
    }
  });

  it("keeps negation admission for attribute comparisons", () => {
    expect(() => parseAndCompileProgramRules('p(user) if not (user.email = "a");')).toThrow(
      /Negation/,
    );
  });

  it.each([
    "p(user.email) if known(user);",
    'p(user) if User:alice.email = "a";',
    'p(user) if user.profile.email = "a";',
    "p(user) if user.active;",
    'test "ground" { assert p(user.email); }',
  ])("rejects unsupported property contexts: %s", (source) => {
    expect(parseProgram(source).ok).toBe(false);
  });

  it("does not permit attribute expressions in textual queries", () => {
    expect(() => parseQuery("p(user.email)")).toThrow();
  });

  it("evaluates existential attribute comparisons inside negation", () => {
    const source = `
      declare has_attribute(User, string, *);
      declare candidate(User);
      declare threshold(int);
      absent(user) if not (user.email = "a");
      selected(user) if candidate(user) and not (user.email = "a");
      below(user) if threshold(limit) and not (user.age > limit);
      equal(user) if not (user.email != "a");
      constant(user) if not (value = 1);
      alias(user) if not (value = limit and threshold(limit));
    `;
    const parsed = parseProgram(source);
    if (!parsed.ok) throw parsed.error;
    expect(validateProgramDeclarations(parsed.program, { negation: "unrestricted" })).toEqual([]);
    const adapter = new NodeSqliteAdapter();
    try {
      const store = new SqliteFactStore(adapter);
      for (const text of [
        "candidate(User:none)",
        "candidate(User:one)",
        "candidate(User:many)",
        "threshold(18)",
        'has_attribute(User:one, "email", "a")',
        'has_attribute(User:many, "email", "a")',
        'has_attribute(User:many, "email", "b")',
        'has_attribute(User:one, "age", 16)',
        'has_attribute(User:many, "age", 16)',
        'has_attribute(User:many, "age", 20)',
      ])
        store.insert(parseQuery(text) as Parameters<typeof store.insert>[0]);
      const evaluation = createSqliteProgramEvaluation(
        { rules: parseAndCompileProgramRules(source, { negation: "unrestricted" }) },
        { adapter, getCapabilities: () => store.getCapabilities() },
      );
      for (const [query, expected] of [
        ["absent(User:none)", true],
        ["absent(User:one)", false],
        ["absent(User:many)", false],
        ["below(User:none)", true],
        ["below(User:one)", true],
        ["below(User:many)", false],
        ["constant(User:none)", false],
        ["alias(User:none)", false],
        ["equal(User:none)", true],
        ["equal(User:one)", true],
        ["equal(User:many)", false],
      ] as const)
        expect(
          evaluation.check(parseQuery(query) as Parameters<typeof evaluation.check>[0]),
          query,
        ).toBe(expected);
      expect(evaluation.query(parseQuery("selected(user)"))).toEqual([
        { user: { kind: "identity", type: "User", id: "none" } },
      ]);
      const proof = evaluation.prove(
        parseQuery("below(User:one)") as Parameters<typeof evaluation.prove>[0],
      );
      expect(proof).toMatchObject({ result: true, evidence: { trace: expect.any(Object) } });
      expect(
        proof.evidence?.trace.nodes.find((node) => node.claim.kind === "no-match")?.claim,
      ).toEqual({
        kind: "no-match",
        bindings: {
          user: { kind: "identity", type: "User", id: "one" },
          limit: { kind: "constant", value: 18 },
        },
      });
    } finally {
      adapter.close();
    }
  });
});
