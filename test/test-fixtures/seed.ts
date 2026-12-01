/**
 * Deterministic data generation for the engine benchmark. Produces a realistic
 * multi-resource-type RBAC + ReBAC + ABAC policy with natural self-referential
 * role derivation (team membership, org ownership, folder hierarchy) and
 * a few thousand facts at scale 1.
 *
 * Generates @useverdict/engine Fact[] and Predicate queries directly.
 */

import type { Fact, GroundTerm, Predicate } from "@useverdict/engine";
type Scenario = { name: string; query: Predicate; expectedCount?: number; [key: string]: unknown };

// ---------------------------------------------------------------------------
// Resource types and permissions
// ---------------------------------------------------------------------------

// Document, Folder, File must be first — hierarchy scenarios require all three.
const RESOURCE_TYPES = [
  "Document",
  "Folder",
  "File",
  "Spreadsheet",
  "Presentation",
  "Form",
  "Drawing",
  "Database",
  "Table",
  "View",
  "Query",
  "Dashboard",
  "Pipeline",
  "Job",
  "Artifact",
  "Registry",
  "Package",
  "Repository",
  "Branch",
  "PullRequest",
  "Issue",
  "Wiki",
  "Deployment",
  "Environment",
  "Service",
  "Endpoint",
  "Secret",
  "Cluster",
  "Node",
  "Pod",
  "ConfigMap",
  "Volume",
  "Bucket",
  "Object",
  "Queue",
  "Topic",
  "Subscription",
  "Function",
  "Trigger",
  "Schedule",
  "Alert",
  "Monitor",
  "Network",
  "Subnet",
  "Firewall",
  "LoadBalancer",
  "Certificate",
  "Account",
  "Project",
  "Team",
  "Policy",
  "AuditLog",
];

const ROLES = ["viewer", "commenter", "editor", "admin", "owner"];

const PERMISSIONS = [
  "read",
  "list",
  "search",
  "export",
  "download",
  "comment",
  "annotate",
  "react",
  "write",
  "create",
  "update",
  "rename",
  "move",
  "configure",
  "tag",
  "label",
  "assign",
  "schedule",
  "share",
  "invite",
  "transfer",
  "archive",
  "restore",
  "duplicate",
  "template",
  "delete",
  "purge",
  "revoke",
  "admin.read_audit",
  "admin.manage_roles",
  "admin.manage_access",
  "admin.configure_retention",
  "admin.set_policy",
  "admin.manage_integrations",
  "admin.manage_webhooks",
  "admin.billing",
  "admin.transfer_ownership",
  "admin.destroy",
  "admin.suspend",
  "admin.restore_backup",
  "admin.export_all",
];

const ROLE_PERMISSION_COUNTS: Record<string, number> = {
  viewer: 5,
  commenter: 8,
  editor: 25,
  admin: 37,
  owner: 40,
};

// ---------------------------------------------------------------------------
// Policy generation (text — compiled by generate-fixture)
// ---------------------------------------------------------------------------

/**
 * Generate a Verdict policy string with permission rules for a subset of
 * resource types determined by `scale`, plus fixed derivation rules (team
 * inheritance, org ownership, folder hierarchy, shared_with, pod delegation).
 *
 * The number of resource types included is `Math.max(3, scale)`, drawn from
 * the front of the RESOURCE_TYPES array so output is deterministic.
 */
