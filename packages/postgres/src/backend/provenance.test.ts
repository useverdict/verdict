import { describe, expect, it } from "vitest";
import { renderArm } from "./provenance.js";

describe("provenance breadcrumbs", () => {
  it("points from a parent to its input", () => {
    expect(
      renderArm({
        sql: "SELECT 1",
        provenance: [
          { summary: "Document", call: "Document", depth: 0 },
          { summary: "Project", call: "Project", depth: 1 },
        ],
      }),
    ).toBe("-- Document <- Project\nSELECT 1");
  });

  it("groups nested conjunctive inputs", () => {
    expect(
      renderArm({
        sql: "SELECT 1",
        provenance: [
          { summary: "Document", call: "Document", depth: 0 },
          { summary: "Project", call: "Project", depth: 1 },
          { summary: "Organization", call: "Organization", depth: 2 },
          { summary: "Document owner", call: "DocumentOwner", depth: 2 },
        ],
      }),
    ).toBe("-- Document <- (Project <- (Organization and DocumentOwner))\nSELECT 1");
  });
});
