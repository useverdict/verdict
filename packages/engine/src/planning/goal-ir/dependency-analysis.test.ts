import { describe, expect, it } from "vitest";
import { constant } from "../../types.js";
import type { Condition, Fact, Query, Rule, Variable } from "../../types.js";
import { evaluateReference } from "../../../../../test/test-fixtures/src/compiler/reference-evaluator.js";
import { compileProgram } from "./compile-program.js";
import { analyzeBoundDependencies, analyzeSourcePlan } from "./dependency-analysis.js";
import { specializeSource, specializeExecutionSource } from "./specialize.js";
import { createRelationalLowering } from "../experiments/relational.js";
import { NodeSqliteAdapter } from "../../store/node-adapter.js";
import { SqliteFactStore } from "../../store/sqlite.js";
import { DependencyTemplateCache } from "../../evaluation/dependency-template-cache.js";
import { PatternAuthorizationCache } from "../../evaluation/pattern-authorization-cache.js";
import { resolveDependencyConditions } from "./dependency-conditions.js";

const variable = (name: string): Variable => ({ kind: "variable", name });
const atom = (name: string, ...terms: Query["terms"]): Condition => ({
  kind: "predicate",
  predicate: { name, terms },
});
const not = (condition: Condition): Condition => ({ kind: "not", condition });
const and = (...conditions: Condition[]): Condition => ({ kind: "and", conditions });
const or = (...conditions: Condition[]): Condition => ({ kind: "or", conditions });
const query: Query = {
  name: "allow",
  terms: [
    { kind: "identity", type: "User", id: "alice" },
    constant("read"),
    { kind: "identity", type: "Document", id: "doc1" },
  ],
};

