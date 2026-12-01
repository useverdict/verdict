import { describe, expect, it } from "vitest";
import { SqliteFactStore, SqliteSplitFactStore, type Fact, type Query } from "../index.js";
import { createSqliteProgramEvaluation } from "../sql-engine.js";
import { NodeSqliteAdapter } from "../store/node-adapter.js";
import { and, identity, p, pred, rule, v } from "./ast.js";

const user = v("user"),
  resource = v("resource"),
  parent = v("parent");
const rules = [
  rule(p("grant", user, resource), pred("direct_grant", user, resource)),
  rule(
    p("grant", user, resource),
    and(pred("is_parent", resource, parent), pred("grant", user, parent)),
  ),
];
const query: Query = {
  name: "grant",
  terms: [identity("User", "alice"), identity("Document", "deep-doc")],
};
const parents: Fact[] = [
  {
    name: "is_parent",
    terms: [identity("Document", "deep-doc"), identity("Folder", "folder-c")],
  },
  {
    name: "is_parent",
    terms: [identity("Folder", "folder-c"), identity("Folder", "folder-b")],
  },
  {
    name: "is_parent",
    terms: [identity("Folder", "folder-b"), identity("Folder", "folder-a")],
  },
];

describe("recursive store evaluation", () => {
  describe.each(["unified", "split"] as const)("%s SQLite", (layout) => {
    it.each([
      { name: "connected hierarchy", roleFolder: "folder-a", expected: true },
      { name: "disconnected hierarchy", roleFolder: "unrelated", expected: false },
    ])("evaluates $name", ({ roleFolder, expected }) => {
      const adapter = new NodeSqliteAdapter();
      const store =
        layout === "unified" ? new SqliteFactStore(adapter) : new SqliteSplitFactStore(adapter);
      store.batch(
        [
          ...parents,
          {
            name: "direct_grant",
            terms: [identity("User", "alice"), identity("Folder", roleFolder)],
          },
        ],
        [],
      );
      const evaluation = createSqliteProgramEvaluation(
        { rules, key: `recursive-store-${layout}-${roleFolder}` },
        { adapter, getCapabilities: () => store.getCapabilities() },
      );

      expect(evaluation.check(query)).toBe(expected);
    });
  });
});
