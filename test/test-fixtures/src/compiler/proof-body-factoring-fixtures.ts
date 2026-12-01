import type { Fact, GroundTerm, Query } from "../../../../packages/engine/src/types.js";

export function buildProofBodyFactoringCase() {
  const user = (id: string): GroundTerm => ({ kind: "identity", type: "User", id });
  const organisation: GroundTerm = { kind: "identity", type: "Organisation", id: "o" };
  const instance: GroundTerm = { kind: "identity", type: "Instance", id: "i" };
  const facts: Fact[] = [
    { name: "has_role", terms: [user("u"), { kind: "constant", value: "member" }, organisation] },
    {
      name: "has_relation",
      terms: [instance, { kind: "constant", value: "organisation" }, organisation],
    },
  ];
  return {
    source: [
      'has_permission(user: User, "read", organisation: Organisation) if has_role(user, "member", organisation);',
      'has_permission(actor: User, "write", org: Organisation) if has_role(actor, "member", org);',
      'has_permission(user: User, "read", instance: Instance) if has_relation(instance, "organisation", organisation: Organisation) and has_permission(user, "read", organisation);',
      'has_permission(actor: User, "write", item: Instance) if has_relation(item, "organisation", org: Organisation) and has_permission(actor, "write", org);',
      "allow(user: User, action, resource) if has_permission(user, action, resource);",
    ].join("\n"),
    facts,
    checks: [organisation, instance].flatMap((resource) =>
      ["read", "write"].flatMap((action) =>
        ["u", "other"].map((actor) => ({
          name: `${actor} ${action} ${resource.kind === "identity" ? resource.type : ""}`,
          query: {
            name: "allow",
            terms: [user(actor), { kind: "constant", value: action }, resource],
          } satisfies Query,
          expected: actor === "u",
        })),
      ),
    ),
  };
}

export function buildCyclicProofBodyFactoringCase() {
  const user = (id: string): GroundTerm => ({ kind: "identity", type: "User", id });
  const document = (id: string): GroundTerm => ({ kind: "identity", type: "Document", id });
  const constant = (value: string): GroundTerm => ({ kind: "constant", value });
  const actions = ["read", "write", "audit", "list", "archive", "manage"];
  const base = actions.map(
    (action, index) =>
      `permission(actor${index}: User, "${action}", item${index}: Document) if role(actor${index}, "member", item${index});`,
  );
  const steps = [
    'permission(user: User, "read", document: Document) if parent(document, next: Document) and permission(user, "write", next);',
    'permission(actor: User, "write", item: Document) if parent(item, ancestor: Document) and permission(actor, "read", ancestor);',
  ];
  const facts: Fact[] = [
    { name: "role", terms: [user("u"), constant("member"), document("seed")] },
    ...[
      ["start", "dead"],
      ["dead", "start"],
      ["start", "middle"],
      ["middle", "start"],
      ["middle", "seed"],
      ["start", "alternate"],
      ["alternate", "seed"],
    ].map(([from, to]) => ({ name: "parent", terms: [document(from), document(to)] })),
    { name: "permission", terms: [user("stored"), constant("read"), document("start")] },
  ];
  return {
    source: [
      ...base,
      ...steps,
      steps[0],
      "allow(user: User, action, document: Document) if permission(user, action, document);",
    ].join("\n"),
    facts,
    checks: [
      ...["read", "write"].map((action) => ({
        name: `cyclic ${action}`,
        query: {
          name: "allow",
          terms: [user("u"), constant(action), document("start")],
        } satisfies Query,
        expected: true,
      })),
      {
        name: "nonrecursive literal in recursive predicate",
        query: {
          name: "allow",
          terms: [user("u"), constant("manage"), document("seed")],
        } satisfies Query,
        expected: true,
      },
      {
        name: "stored recursive permission",
        query: {
          name: "allow",
          terms: [user("stored"), constant("read"), document("start")],
        } satisfies Query,
        expected: true,
      },
      {
        name: "unsupported inherited action",
        query: {
          name: "allow",
          terms: [user("u"), constant("manage"), document("start")],
        } satisfies Query,
        expected: false,
      },
      {
        name: "unrelated user",
        query: {
          name: "allow",
          terms: [user("other"), constant("read"), document("start")],
        } satisfies Query,
        expected: false,
      },
    ],
  };
}
