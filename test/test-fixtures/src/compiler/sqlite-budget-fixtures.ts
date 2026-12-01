import type { Fact, GroundTerm, Query } from "../../../../packages/engine/src/types.js";

export type SqliteBudgetFamily = "roles" | "direct" | "helper";
export type SqliteBudgetCase = {
  id: string;
  family: SqliteBudgetFamily;
  count: number;
  source: string;
  facts: Fact[];
  checks: { name: string; query: Query; expected: boolean }[];
  enumeration: { query: Query; expectedActorIds: string[] };
};

const actor = (id: string): GroundTerm => ({ kind: "identity", type: "User", id });
const resource = (id: string): GroundTerm => ({ kind: "identity", type: "Document", id });
const constant = (value: string): GroundTerm => ({ kind: "constant", value });
const fact = (name: string, ...terms: GroundTerm[]): Fact => ({ name, terms });
const allow = (user: GroundTerm, action = "read", document = resource("guide")): Query => ({
  name: "allow",
  terms: [user, constant(action), document],
});

export function buildSqliteBudgetCase(family: SqliteBudgetFamily, count: number): SqliteBudgetCase {
  if (!Number.isInteger(count) || count < 2) throw new Error("At least two alternatives required");
  const facts: Fact[] = [];
  const rules: string[] = [];
  if (family === "roles") {
    for (let i = 0; i < count; i++)
      rules.push(
        `allow(user, "read", document) if role(user, "role_${i}") and scoped(user, document);`,
      );
    facts.push(
      fact("role", actor("first"), constant("role_0")),
      fact("role", actor("last"), constant(`role_${count - 1}`)),
      fact("role", actor("overlap"), constant("role_0")),
      fact("role", actor("overlap"), constant(`role_${count - 1}`)),
      fact("role", actor("denied"), constant(`role_${count - 1}`)),
      ...["first", "last", "overlap"].map((id) => fact("scoped", actor(id), resource("guide"))),
    );
  } else {
    const head = family === "direct" ? 'allow(user, "read", document)' : "can_read(user, document)";
    for (let i = 0; i < count; i++)
      rules.push(`${head} if grant_${i}(user, document) and not blocked(user);`);
    if (family === "helper")
      rules.push('allow(user, "read", document) if can_read(user, document);');
    for (let i = 1; i < count - 1; i++)
      facts.push(fact(`grant_${i}`, actor(`noise-${i}`), resource("other")));
    facts.push(
      fact("grant_0", actor("first"), resource("guide")),
      fact(`grant_${count - 1}`, actor("last"), resource("guide")),
      fact("grant_0", actor("overlap"), resource("guide")),
      fact(`grant_${count - 1}`, actor("overlap"), resource("guide")),
      fact(`grant_${count - 1}`, actor("denied"), resource("guide")),
      fact("blocked", actor("denied")),
    );
  }
  return {
    id: `${family}-${count}`,
    family,
    count,
    source: rules.join("\n"),
    facts,
    checks: [
      { name: "first alternative", query: allow(actor("first")), expected: true },
      { name: "last alternative", query: allow(actor("last")), expected: true },
      { name: "overlapping alternatives", query: allow(actor("overlap")), expected: true },
      { name: "denied despite last grant", query: allow(actor("denied")), expected: false },
      { name: "missing grant", query: allow(actor("outsider")), expected: false },
      { name: "wrong actor type", query: allow(constant("first")), expected: false },
      { name: "wrong action", query: allow(actor("first"), "write"), expected: false },
      {
        name: "wrong resource",
        query: allow(actor("first"), "read", resource("other")),
        expected: false,
      },
    ],
    enumeration: {
      query: {
        name: "allow",
        terms: [{ kind: "variable", name: "user" }, constant("read"), resource("guide")],
      },
      expectedActorIds: ["first", "last", "overlap", "overlap"],
    },
  };
}

export const SQLITE_BUDGET_CASES: SqliteBudgetCase[] = [
  buildSqliteBudgetCase("roles", 24),
  buildSqliteBudgetCase("direct", 48),
  buildSqliteBudgetCase("helper", 57),
];

// Keep original regressions fixed; update these probes when a rewrite moves the observed boundary.
export const SQLITE_BUDGET_PROBE_COUNTS: Record<SqliteBudgetFamily, readonly number[]> = {
  roles: [24, 72, 73],
  direct: [48, 57, 58, 59, 60],
  helper: [57, 60, 61, 62, 63, 64],
};
