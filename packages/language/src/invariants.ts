import type {
  BodyNode,
  ComparisonNode,
  FactDeclarationType,
  PredicateNode,
  ProgramNode,
  TermNode,
  VerifyStatement,
} from "./ast.js";
import type { ValidationError } from "./validate.js";
import type { ValidationProfile } from "./validation-directives.js";
import type { DataInvariant } from "@useverdict/engine";
import { compileBody } from "./compiler.js";
import { lowerAttributeAccess } from "./attribute-lowering.js";

export type DataInvariantDescription = {
  id: string;
  label?: string;
  rationale?: string;
  rule: string;
  predicates: string[];
  contextPredicates: string[];
};

type Atom = PredicateNode | ComparisonNode;
type Literal = { atom: Atom; negative: boolean };
type Branch = Literal[];
const operators = { eq: "=", neq: "!=", lt: "<", lte: "<=", gt: ">", gte: ">=" };

/** Render the source expressions before substituting constants or expanding attributes. */
export function describeInvariants(program: ProgramNode): DataInvariantDescription[] {
  const contexts = new Set(
    program.factDeclarations
      .filter((d) => d.annotations?.some((a) => a.kind === "context"))
      .map((d) => d.name + "/" + d.types.length),
  );
  return (program.assumptions ?? []).flatMap((statement) => {
    if (!statement.dataInvariant) return [];
    const { negative, conclusion, premises } = invariantParts(statement);
    const names = new Set<string>(),
      contextNames = new Set<string>();
    for (const branch of [...premises, conclusion])
      for (const { atom } of branch) {
        if (atom.kind === "predicate") {
          names.add(atom.name);
          if (contexts.has(atom.name + "/" + atom.args.length)) contextNames.add(atom.name);
        }
        if (terms(atom).some((t) => t.kind === "property-access")) {
          names.add("has_attribute");
          if (contexts.has("has_attribute/3")) contextNames.add("has_attribute");
        }
      }
    const rendered = renderBranch(conclusion);
    const head = negative
      ? "not " + (conclusion.length > 1 ? "(" + rendered + ")" : rendered)
      : rendered;
    const rule =
      "assume " + head + (statement.body ? " if " + premises.map(renderBranch).join(" or ") : "");
    return [
      {
        ...statement.dataInvariant,
        ...(statement.label && { label: statement.label }),
        rule,
        predicates: [...names].sort(),
        contextPredicates: [...contextNames].sort(),
      },
    ];
  });
}

/** Keep source citations independent of scalar substitution and attribute expansion. */
export function compileInvariants(original: ProgramNode, program: ProgramNode): DataInvariant[] {
  if (!program.assumptions?.some((a) => a.dataInvariant)) return [];
  const descriptions = describeInvariants(original);
  const signatures = declarations(program);
  let index = 0;
  return (program.assumptions ?? []).flatMap((statement) => {
    if (!statement.dataInvariant) return [];
    const { id, label, rule, rationale } = descriptions[index++];
    const source = { id, rule, ...(label && { label }), ...(rationale && { rationale }) };
    const { negative, premises, conclusion } = invariantParts(statement);
    return premises.flatMap((premise) => {
      const branch = lower([...premise, ...conclusion]);
      const variants = assignments(branch, signatures, new Map());
      const seen = new Set<string>();
      return variants
        .filter((vars) => {
          const id = JSON.stringify([...vars]);
          if (seen.has(id)) return false;
          seen.add(id);
          return true;
        })
        .map((variables) => {
          const atoms = branch.map(({ atom, negative: negated }) => {
            const condition = compileBody(atom);
            if (condition.kind !== "predicate") throw new Error("Expected invariant atom");
            const predicate = condition.predicate;
            return {
              predicate: {
                ...predicate,
                terms: predicate.terms.map((t) =>
                  t.kind === "variable" && variables.has(t.name)
                    ? { ...t, qualifier: variables.get(t.name) }
                    : t,
                ),
              },
              negated,
            };
          });
          const split = atoms.length - conclusion.length;
          return {
            source,
            negative,
            premise: atoms.slice(0, split),
            conclusion: atoms.slice(split).map((a) => a.predicate),
          };
        });
    });
  });
}

