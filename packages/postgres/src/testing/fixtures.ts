// Representative feasibility fixtures, shared by PostgreSQL conformance cases.
import type {
  Constant,
  Fact,
  Identity,
  Variable,
  Condition,
  Query,
  Rule,
} from "@useverdict/engine";
const v = (name: string, qualifier?: string): Variable => ({
  kind: "variable",
  name,
  ...(qualifier ? { qualifier } : {}),
});
const id = (type: string, value: string): Identity => ({ kind: "identity", type, id: value });
const c = (value: Constant["value"]): Constant => ({ kind: "constant", value });
const atom = (name: string, ...terms: Query["terms"]): Condition => ({
  kind: "predicate",
  predicate: { name, terms },
});
const and = (...conditions: Condition[]): Condition => ({ kind: "and", conditions });
const rule = (name: string, terms: Query["terms"], body: Condition): Rule => ({
  head: { name, terms },
  body,
});
export const facts: Fact[] = [
  { name: "role", terms: [id("User", "same"), c("reader"), id("Organization", "o1")] },
  { name: "role", terms: [id("ServiceAccount", "same"), c("admin"), id("Organization", "o1")] },
  { name: "access", terms: [id("ServiceAccount", "extra"), id("Organization", "o2")] },
  { name: "reachable", terms: [id("ServiceAccount", "s0")] },
  { name: "reachable", terms: [id("User", "u0")] },
  { name: "seed", terms: [id("User", "u1")] },
  { name: "edge", terms: [id("User", "u1"), id("ServiceAccount", "s1")] },
  { name: "edge", terms: [id("ServiceAccount", "s1"), id("User", "u2")] },
  { name: "edge", terms: [id("User", "u2"), id("ServiceAccount", "s1")] },
  { name: "value", terms: [c("9")] },
  { name: "value", terms: [c(9)] },
  { name: "blocked", terms: [id("User", "u2")] },
];
const A = v("actor"),
  R = v("role"),
  O = v("org");
const U = v("x", "User"),
  S = v("y", "ServiceAccount");
const Sx = v("x", "ServiceAccount"),
  Uy = v("y", "User");
const X = v("x"),
  Y = v("y");
const typedRules = [
  rule("reachable", [U], atom("seed", U)),
  rule("reachable", [S], and(atom("reachable", U), atom("edge", U, S))),
  rule("reachable", [Uy], and(atom("reachable", Sx), atom("edge", Sx, Uy))),
];
export const cases: { name: string; rules: Rule[]; query: Query }[] = [
  {
    name: "qualified-source",
    rules: [],
    query: { name: "role", terms: [v("actor", "User"), R, O] },
  },
  { name: "unrestricted-source", rules: [], query: { name: "role", terms: [A, R, O] } },
  {
    name: "derived-polymorphic",
    rules: [rule("access", [A, O], atom("role", A, R, O))],
    query: { name: "access", terms: [A, O] },
  },
  {
    name: "typed-cross-type-recursion",
    rules: typedRules,
    query: { name: "reachable", terms: [v("x", "User")] },
  },
  {
    name: "unrestricted-cross-type-recursion",
    rules: typedRules,
    query: { name: "reachable", terms: [X] },
  },
  {
    name: "unqualified-recursion",
    rules: [
      rule("reachable", [X], atom("seed", X)),
      rule("reachable", [Y], and(atom("reachable", X), atom("edge", X, Y))),
    ],
    query: { name: "reachable", terms: [X] },
  },
  { name: "mixed-scalar", rules: [], query: { name: "value", terms: [X] } },
  {
    name: "negated-typed-recursion",
    rules: [
      ...typedRules,
      rule(
        "eligible",
        [U],
        and(atom("reachable", U), { kind: "not", condition: atom("blocked", U) }),
      ),
    ],
    query: { name: "eligible", terms: [v("x", "User")] },
  },
];
