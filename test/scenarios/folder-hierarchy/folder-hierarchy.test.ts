import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { parseAndCompileProgramRules } from "@useverdict/language";
import {
  SqliteFactStore,
  SqliteSplitFactStore,
  type Fact,
  type BoundQuery,
} from "@useverdict/engine";
import { createSqliteProgramEvaluation } from "@useverdict/engine/internal";
import { NodeSqliteAdapter } from "@useverdict/engine/sqlite";
import { folderRules } from "../../test-fixtures/src/compiler/corpus.js";

const policy = readFileSync(new URL("./policy.vd", import.meta.url), "utf-8");
const rules = parseAndCompileProgramRules(policy);
const identity = (type: string, id: string) => ({ kind: "identity" as const, type, id });
const constant = (value: string) => ({ kind: "constant" as const, value });
const query: BoundQuery = {
  name: "allow",
  terms: [identity("User", "alice"), constant("read"), identity("Document", "deep-doc")],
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

describe("folder-hierarchy", () => {
  it("parses to the independently transcribed public rule DTOs", () => {
    expect(rules).toEqual(folderRules());
  });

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
            name: "has_role",
            terms: [identity("User", "alice"), constant("viewer"), identity("Folder", roleFolder)],
          },
        ],
        [],
      );
      const evaluation = createSqliteProgramEvaluation(
        { rules, key: `folder-hierarchy-${layout}-${roleFolder}` },
        { adapter, getCapabilities: () => store.getCapabilities() },
      );

      expect(evaluation.check(query)).toBe(expected);
    });
  });
});
