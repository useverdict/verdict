import { expect, it } from "vitest";
import { buildDefinitions } from "./definitions.js";
import { specializeClauses } from "./specialize.js";

it.each([false, true])(
  "respects every use of a finite domain (unrestricted: %s)",
  (unrestricted) => {
    const variable = { kind: "variable", name: "x" } as const;
    const call = { kind: "predicate", predicate: { name: "role", terms: [variable] } } as const;
    const definitions = buildDefinitions({
      rules: [
        ...["reader", "editor", "owner"].map((value) => ({
          head: { name: "role", terms: [{ kind: "constant" as const, value }] },
        })),
        {
          head: { name: "allowed", terms: [variable] },
          body: {
            kind: "and",
            conditions: [
              { ...call, predicate: { ...call.predicate, terms: [variable] } },
              {
                kind: "or",
                conditions: ["reader", "editor"].map((value) => ({
                  kind: "predicate" as const,
                  predicate: {
                    name: "eq",
                    terms: [variable, { kind: "constant" as const, value }],
                  },
                })),
              },
            ],
          },
        },
        ...(unrestricted
          ? [
              {
                head: { name: "allowed", terms: [variable] },
                body: { ...call, predicate: { ...call.predicate, terms: [variable] } },
              },
            ]
          : []),
      ],
    });
    const plan = specializeClauses(definitions, "allowed/1", []);
    const calls = plan.definitions.get("allowed/1")!.clauses;
    const views = calls.map(
      (clause) => plan.definitions.get(clause.joins[0].relation!)!.clauses.length,
    );
    expect(views).toEqual(unrestricted ? [2, 3] : [2]);
  },
);