export function generatePolicy(scale = 1): string {
  const typeCount = Math.max(3, scale);
  const selectedTypes = RESOURCE_TYPES.slice(0, typeCount);

  const lines: string[] = [];

  lines.push("allow(actor, action, resource) if has_permission(actor, action, resource);");
  lines.push("");
  lines.push('has_permission(actor, "read", resource) if is_public(resource);');
  lines.push("");

  for (const type of selectedTypes) {
    for (const role of ROLES) {
      const count = ROLE_PERMISSION_COUNTS[role];
      for (let p = 0; p < count; p++) {
        const perm = `${type.toLowerCase()}.${PERMISSIONS[p]}`;
        lines.push(
          `has_permission(actor, "${perm}", resource:${type}) if has_role(actor, "${role}", resource);`,
        );
      }
    }
    lines.push("");
  }

  lines.push(
    "has_role(actor, role, resource) if member(actor, team) and has_role(team, role, resource);",
  );
  lines.push("");
  lines.push(
    'has_role(actor, "admin", resource) if org_member(actor, org) and org_role(actor, "owner", org) and belongs_to(resource, org);',
  );
  lines.push("");
  lines.push(
    "has_role(actor, role, resource) if parent(resource, container) and has_role(actor, role, container);",
  );

  // Shared resource access
  lines.push("");
  lines.push("has_permission(actor, action, resource) if shared_with(resource, actor, action);");

  // Pod delegation — uses a dedicated `can_assist` predicate to avoid expanding
  // all ~5,750 has_permission rules. See docs/core-tech/constant-propagation-in-expand.md
  // for the underlying engine limitation this works around.
  lines.push("");
  lines.push("can_assist(actor, target) if pod_member(pod, actor) and pod_target(pod, target);");
  lines.push("");
  lines.push(
    "has_role(actor, role, resource) if can_assist(actor, target) and has_role(target, role, resource);",
  );

  return lines.join("\n");
}

// ---------------------------------------------------------------------------
// Fact generation
// ---------------------------------------------------------------------------

function id(type: string, value: string): GroundTerm {
  return { kind: "identity", type, id: value };
}

function c(value: string | number | boolean): GroundTerm {
  return { kind: "constant", value };
}

function f(name: string, ...terms: GroundTerm[]): Fact {
  return { name, terms };
}

