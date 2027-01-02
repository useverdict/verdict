import type { ValidationProfile } from "./validation-directives.js";
import type { Span } from "./span.js";

// --- Terms ---

export type ConstantNode =
  | { kind: "string"; value: string; span: Span }
  | { kind: "integer"; value: number | bigint; span: Span }
  | { kind: "boolean"; value: boolean; span: Span };

/**
 * Identity: a typed entity reference. TypeName:value or TypeName:"quoted".
 * The value is always a string regardless of how it appears in source.
 */
export type IdentityNode = {
  kind: "identity";
  typeName: string;
  id: string;
  span: Span;
};

/**
 * Variable: a lowercase identifier. Variables match any value when used in queries.
 * In predicate argument position, variables may be qualified — see QualifiedVariableNode.
 */
export type VariableNode = {
  kind: "variable";
  name: string;
  span: Span;
};

/**
 * A qualified variable: a variable with a type constraint.
 * actor:User binds only identities of type User.
 * Qualifiers are only valid in predicate argument position — not in comparisons or
 * other term positions where any value may appear.
 */
export type QualifiedVariableNode = {
  kind: "qualified-variable";
  variable: VariableNode;
  qualifier: string;
  span: Span;
};

export type GroundLiteralNode = ConstantNode | IdentityNode;

export type ScalarDefinition = { label?: string; name: string; span: Span } & (
  | { kind: "declare"; type: string }
  | { kind: "const"; value: GroundLiteralNode }
);

export type ScalarAssignment = {
  label?: string;
  name: string;
  value: GroundLiteralNode;
  span: Span;
};

export type RuntimeNode = { kind: "runtime"; name: string; span: Span };

export type PropertyAccessNode = {
  kind: "property-access";
  receiver: VariableNode;
  property: string;
  span: Span;
};

export type TermNode =
  | PropertyAccessNode
  | ConstantNode
  | IdentityNode
  | VariableNode
  | QualifiedVariableNode
  | RuntimeNode;

// --- Predicate ---

export type PredicateNode = {
  kind: "predicate";
  name: string;
  args: TermNode[];
  span: Span;
};

// --- Body (boolean expression) ---

/** Logical negation: `not p(x)` */
export type NotNode = {
  kind: "not";
  operand: BodyNode;
  span: Span;
};

/**
 * Logical conjunction: `p(x) and q(x)`.
 * N-ary — `a and b and c` produces a single node with three operands,
 * matching the engine's AndCondition which also takes a flat conditions array.
 */
export type AndNode = {
  kind: "and";
  operands: BodyNode[];
  span: Span;
};

/**
 * Logical disjunction: `p(x) or q(x)`.
 * N-ary for the same reason as AndNode.
 */
export type OrNode = {
  kind: "or";
  operands: BodyNode[];
  span: Span;
};

export type ComparisonOperator = "eq" | "neq" | "lt" | "lte" | "gt" | "gte";

/**
 * Infix comparison: `amount > 1000`, `name = "alice"`, etc.
 * Desugars to a built-in predicate call in the engine IR — the operator
 * name maps directly to the engine's special comparison predicate names
 * (eq, neq, lt, lte, gt, gte).
 */
export type ComparisonNode = {
  kind: "comparison";
  operator: ComparisonOperator;
  left: TermNode;
  right: TermNode;
  span: Span;
};

export type BodyNode = PredicateNode | NotNode | AndNode | OrNode | ComparisonNode;

// --- Clause (fact or conditional rule) ---

/** A declarative head with an optional body; ground bodyless clauses assert facts. */
export type ClauseNode = {
  tags?: string[];
  kind: "clause";
  label: string | undefined;
  head: PredicateNode;
  body: BodyNode | undefined;
  span: Span;
};

export type VerifyStatement = {
  label?: string;
  kind: "assume" | "assert";
  dataInvariant?: { id: string; rationale?: string };
  constraint: BodyNode;
  body?: BodyNode;
  span: Span;
};
export type VerifyBlockNode = {
  label?: string;
  kind: "verify-block";
  name: string;
  statements: VerifyStatement[];
  span: Span;
};

/** A test has ordinary local declarations and imperative statements. */
export type TestBlockNode = {
  label?: string;
  kind: "test-block";
  name: string;
  scope: ProgramNode;
  span: Span;
};

/** A read-only child scope with temporary declarations and its own result namespace. */
export type QueryBlockNode = {
  kind: "query-block";
  label?: string;
  scope: ProgramNode;
  span: Span;
};

/** A predicate-set assertion; projection markers do not change comparison semantics. */
export type ProgramAssertionNode = {
  label?: string;
  kind: "assertion";
  predicate: PredicateNode;
  comparison: "nonempty" | "equals" | "contains";
  negated: boolean;
  expected: PredicateNode[];
  span: Span;
};

/** One atomic asserted-fact transition, applied as deletions before insertions. */
export type ProgramMutationNode = {
  label?: string;
  kind: "commit" | "delete";
  inserts: (PredicateNode & { label?: string; tags?: string[] })[];
  deletes: (PredicateNode & { label?: string; tags?: string[] })[];
  span: Span;
};

/**
 * A declarative predicate signature with advisory argument constraints.
 */
export type FactDeclarationType = (
  | { kind: "identity"; name: string; span: Span }
  | { kind: "int" | "string" | "boolean" | "timestamptz" | "primitive" | "any"; span: Span }
  | { kind: "literal"; term: ConstantNode | IdentityNode; span: Span }
) & { variableName?: string };

export type FactDeclarationNode = {
  label?: string;
  kind: "fact-declaration";
  annotations?: FactDeclarationAnnotation[];
  name: string;
  types: FactDeclarationType[];
  span: Span;
};

/** A top-level query and its explicitly demanded output names. */
export type ProgramQueryNode = {
  kind: "query";
  predicate: PredicateNode;
  projection: string[];
  label?: string;
  span: Span;
};

/** A source scope with declarations and source-positioned imperative operations. */
export type ProgramNode = {
  kind: "program";
  database?: DatabaseDialect;
  profile?: ValidationProfile;
  profileSpan?: Span;
  /** Actual line comments retained for file-wide validation directives. */
  comments?: { text: string; span: Span }[];
  scalarDefinitions: ScalarDefinition[];
  scalarAssignments: ScalarAssignment[];
  clauses: ClauseNode[];
  factDeclarations: FactDeclarationNode[];
  tests: TestBlockNode[];
  verifications?: VerifyBlockNode[];
  assumptions?: VerifyStatement[];
  queries: ProgramQueryNode[];
  queryBlocks: QueryBlockNode[];
  assertions: ProgramAssertionNode[];
  mutations: ProgramMutationNode[];
  span: Span;
};

/** Runtime-owned physical source metadata, independent of logical rule terms. */
export type DatabaseDialect = "sqlite" | "postgres";
export type WhereNode =
  | { kind: "and" | "or"; left: WhereNode; right: WhereNode }
  | {
      kind: "cmp";
      column: string;
      span: Span;
      op: "==" | "!=" | "<" | "<=" | ">" | ">=";
      value: ConstantNode | RuntimeNode | null;
    };
export type FactDeclarationAnnotation =
  | { kind: "context"; span: Span }
  | {
      kind: "table";
      table: string;
      primaryKey?: string;
      where?: WhereNode;
      /** Physical column names decoded from bare identifiers or string literals. */
      columns: { column: string; physicalType: string; span?: Span }[];
      span: Span;
    };