describe("authorization dependency analysis", () => {
  it("retains action constraints in a reusable dependency template", () => {
    const actor = variable("actor"),
      action = variable("action"),
      resource = variable("resource");
    const policy = compileProgram({
      programId: "conditional",
      rules: [
        {
          head: { name: "allow", terms: [actor, action, resource] },
          body: and(atom("grant", actor, resource), atom("eq", action, constant("read"))),
        },
      ],
    });
    const read = analyzeBoundDependencies(policy, { query, result: "check" });
    const write = analyzeBoundDependencies(policy, {
      query: { ...query, terms: [query.terms[0], constant("write"), query.terms[2]] },
      result: "check",
    });
    expect(read).toEqual(write);
    expect(read).toMatchObject({
      kind: "ok",
      dependencies: expect.arrayContaining([
        expect.objectContaining({
          predicate: { name: "grant", arity: 2 },
          conditions: expect.any(Array),
        }),
      ]),
    });
  });
  it("reports signed fact patterns and their source occurrences for a bound query", () => {
    const actor = variable("actor"),
      action = variable("action"),
      document = variable("document"),
      team = variable("team");
    const rules: Rule[] = [
      {
        head: { name: "allow", terms: [actor, action, document] },
        body: and(
          atom("member", actor, team),
          atom("owns", team, document),
          not(atom("blocked", actor, team)),
        ),
      },
    ];
    const policy = compileProgram({ rules, programId: "test" });
    const result = analyzeBoundDependencies(policy, { query, result: "check" });
    expect(result.kind).toBe("ok");
    if (result.kind !== "ok") return;
    expect(result.dependencies).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ predicate: { name: "member", arity: 2 }, polarity: "positive" }),
        expect.objectContaining({ predicate: { name: "owns", arity: 2 }, polarity: "positive" }),
        expect.objectContaining({ predicate: { name: "blocked", arity: 2 }, polarity: "negative" }),
      ]),
    );
    expect(result.dependencies.find((d) => d.predicate.name === "blocked")).toMatchObject({
      terms: [{ kind: "query-slot", position: 0 }, { kind: "any" }],
      sourcePath: expect.arrayContaining([
        "source:query",
        "clause:0",
        expect.stringMatching(/^source:/),
      ]),
    });
    expect(
      analyzeBoundDependencies(policy, {
        query: {
          ...query,
          terms: [{ kind: "identity", type: "User", id: "bob" }, ...query.terms.slice(1)],
        },
        result: "check",
      }),
    ).toEqual(result);
  });

  it("rejects recursive derived negation and compound negation", () => {
    const actor = variable("actor"),
      action = variable("action"),
      resource = variable("resource");
    const derived: Rule[] = [
      {
        head: { name: "allow", terms: [actor, action, resource] },
        body: not(atom("blocked", actor)),
      },
      { head: { name: "blocked", terms: [actor] }, body: atom("blocked", actor) },
    ];
    const compound: Rule[] = [
      {
        head: { name: "allow", terms: [actor, action, resource] },
        body: not(and(atom("blocked", actor), atom("suspended", actor))),
      },
    ];
    for (const [rules, code] of [
      [derived, "negated-derived-predicate"],
      [compound, "negated-compound-expression"],
    ] as const) {
      expect(
        analyzeBoundDependencies(compileProgram({ rules, programId: code }), {
          query,
          result: "check",
        }),
      ).toMatchObject({ kind: "unsupported", diagnostics: [{ code }] });
    }
  });

  it("tracks every stored alternative beneath simple derived negation", () => {
    const actor = variable("actor"),
      action = variable("action"),
      resource = variable("resource");
    const rules: Rule[] = [
      {
        head: { name: "allow", terms: [actor, action, resource] },
        body: and(atom("member", actor), not(atom("blocked", actor))),
      },
      { head: { name: "blocked", terms: [actor] }, body: atom("suspended", actor) },
      { head: { name: "blocked", terms: [actor] }, body: atom("revoked", actor) },
    ];
    const result = analyzeBoundDependencies(compileProgram({ rules, programId: "derived" }), {
      query,
      result: "check",
    });
    expect(result).toMatchObject({
      kind: "ok",
      dependencies: expect.arrayContaining([
        expect.objectContaining({
          predicate: { name: "blocked", arity: 1 },
          polarity: "negative",
          terms: [{ kind: "query-slot", position: 0 }],
        }),
        expect.objectContaining({
          predicate: { name: "suspended", arity: 1 },
          polarity: "negative",
          terms: [{ kind: "query-slot", position: 0 }],
        }),
        expect.objectContaining({
          predicate: { name: "revoked", arity: 1 },
          polarity: "negative",
          terms: [{ kind: "query-slot", position: 0 }],
        }),
      ]),
    });
  });

  it("retains both signs for one fact class", () => {
    const actor = variable("actor"),
      action = variable("action"),
      resource = variable("resource");
    const rules: Rule[] = [
      { head: { name: "allow", terms: [actor, action, resource] }, body: atom("flag", actor) },
      {
        head: { name: "allow", terms: [actor, action, resource] },
        body: and(atom("member", actor), not(atom("flag", actor))),
      },
    ];
    const result = analyzeBoundDependencies(compileProgram({ rules, programId: "mixed" }), {
      query,
      result: "check",
    });
    expect(result.kind).toBe("ok");
    if (result.kind !== "ok") return;
    expect(
      result.dependencies.filter((d) => d.predicate.name === "flag").map((d) => d.polarity),
    ).toEqual(["positive", "negative"]);
  });

  it("excludes a different action's selected rule body", () => {
    const actor = variable("actor"),
      action = variable("action"),
      resource = variable("resource");
    const rules: Rule[] = [
      {
        head: { name: "allow", terms: [actor, action, resource] },
        body: atom("permission", actor, action, resource),
      },
      {
        head: { name: "permission", terms: [actor, constant("read"), resource] },
        body: atom("grant", actor, constant("reader"), resource),
      },
      {
        head: { name: "permission", terms: [actor, constant("write"), resource] },
        body: atom("grant", actor, constant("writer"), resource),
      },
    ];
    const result = analyzeBoundDependencies(compileProgram({ rules, programId: "actions" }), {
      query,
      result: "check",
    });
    expect(result.kind).toBe("ok");
    if (result.kind !== "ok") return;
    expect(
      result.dependencies.filter((d) => d.predicate.name === "grant").map((d) => d.terms[1]),
    ).toEqual([{ kind: "literal", value: constant("reader") }]);
  });

  it("retains signed source dependencies beyond the bound recursive start", () => {
    const actor = variable("actor"),
      resource = variable("resource"),
      next = variable("next");
    const rules: Rule[] = [
      {
        head: { name: "allow", terms: [actor, constant("read"), resource] },
        body: and(atom("permission", actor, resource), not(atom("blocked", actor, resource))),
      },
      {
        head: { name: "permission", terms: [actor, resource] },
        body: atom("grant", actor, resource),
      },
      {
        head: { name: "permission", terms: [actor, resource] },
        body: and(atom("parent", resource, next), atom("permission", actor, next)),
      },
    ];
    const policy = compileProgram({ rules, programId: "recursive-denials" });
    const input = { query, result: "check" as const };
    const source = specializeSource(policy, input);
    if (source.kind !== "ok") throw Error(source.reason);
    const unchanged = structuredClone(source.plan);
    const baseline = analyzeBoundDependencies(policy, input);
    expect(baseline.kind).toBe("ok");
    const execution = specializeExecutionSource(source.plan);
    if (execution.kind !== "ok") throw Error(execution.reason);
    const adapter = new NodeSqliteAdapter();
    const store = new SqliteFactStore(adapter);
    const templates = new DependencyTemplateCache(policy);
    const cache = new PatternAuthorizationCache(false);
    const alice = query.terms[0] as Fact["terms"][number];
    const doc = query.terms[2] as Fact["terms"][number];
    const mid = constant("middle"),
      root = constant("root");
    const edge: Fact = { name: "parent", terms: [doc, mid] };
    const connection: Fact = { name: "parent", terms: [mid, root] };
    const grant: Fact = { name: "grant", terms: [alice, root] };
    const blocked: Fact = { name: "blocked", terms: [alice, doc] };
    const cases = [
      {
        name: "grant at a reachable terminal",
        before: [edge, connection],
        change: grant,
        inserted: true,
      },
      {
        name: "connection beyond the query resource",
        before: [edge, grant],
        change: connection,
        inserted: true,
      },
      {
        name: "outer negative dependency",
        before: [edge, connection, grant, blocked],
        change: blocked,
        inserted: false,
      },
    ];
    const evaluate = (facts: Fact[]) =>
      evaluateReference({
        rules,
        facts,
        query,
        result: "check",
        limits: { maxIterations: 20, maxTuples: 1000 },
      });
    try {
      const selected = createRelationalLowering("B0", {
        authorizationReachability: "resource-first-v1",
        verifyPlan: true,
      }).lower(execution.plan, store.getCapabilities());
      if (selected.kind !== "ok") throw Error(selected.reason);
      expect(selected.executable.strategy.recursion).toContain("authorization-resource-first-v1/");
      expect(selected.executable.strategy.rejectedGuards).toEqual([]);
      expect(selected.executable.sql).toContain("reachability_0_walk");
      expect(source.plan).toEqual(unchanged);
      expect(analyzeSourcePlan(source.plan)).toEqual(baseline);
      const dependencies = templates.select(query, store.getCapabilities());
      if (dependencies.kind !== "ok") throw Error("Expected source dependencies");
      expect(dependencies.dependencies).toContainEqual({
        predicate: { name: "parent", arity: 2 },
        polarity: "positive",
        terms: [{ kind: "any" }, { kind: "any" }],
      });
      for (const fixture of cases) {
        expect(evaluate(fixture.before), fixture.name).toMatchObject({
          kind: "success",
          answer: { kind: "boolean", value: false },
        });
        const after = fixture.inserted
          ? [...fixture.before, fixture.change]
          : fixture.before.filter((fact) => fact !== fixture.change);
        expect(evaluate(after), fixture.name).toMatchObject({
          kind: "success",
          answer: { kind: "boolean", value: true },
        });
        expect(
          dependencies.dependencies.some(
            (dependency) =>
              dependency.predicate.name === fixture.change.name &&
              dependency.polarity === (fixture.inserted ? "positive" : "negative") &&
              dependency.terms.every(
                (term, index) =>
                  term.kind === "any" ||
                  JSON.stringify(term) === JSON.stringify(fixture.change.terms[index]),
              ),
          ),
          fixture.name,
        ).toBe(true);
        cache.admit(fixture.name, dependencies);
        expect(cache.get(fixture.name)).toBe(false);
        cache.evict({ inserted: [], deleted: [] });
        expect(cache.get(fixture.name)).toBe(false);
        cache.evict({
          inserted: fixture.inserted ? [fixture.change] : [],
          deleted: fixture.inserted ? [] : [fixture.change],
        });
        expect(cache.get(fixture.name), fixture.name).toBeUndefined();
      }
      // Recursive source analysis cannot bind both endpoints to the initial resource.
      cache.admit("outside visited region", dependencies);
      cache.evict({
        inserted: [{ name: "parent", terms: [constant("unvisited"), constant("elsewhere")] }],
        deleted: [],
      });
      expect(cache.get("outside visited region")).toBeUndefined();
    } finally {
      adapter.close();
    }
  });

  it("analyzes a bodyless rule whose variables are bound by the allow check", () => {
    const actor = variable("actor"),
      action = variable("action"),
      resource = variable("resource");
    const result = analyzeBoundDependencies(
      compileProgram({
        rules: [{ head: { name: "allow", terms: [actor, action, resource] } }],
        programId: "bodyless",
      }),
      { query, result: "check" },
    );
    expect(result).toMatchObject({
      kind: "ok",
      dependencies: [
        {
          predicate: { name: "allow", arity: 3 },
          polarity: "positive",
          terms: [
            { kind: "query-slot", position: 0 },
            { kind: "query-slot", position: 1 },
            { kind: "query-slot", position: 2 },
          ],
        },
      ],
    });
  });

  it("covers single-fact changes across the supported policy forms", () => {
    const actor = variable("actor"),
      resource = variable("resource"),
      team = variable("team"),
      middle = variable("middle"),
      score = variable("score");
    const alice = query.terms[0],
      document = query.terms[2],
      group = { kind: "identity", type: "Team", id: "eng" } as const,
      other = { kind: "identity", type: "Team", id: "ops" } as const;
    if (
      alice.kind === "variable" ||
      document.kind === "variable" ||
      alice.kind === "runtime" ||
      document.kind === "runtime"
    )
      throw Error("Expected ground query");
    const fixtures: { name: string; rules: Rule[]; facts: Fact[] }[] = [
      {
        name: "stored allow without rules",
        rules: [],
        facts: [
          { name: "allow", terms: [alice, constant("read"), document] },
          { name: "allow", terms: [alice, constant("write"), document] },
        ],
      },
      {
        name: "join and disjunction",
        rules: [
          {
            head: { name: "allow", terms: [actor, constant("read"), resource] },
            body: and(
              atom("member", actor, team),
              or(atom("owns", team, resource), atom("grant", actor, resource)),
            ),
          },
        ],
        facts: [
          { name: "member", terms: [alice, group] },
          { name: "owns", terms: [group, document] },
          { name: "grant", terms: [alice, document] },
          { name: "owns", terms: [other, document] },
        ],
      },
      {
        name: "stored and rule-derived tuples for one predicate",
        rules: [
          {
            head: { name: "allow", terms: [actor, constant("read"), resource] },
            body: atom("permission", actor, resource),
          },
          {
            head: { name: "permission", terms: [actor, resource] },
            body: atom("grant", actor, resource),
          },
        ],
        facts: [
          { name: "permission", terms: [alice, document] },
          { name: "grant", terms: [alice, document] },
        ],
      },
      {
        name: "acyclic negative derivation with stored alternatives and local joins",
        rules: [
          {
            head: { name: "allow", terms: [actor, constant("read"), resource] },
            body: and(atom("grant", actor, resource), not(atom("blocked", actor, resource))),
          },
          { head: { name: "blocked", terms: [actor, resource] }, body: atom("suspended", actor) },
          {
            head: { name: "blocked", terms: [actor, resource] },
            body: and(atom("member", actor, team), atom("flagged", team, resource)),
          },
        ],
        facts: [
          { name: "grant", terms: [alice, document] },
          { name: "blocked", terms: [alice, document] },
          { name: "suspended", terms: [alice] },
          { name: "member", terms: [alice, group] },
          { name: "flagged", terms: [group, document] },
        ],
      },
      {
        name: "comparison and type qualifiers",
        rules: [
          {
            head: {
              name: "allow",
              terms: [
                { kind: "variable", name: "actor", qualifier: "User" },
                constant("read"),
                { kind: "variable", name: "resource", qualifier: "Document" },
              ],
            },
            body: and(
              atom("score", actor, score),
              atom("gt", score, constant(0)),
              atom("document", resource),
            ),
          },
        ],
        facts: [
          { name: "score", terms: [alice, constant(1)] },
          { name: "score", terms: [alice, constant(-1)] },
          { name: "document", terms: [document] },
        ],
      },
      {
        name: "positive recursion",
        rules: [
          {
            head: { name: "allow", terms: [actor, constant("read"), resource] },
            body: atom("path", actor, resource),
          },
          {
            head: { name: "path", terms: [actor, resource] },
            body: atom("edge", actor, resource),
          },
          {
            head: { name: "path", terms: [actor, resource] },
            body: and(atom("edge", actor, middle), atom("path", middle, resource)),
          },
        ],
        facts: [
          { name: "edge", terms: [alice, group] },
          { name: "edge", terms: [group, document] },
          { name: "edge", terms: [alice, document] },
        ],
      },
      {
        name: "mutual positive recursion",
        rules: [
          {
            head: { name: "allow", terms: [actor, constant("read"), resource] },
            body: atom("path", actor, resource),
          },
          {
            head: { name: "path", terms: [actor, resource] },
            body: atom("step", actor, resource),
          },
          {
            head: { name: "step", terms: [actor, resource] },
            body: atom("edge", actor, resource),
          },
          {
            head: { name: "step", terms: [actor, resource] },
            body: and(atom("edge", actor, middle), atom("path", middle, resource)),
          },
        ],
        facts: [
          { name: "edge", terms: [alice, group] },
          { name: "edge", terms: [group, document] },
          { name: "edge", terms: [alice, document] },
        ],
      },
      {
        name: "extensional negation",
        rules: [
          {
            head: { name: "allow", terms: [actor, constant("read"), resource] },
            body: and(atom("member", actor, resource), not(atom("blocked", actor, resource))),
          },
        ],
        facts: [
          { name: "member", terms: [alice, document] },
          { name: "blocked", terms: [alice, document] },
          { name: "blocked", terms: [group, document] },
        ],
      },
      {
        name: "negation in a recursive rule",
        rules: [
          {
            head: { name: "allow", terms: [actor, constant("read"), resource] },
            body: atom("path", actor, resource),
          },
          {
            head: { name: "path", terms: [actor, resource] },
            body: atom("edge", actor, resource),
          },
          {
            head: { name: "path", terms: [actor, resource] },
            body: and(
              atom("edge", actor, middle),
              atom("path", middle, resource),
              not(atom("blocked", actor, middle)),
            ),
          },
        ],
        facts: [
          { name: "edge", terms: [alice, group] },
          { name: "edge", terms: [group, document] },
          { name: "blocked", terms: [alice, group] },
        ],
      },
      {
        name: "negation under a rule alternative",
        rules: [
          {
            head: { name: "allow", terms: [actor, constant("read"), resource] },
            body: or(
              atom("grant", actor, resource),
              and(atom("member", actor, resource), not(atom("blocked", actor, resource))),
            ),
          },
        ],
        facts: [
          { name: "grant", terms: [alice, document] },
          { name: "member", terms: [alice, document] },
          { name: "blocked", terms: [alice, document] },
        ],
      },
    ];
    const queries: Query[] = [
      query,
      { ...query, terms: [{ kind: "identity", type: "User", id: "bob" }, ...query.terms.slice(1)] },
      {
        ...query,
        terms: [query.terms[0], constant("write"), query.terms[2]],
      },
      {
        ...query,
        terms: [query.terms[0], query.terms[1], { kind: "identity", type: "Document", id: "doc2" }],
      },
    ];
    const evaluate = (rules: Rule[], facts: Fact[], currentQuery: Query) => {
      const outcome = evaluateReference({
        rules,
        facts,
        query: currentQuery,
        result: "check",
        limits: { maxIterations: 50, maxTuples: 1000 },
      });
      expect(outcome.kind).toBe("success");
      if (outcome.kind !== "success" || outcome.answer.kind !== "boolean")
        throw Error("Expected completed Boolean evaluation");
      return outcome.answer.value;
    };
    for (const fixture of fixtures) {
      const policy = compileProgram({ rules: fixture.rules, programId: fixture.name });
      for (const currentQuery of queries) {
        const analysis = analyzeBoundDependencies(policy, {
          query: currentQuery,
          result: "check",
        });
        expect(analysis.kind, fixture.name).toBe("ok");
        if (analysis.kind !== "ok") continue;
        for (let mask = 0; mask < 1 << fixture.facts.length; mask++) {
          const beforeFacts = fixture.facts.filter((_, index) => Boolean(mask & (1 << index)));
          const before = evaluate(fixture.rules, beforeFacts, currentQuery);
          for (const [index, fact] of fixture.facts.entries()) {
            const afterFacts = fixture.facts.filter((_, position) =>
              position === index ? !(mask & (1 << position)) : Boolean(mask & (1 << position)),
            );
            const after = evaluate(fixture.rules, afterFacts, currentQuery);
            if (before === after) continue;
            const inserted = !(mask & (1 << index));
            const polarity = inserted === after ? "positive" : "negative";
            expect(
              analysis.dependencies.some(
                (dependency) =>
                  dependency.predicate.name === fact.name &&
                  dependency.predicate.arity === fact.terms.length &&
                  dependency.polarity === polarity &&
                  resolveDependencyConditions(dependency.conditions, currentQuery).possible &&
                  dependency.terms.every((term, position) =>
                    term.kind === "any"
                      ? true
                      : JSON.stringify(
                          term.kind === "query-slot"
                            ? currentQuery.terms[term.position]
                            : term.value,
                        ) === JSON.stringify(fact.terms[position]),
                  ),
              ),
              `${fixture.name}: ${mask} -> ${mask ^ (1 << index)} via ${fact.name}`,
            ).toBe(true);
          }
        }
      }
    }
  });
});