/** Validate each disjunct independently, retaining only consistent signature assignments. */
export function validateInvariants(
  program: ProgramNode,
  profile: ValidationProfile,
): ValidationError[] {
  const errors: ValidationError[] = [];
  const signatures = declarations(program);
  const derived = new Set(
    program.clauses.filter((c) => c.body).map((c) => c.head.name + "/" + c.head.args.length),
  );
  for (const statement of program.assumptions ?? []) {
    if (!statement.dataInvariant) continue;
    try {
      const { conclusion, premises } = invariantParts(statement);
      for (const premise of premises) {
        const atoms = lower([...premise, ...conclusion]);
        const body = atoms.filter((item) =>
          premise.some(
            (source) =>
              item.atom.span.start >= source.atom.span.start &&
              item.atom.span.end <= source.atom.span.end,
          ),
        );
        const binding = body.length ? body : atoms;
        const bound = new Set<string>();
        const qualifiers = new Map<string, string>();
        for (const { atom } of atoms) {
          if (atom.kind === "predicate") {
            const key = atom.name + "/" + atom.args.length;
            if (profile === "authorization" && ["allow", "deny", "authorize"].includes(atom.name))
              throw new Error("Terminal predicate in invariant");
            if (derived.has(key)) throw new Error("Derived predicate in invariant");
            if (!signatures.has(key)) throw new Error("Undeclared invariant predicate " + key);
          }
          for (const term of terms(atom)) {
            if (term.kind === "runtime")
              throw new Error("Invariant globals must be declared constants");
            if (term.kind === "qualified-variable") {
              const key = term.variable.name;
              if (qualifiers.has(key) && qualifiers.get(key) !== term.qualifier)
                throw new Error("Conflicting invariant qualifiers");
              qualifiers.set(key, term.qualifier);
            }
          }
        }
        for (const { atom, negative } of binding)
          if (!negative && atom.kind === "predicate") {
            for (const term of atom.args) {
              const name = variable(term);
              if (name) bound.add(name);
            }
          }
        let count = -1;
        while (count !== bound.size) {
          count = bound.size;
          for (const { atom } of binding)
            if (atom.kind === "comparison" && atom.operator === "eq") {
              for (const [left, right] of [
                [atom.left, atom.right],
                [atom.right, atom.left],
              ]) {
                const name = variable(left),
                  other = variable(right);
                if (name && (!other || bound.has(other))) bound.add(name);
              }
            }
        }
        for (const { atom } of atoms)
          for (const term of terms(atom)) {
            const name = variable(term);
            if (name && !bound.has(name)) throw new Error("Unbound invariant variable " + name);
          }
        if (!assignments(atoms, signatures, qualifiers).length)
          throw new Error("No matching invariant declaration or comparison type");
      }
    } catch (error) {
      errors.push({
        code: "invalid-data-invariant",
        message: error instanceof Error ? error.message : String(error),
        span: statement.span,
      });
    }
  }
  return errors;
}

/** Expand boolean alternatives with a limit on the number of evaluated branches. */
function branches(node: BodyNode): Branch[] {
  if (node.kind === "predicate" && Object.hasOwn(operators, node.name)) {
    if (node.args.length !== 2) throw new Error("Invalid invariant comparison");
    node = {
      kind: "comparison",
      operator: node.name as ComparisonNode["operator"],
      left: node.args[0],
      right: node.args[1],
      span: node.span,
    };
  }
  if (
    node.kind === "comparison" &&
    [node.left, node.right].some((t) => t.kind === "variable" && t.name === "_")
  )
    throw new Error("Invalid wildcard comparison in invariant");
  if (node.kind === "predicate" || node.kind === "comparison")
    return [[{ atom: node, negative: false }]];
  if (node.kind === "not") {
    let operand = node.operand,
      negative = true;
    while (operand.kind === "not") {
      negative = !negative;
      operand = operand.operand;
    }
    if (!negative) return branches(operand);
    if (operand.kind !== "predicate" || Object.hasOwn(operators, operand.name))
      throw new Error("Invalid negation in invariant");
    return [[{ atom: operand, negative: true }]];
  }
  let result: Branch[] = node.kind === "and" ? [[]] : [];
  for (const operand of node.operands) {
    const next = branches(operand);
    if ((node.kind === "and" ? result.length * next.length : result.length + next.length) > 4096)
      throw new Error("Too many invariant alternatives");
    result =
      node.kind === "and"
        ? result.flatMap((a) => next.map((b) => [...a, ...b]))
        : [...result, ...next];
  }
  return result;
}

/** Check conclusion shape before resolving any declarations. */
export function invariantParts(statement: VerifyStatement): {
  negative: boolean;
  conclusion: Branch;
  premises: Branch[];
} {
  let node = statement.constraint,
    negative = false;
  while (node.kind === "not") {
    negative = !negative;
    node = node.operand;
  }
  if (!negative && !statement.body) throw new Error("Positive invariant requires a premise");
  const conclusions = branches(node);
  if (
    conclusions.length !== 1 ||
    (!negative && conclusions[0].length !== 1) ||
    conclusions[0].some((item) => item.negative)
  )
    throw new Error("Invalid invariant conclusion");
  return {
    negative,
    conclusion: conclusions[0],
    premises: statement.body ? branches(statement.body) : [[]],
  };
}

