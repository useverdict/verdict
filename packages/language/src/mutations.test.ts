import { describe, expect, it } from "vitest";
import { parseAndCompileProgram, parseAndCompileScript } from "./index.js";

describe("fact mutation compilation", () => {
  it("separates ordered mutation steps from initial facts and local test declarations", () => {
    const source = `p(1);
      commit { p(2); delete p(1); p(2); }
      assert p(value) equals { p(2) };
      delete p(2);
      test "local" { p(3); commit { p(4); } delete p(3); }
    `;
    const program = parseAndCompileScript(source);
    expect(program.facts).toEqual([{ name: "p", terms: [{ kind: "constant", value: 1 }] }]);
    expect(program.mutations.map(({ kind }) => kind)).toEqual(["commit", "delete"]);
    expect(program.mutations[0].inserts).toEqual([
      { name: "p", terms: [{ kind: "constant", value: 2 }] },
      { name: "p", terms: [{ kind: "constant", value: 2 }] },
    ]);
    expect(program.mutations[0].deletes).toEqual([
      { name: "p", terms: [{ kind: "constant", value: 1 }] },
    ]);
    expect(program.mutations[1].inserts).toEqual([]);
    expect(program.mutations[0].span.start).toBe(source.indexOf("commit"));
    expect(program.mutations[1].span.start).toBeGreaterThan(program.assertions[0].span.start);
    const local = program.tests[0].program;
    expect(local.facts).toEqual([{ name: "p", terms: [{ kind: "constant", value: 3 }] }]);
    expect(local.mutations.map(({ kind }) => kind)).toEqual(["commit", "delete"]);
    expect(local.mutations[0].inserts).toEqual([
      { name: "p", terms: [{ kind: "constant", value: 4 }] },
    ]);
  });

  it("recognizes commit and delete contextually and admits empty commits", () => {
    const program = parseAndCompileScript(`
      commit(1); delete(2);
      commit { commit(User:alice); delete(3); delete delete(2); }
      commit {}
      commit(x)?; delete(x)?;
    `);
    expect(program.facts.map(({ name }) => name)).toEqual(["commit", "delete"]);
    expect(program.mutations[0].inserts.map(({ name }) => name)).toEqual(["commit", "delete"]);
    expect(program.mutations[0].deletes.map(({ name }) => name)).toEqual(["delete"]);
    expect(program.mutations[1].inserts).toEqual([]);
    expect(program.mutations[1].deletes).toEqual([]);
    expect(program.queries.map(({ query }) => query.name)).toEqual(["commit", "delete"]);
  });

  it("preserves typed mutation values and int64 bounds", () => {
    const program = parseAndCompileScript(
      'commit { p(User:"alice", 9223372036854775807, true); delete p("a", -9223372036854775808, false); }',
    );
    expect(program.mutations[0].inserts[0].terms).toEqual([
      { kind: "identity", type: "User", id: "alice" },
      { kind: "constant", value: 9223372036854775807n },
      { kind: "constant", value: true },
    ]);
    expect(() => parseAndCompileScript("delete p(9223372036854775808);")).toThrow(/range|64/);
  });

  it.each([
    ["commit { p(x); }", /ground/i],
    ["delete p(x:User);", /ground/i],
    ["delete p(_);", /term|ground/i],
    ["delete p(*);", /term|ground/i],
    ["delete p();", /3|three/],
    ["commit { p(1,2,3,4); }", /3|three/],
    ["commit { p(1) if q(1); }", /Only ground fact/],
    ["commit { p(x)?; }", /Only ground fact/],
    ["commit { assert p(1); }", /Only ground fact/],
    ["commit { declare p(int); }", /Only ground fact/],
    ["commit { commit {} }", /Only ground fact/],
    ["commit { labeled: p(1); }", /Only ground fact/],
  ])("rejects unsupported mutation input: %s", (source, message) => {
    expect(() => parseAndCompileScript(source)).toThrow(message);
  });

  it("validates test mutations under the effective program profile", () => {
    const source = 'p(1); test "writes" { commit { p(2); } delete p(1); }';
    expect(parseAndCompileProgram(source).clauses).toHaveLength(1);
    const reserved = 'test "reserved" { commit { authorize(User:alice); } }';
    expect(() => parseAndCompileProgram(reserved)).toThrow(/reserved/i);
    expect(() => parseAndCompileProgram(reserved, { profile: "general" })).not.toThrow();
  });
});
