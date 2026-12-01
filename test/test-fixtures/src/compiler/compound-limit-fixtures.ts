import type { Fact, GroundTerm, Query } from "../../../../packages/engine/src/types.js";

export type CompoundLimitCase = {
  id: string;
  source: string;
  facts: Fact[];
  checks: { name: string; query: Query; expected: boolean }[];
};

const identity = (type: string, id: string): GroundTerm => ({ kind: "identity", type, id });
const constant = (value: string): GroundTerm => ({ kind: "constant", value });
const user = (id: string) => identity("User", id);
const document = (id: string) => identity("Document", id);
const fact = (name: string, ...terms: GroundTerm[]): Fact => ({ name, terms });
const check = (
  name: string,
  actor: GroundTerm,
  expected: boolean,
  action = "read",
  resource = document("guide"),
) => ({
  name,
  query: { name: "allow", terms: [actor, constant(action), resource] },
  expected,
});

function grants(
  id: string,
  count: number,
  shape: "direct" | "helper" | "join" | "recursive",
): CompoundLimitCase {
  const predicate =
    shape === "direct" ? 'allow(user, "read", resource)' : "can_read(user, resource)";
  const source = Array.from(
    { length: count },
    (_, i) => `${predicate} if grant_${i}(user, resource) and not blocked(user);`,
  );
  if (shape === "helper") source.push('allow(user, "read", resource) if can_read(user, resource);');
  if (shape === "join")
    source.push(
      'allow(user, "read", resource) if member(user, team) and team_document(team, resource) and can_read(user, resource);',
    );
  if (shape === "recursive") {
    source.push(
      "can_read(user, resource) if parent(resource, ancestor) and can_read(user, ancestor);",
    );
    source.push('allow(user, "read", resource) if can_read(user, resource);');
  }
  const facts = Array.from({ length: count }, (_, i) =>
    fact(`grant_${i}`, user(`user-${i}`), document("guide")),
  );
  facts.push(fact("grant_0", user("blocked"), document("guide")), fact("blocked", user("blocked")));
  const checks = [
    check("first alternative", user("user-0"), true),
    check("last alternative", user(`user-${count - 1}`), true),
    check("missing grant", user("outsider"), false),
    check("blocked grant", user("blocked"), false),
    check("different actor type", constant("user-0"), false),
    check("different action", user("user-0"), false, "write"),
    check("different resource", user("user-0"), false, "read", document("other")),
  ];
  if (shape === "join") {
    const team = identity("Team", "editors");
    facts.push(fact("team_document", team, document("guide")));
    for (const actor of [user("user-0"), user(`user-${count - 1}`), user("blocked")])
      facts.push(fact("member", actor, team));
    checks.push(check("grant without membership", user("user-1"), false));
  }
  if (shape === "recursive") {
    facts.push(
      fact("parent", document("child"), document("guide")),
      fact("parent", document("guide"), document("child")),
    );
    checks.push(
      check(
        "inherited last grant across a cycle",
        user(`user-${count - 1}`),
        true,
        "read",
        document("child"),
      ),
    );
    checks.push(check("cycle without a grant", user("outsider"), false, "read", document("child")));
  }
  return { id, source: source.join("\n"), facts, checks };
}

function correlatedNegation(): CompoundLimitCase {
  const count = 8;
  return {
    id: "alternatives-with-correlated-negation",
    source: Array.from(
      { length: count },
      (_, i) =>
        `allow(user, "read", resource) if member(user, team) and team_grant_${i}(team, resource) and not excluded(team, resource);`,
    ).join("\n"),
    facts: [
      ...Array.from({ length: count }, (_, i) =>
        fact(`team_grant_${i}`, identity("Team", `team-${i}`), document("guide")),
      ),
      fact("member", user("alice"), identity("Team", "editors")),
      fact("team_grant_7", identity("Team", "editors"), document("guide")),
      fact("member", user("blocked"), identity("Team", "team-7")),
      fact("excluded", identity("Team", "team-7"), document("guide")),
    ],
    checks: [
      check("unexcluded team", user("alice"), true),
      check("last exclusion", user("blocked"), false),
      check("no membership", user("outsider"), false),
    ],
  };
}

export const COMPOUND_LIMIT_CASES: CompoundLimitCase[] = [
  grants("six-direct-grants", 6, "direct"),
  grants("eight-helper-grants", 8, "helper"),
  grants("thirty-one-helper-grants", 31, "helper"),
  grants("helper-with-existential-join", 8, "join"),
  correlatedNegation(),
  grants("cyclic-inheritance-many-seeds", 8, "recursive"),
];