/** Lower attribute accesses together so generated variable names remain independent. */
function lower(branch: Branch): Branch {
  if (!branch.length) return [];
  const span = branch[0].atom.span;
  const operands = branch.map(({ atom }) => atom);
  const clause = lowerAttributeAccess({
    kind: "clause",
    span,
    label: undefined,
    head: { kind: "predicate", name: "", args: [], span },
    body: { kind: "and", operands, span },
  }).clause;
  const result = branches(clause.body!)[0];
  for (const item of result)
    item.negative = branch.some(
      (original) => original.negative && original.atom.span === item.atom.span,
    );
  return result;
}

function terms(atom: Atom): TermNode[] {
  return atom.kind === "predicate" ? atom.args : [atom.left, atom.right];
}
function variable(term: TermNode): string | undefined {
  const name =
    term.kind === "variable"
      ? term.name
      : term.kind === "qualified-variable"
        ? term.variable.name
        : undefined;
  return name?.startsWith("#") ? undefined : name;
}
function typeOf(term: TermNode, vars: Map<string, string>): string | undefined {
  switch (term.kind) {
    case "identity":
      return term.typeName;
    case "integer":
      return "int";
    case "boolean":
    case "string":
      return term.kind;
    case "qualified-variable":
      return term.qualifier;
    case "variable":
      return vars.get(term.name);
    default:
      return undefined;
  }
}
function declarationType(type: FactDeclarationType): string {
  if (type.kind === "identity") return type.name;
  if (type.kind === "literal") return typeOf(type.term, new Map())!;
  return type.kind;
}

/** Search overloaded signatures without mixing choices from distinct branches. */
function declarations(program: ProgramNode) {
  const signatures = new Map<string, string[][]>();
  for (const decl of program.factDeclarations) {
    const key = decl.name + "/" + decl.types.length;
    const variants = signatures.get(key) ?? [];
    variants.push(decl.types.map(declarationType));
    signatures.set(key, variants);
  }
  return signatures;
}

function assignments(
  atoms: Branch,
  signatures: Map<string, string[][]>,
  qualifiers: Map<string, string>,
): Map<string, string>[] {
  let choices = [qualifiers];
  for (const { atom } of atoms) {
    if (atom.kind !== "predicate") continue;
    const next: Map<string, string>[] = [];
    for (const vars of choices)
      for (const types of signatures.get(atom.name + "/" + atom.args.length) ?? []) {
        const candidate = new Map(vars);
        const matches = atom.args.every((term, i) => {
          const actual = typeOf(term, candidate);
          if (actual && actual !== types[i]) return false;
          const name = variable(term);
          if (name) candidate.set(name, types[i]);
          return true;
        });
        if (matches) next.push(candidate);
        if (next.length > 4096) throw new Error("Too many typed invariant alternatives");
      }
    choices = next;
  }
  return choices.filter((vars) => {
    let size = -1;
    while (size !== vars.size) {
      size = vars.size;
      for (const { atom } of atoms)
        if (atom.kind === "comparison" && atom.operator === "eq") {
          for (const [left, right] of [
            [atom.left, atom.right],
            [atom.right, atom.left],
          ]) {
            const name = variable(left),
              type = typeOf(right, vars);
            if (name && type && !vars.has(name)) vars.set(name, type);
          }
        }
    }
    return atoms.every(({ atom }) => {
      if (atom.kind !== "comparison") return true;
      const type = typeOf(atom.left, vars);
      return (
        !!type &&
        type === typeOf(atom.right, vars) &&
        (!/^[A-Z]/.test(type) || ["eq", "neq"].includes(atom.operator))
      );
    });
  });
}

function renderBranch(branch: Branch): string {
  return branch
    .map(({ atom, negative }) => {
      if (atom.kind === "comparison")
        return [renderTerm(atom.left), operators[atom.operator], renderTerm(atom.right)].join(" ");
      return (
        (negative ? "not " : "") + atom.name + "(" + atom.args.map(renderTerm).join(", ") + ")"
      );
    })
    .join(" and ");
}
function renderTerm(term: TermNode): string {
  switch (term.kind) {
    case "variable":
      return term.name.startsWith("#") ? "_" : term.name;
    case "qualified-variable":
      return renderTerm(term.variable) + ":" + term.qualifier;
    case "property-access":
      return term.receiver.name + "." + term.property;
    case "runtime":
      return "$" + term.name;
    case "identity":
      return (
        term.typeName +
        ":" +
        (/^(?:[a-zA-Z_][a-zA-Z0-9_]*|-?[0-9]+)$/.test(term.id) ? term.id : quote(term.id))
      );
    case "string":
      return quote(term.value);
    default:
      return String(term.value);
  }
}
function quote(value: string): string {
  return JSON.stringify(value).replaceAll("\\b", "\\u0008").replaceAll("\\f", "\\u000c");
}