export function generateFacts(scale = 1): Fact[] {
  const facts: Fact[] = [];
  const userCount = 30 * scale;

  // Direct has_role assignments (~600 at scale 1)
  for (let u = 0; u < userCount; u++) {
    const userId = `user-${u}`;
    for (let r = 0; r < 20; r++) {
      const role = ROLES[r % ROLES.length];
      const type = RESOURCE_TYPES[r % RESOURCE_TYPES.length];
      const resourceId = `${type.toLowerCase()}-${u * 20 + r}`;
      facts.push(f("has_role", id("User", userId), c(role), id(type, resourceId)));
    }
  }

  // Team has_role assignments (~500)
  for (let t = 0; t < 30; t++) {
    const teamId = `team-${t}`;
    for (let r = 0; r < 17; r++) {
      const role = ROLES[r % ROLES.length];
      const type = RESOURCE_TYPES[(t + r) % RESOURCE_TYPES.length];
      const resourceId = `${type.toLowerCase()}-shared-${t * 17 + r}`;
      facts.push(f("has_role", id("Team", teamId), c(role), id(type, resourceId)));
    }
  }

  // member(User, Team) (~90 at scale 1)
  for (let u = 0; u < userCount; u++) {
    for (let t = 0; t < 3; t++) {
      const teamIdx = (u * 3 + t) % 30;
      facts.push(f("member", id("User", `user-${u}`), id("Team", `team-${teamIdx}`)));
    }
  }

  // org_member(User, Org) (~30 at scale 1)
  for (let u = 0; u < userCount; u++) {
    const orgIdx = u % 10;
    facts.push(f("org_member", id("User", `user-${u}`), id("Org", `org-${orgIdx}`)));
  }

  // org_role(User, "owner", Org) (~50)
  for (let o = 0; o < 10; o++) {
    for (let i = 0; i < 5; i++) {
      const userId = `user-${o * 5 + i}`;
      facts.push(f("org_role", id("User", userId), c("owner"), id("Org", `org-${o}`)));
    }
  }

  // belongs_to(Resource, Org) (~300 at scale 1)
  for (let o = 0; o < 10; o++) {
    for (let r = 0; r < 30 * scale; r++) {
      const type = RESOURCE_TYPES[(o * 30 + r) % RESOURCE_TYPES.length];
      const resourceId = `${type.toLowerCase()}-org${o}-${r}`;
      facts.push(f("belongs_to", id(type, resourceId), id("Org", `org-${o}`)));
    }
  }

  // Deep folder hierarchy (8 levels, 5 chains)
  for (let chain = 0; chain < 5; chain++) {
    let parentId = `folder-root-${chain}`;
    for (let level = 1; level <= 7; level++) {
      const childId = `folder-chain${chain}-L${level}`;
      facts.push(f("parent", id("Folder", childId), id("Folder", parentId)));
      parentId = childId;
    }
    facts.push(f("parent", id("File", `file-deep-${chain}`), id("Folder", parentId)));
    facts.push(
      f("has_role", id("User", `user-${chain}`), c("viewer"), id("Folder", `folder-root-${chain}`)),
    );
  }

  // Wide folder hierarchy (50 roots, 3-level branching factor 3)
  for (let root = 0; root < 50; root++) {
    const rootId = `folder-wide-${root}`;
    for (let a = 0; a < 3; a++) {
      const l1Id = `folder-w${root}-${a}`;
      facts.push(f("parent", id("Folder", l1Id), id("Folder", rootId)));
      for (let b = 0; b < 3; b++) {
        const l2Id = `folder-w${root}-${a}-${b}`;
        facts.push(f("parent", id("Folder", l2Id), id("Folder", l1Id)));
        for (let c = 0; c < 3; c++) {
          const fileId = `file-w${root}-${a}-${b}-${c}`;
          facts.push(f("parent", id("File", fileId), id("Folder", l2Id)));
        }
      }
    }
  }

  // is_public(Resource) (~10)
  for (let i = 0; i < 10 * scale; i++) {
    const type = RESOURCE_TYPES[i % RESOURCE_TYPES.length];
    facts.push(f("is_public", id(type, `${type.toLowerCase()}-public-${i}`)));
  }

  const resourceCount = 100 * scale;

  // is_manager(User, User) — ~2 reports per manager
  for (let u = 0; u < userCount; u++) {
    const managerId = `user-${u % Math.ceil(userCount / 2)}`;
    if (managerId !== `user-${u}`) {
      facts.push(f("is_manager", id("User", `user-${u}`), id("User", managerId)));
    }
  }

  // resource_assigned_to(Resource, User) — ~3 per resource
  for (let r = 0; r < resourceCount; r++) {
    const type = RESOURCE_TYPES[r % RESOURCE_TYPES.length];
    const resourceId = `${type.toLowerCase()}-assigned-${r}`;
    for (let a = 0; a < 3; a++) {
      const userId = `user-${(r * 3 + a) % userCount}`;
      facts.push(f("resource_assigned_to", id(type, resourceId), id("User", userId)));
    }
  }

  // created_by(Resource, User) — 1 per resource
  for (let r = 0; r < resourceCount; r++) {
    const type = RESOURCE_TYPES[r % RESOURCE_TYPES.length];
    const resourceId = `${type.toLowerCase()}-created-${r}`;
    const userId = `user-${r % userCount}`;
    facts.push(f("created_by", id(type, resourceId), id("User", userId)));
  }

  // subscribed_to(User, Resource) — ~5 per user
  for (let u = 0; u < userCount; u++) {
    for (let s = 0; s < 5; s++) {
      const type = RESOURCE_TYPES[(u * 5 + s) % RESOURCE_TYPES.length];
      const resourceId = `${type.toLowerCase()}-sub-${u * 5 + s}`;
      facts.push(f("subscribed_to", id("User", `user-${u}`), id(type, resourceId)));
    }
  }

  // has_tag(Resource, Tag) — ~3 per resource
  const TAGS = [
    "urgent",
    "archived",
    "reviewed",
    "draft",
    "published",
    "internal",
    "external",
    "confidential",
    "public",
    "deprecated",
  ];
  for (let r = 0; r < resourceCount; r++) {
    const type = RESOURCE_TYPES[r % RESOURCE_TYPES.length];
    const resourceId = `${type.toLowerCase()}-tagged-${r}`;
    for (let t = 0; t < 3; t++) {
      facts.push(f("has_tag", id(type, resourceId), c(TAGS[(r * 3 + t) % TAGS.length])));
    }
  }

  // in_department(User, Department) — 1 per user
  const DEPARTMENTS = [
    "engineering",
    "product",
    "design",
    "sales",
    "marketing",
    "support",
    "finance",
    "legal",
    "ops",
    "security",
  ];
  for (let u = 0; u < userCount; u++) {
    facts.push(f("in_department", id("User", `user-${u}`), c(DEPARTMENTS[u % DEPARTMENTS.length])));
  }

  // shared_with(Resource, User, level) — ~2 per resource (has derivation rules)
  for (let r = 0; r < Math.floor(resourceCount / 2); r++) {
    const type = RESOURCE_TYPES[r % RESOURCE_TYPES.length];
    const resourceId = `${type.toLowerCase()}-shared-res-${r}`;
    const levels = ["read", "write"];
    for (let s = 0; s < 2; s++) {
      const userId = `user-${(r * 2 + s) % userCount}`;
      facts.push(f("shared_with", id(type, resourceId), id("User", userId), c(levels[s])));
    }
  }

  // performed_action(User, action, Resource) — ~10 per user
  const ACTIONS = [
    "view",
    "edit",
    "delete",
    "create",
    "share",
    "download",
    "comment",
    "approve",
    "reject",
    "archive",
  ];
  for (let u = 0; u < userCount; u++) {
    for (let a = 0; a < 10; a++) {
      const type = RESOURCE_TYPES[(u * 10 + a) % RESOURCE_TYPES.length];
      const resourceId = `${type.toLowerCase()}-audit-${u * 10 + a}`;
      facts.push(
        f("performed_action", id("User", `user-${u}`), c(ACTIONS[a]), id(type, resourceId)),
      );
    }
  }

  // pod_target(Pod, User) and pod_member(Pod, User) — delegation pods
  const podCount = Math.ceil(userCount / 10);
  for (let p = 0; p < podCount; p++) {
    const podId = `pod-${p}`;
    const targetId = `user-${p}`;
    facts.push(f("pod_target", id("Pod", podId), id("User", targetId)));
    for (let m = 1; m <= 3; m++) {
      const memberId = `user-${(p * 3 + m) % userCount}`;
      facts.push(f("pod_member", id("Pod", podId), id("User", memberId)));
    }
  }

  return facts;
}

