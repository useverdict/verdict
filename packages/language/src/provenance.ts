import type { RuleProvenance } from "@useverdict/engine";
import type { BodyNode, ClauseNode, PredicateNode, TermNode } from "./ast.js";
import type { Span } from "./span.js";

/**
 * Builds source-level rule provenance (summary, call label, and preceding doc comment)
 * for optional SQL rule-provenance comments.
 */
export function buildRuleProvenance(
  clause: ClauseNode,
  comments: readonly { readonly text: string; readonly span: Span }[],
  source?: string,
): RuleProvenance {
  const headCall = describePredicate(clause.head);
  const summary = clause.body ? `${headCall} if ${describeBody(clause.body)}` : headCall;
  const call = describeCall(clause.head);
  const doc = extractPrecedingDoc(clause.span.start, comments, source);
  return doc ? { summary, call, doc } : { summary, call };
}

/** Collects contiguous line comments immediately preceding a clause with no blank lines between. */
function extractPrecedingDoc(
  clauseStart: number,
  comments: readonly { readonly text: string; readonly span: Span }[],
  source?: string,
): string | undefined {
  if (!comments.length || source === undefined) return undefined;
  let anchor = clauseStart;
  const lines: string[] = [];
  for (let i = comments.length - 1; i >= 0; i--) {
    const comment = comments[i];
    if (comment.span.end > anchor) continue;
    const between = source.slice(comment.span.end, anchor);
    // Only contiguous lines with at most one newline (no blank line or intervening tokens).
    if (!/^[ \t]*(?:\r?\n[ \t]*)?$/.test(between)) break;
    const trimmed = comment.text.trim();
    if (trimmed) lines.push(trimmed);
    anchor = comment.span.start;
  }
  if (!lines.length) return undefined;
  return lines.reverse().join(" ");
}

function describeCall(head: PredicateNode): string {
  const args: string[] = [];
  for (const term of head.args) {
    if (term.kind !== "variable" && term.kind !== "qualified-variable") {
      args.push(describeTerm(term));
    }
  }
  return args.length ? `${head.name}(${args.join(", ")})` : head.name;
}

function describePredicate(pred: PredicateNode): string {
  return `${pred.name}(${pred.args.map(describeTerm).join(", ")})`;
}

function describeBody(body: BodyNode): string {
  switch (body.kind) {
    case "predicate":
      return describePredicate(body);
    case "not":
      return `not ${describeBody(body.operand)}`;
    case "and":
      return body.operands.map(describeBody).join(" and ");
    case "or":
      return `(${body.operands.map(describeBody).join(" or ")})`;
    case "comparison": {
      const op = { eq: "=", neq: "!=", lt: "<", lte: "<=", gt: ">", gte: ">=" }[body.operator];
      return `${describeTerm(body.left)} ${op} ${describeTerm(body.right)}`;
    }
  }
}

function describeTerm(term: TermNode): string {
  switch (term.kind) {
    case "variable":
      return term.name.startsWith("#") ? "_" : term.name;
    case "qualified-variable":
      return `${term.variable.name.startsWith("#") ? "_" : term.variable.name}: ${term.qualifier}`;
    case "identity":
      return `${term.typeName}:${JSON.stringify(term.id)}`;
    case "string":
      return JSON.stringify(term.value);
    case "integer":
    case "boolean":
      return String(term.value);
    case "runtime":
      return `$${term.name}`;
    case "property-access":
      return `${term.receiver.name}.${term.property}`;
  }
}
