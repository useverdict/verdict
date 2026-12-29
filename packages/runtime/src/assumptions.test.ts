import { expect, it } from "vitest";
import { testSource } from "./node.js";

it("warns once per violated assumption while preserving passing assertions", () => {
  const source = `@profile("general")
    declare doc_org(Doc, Org);
    declare contractor(User);
    declare admin(User);
    declare member(User);
    declare known(User);
    assume a = b if doc_org(d, a) and doc_org(d, b);
    assume not (contractor(u) and admin(u));
    assume member(u) if admin(u);
    assume known(User:a);
    test "defense" {
      doc_org(Doc:d, Org:a);
      doc_org(Doc:d, Org:b);
      contractor(User:a);
      admin(User:a);
      assert not member(User:a);
      assert admin(User:a);
    }
    test "clean" {
      doc_org(Doc:d, Org:a);
      admin(User:a);
      member(User:a);
      known(User:a);
      assert member(User:a);
    }`;
  const report = testSource(source);
  expect(report.passed).toBe(true);
  expect(report.tests[0].warnings.map((w) => w.position)).toEqual(
    [...source.matchAll(/assume /g)].map((m) => m.index),
  );
  expect(report.tests[1].warnings).toEqual([]);
});

it("observes atomic commits and deletions even between assertions", () => {
  const report = testSource(`@profile("general")
    declare p(User);
    declare q(User);
    assume p(u) if q(u);
    test "transient" {
      commit { q(User:a); }
      commit { p(User:a); }
      delete p(User:a);
      delete q(User:a);
      assert not q(User:a);
    }
    test "atomic" {
      commit { q(User:a); p(User:a); }
      commit { delete p(User:a); delete q(User:a); }
      assert not q(User:a);
    }
    test "deletion" {
      q(User:a);
      p(User:a);
      delete p(User:a);
      assert not p(User:a);
    }`);
  expect(report.passed).toBe(true);
  expect(report.tests.map((test) => test.warnings.length)).toEqual([1, 0, 1]);
});

it("checks bound scalars after each let and skips missing inputs and unbounded domains", () => {
  const source = `@profile("general")
    declare p(User);
    declare $now: int;
    declare $missing: int;
    const $limit = 10;
    assume p(u: User);
    assume $missing > 0;
    assume $now <= $limit;
    test "clock" {
      let $now = 10;
      let $now = 11;
      let $now = 9;
      assert not p(User:a);
    }
    test "unbound" { assert not p(User:a); }`;
  const report = testSource(source);
  expect(report.passed).toBe(true);
  expect(report.tests[0].warnings.map((w) => w.position)).toEqual([source.indexOf("assume $now")]);
  expect(report.tests[1].warnings).toEqual([]);
});

it("normalizes nested negation and scopes bindings independently in each alternative", () => {
  const source = `@profile("general")
    declare p(User);
    declare q(User);
    declare r(User);
    assume not (p(x) or (q(y) and not r(y)));
    assume p(x) or q(x) if r(x);
    assume not not p(x) if q(x);
    test "alternatives" {
      q(User:a);
      r(User:b);
      assert q(User:a);
    }`;
  const report = testSource(source);
  expect(report.passed).toBe(true);
  expect(report.tests[0].warnings.map((w) => w.position)).toEqual(
    [...source.matchAll(/assume /g)].map((m) => m.index),
  );
});

it.each(["=", "!=", "<", ">=", ">", "<="])(
  "checks the complement of %s at equality",
  (operator) => {
    const report = testSource(`@profile("general")
    declare value(int);
    assume x ${operator} 3 if value(x);
    test "boundary" { value(3); assert value(3); }`);
    expect(report.passed).toBe(true);
    expect(report.tests[0].warnings).toHaveLength(["!=", "<", ">"].includes(operator) ? 1 : 0);
  },
);

it("defers checks that depend on a scalar through a derived rule", () => {
  const report = testSource(`@profile("general")
    declare $now: int;
    active(1) if $now > 0;
    assume active(1);
    test "bound later" { let $now = 0; assert not active(1); }
    test "never bound" {}`);
  expect(report.passed).toBe(true);
  expect(report.tests.map((test) => test.warnings.length)).toEqual([1, 0]);
});

it("scopes a variable introduced only in a negated guard", () => {
  const report = testSource(`@profile("general")
    declare p(User);
    declare q(User);
    assume p(User:a) if not q(y);
    test "empty" {}
    test "guard false" { q(User:b); }
    test "conclusion true" { p(User:a); }`);
  expect(report.passed).toBe(true);
  expect(report.tests.map((test) => test.warnings.length)).toEqual([1, 0, 0]);
});

it("requires a shared witness inside a negated conjunction", () => {
  const report = testSource(`@profile("general")
    declare p(User);
    declare q(User);
    declare r(User);
    assume p(User:a) if not (q(y) and r(y));
    test "different users" { q(User:b); r(User:c); }
    test "same user" { q(User:b); r(User:b); }`);
  expect(report.passed).toBe(true);
  expect(report.tests.map((test) => test.warnings.length)).toEqual([1, 0]);
});
