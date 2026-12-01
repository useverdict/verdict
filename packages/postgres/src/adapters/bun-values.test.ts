import { expect, it } from "vitest";
import { encodeBunParameters } from "./bun-values.js";

it("encodes text arrays with PostgreSQL quoting instead of JavaScript array coercion", () => {
  expect(encodeBunParameters([["term_1", "a,b", 'a"b', "a\\b", "NULL", null, ""], []])).toEqual([
    '{"term_1","a,b","a\\"b","a\\\\b","NULL",NULL,""}',
    "{}",
  ]);
});