// ---------------------------------------------------------------------------
// Scenarios — pre-built query predicates for allow(actor, action, resource)
// ---------------------------------------------------------------------------

function allowQuery(
  actorType: string,
  actorId: string,
  action: string,
  resourceType: string,
  resourceId: string,
): Predicate {
  return {
    name: "allow",
    terms: [
      { kind: "identity", type: actorType, id: actorId },
      { kind: "constant", value: action },
      { kind: "identity", type: resourceType, id: resourceId },
    ],
  };
}

export function generateScenarios(scale = 1): Scenario[] {
  return [
    {
      name: "direct_role",
      query: allowQuery("User", "user-0", "document.read", "Document", "document-0"),
      expected_result: true,
    },
    {
      name: "team_inherit",
      query: allowQuery("User", "user-0", "document.read", "Document", "document-shared-0"),
      expected_result: true,
    },
    {
      name: "org_owner",
      query: allowQuery(
        "User",
        "user-0",
        "document.admin.manage_roles",
        "Document",
        "document-org0-0",
      ),
      expected_result: true,
    },
    {
      name: "rebac_8_deep",
      query: allowQuery("User", "user-0", "file.read", "File", "file-deep-0"),
      expected_result: true,
    },
    {
      name: "denial",
      query: allowQuery(
        "User",
        `user-${30 * scale - 1}`,
        "document.delete",
        "Document",
        "document-nonexistent",
      ),
      expected_result: false,
    },
    {
      name: "shared_resource",
      query: allowQuery("User", "user-0", "read", "Document", "document-shared-res-0"),
      expected_result: true,
    },
    {
      name: "pod_delegation",
      query: allowQuery("User", "user-4", "document.read", "Document", "document-20"),
      expected_result: true,
    },
  ];
}
