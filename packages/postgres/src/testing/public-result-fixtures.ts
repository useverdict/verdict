import {
  corpusCase,
  queryCase,
  rejected,
  rule,
  p,
  pred,
  and,
  or,
  c,
  v,
  f,
  identity,
} from "../../../../test/test-fixtures/src/compiler/corpus.js";
const actor = v("actor"),
  action = v("action"),
  resource = v("resource"),
  user = identity("User", "alice"),
  doc = identity("Document", "doc"),
  read = c("read"),
  admin = c("admin");
const roles = [f("role", user, admin)];
const tagged = [c("1"), c(1), c(true), identity("User", "1"), identity("Team", "1")];
/** Finite native acceptance for the frozen public multiplicity and head-only demand contracts. */
export const publicResultCases = [
  corpusCase(
    "public-bag-hidden-locals",
    [rule(p("p", v("x")), pred("pair", v("x"), v("local")))],
    tagged.flatMap((term) => [f("pair", term, c(1)), f("pair", term, c(2))]),
    [
      queryCase(
        "bag",
        p("p", v("x")),
        tagged.flatMap((term) => [{ x: term }, { x: term }]),
        "Body-local projection preserves two public derivations and exposes only x.",
      ),
    ],
  ),
  corpusCase(
    "recursive-set-nonrecursive-callers",
    [
      rule(p("recursive", v("x")), pred("seed", v("x"))),
      rule(p("recursive", v("x")), pred("recursive", v("x"))),
      rule(p("p", v("x")), pred("recursive", v("x"))),
      rule(p("p", v("x")), pred("recursive", v("x"))),
    ],
    [f("seed", c("a"))],
    [
      queryCase(
        "membership",
        p("recursive", v("x")),
        [{ x: c("a") }],
        "Recursive membership is a typed set.",
      ),
      queryCase(
        "caller-bag",
        p("p", v("x")),
        [{ x: c("a") }, { x: c("a") }],
        "Two caller clauses each contribute one recursive member.",
      ),
    ],
  ),
  corpusCase(
    "unreachable-unbound-comparison-empty-or",
    [rule(p("p", v("x")), and(or(), pred("gt", v("unreachable"), c(0))))],
    [f("p", c("stored"))],
    [
      queryCase(
        "stored",
        p("p", c("stored")),
        true,
        "Empty source prefix makes unbound comparison unreachable and leaves stored facts additive.",
      ),
      queryCase(
        "list",
        p("p", v("x")),
        [{ x: c("stored") }],
        "Empty OR contributes no derived rows.",
      ),
    ],
  ),
  corpusCase(
    "ground-and-free-head-only-demands",
    [
      rule(p("allow", actor, action, resource), pred("eligible", actor, action, resource)),
      rule(p("eligible", actor, action, resource), pred("role", actor, admin)),
      rule(p("paired", actor, action, action), pred("role", actor, admin)),
    ],
    roles,
    [
      queryCase(
        "ground-nested",
        p("allow", user, read, doc),
        true,
        "Captured head-only action and resource propagate through nested demand.",
      ),
      queryCase(
        "equal-repeated",
        p("paired", user, read, read),
        true,
        "Repeated ground head-only positions agree.",
      ),
      queryCase(
        "different-repeated",
        p("paired", user, read, c("write")),
        false,
        "Repeated ground head-only positions must agree.",
      ),
      queryCase(
        "free-output",
        p("allow", user, v("requestedAction"), doc),
        rejected(
          "invalid",
          "unbound-output",
          "Free head-only output has no finite binding domain.",
        ),
        "Ground demand cannot invent a finite free output domain.",
      ),
    ],
  ),
  corpusCase(
    "distinct-ground-helper-demands",
    [
      rule(p("permission", actor, read, resource), pred("eligible", actor, read, resource)),
      rule(
        p("permission", actor, c("write"), resource),
        pred("eligible", actor, c("write"), resource),
      ),
      rule(p("eligible", actor, action, resource), pred("role", actor, admin)),
    ],
    roles,
    [
      queryCase(
        "variants",
        p("permission", user, v("requestedAction"), doc),
        [{ requestedAction: read }, { requestedAction: c("write") }],
        "The same helper receives two distinct ground demand variants.",
      ),
    ],
  ),
  corpusCase(
    "equal-value-ground-demand-origins",
    [
      rule(
        p("permitted", v("result"), v("left"), v("right")),
        and(pred("eligible", v("left"), v("result")), pred("eligible", v("right"), v("result"))),
      ),
      rule(p("eligible", action, v("granted")), pred("grant", v("granted"))),
    ],
    [f("grant", c("ok"))],
    [
      queryCase(
        "dedup",
        p("permitted", v("output"), read, read),
        [{ output: c("ok") }],
        "Equal captured values from distinct demand origins produce one public result.",
      ),
    ],
  ),
];
