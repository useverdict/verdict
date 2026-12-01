import type { Fact, GroundTerm, Query } from "../../../../packages/engine/src/types.js";
const identity = (type: string, id: string): GroundTerm => ({ kind: "identity", type, id });
const constant = (value: string): GroundTerm => ({ kind: "constant", value });
const fact = (name: string, ...terms: GroundTerm[]): Fact => ({ name, terms });

export function buildSqliteSeedTraversalCase(count = 8, seedCount = 1, helpers = false) {
  const actor = identity("User", "alice");
  const folder = (id: string) => identity("Folder", id);
  const query = (resource: GroundTerm, user = actor): Query => ({
    name: "allow",
    terms: [user, constant("read"), resource],
  });
  const source = [
    ...Array.from({ length: count }, (_, i) =>
      helpers
        ? `granted(team, folder) if grant_${i}(team, folder);`
        : `role(user, folder) if grant_${i}(user, folder);`,
    ),
    ...(helpers
      ? [
          "available(team, folder) if granted(team, folder);",
          "eligible(user, folder) if member(user, team) and available(team, folder);",
          "role(user, folder) if eligible(user, folder);",
        ]
      : []),
    "role(user, folder) if parent(folder, ancestor) and role(user, ancestor);",
    'allow(user, "read", folder) if role(user, folder);',
  ].join("\n");
  const facts = [
    ...Array.from({ length: seedCount }, (_, i) =>
      fact(
        `grant_${count - 1}`,
        helpers ? identity("Team", "red") : actor,
        folder(i ? `seed-${i}` : "root"),
      ),
    ),
    ...(helpers ? [fact("member", actor, identity("Team", "red"))] : []),
    fact("parent", folder("child"), folder("root")),
    fact("parent", folder("target"), folder("child")),
    fact("parent", folder("root"), folder("target")),
    fact("parent", folder("target"), folder("root")),
  ];
  return {
    source,
    facts,
    query: query(folder("target")),
    checks: [
      { name: "inherited grant across a cycle", query: query(folder("target")), expected: true },
      { name: "target already a seed", query: query(folder("root")), expected: true },
      { name: "unreachable target", query: query(folder("missing")), expected: false },
      {
        name: "empty seeds",
        query: query(folder("target"), identity("User", "missing")),
        expected: false,
      },
      {
        name: "equal payload different type",
        query: query(identity("Document", "target")),
        expected: false,
      },
    ],
  };
}

export function buildSqliteFallbackTeamCase(count = 12) {
  const user = (id: string) => identity("User", id);
  const team = (id: string) => identity("Team", id);
  const document = identity("Document", "guide");
  const query = (actor: GroundTerm): Query => ({
    name: "allow",
    terms: [actor, constant("read"), document],
  });
  const rules = Array.from(
    { length: count },
    (_, i) => `granted(team, document) if team_grant_${i}(team, document);`,
  );
  rules.push(
    "readable(team, document) if granted(team, document);",
    "eligible(user, document) if member(user, team) and readable(team, document) and not excluded(team, document);",
    'allow(user, "read", document) if eligible(user, document);',
  );
  const facts: Fact[] = [
    fact("member", user("alice"), team("red")),
    fact("member", user("alice"), team("blue")),
    fact("member", user("blocked"), team("red")),
    fact("member", user("wrong-team"), team("ungranted")),
    fact("member", user("wrong-type"), identity("Organization", "blue")),
    fact("team_grant_0", team("red"), document),
    fact(`team_grant_${count - 1}`, team("blue"), document),
    fact("excluded", team("red"), document),
    fact("excluded", team("blue"), identity("Document", "other")),
  ];
  for (let i = 1; i < count - 1; i++)
    facts.push(fact(`team_grant_${i}`, team(`noise-${i}`), identity("Document", "other")));
  return {
    source: rules.join("\n"),
    facts,
    checks: [
      { name: "late unexcluded shared team", query: query(user("alice")), expected: true },
      { name: "all matching teams excluded", query: query(user("blocked")), expected: false },
      {
        name: "separate atoms with mismatched teams",
        query: query(user("wrong-team")),
        expected: false,
      },
      {
        name: "same payload with different identity type",
        query: query(user("wrong-type")),
        expected: false,
      },
    ],
  };
}

export function buildSqliteFallbackProofChoiceCase(count = 12) {
  const actor = identity("User", "alice"),
    document = constant("guide");
  const facts = [fact("member", actor)];
  for (let i = 0; i < count; i++) facts.push(fact(`ban_${i}`, identity("User", `other-${i}`)));
  const rules = Array.from({ length: count }, (_, i) => `blocked(user) if ban_${i}(user);`);
  rules.push(
    'allow(user, "read", "guide") if member(user) and not blocked(user);',
    'allow(user, "read", "guide") if member(user);',
  );
  return {
    source: rules.join("\n"),
    facts,
    query: { name: "allow", terms: [actor, constant("read"), document] } satisfies Query,
  };
}

export function buildSqliteFallbackRecursiveCase() {
  return {
    source: [
      "reach(user, document) if edge(user, document);",
      "reach(user, document) if edge(user, next) and reach(next, document);",
      "allow(user, document) if reach(user, document);",
      ...Array.from(
        { length: 64 },
        (_, i) => `allow(user, document) if grant${i}(user, document);`,
      ),
    ].join("\n"),
    facts: [
      fact("edge", constant("alice"), constant("bob")),
      fact("edge", constant("bob"), constant("alice")),
      fact("edge", constant("bob"), constant("guide")),
    ],
    query: { name: "allow", terms: [constant("alice"), constant("guide")] } satisfies Query,
  };
}
