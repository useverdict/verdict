import { expect, it } from "vitest";
import { parseAndCompileScript, parseAndCompileProgram } from "./index.js";

it("compiles independent query scopes with local labels and declarations", () => {
  const source = `p(1); selected: p(x)?;
    selected_block: query {
      declare q(int); q(2); q(x) if p(x);
      selected: q(?x)?; assert q(2);
    };
    query {};
    test "local" { query { local(x) if p(x); local(x)?; } }
  `;
  const program = parseAndCompileScript(source);
  expect(program.queryBlocks).toHaveLength(2);
  const block = program.queryBlocks[0];
  expect(block.label).toBe("selected_block");
  expect(block.span.start).toBe(source.indexOf("selected_block"));
  expect(block.program.rules).toHaveLength(1);
  expect(block.program.facts).toEqual([{ name: "q", terms: [{ kind: "constant", value: 2 }] }]);
  expect(block.program.queries[0].label).toBe("selected");
  expect(program.tests[0].program.queryBlocks).toHaveLength(1);
});

it.each([
  ["query { commit { p(1); } }", /read.only|mutation/i],
  ["query { delete p(1); }", /read.only|mutation/i],
  ["query { query {} }", /nested query/i],
  ['query { test "nested" {} }', /nested test|test.*query/i],
  ["same: query {} same: p(x)?;", /duplicate.*label/i],
  ["query { same: p(1); same: p(x)?; }", /duplicate.*label/i],
  ["query { p(x); }", /unsafe/i],
  ["query { p(9223372036854775808); }", /64|range/],
  ["query { assert p(x) equals { p(y) }; }", /ground/i],
])("rejects invalid query scope: %s", (source, message) => {
  expect(() => parseAndCompileScript(source)).toThrow(message);
});

it("preserves query as a contextual predicate and label", () => {
  const program = parseAndCompileScript(
    'query(1); query: query(x)?; test "t" { query: query { query: query(x)?; } }',
  );
  expect(program.facts[0].name).toBe("query");
  expect(program.queries[0].label).toBe("query");
  expect(program.tests[0].program.queryBlocks[0].label).toBe("query");
});

it("validates inherited test and query declarations", () => {
  expect(
    parseAndCompileProgram('p(1); test "t" { query { q(x) if p(x); assert q(1); } }').clauses,
  ).toHaveLength(1);
  expect(() => parseAndCompileProgram('test "t" { query { authorize(User:alice); } }')).toThrow(
    /reserved/i,
  );
  expect(() => parseAndCompileScript("query { authorize(User:alice); }")).not.toThrow();
});
